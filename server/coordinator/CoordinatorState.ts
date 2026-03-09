import type {
  ApprovalDecision,
  ApprovalRequest,
  StateSnapshot,
  Task,
  TaskEvent,
  Worker,
} from "../../shared/protocol.js";
import { ApprovalStore } from "../store/ApprovalStore.js";
import { EventStore } from "../store/EventStore.js";
import type { IdCounters } from "../store/IdCounters.js";
import type { CreateTaskInput, ImportTaskInput, UpdateTaskPatch } from "../store/TaskStore.js";
import { TaskStore } from "../store/TaskStore.js";
import { WorkerStore } from "../store/WorkerStore.js";

export interface CoordinatorCallbacks {
  onTaskUpdated(task: Task): void;
  onWorkerUpdated(worker: Worker): void;
  onTaskEvent(event: TaskEvent): void;
  onApprovalUpdated(approval: ApprovalRequest): void;
}

export class CoordinatorState {
  constructor(
    private readonly taskStore: TaskStore,
    private readonly workerStore: WorkerStore,
    private readonly eventStore: EventStore,
    private readonly approvalStore: ApprovalStore,
    private readonly callbacks: CoordinatorCallbacks,
  ) {}

  createTask(input: CreateTaskInput): Task {
    const task = this.taskStore.create(input);
    this.callbacks.onTaskUpdated(task);
    return task;
  }

  createImportedTask(input: ImportTaskInput): Task {
    const task = this.taskStore.createImported(input);
    this.callbacks.onTaskUpdated(task);
    return task;
  }

  task(taskId: string): Task | undefined {
    return this.taskStore.get(taskId);
  }

  tasks(): Task[] {
    return this.taskStore.list();
  }

  findTaskByExternalSessionId(sessionId: string): Task | undefined {
    return this.taskStore.findByExternalSessionId(sessionId);
  }

  updateTask(taskId: string, patch: UpdateTaskPatch): Task | undefined {
    const task = this.taskStore.update(taskId, patch);
    if (task) {
      this.callbacks.onTaskUpdated(task);
    }

    return task;
  }

  worker(workerId: string): Worker | undefined {
    return this.workerStore.get(workerId);
  }

  workers(): Worker[] {
    return this.workerStore.list();
  }

  updateWorker(workerId: string, status: Worker["status"], currentTaskId?: string): Worker | undefined {
    const worker = this.workerStore.updateStatus(workerId, status, currentTaskId);
    if (worker) {
      this.callbacks.onWorkerUpdated(worker);
    }

    return worker;
  }

  resetWorkers(overrides: Partial<Record<string, Worker["status"]>> = {}): Worker[] {
    const workers = this.workerStore.resetToSeedState(overrides);
    for (const worker of workers) {
      this.callbacks.onWorkerUpdated(worker);
    }

    return workers;
  }

  approval(approvalId: string): ApprovalRequest | undefined {
    return this.approvalStore.get(approvalId);
  }

  approvals(): ApprovalRequest[] {
    return this.approvalStore.list();
  }

  findPendingApprovalByTaskId(taskId: string): ApprovalRequest | undefined {
    return this.approvalStore.findPendingByTaskId(taskId);
  }

  createApproval(taskId: string, reason: string): ApprovalRequest {
    const approval = this.approvalStore.create(taskId, reason);
    this.callbacks.onApprovalUpdated(approval);
    return approval;
  }

  resolveApproval(approvalId: string, decision: ApprovalDecision): ApprovalRequest | undefined {
    const approval = this.approvalStore.resolve(approvalId, decision);
    if (approval) {
      this.callbacks.onApprovalUpdated(approval);
    }

    return approval;
  }

  appendEvent(
    taskId: string,
    type: TaskEvent["type"],
    summary: string,
    payload?: Record<string, unknown>,
  ): TaskEvent {
    const input: {
      taskId: string;
      type: TaskEvent["type"];
      summary: string;
      payload?: Record<string, unknown>;
    } = {
      taskId,
      type,
      summary,
    };

    if (payload) {
      input.payload = payload;
    }

    const event = this.eventStore.append(input);
    this.callbacks.onTaskEvent(event);
    return event;
  }

  taskEvents(taskId: string): TaskEvent[] {
    return this.eventStore.listForTask(taskId);
  }

  snapshot(): StateSnapshot {
    return {
      tasks: this.taskStore.list(),
      workers: this.workerStore.list(),
      events: this.eventStore.listRecent(),
      approvals: this.approvalStore.list(),
    };
  }

  idCounters(): IdCounters {
    return {
      taskNextId: this.taskStore.getNextId(),
      eventNextId: this.eventStore.getNextId(),
      approvalNextId: this.approvalStore.getNextId(),
    };
  }

  clearRuntimeData(): void {
    this.taskStore.clear();
    this.eventStore.clear();
    this.approvalStore.clear();
  }
}
