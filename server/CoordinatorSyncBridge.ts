import type {
  ApprovalRequest,
  Task,
  TaskEvent,
  Worker,
} from "../shared/protocol.js";
import type { CoordinatorCallbacks } from "./coordinator/OverseerCoordinator.js";
import type { OverseerCoordinator } from "./coordinator/OverseerCoordinator.js";
import type { SseHub } from "./api/SseHub.js";
import type { StateFileStore } from "./store/StateFileStore.js";

export class CoordinatorSyncBridge implements CoordinatorCallbacks {
  private coordinator: OverseerCoordinator | undefined;

  constructor(
    private readonly sseHub: SseHub,
    private readonly stateFileStore: StateFileStore,
  ) {}

  attach(coordinator: OverseerCoordinator): void {
    this.coordinator = coordinator;
  }

  persistSnapshot(): void {
    if (!this.coordinator) {
      return;
    }

    this.stateFileStore.scheduleSave(this.coordinator.snapshot(), this.coordinator.idCounters());
  }

  onTaskUpdated(task: Task): void {
    this.sseHub.broadcast({
      kind: "task.updated",
      task,
    });
    this.persistSnapshot();
  }

  onWorkerUpdated(worker: Worker): void {
    this.sseHub.broadcast({
      kind: "worker.updated",
      worker,
    });
    this.persistSnapshot();
  }

  onTaskEvent(event: TaskEvent): void {
    this.sseHub.broadcast({
      kind: "task.event",
      event,
    });
    this.persistSnapshot();
  }

  onApprovalUpdated(approval: ApprovalRequest): void {
    this.sseHub.broadcast({
      kind: "approval.updated",
      approval,
    });
    this.persistSnapshot();
  }
}
