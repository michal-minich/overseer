import type { Task } from "../../../shared/protocol";
import { describeExecutionTarget } from "../../system/execution-target";
import {
  formatDateTime,
  formatInteger,
  formatTaskDuration,
  readDurationMillisecondsFromIsoRange,
  readNumber,
} from "../../system/ui-format";
import { buildTaskStatusDisplayState } from "./task-detail-task-status";

export interface TaskSummaryState {
  statusText: string;
  statusClassName: string;
  metaText: string;
  promptText: string;
  summaryText: string;
  summaryClassName: string;
  outputText: string;
  usageText: string | undefined;
  canCancel: boolean;
  canRetry: boolean;
  hasSession: boolean;
}

export function buildTaskSummaryState(task: Task): TaskSummaryState {
  const statusState = buildTaskStatusDisplayState({
    status: task.status,
    baseClassName: "detail-summary__status",
  });
  const metaParts = [`${task.id}`, `updated ${formatDateTime(task.updatedAt)}`];
  const taskDuration = readTaskDurationMilliseconds(task);
  if (typeof taskDuration === "number") {
    metaParts.push(`duration ${formatTaskDuration(taskDuration)}`);
  }
  const executionTarget = describeExecutionTarget(task);
  if (task.source === "codex-session") {
    metaParts.push("imported from Codex");
  }
  if (task.externalSessionId) {
    metaParts.push(`session ${task.externalSessionId}`);
  }
  if (executionTarget) {
    metaParts.push(executionTarget);
  }

  let summaryText = "";
  let summaryClassName = "detail-summary__summary";
  if (task.error) {
    summaryText = `Error: ${task.error}`;
    summaryClassName = "detail-summary__summary detail-summary__summary--error";
  } else if (task.blockedByApprovalId) {
    summaryText = `Waiting for approval: ${task.blockedByApprovalId}`;
    summaryClassName = "detail-summary__summary detail-summary__summary--pending";
  } else if (task.summary) {
    summaryText = `Summary: ${task.summary}`;
  }

  return {
    statusText: statusState.text,
    statusClassName: statusState.className,
    metaText: metaParts.join(" · "),
    promptText: task.prompt,
    summaryText,
    summaryClassName,
    outputText: task.output ?? "",
    usageText: formatTaskUsage(task),
    canCancel: task.status === "queued" || task.status === "running",
    canRetry: task.status === "completed" || task.status === "failed" || task.status === "cancelled",
    hasSession: !!task.externalSessionId,
  };
}

export function readTaskDurationMilliseconds(task: Task, nowMs = Date.now()): number | undefined {
  const endIsoTimestamp =
    task.status === "running" || task.status === "queued"
      ? new Date(nowMs).toISOString()
      : task.updatedAt;
  return readDurationMillisecondsFromIsoRange(task.createdAt, endIsoTimestamp);
}

export function formatTaskUsage(task: Task): string | undefined {
  const totalTokens = readNumber(task.usageTotalTokens);
  if (typeof totalTokens !== "number" || totalTokens <= 0) {
    return undefined;
  }

  const inputTokens = readNumber(task.usageInputTokens) ?? 0;
  const cachedInputTokens = readNumber(task.usageCachedInputTokens) ?? 0;
  const outputTokens = readNumber(task.usageOutputTokens) ?? 0;
  const maxContextTokens = readNumber(task.usageMaxContextTokens);

  const parts = [
    `Tokens ${formatInteger(totalTokens)}`,
    `input ${formatInteger(inputTokens)}`,
    `output ${formatInteger(outputTokens)}`,
  ];

  if (cachedInputTokens > 0) {
    parts.push(`cached ${formatInteger(cachedInputTokens)}`);
  }

  if (typeof maxContextTokens === "number" && maxContextTokens > 0) {
    const percent = (totalTokens / maxContextTokens) * 100;
    const safePercent = Number.isFinite(percent) ? Math.max(0, percent) : 0;
    parts.unshift(
      `Context ${formatInteger(totalTokens)}/${formatInteger(maxContextTokens)} (${safePercent.toFixed(1)}%)`,
    );
  }

  return parts.join(" · ");
}

export function buildReadAloudText(task: Task): string {
  const parts: string[] = [];
  const prompt = task.prompt.trim();
  if (prompt) {
    parts.push(prompt);
  }

  const summary = task.summary?.trim();
  if (summary) {
    parts.push(`Summary: ${summary}`);
  }

  return parts.join(". ");
}
