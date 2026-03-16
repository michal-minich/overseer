import type {
  ApprovalRequest,
  StateSnapshot,
  Task,
  Worker,
} from "../../shared/protocol.js";
import {
  buildImportedTaskInput,
  buildRetryTaskInput,
  isManuallySettableWorkerStatus,
  isTerminalTaskStatus,
} from "./coordinator-command-model.js";
import { fail, ok } from "./CoordinatorResult.js";
import type { CoordinatorResult } from "./CoordinatorResult.js";
import type { CoordinatorState } from "./CoordinatorState.js";
import type {
  CreateTaskInput,
  ImportCodexSessionInput,
  ResetCoordinatorStateOptions,
} from "./coordinator-command-types.js";
import type { CoordinatorApprovalFlow } from "./CoordinatorApprovalFlow.js";
import type { CoordinatorTaskRunner } from "./CoordinatorTaskRunner.js";

export class CoordinatorTaskCommands {
  constructor(
    private readonly state: CoordinatorState,
    private readonly approvalFlow: CoordinatorApprovalFlow,
    private readonly taskRunner: CoordinatorTaskRunner,
  ) {}

  createTask(input: CreateTaskInput): Task {
    const task = this.state.createTask(input);
    this.state.appendEvent(task.id, "task.created", "Task created from operator request.", {
      title: task.title,
      source: task.source ?? "overseer",
      externalSessionId: task.externalSessionId,
    });

    const blockedTask = this.approvalFlow.maybeBlockTask(task);
    if (blockedTask) {
      return blockedTask;
    }

    this.taskRunner.enqueueTask(task.id);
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

  cancelTask(taskId: string): CoordinatorResult<Task> {
    const task = this.state.task(taskId);
    if (!task) {
      return fail(404, "Task not found.");
    }

    if (isTerminalTaskStatus(task.status)) {
      return fail(409, `Task cannot be cancelled from status '${task.status}'.`);
    }

    this.approvalFlow.resolvePendingApprovalAfterCancellation(task.id);

    const cancelledTask = this.state.updateTask(task.id, {
      status: "cancelled",
      blockedByApprovalId: null,
      error: "Cancelled by operator.",
    });

    if (!cancelledTask) {
      return fail(404, "Task disappeared while cancelling.");
    }

    this.state.appendEvent(task.id, "message", "Cancellation requested by operator.");

    if (this.taskRunner.cancelTask(task.id)) {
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
      this.taskRunner.onWorkerAvailable();
    }

    return ok(updatedWorker);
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

  resetState(options: ResetCoordinatorStateOptions = {}): StateSnapshot {
    this.taskRunner.reset();
    this.state.clearRuntimeData();
    this.state.resetWorkers(options.workerStatusOverrides ?? {});

    return this.state.snapshot();
  }
}
