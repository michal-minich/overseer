import type {
  ApprovalDecision,
  ApprovalRequest,
  StateSnapshot,
  Task,
  Worker,
} from "../../shared/protocol.js";
import { requiresWriteApproval, selectWorkerForTask } from "./task-routing.js";
import { CoordinatorRunState } from "./CoordinatorRunState.js";
import { CoordinatorState, type CoordinatorCallbacks } from "./CoordinatorState.js";
import type { WorkerExecutionResult, WorkerRuntime } from "../runtimes/WorkerRuntime.js";
import type { ApprovalStore } from "../store/ApprovalStore.js";
import type { EventStore } from "../store/EventStore.js";
import type { IdCounters } from "../store/IdCounters.js";
import type { CreateTaskInput as StoreCreateTaskInput, ImportTaskInput, UpdateTaskPatch } from "../store/TaskStore.js";
import type { TaskStore } from "../store/TaskStore.js";
import type { WorkerStore } from "../store/WorkerStore.js";

export type { CoordinatorCallbacks } from "./CoordinatorState.js";

export interface CreateTaskInput {
  prompt: string;
  title?: string;
  externalSessionId?: string;
  externalSessionCwd?: string;
}

export interface ImportCodexSessionInput {
  sessionId: string;
  title: string;
  prompt: string;
  output: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  cwd?: string;
}

export interface OverseerCoordinatorOptions {
  approvalMode?: "off" | "strict";
}

export type CoordinatorResult<T> =
  | {
      ok: true;
      value: T;
    }
  | {
      ok: false;
      statusCode: number;
      message: string;
    };

export class OverseerCoordinator {
  private readonly state: CoordinatorState;
  private readonly runState = new CoordinatorRunState();
  private readonly approvalMode: "off" | "strict";

  constructor(
    taskStore: TaskStore,
    workerStore: WorkerStore,
    eventStore: EventStore,
    approvalStore: ApprovalStore,
    private readonly runtime: WorkerRuntime,
    callbacks: CoordinatorCallbacks,
    options: OverseerCoordinatorOptions = {},
  ) {
    this.state = new CoordinatorState(
      taskStore,
      workerStore,
      eventStore,
      approvalStore,
      callbacks,
    );
    this.approvalMode = options.approvalMode ?? "off";
  }

  createTask(input: CreateTaskInput): Task {
    const task = this.state.createTask(input);
    this.state.appendEvent(task.id, "task.created", "Task created from inbox request.", {
      title: task.title,
      source: task.source ?? "overseer",
      externalSessionId: task.externalSessionId,
    });

    const blockedTask = this.maybeBlockTaskForApproval(task);
    if (blockedTask) {
      return blockedTask;
    }

    this.enqueueTask(task.id);
    return task;
  }

  importCodexSession(input: ImportCodexSessionInput): CoordinatorResult<Task> {
    const existing = this.state.findTaskByExternalSessionId(input.sessionId);
    if (existing) {
      return ok(existing);
    }

    const task = this.state.createImportedTask(buildImportedTaskInput(input));
    this.state.appendEvent(task.id, "task.created", `Imported Codex session ${input.sessionId}.`, {
      source: "codex-session",
      externalSessionId: input.sessionId,
    });
    this.state.appendEvent(task.id, "task.completed", input.summary || "Codex session imported.");

    return ok(task);
  }

  resolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    const approval = this.state.approval(approvalId);
    if (!approval) {
      return fail(404, "Approval request not found.");
    }

    if (approval.status !== "pending") {
      return fail(409, "Approval request is already resolved.");
    }

    const task = this.state.task(approval.taskId);
    if (!task) {
      return fail(404, "Task for approval was not found.");
    }

    const resolved = this.state.resolveApproval(approvalId, decision);
    if (!resolved) {
      return fail(409, "Approval request could not be resolved.");
    }

    if (decision === "denied") {
      return this.handleDeniedApproval(task.id, resolved);
    }

    return this.handleApprovedApproval(task.id, resolved);
  }

  cancelTask(taskId: string): CoordinatorResult<Task> {
    const task = this.state.task(taskId);
    if (!task) {
      return fail(404, "Task not found.");
    }

    if (isTerminalTaskStatus(task.status)) {
      return fail(409, `Task cannot be cancelled from status '${task.status}'.`);
    }

    this.runState.removeQueuedTask(task.id);
    this.resolvePendingApprovalAfterCancellation(task.id);

    const cancelledTask = this.state.updateTask(task.id, {
      status: "cancelled",
      blockedByApprovalId: null,
      error: "Cancelled by operator.",
    });

    if (!cancelledTask) {
      return fail(404, "Task disappeared while cancelling.");
    }

    this.state.appendEvent(task.id, "message", "Cancellation requested by operator.");

    if (this.runState.abortTask(task.id)) {
      this.state.appendEvent(task.id, "message", "Cancellation signal sent to running worker.");
    }

    return ok(cancelledTask);
  }

  retryTask(taskId: string): CoordinatorResult<Task> {
    const task = this.state.task(taskId);
    if (!task) {
      return fail(404, "Task not found.");
    }

    if (task.status === "queued" || task.status === "running") {
      return fail(409, `Task cannot be retried while status is '${task.status}'.`);
    }

    const retryTask = this.createTask(buildRetryTaskInput(task));
    this.state.appendEvent(retryTask.id, "message", `Retry task created from ${task.id}.`);

    return ok(retryTask);
  }

  setWorkerStatus(workerId: string, status: Worker["status"]): CoordinatorResult<Worker> {
    const worker = this.state.worker(workerId);
    if (!worker) {
      return fail(404, "Worker not found.");
    }

    if (!isManuallySettableWorkerStatus(status)) {
      return fail(400, "Worker status must be 'idle' or 'offline'.");
    }

    if (worker.status === "busy") {
      return fail(409, "Busy worker cannot be changed manually.");
    }

    const updatedWorker = this.state.updateWorker(workerId, status);
    if (!updatedWorker) {
      return fail(404, "Worker was not found during update.");
    }

    if (updatedWorker.status === "idle") {
      this.scheduleDrain();
    }

    return ok(updatedWorker);
  }

  resumeFromStore(): void {
    this.resumeWorkersFromStore();
    this.resumeTasksFromStore();
    this.scheduleDrain();
  }

  listApprovals(): ApprovalRequest[] {
    return this.state.approvals();
  }

  snapshot(): StateSnapshot {
    return this.state.snapshot();
  }

  taskEvents(taskId: string) {
    return this.state.taskEvents(taskId);
  }

  idCounters(): IdCounters {
    return this.state.idCounters();
  }

  resetState(options: {
    workerStatusOverrides?: Partial<Record<string, Worker["status"]>>;
  } = {}): StateSnapshot {
    this.runState.abortAll();
    this.runState.clearQueuedTasks();

    this.state.clearRuntimeData();
    this.state.resetWorkers(options.workerStatusOverrides ?? {});

    return this.state.snapshot();
  }

  private maybeBlockTaskForApproval(task: Task): Task | undefined {
    if (this.approvalMode !== "strict") {
      return undefined;
    }

    const approvalReason = requiresWriteApproval(task.prompt);
    if (!approvalReason) {
      return undefined;
    }

    const approval = this.state.createApproval(task.id, approvalReason);
    const blockedTask = this.state.updateTask(task.id, {
      blockedByApprovalId: approval.id,
    });

    this.state.appendEvent(task.id, "approval.requested", `Approval required: ${approval.reason}`, {
      approvalId: approval.id,
    });

    return blockedTask ?? task;
  }

  private handleDeniedApproval(
    taskId: string,
    approval: ApprovalRequest,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    const cancelledTask = this.state.updateTask(taskId, {
      status: "cancelled",
      blockedByApprovalId: null,
      error: "Denied by approval gate.",
    });

    if (!cancelledTask) {
      return fail(404, "Task disappeared while resolving approval.");
    }

    this.state.appendEvent(taskId, "approval.resolved", "Approval denied. Task cancelled.", {
      approvalId: approval.id,
      decision: approval.status,
    });

    return ok({
      approval,
      task: cancelledTask,
    });
  }

  private handleApprovedApproval(
    taskId: string,
    approval: ApprovalRequest,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    const approvedTask = this.state.updateTask(taskId, {
      blockedByApprovalId: null,
      status: "queued",
      error: null,
    });

    if (!approvedTask) {
      return fail(404, "Task disappeared while resolving approval.");
    }

    this.state.appendEvent(taskId, "approval.resolved", "Approval granted. Task returned to queue.", {
      approvalId: approval.id,
      decision: approval.status,
    });

    this.enqueueTask(taskId);

    return ok({
      approval,
      task: approvedTask,
    });
  }

  private resolvePendingApprovalAfterCancellation(taskId: string): void {
    const pendingApproval = this.state.findPendingApprovalByTaskId(taskId);
    if (!pendingApproval) {
      return;
    }

    const deniedApproval = this.state.resolveApproval(pendingApproval.id, "denied");
    if (!deniedApproval) {
      return;
    }

    this.state.appendEvent(taskId, "approval.resolved", "Approval automatically denied because task was cancelled.", {
      approvalId: deniedApproval.id,
      decision: deniedApproval.status,
    });
  }

  private resumeWorkersFromStore(): void {
    for (const worker of this.state.workers()) {
      if (!shouldResetWorkerAfterRestart(worker)) {
        continue;
      }

      const nextStatus = worker.status === "offline" ? "offline" : "idle";
      this.state.updateWorker(worker.id, nextStatus);
    }
  }

  private resumeTasksFromStore(): void {
    const queuedTaskIds: string[] = [];

    for (const task of this.state.tasks()) {
      if (task.status === "running") {
        const failedTask = this.state.updateTask(task.id, {
          status: "failed",
          error: "Task interrupted by server restart.",
        });

        if (failedTask) {
          this.state.appendEvent(task.id, "task.failed", "Task marked failed after server restart.");
        }
        continue;
      }

      if (task.status === "queued" && !task.blockedByApprovalId) {
        queuedTaskIds.push(task.id);
      }
    }

    this.runState.enqueueMany(queuedTaskIds);
  }

  private scheduleDrain(): void {
    if (!this.runState.hasQueuedTasks()) {
      return;
    }

    void this.drainQueue();
  }

  private enqueueTask(taskId: string): void {
    this.runState.enqueue(taskId);
    this.scheduleDrain();
  }

  private async drainQueue(): Promise<void> {
    if (!this.runState.startProcessing()) {
      return;
    }

    let shouldContinue = false;
    try {
      while (true) {
        const taskId = this.runState.takeNextQueuedTask();
        if (!taskId) {
          break;
        }

        const task = this.state.task(taskId);
        if (!isRunnableQueuedTask(task)) {
          continue;
        }

        await this.runTask(task);
      }
    } finally {
      shouldContinue = this.runState.hasQueuedTasks();
      this.runState.finishProcessing();
    }

    if (shouldContinue) {
      this.scheduleDrain();
    }
  }

  private async runTask(task: Task): Promise<void> {
    const selection = selectWorkerForTask(task, this.state.workers());
    if (!selection) {
      this.failTaskWithoutWorker(task);
      return;
    }

    const worker = selection.worker;
    this.startTaskExecution(task, worker, selection.reason);

    const executionController = this.runState.startExecution(task.id);
    this.state.appendEvent(task.id, "tool.started", `${worker.runtime} execution started.`);

    try {
      const result = await this.runtime.runTask(task, worker, {
        signal: executionController.signal,
        onProgress: (event) => {
          this.state.appendEvent(task.id, event.type, event.summary, event.payload);
        },
      });

      const latestTask = this.state.task(task.id);
      if (latestTask?.status === "cancelled") {
        this.state.appendEvent(task.id, "message", "Worker output ignored because task was cancelled.");
        return;
      }

      this.completeTaskExecution(task.id, worker, latestTask, result);
    } catch (error) {
      const latestTask = this.state.task(task.id);
      if (latestTask?.status === "cancelled" || isAbortError(error)) {
        this.state.appendEvent(task.id, "message", "Worker execution stopped after cancellation.");
        return;
      }

      this.failTask(task.id, normalizeError(error));
    } finally {
      this.runState.finishExecution(task.id);
      this.finishWorkerExecution(task.id, worker.id);
    }
  }

  private failTaskWithoutWorker(task: Task): void {
    this.failTask(task.id, getNoWorkerMessage(task));
  }

  private failTask(taskId: string, message: string): void {
    this.state.updateTask(taskId, {
      status: "failed",
      error: message,
      usageInputTokens: null,
      usageCachedInputTokens: null,
      usageOutputTokens: null,
      usageTotalTokens: null,
      usageMaxContextTokens: null,
    });
    this.state.appendEvent(taskId, "task.failed", message);
  }

  private startTaskExecution(task: Task, worker: Worker, reason: string): void {
    this.state.updateTask(task.id, {
      status: "running",
      assignedWorkerId: worker.id,
      summary: null,
      output: null,
      error: null,
      usageInputTokens: null,
      usageCachedInputTokens: null,
      usageOutputTokens: null,
      usageTotalTokens: null,
      usageMaxContextTokens: null,
    });

    const busyWorker = this.state.updateWorker(worker.id, "busy", task.id);
    if (busyWorker) {
      this.state.appendEvent(task.id, "worker.status_changed", `${busyWorker.id} is busy.`, {
        workerId: busyWorker.id,
        status: busyWorker.status,
      });
    }

    this.state.appendEvent(task.id, "task.assigned", `Task assigned to worker ${worker.id} (${reason}).`, {
      workerId: worker.id,
      reason,
    });
  }

  private completeTaskExecution(
    taskId: string,
    worker: Worker,
    latestTask: Task | undefined,
    result: WorkerExecutionResult,
  ): void {
    this.state.appendEvent(taskId, "tool.completed", `${worker.runtime} execution finished.`);

    const usage = result.usage;
    this.state.updateTask(taskId, buildTaskCompletionPatch(result, latestTask));

    appendTaskOutputArtifact(this.state, taskId, result.output);
    this.state.appendEvent(
      taskId,
      "task.completed",
      result.summary || "Task completed.",
      buildCompletionPayload(usage),
    );
  }

  private finishWorkerExecution(taskId: string, workerId: string): void {
    const idleWorker = this.state.updateWorker(workerId, "idle");
    if (!idleWorker) {
      return;
    }

    this.state.appendEvent(taskId, "worker.status_changed", `${idleWorker.id} is idle.`, {
      workerId: idleWorker.id,
      status: idleWorker.status,
    });
  }
}

function buildImportedTaskInput(input: ImportCodexSessionInput): ImportTaskInput {
  const importedTask: ImportTaskInput = {
    title: input.title,
    prompt: input.prompt,
    summary: input.summary,
    output: input.output,
    externalSessionId: input.sessionId,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };

  if (input.cwd) {
    importedTask.externalSessionCwd = input.cwd;
  }

  return importedTask;
}

function buildRetryTaskInput(task: Task): StoreCreateTaskInput {
  const retryInput: StoreCreateTaskInput = {
    prompt: task.prompt,
    title: `${task.title} (retry)`,
  };

  if (task.externalSessionId) {
    retryInput.externalSessionId = task.externalSessionId;
  }

  if (task.externalSessionCwd) {
    retryInput.externalSessionCwd = task.externalSessionCwd;
  }

  return retryInput;
}

function buildTaskCompletionPatch(
  result: WorkerExecutionResult,
  latestTask: Task | undefined,
): UpdateTaskPatch {
  const usage = result.usage;

  return {
    status: "completed",
    externalSessionId: result.externalSessionId ?? latestTask?.externalSessionId ?? null,
    externalSessionCwd: result.externalSessionCwd ?? latestTask?.externalSessionCwd ?? null,
    summary: result.summary,
    output: result.output,
    error: null,
    usageInputTokens: usage?.inputTokens ?? null,
    usageCachedInputTokens: usage?.cachedInputTokens ?? null,
    usageOutputTokens: usage?.outputTokens ?? null,
    usageTotalTokens: usage?.totalTokens ?? null,
    usageMaxContextTokens: usage?.maxContextTokens ?? null,
  };
}

function appendTaskOutputArtifact(
  state: CoordinatorState,
  taskId: string,
  output: string,
): void {
  const trimmedOutput = output.trim();
  if (!trimmedOutput) {
    return;
  }

  const artifactName = `${taskId}-worker-output.txt`;
  state.appendEvent(taskId, "artifact.created", `Artifact created: ${artifactName}`, {
    name: artifactName,
    kind: "text/plain",
    bytes: trimmedOutput.length,
    preview: trimmedOutput.slice(0, 240),
  });
}

function buildCompletionPayload(
  usage: WorkerExecutionResult["usage"],
): Record<string, unknown> | undefined {
  if (!usage) {
    return undefined;
  }

  const payload: Record<string, unknown> = {
    usageInputTokens: usage.inputTokens,
    usageCachedInputTokens: usage.cachedInputTokens,
    usageOutputTokens: usage.outputTokens,
    usageTotalTokens: usage.totalTokens,
  };

  if (typeof usage.maxContextTokens === "number") {
    payload["usageMaxContextTokens"] = usage.maxContextTokens;
  }

  return payload;
}

function shouldResetWorkerAfterRestart(worker: Worker): boolean {
  return worker.status === "busy" || !!worker.currentTaskId;
}

function isRunnableQueuedTask(task: Task | undefined): task is Task {
  return !!task && task.status === "queued" && !task.blockedByApprovalId;
}

function getNoWorkerMessage(task: Task): string {
  return task.externalSessionId
    ? "No idle Codex worker is available to continue this session."
    : "No idle worker is available.";
}

function isTerminalTaskStatus(status: Task["status"]): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

function isManuallySettableWorkerStatus(
  status: Worker["status"],
): status is Extract<Worker["status"], "idle" | "offline"> {
  return status === "idle" || status === "offline";
}

function ok<T>(value: T): CoordinatorResult<T> {
  return {
    ok: true,
    value,
  };
}

function fail<T>(statusCode: number, message: string): CoordinatorResult<T> {
  return {
    ok: false,
    statusCode,
    message,
  };
}

function normalizeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unknown worker error.";
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as { name?: unknown; message?: unknown };
  if (candidate.name === "AbortError") {
    return true;
  }

  if (typeof candidate.message === "string" && /\babort(ed)?\b/i.test(candidate.message)) {
    return true;
  }

  return false;
}
