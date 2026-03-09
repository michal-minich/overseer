import type { ApprovalRequest, StateSnapshot, Task, TaskEvent, Worker } from "../../shared/protocol";

export interface OverseerState {
  tasks: Task[];
  workers: Worker[];
  events: TaskEvent[];
  approvals: ApprovalRequest[];
  connected: boolean;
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
    connected: false,
  };

  getState(): OverseerState {
    return {
      ...this.state,
      tasks: [...this.state.tasks],
      workers: [...this.state.workers],
      events: [...this.state.events],
      approvals: [...this.state.approvals],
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
    this.updateState({
      tasks: sortTasks(snapshot.tasks),
      workers: sortWorkers(snapshot.workers),
      events: sortEvents(snapshot.events),
      approvals: sortApprovals(snapshot.approvals),
    });
  }

  upsertTask(task: Task): void {
    this.updateState({
      tasks: sortTasks(upsertById(this.state.tasks, task)),
    });
  }

  upsertWorker(worker: Worker): void {
    this.updateState({
      workers: sortWorkers(upsertById(this.state.workers, worker)),
    });
  }

  appendEvent(event: TaskEvent): void {
    if (this.state.events.some((candidate) => candidate.id === event.id)) {
      return;
    }

    this.updateState({
      events: sortEvents([...this.state.events, event]).slice(-400),
    });
  }

  upsertApproval(approval: ApprovalRequest): void {
    this.updateState({
      approvals: sortApprovals(upsertById(this.state.approvals, approval)),
    });
  }

  setConnection(connected: boolean, errorMessage?: string): void {
    const nextState: OverseerState = {
      ...this.state,
      connected,
    };

    if (errorMessage) {
      nextState.connectionError = errorMessage;
    } else {
      delete nextState.connectionError;
    }

    this.state = nextState;
    this.emit();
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

function upsertById<T extends { id: string }>(items: readonly T[], item: T): T[] {
  const nextItems = [...items];
  const existingIndex = nextItems.findIndex((candidate) => candidate.id === item.id);

  if (existingIndex >= 0) {
    nextItems[existingIndex] = item;
  } else {
    nextItems.push(item);
  }

  return nextItems;
}

function sortTasks(tasks: readonly Task[]): Task[] {
  return [...tasks].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

function sortWorkers(workers: readonly Worker[]): Worker[] {
  return [...workers].sort((left, right) => left.id.localeCompare(right.id));
}

function sortEvents(events: readonly TaskEvent[]): TaskEvent[] {
  return [...events].sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function sortApprovals(approvals: readonly ApprovalRequest[]): ApprovalRequest[] {
  return [...approvals].sort((left, right) => {
    if (left.status === right.status) {
      return right.createdAt.localeCompare(left.createdAt);
    }
    if (left.status === "pending") {
      return -1;
    }
    if (right.status === "pending") {
      return 1;
    }
    return right.createdAt.localeCompare(left.createdAt);
  });
}
