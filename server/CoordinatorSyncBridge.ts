import type {
  ApprovalRequest,
  Mission,
  MissionMessage,
  Task,
  TaskEvent,
  Worker,
} from "../shared/protocol.js";
import type { CoordinatorCallbacks } from "./coordinator/CoordinatorState.js";
import type { OverseerCoordinator } from "./coordinator/OverseerCoordinator.js";
import type { SseHub } from "./api/SseHub.js";
import type { IdCounters } from "./store/IdCounters.js";
import type { StateFileStore } from "./store/StateFileStore.js";
import type { MissionCoordinatorCallbacks } from "./missions/MissionCoordinator.js";

interface MissionSnapshotSource {
  snapshotPart(): {
    missions: Mission[];
    missionMessages: MissionMessage[];
  };
  idCounters(): {
    missionNextId: number;
    missionMessageNextId: number;
  };
}

export class CoordinatorSyncBridge implements CoordinatorCallbacks, MissionCoordinatorCallbacks {
  private coordinator: OverseerCoordinator | undefined;
  private missionCoordinator: MissionSnapshotSource | undefined;

  constructor(
    private readonly sseHub: SseHub,
    private readonly stateFileStore: StateFileStore,
  ) {}

  attach(coordinator: OverseerCoordinator): void {
    this.coordinator = coordinator;
  }

  attachMissionCoordinator(missionCoordinator: MissionSnapshotSource): void {
    this.missionCoordinator = missionCoordinator;
  }

  persistSnapshot(): void {
    const snapshot = this.buildSnapshot();
    if (!snapshot) {
      return;
    }

    this.stateFileStore.scheduleSave(snapshot.snapshot, snapshot.counters);
  }

  snapshot() {
    return this.buildSnapshot()?.snapshot;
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

  onMissionUpdated(mission: Mission): void {
    this.sseHub.broadcast({
      kind: "mission.updated",
      mission,
    });
    this.persistSnapshot();
  }

  onMissionMessage(message: MissionMessage): void {
    this.sseHub.broadcast({
      kind: "mission.message",
      message,
    });
    this.persistSnapshot();
  }

  private buildSnapshot():
    | {
        snapshot: ReturnType<OverseerCoordinator["snapshot"]>;
        counters: IdCounters;
      }
    | undefined {
    if (!this.coordinator) {
      return undefined;
    }

    const coreSnapshot = this.coordinator.snapshot();
    const missionSnapshot = this.missionCoordinator?.snapshotPart() ?? {
      missions: [],
      missionMessages: [],
    };

    const coordinatorCounters = this.coordinator.idCounters();
    const missionCounters = this.missionCoordinator?.idCounters() ?? {
      missionNextId: 1,
      missionMessageNextId: 1,
    };

    return {
      snapshot: {
        ...coreSnapshot,
        missions: missionSnapshot.missions,
        missionMessages: missionSnapshot.missionMessages,
      },
      counters: {
        ...coordinatorCounters,
        missionNextId: missionCounters.missionNextId,
        missionMessageNextId: missionCounters.missionMessageNextId,
      },
    };
  }
}
