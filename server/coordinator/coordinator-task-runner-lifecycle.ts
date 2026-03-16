import type { Task } from "../../shared/protocol.js";
import { isCoordinatorAbortError } from "./coordinator-task-runner-policy.js";

export interface CoordinatorTaskResumePlan {
  interruptedRunningTaskIds: string[];
  requeuedTaskIds: string[];
}

export function buildTaskResumePlan(tasks: readonly Task[]): CoordinatorTaskResumePlan {
  const interruptedRunningTaskIds: string[] = [];
  const requeuedTaskIds: string[] = [];

  for (const task of tasks) {
    if (task.status === "running") {
      interruptedRunningTaskIds.push(task.id);
      continue;
    }

    if (task.status === "queued" && !task.blockedByApprovalId) {
      requeuedTaskIds.push(task.id);
    }
  }

  return {
    interruptedRunningTaskIds,
    requeuedTaskIds,
  };
}

export function shouldIgnoreWorkerResult(task: Task | undefined): boolean {
  return task?.status === "cancelled";
}

export function shouldTreatWorkerErrorAsCancelled(task: Task | undefined, error: unknown): boolean {
  return shouldIgnoreWorkerResult(task) || isCoordinatorAbortError(error);
}
