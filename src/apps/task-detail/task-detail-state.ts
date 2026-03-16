import type { Task, TaskEvent } from "../../../shared/protocol";
import type { OverseerState } from "../../system/OverseerStore";

export function findTaskDetailTask(tasks: Task[], taskId: string | undefined): Task | undefined {
  if (!taskId) {
    return undefined;
  }

  return tasks.find((candidate) => candidate.id === taskId);
}

export function listTaskDetailLiveEvents(state: OverseerState, taskId: string): TaskEvent[] {
  return state.events.filter((event) => event.taskId === taskId);
}

export interface TaskDetailHistoryContext {
  task: Task;
  liveTaskEvents: TaskEvent[];
}

export function resolveTaskDetailHistoryContext(
  state: OverseerState,
  taskId: string | undefined,
): TaskDetailHistoryContext | undefined {
  const task = findTaskDetailTask(state.tasks, taskId);
  if (!task) {
    return undefined;
  }

  return {
    task,
    liveTaskEvents: listTaskDetailLiveEvents(state, task.id),
  };
}
