import type { Task } from "../../shared/protocol.js";
import type { UpdateTaskPatch } from "../store/TaskStore.js";
import type { WorkerExecutionResult } from "../runtimes/WorkerRuntime.js";

export function buildRestartInterruptedTaskPatch(): UpdateTaskPatch {
  return {
    status: "failed",
    error: "Task interrupted by server restart.",
  };
}

export function buildFailedTaskPatch(message: string): UpdateTaskPatch {
  return {
    status: "failed",
    error: message,
    usageInputTokens: null,
    usageCachedInputTokens: null,
    usageOutputTokens: null,
    usageTotalTokens: null,
    usageMaxContextTokens: null,
  };
}

export function buildRunningTaskPatch(workerId: string): UpdateTaskPatch {
  return {
    status: "running",
    assignedWorkerId: workerId,
    summary: null,
    output: null,
    error: null,
    usageInputTokens: null,
    usageCachedInputTokens: null,
    usageOutputTokens: null,
    usageTotalTokens: null,
    usageMaxContextTokens: null,
  };
}

export function buildCompletedTaskPatch(
  result: WorkerExecutionResult,
  latestTask: Task | undefined,
): UpdateTaskPatch {
  const usage = result.usage;

  return {
    status: "completed",
    externalSessionId: result.externalSessionId ?? latestTask?.externalSessionId ?? null,
    externalSessionCwd: result.externalSessionCwd ?? latestTask?.externalSessionCwd ?? null,
    summary: result.summary,
    output: result.output,
    error: null,
    usageInputTokens: usage?.inputTokens ?? null,
    usageCachedInputTokens: usage?.cachedInputTokens ?? null,
    usageOutputTokens: usage?.outputTokens ?? null,
    usageTotalTokens: usage?.totalTokens ?? null,
    usageMaxContextTokens: usage?.maxContextTokens ?? null,
  };
}
