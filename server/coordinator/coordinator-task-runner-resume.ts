import type { Task, TaskEvent, Worker } from "../../shared/protocol.js";
import type { UpdateTaskPatch } from "../store/TaskStore.js";
import { appendCoordinatorTaskEvent } from "./coordinator-task-event-sink.js";
import { buildRestartFailedEvent } from "./coordinator-task-runner-events.js";
import { buildRestartInterruptedTaskPatch } from "./coordinator-task-runner-patch.js";
import { buildTaskResumePlan } from "./coordinator-task-runner-lifecycle.js";
import { shouldResetWorkerAfterRestart } from "./coordinator-task-runner-policy.js";

export interface CoordinatorTaskRunnerResumeState {
  tasks(): Task[];
  workers(): Worker[];
  updateTask(taskId: string, patch: UpdateTaskPatch): Task | undefined;
  updateWorker(workerId: string, status: Worker["status"], currentTaskId?: string): Worker | undefined;
  appendEvent(
    taskId: string,
    type: TaskEvent["type"],
    summary: string,
    payload?: Record<string, unknown>,
  ): void;
}

export function resumeCoordinatorTaskRunnerState(
  state: CoordinatorTaskRunnerResumeState,
): readonly string[] {
  resetWorkersAfterRestart(state);
  return restoreTasksAfterRestart(state);
}

function resetWorkersAfterRestart(state: CoordinatorTaskRunnerResumeState): void {
  for (const worker of state.workers()) {
    if (!shouldResetWorkerAfterRestart(worker)) {
      continue;
    }

    const nextStatus = worker.status === "offline" ? "offline" : "idle";
    state.updateWorker(worker.id, nextStatus);
  }
}

function restoreTasksAfterRestart(state: CoordinatorTaskRunnerResumeState): string[] {
  const plan = buildTaskResumePlan(state.tasks());

  for (const taskId of plan.interruptedRunningTaskIds) {
    const failedTask = state.updateTask(taskId, buildRestartInterruptedTaskPatch());
    if (failedTask) {
      appendCoordinatorTaskEvent(state, taskId, buildRestartFailedEvent());
    }
  }

  return plan.requeuedTaskIds;
}

