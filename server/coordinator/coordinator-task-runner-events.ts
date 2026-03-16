import type { TaskEvent } from "../../shared/protocol.js";
import type { Worker } from "../../shared/protocol.js";
import type { WorkerExecutionResult } from "../runtimes/WorkerRuntime.js";

export interface CoordinatorTaskEventInput {
  type: TaskEvent["type"];
  summary: string;
  payload?: Record<string, unknown>;
}

export function buildRestartFailedEvent(): CoordinatorTaskEventInput {
  return {
    type: "task.failed",
    summary: "Task marked failed after server restart.",
  };
}

export function buildExecutionStartedEvent(worker: Worker): CoordinatorTaskEventInput {
  return {
    type: "tool.started",
    summary: `${worker.runtime} execution started.`,
  };
}

export function buildExecutionFinishedEvent(worker: Worker): CoordinatorTaskEventInput {
  return {
    type: "tool.completed",
    summary: `${worker.runtime} execution finished.`,
  };
}

export function buildCancelledResultIgnoredEvent(): CoordinatorTaskEventInput {
  return {
    type: "message",
    summary: "Worker output ignored because task was cancelled.",
  };
}

export function buildCancelledExecutionStoppedEvent(): CoordinatorTaskEventInput {
  return {
    type: "message",
    summary: "Worker execution stopped after cancellation.",
  };
}

export function buildWorkerBusyEvent(worker: Worker): CoordinatorTaskEventInput {
  return {
    type: "worker.status_changed",
    summary: `${worker.id} is busy.`,
    payload: {
      workerId: worker.id,
      status: worker.status,
    },
  };
}

export function buildWorkerIdleEvent(worker: Worker): CoordinatorTaskEventInput {
  return {
    type: "worker.status_changed",
    summary: `${worker.id} is idle.`,
    payload: {
      workerId: worker.id,
      status: worker.status,
    },
  };
}

export function buildTaskAssignedEvent(worker: Worker, reason: string): CoordinatorTaskEventInput {
  return {
    type: "task.assigned",
    summary: `Task assigned to worker ${worker.id} (${reason}).`,
    payload: {
      workerId: worker.id,
      reason,
    },
  };
}

export function buildTaskFailedEvent(message: string): CoordinatorTaskEventInput {
  return {
    type: "task.failed",
    summary: message,
  };
}

export function buildTaskCompletedEvent(result: WorkerExecutionResult): CoordinatorTaskEventInput {
  const payload = buildCompletionPayload(result.usage);

  if (payload) {
    return {
      type: "task.completed",
      summary: result.summary || "Task completed.",
      payload,
    };
  }

  return {
    type: "task.completed",
    summary: result.summary || "Task completed.",
  };
}

export function buildOutputArtifactEvent(
  taskId: string,
  output: string,
): CoordinatorTaskEventInput | undefined {
  const trimmedOutput = output.trim();
  if (!trimmedOutput) {
    return undefined;
  }

  const artifactName = `${taskId}-worker-output.txt`;
  return {
    type: "artifact.created",
    summary: `Artifact created: ${artifactName}`,
    payload: {
      name: artifactName,
      kind: "text/plain",
      bytes: trimmedOutput.length,
      preview: trimmedOutput.slice(0, 240),
    },
  };
}

function buildCompletionPayload(
  usage: WorkerExecutionResult["usage"],
): Record<string, unknown> | undefined {
  if (!usage) {
    return undefined;
  }

  const payload: Record<string, unknown> = {
    usageInputTokens: usage.inputTokens,
    usageCachedInputTokens: usage.cachedInputTokens,
    usageOutputTokens: usage.outputTokens,
    usageTotalTokens: usage.totalTokens,
  };

  if (typeof usage.maxContextTokens === "number") {
    payload["usageMaxContextTokens"] = usage.maxContextTokens;
  }

  return payload;
}
