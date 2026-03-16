import type { Task, Worker } from "../../shared/protocol.js";

export function shouldResetWorkerAfterRestart(worker: Worker): boolean {
  return worker.status === "busy" || !!worker.currentTaskId;
}

export function isRunnableQueuedTask(task: Task | undefined): task is Task {
  return !!task && task.status === "queued" && !task.blockedByApprovalId;
}

export function getNoWorkerMessage(task: Task): string {
  return task.externalSessionId
    ? "No idle Codex worker is available to continue this session."
    : "No idle worker is available.";
}

export function normalizeCoordinatorTaskRunnerError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unknown worker error.";
}

export function isCoordinatorAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as { name?: unknown; message?: unknown };
  if (candidate.name === "AbortError") {
    return true;
  }

  if (typeof candidate.message === "string" && /\babort(ed)?\b/i.test(candidate.message)) {
    return true;
  }

  return false;
}
