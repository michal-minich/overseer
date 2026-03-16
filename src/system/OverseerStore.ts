import type { ApprovalRequest, Mission, MissionMessage, StateSnapshot, Task, TaskEvent, Worker } from "../../shared/protocol";
import {
  appendUniqueEventWithLimit,
  sortMissionMessages,
  sortMissions,
  sortApprovals,
  sortEvents,
  sortTasks,
  sortWorkers,
  upsertById,
} from "./overseer-store-model";

export type OverseerConnectionPhase = "connecting" | "connected" | "reconnecting" | "offline";

export interface OverseerState {
  tasks: Task[];
  workers: Worker[];
  events: TaskEvent[];
  approvals: ApprovalRequest[];
  missions: Mission[];
  missionMessages: MissionMessage[];
  connected: boolean;
  connectionPhase: OverseerConnectionPhase;
  connectionError?: string;
}

type Listener = (state: OverseerState) => void;

export class OverseerStore {
  private readonly listeners = new Set<Listener>();

  private state: OverseerState = {
    tasks: [],
    workers: [],
    events: [],
    approvals: [],
    missions: [],
    missionMessages: [],
    connected: false,
    connectionPhase: "connecting",
  };

  getState(): OverseerState {
    return {
      ...this.state,
      tasks: [...this.state.tasks],
      workers: [...this.state.workers],
      events: [...this.state.events],
      approvals: [...this.state.approvals],
      missions: [...this.state.missions],
      missionMessages: [...this.state.missionMessages],
    };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.getState());

    return () => {
      this.listeners.delete(listener);
    };
  }

  replaceSnapshot(snapshot: StateSnapshot): void {
    this.applySnapshotEvent(snapshot);
  }

  upsertTask(task: Task): void {
    this.applyTaskUpdatedEvent(task);
  }

  upsertWorker(worker: Worker): void {
    this.applyWorkerUpdatedEvent(worker);
  }

  appendEvent(event: TaskEvent): void {
    this.applyTaskEvent(event);
  }

  upsertApproval(approval: ApprovalRequest): void {
    this.applyApprovalUpdatedEvent(approval);
  }

  upsertMission(mission: Mission): void {
    this.applyMissionUpdatedEvent(mission);
  }

  appendMissionMessage(message: MissionMessage): void {
    this.applyMissionMessageEvent(message);
  }

  setConnectionPhase(phase: OverseerConnectionPhase, errorMessage?: string): void {
    const nextState: OverseerState = {
      ...this.state,
      connectionPhase: phase,
      connected: phase === "connected",
    };

    if (errorMessage) {
      nextState.connectionError = errorMessage;
    } else {
      delete nextState.connectionError;
    }

    this.state = nextState;
    this.emit();
  }

  private applySnapshotEvent(snapshot: StateSnapshot): void {
    this.updateState({
      tasks: sortTasks(snapshot.tasks),
      workers: sortWorkers(snapshot.workers),
      events: sortEvents(snapshot.events),
      approvals: sortApprovals(snapshot.approvals),
      missions: sortMissions(snapshot.missions),
      missionMessages: sortMissionMessages(snapshot.missionMessages),
    });
  }

  private applyTaskUpdatedEvent(task: Task): void {
    this.updateState({
      tasks: sortTasks(upsertById(this.state.tasks, task)),
    });
  }

  private applyWorkerUpdatedEvent(worker: Worker): void {
    this.updateState({
      workers: sortWorkers(upsertById(this.state.workers, worker)),
    });
  }

  private applyTaskEvent(event: TaskEvent): void {
    const nextEvents = appendUniqueEventWithLimit(this.state.events, event, 400);
    if (!nextEvents) {
      return;
    }

    this.updateState({
      events: nextEvents,
    });
  }

  private applyApprovalUpdatedEvent(approval: ApprovalRequest): void {
    this.updateState({
      approvals: sortApprovals(upsertById(this.state.approvals, approval)),
    });
  }

  private applyMissionUpdatedEvent(mission: Mission): void {
    this.updateState({
      missions: sortMissions(upsertById(this.state.missions, mission)),
    });
  }

  private applyMissionMessageEvent(message: MissionMessage): void {
    const nextMessages = sortMissionMessages(upsertById(this.state.missionMessages, message)).slice(-1200);
    this.updateState({
      missionMessages: nextMessages,
    });
  }

  private updateState(patch: Partial<OverseerState>): void {
    this.state = {
      ...this.state,
      ...patch,
    };
    this.emit();
  }

  private emit(): void {
    const snapshot = this.getState();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }
}
