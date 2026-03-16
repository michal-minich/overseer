import type { ApprovalRequest, Mission, MissionMessage, Task, TaskEvent, Worker } from "../../shared/protocol";

export function upsertById<T extends { id: string }>(items: readonly T[], item: T): T[] {
  const nextItems = [...items];
  const existingIndex = nextItems.findIndex((candidate) => candidate.id === item.id);

  if (existingIndex >= 0) {
    nextItems[existingIndex] = item;
  } else {
    nextItems.push(item);
  }

  return nextItems;
}

export function sortTasks(tasks: readonly Task[]): Task[] {
  return [...tasks].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function sortWorkers(workers: readonly Worker[]): Worker[] {
  return [...workers].sort((left, right) => left.id.localeCompare(right.id));
}

export function sortEvents(events: readonly TaskEvent[]): TaskEvent[] {
  return [...events].sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

export function sortApprovals(approvals: readonly ApprovalRequest[]): ApprovalRequest[] {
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

export function sortMissions(missions: readonly Mission[]): Mission[] {
  return [...missions].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
}

export function sortMissionMessages(messages: readonly MissionMessage[]): MissionMessage[] {
  return [...messages].sort((left, right) => {
    const byTime = left.timestamp.localeCompare(right.timestamp);
    if (byTime !== 0) {
      return byTime;
    }

    return left.id.localeCompare(right.id);
  });
}

export function appendUniqueEventWithLimit(
  events: readonly TaskEvent[],
  event: TaskEvent,
  maxEvents = 400,
): TaskEvent[] | undefined {
  if (events.some((candidate) => candidate.id === event.id)) {
    return undefined;
  }

  return sortEvents([...events, event]).slice(-maxEvents);
}
