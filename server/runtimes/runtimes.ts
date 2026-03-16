import type {
  ThreadEvent,
  ThreadItem,
  ThreadOptions,
  Usage,
} from "@openai/codex-sdk";
import type { Task } from "../../shared/protocol.js";
import {
  buildCodexTaskPrompt,
  buildCodexThreadOptions,
  type CodexWorkerRuntimeOptions,
} from "./CodexRuntimeRequest.js";
import type { CodexTurnTrackerOptions } from "./CodexTurnTracker.js";
import type {
  WorkerExecutionResult,
  WorkerRuntimeProgressEvent,
  WorkerRunOptions,
  WorkerTokenUsage,
} from "./WorkerRuntime.js";

export interface CodexTurnState {
  finalResponse: string;
  usage: WorkerTokenUsage | undefined;
  sessionId: string | undefined;
  thinkingAnnounced: boolean;
  todoSummary: string | undefined;
  commandTailById: Map<string, string>;
}

export function createCodexTurnState(initialSessionId?: string): CodexTurnState {
  return {
    finalResponse: "",
    usage: undefined,
    sessionId: normalizeCodexSessionId(initialSessionId),
    thinkingAnnounced: false,
    todoSummary: undefined,
    commandTailById: new Map<string, string>(),
  };
}

export function normalizeCodexSessionId(
  value: string | null | undefined,
): string | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(normalized)
  ) {
    return undefined;
  }

  return normalized;
}

export function buildCodexTurnResult(
  state: Pick<CodexTurnState, "finalResponse" | "sessionId" | "usage">,
  workingDirectory: string,
): WorkerExecutionResult {
  const output = state.finalResponse.trim();
  const result: WorkerExecutionResult = {
    summary: buildCodexTurnSummary(output),
    output: output || "Worker finished without text output.",
    externalSessionCwd: workingDirectory,
  };

  if (state.usage) {
    result.usage = state.usage;
  }

  if (state.sessionId) {
    result.externalSessionId = state.sessionId;
  }

  return result;
}

export function toWorkerTokenUsage(
  rawUsage: Usage | null | undefined,
  maxContextTokens: number | undefined,
): WorkerTokenUsage | undefined {
  if (!rawUsage) {
    return undefined;
  }

  const inputTokens = ensureNonNegativeInt(rawUsage.input_tokens);
  const cachedInputTokens = ensureNonNegativeInt(rawUsage.cached_input_tokens);
  const outputTokens = ensureNonNegativeInt(rawUsage.output_tokens);
  const totalTokens = inputTokens + outputTokens;

  const usage: WorkerTokenUsage = {
    inputTokens,
    cachedInputTokens,
    outputTokens,
    totalTokens,
  };

  if (
    typeof maxContextTokens === "number" &&
    Number.isFinite(maxContextTokens) &&
    maxContextTokens > 0
  ) {
    usage.maxContextTokens = Math.floor(maxContextTokens);
  }

  return usage;
}

export function buildCodexTurnSummary(output: string): string {
  const trimmed = output.trim();
  if (!trimmed) {
    return "Worker finished without output.";
  }

  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.trim() ?? "";
  if (!firstLine) {
    return "Worker produced output.";
  }

  if (firstLine.length <= 120) {
    return firstLine;
  }

  return `${firstLine.slice(0, 117)}...`;
}

function ensureNonNegativeInt(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  if (value <= 0) {
    return 0;
  }

  return Math.floor(value);
}

export type CodexTurnItemPhase = "started" | "updated" | "completed";

export function collectTurnResponseText(current: string, item: ThreadItem): string {
  if (item.type !== "agent_message") {
    return current;
  }

  const normalized = item.text.trim();
  return normalized || current;
}

export function interpretCodexThreadItemProgress(
  item: ThreadItem,
  phase: CodexTurnItemPhase,
  state: CodexTurnState,
): WorkerRuntimeProgressEvent[] {
  switch (item.type) {
    case "reasoning":
      return buildReasoningProgress(state);
    case "todo_list":
      return buildTodoListProgress(item, state);
    case "command_execution":
      return buildCommandExecutionProgress(item, phase, state);
    case "mcp_tool_call":
      return buildMcpToolProgress(item, phase);
    case "web_search":
      return buildWebSearchProgress(item, phase);
    case "file_change":
      return buildFileChangeProgress(item, phase);
    case "agent_message":
      return buildAgentMessageProgress(phase);
  }

  if (phase === "updated" || !("message" in item) || typeof item.message !== "string") {
    return [];
  }

  return [
    {
      type: "message",
      summary: `Runtime reported error: ${clipText(item.message, 180)}`,
    },
  ];
}

function buildReasoningProgress(state: CodexTurnState): WorkerRuntimeProgressEvent[] {
  if (state.thinkingAnnounced) {
    return [];
  }

  state.thinkingAnnounced = true;
  return [
    {
      type: "message",
      summary: "Worker is thinking...",
    },
  ];
}

function buildTodoListProgress(
  item: Extract<ThreadItem, { type: "todo_list" }>,
  state: CodexTurnState,
): WorkerRuntimeProgressEvent[] {
  const summary = summarizeTodoList(item);
  if (!summary || summary === state.todoSummary) {
    return [];
  }

  state.todoSummary = summary;
  return [
    {
      type: "message",
      summary,
    },
  ];
}

function buildCommandExecutionProgress(
  item: Extract<ThreadItem, { type: "command_execution" }>,
  phase: CodexTurnItemPhase,
  state: CodexTurnState,
): WorkerRuntimeProgressEvent[] {
  if (phase === "started") {
    return [
      {
        type: "tool.started",
        summary: `Running command: ${clipText(item.command, 180)}`,
      },
    ];
  }

  const events = buildCommandOutputProgress(item, state);
  if (phase !== "completed") {
    return events;
  }

  state.commandTailById.delete(item.id);

  const failed =
    item.status === "failed" ||
    (typeof item.exit_code === "number" && item.exit_code !== 0);
  const exitCodeSuffix =
    typeof item.exit_code === "number" ? ` (exit ${item.exit_code})` : "";
  events.push({
    type: "tool.completed",
    summary: `Command ${failed ? "failed" : "completed"}${exitCodeSuffix}: ${clipText(item.command, 160)}`,
  });
  return events;
}

function buildCommandOutputProgress(
  item: Extract<ThreadItem, { type: "command_execution" }>,
  state: CodexTurnState,
): WorkerRuntimeProgressEvent[] {
  const line = lastNonEmptyLine(item.aggregated_output);
  if (!line) {
    return [];
  }

  const previousLine = state.commandTailById.get(item.id);
  if (previousLine === line) {
    return [];
  }

  state.commandTailById.set(item.id, line);
  return [
    {
      type: "message",
      summary: `Command output: ${clipText(line, 200)}`,
    },
  ];
}

function buildMcpToolProgress(
  item: Extract<ThreadItem, { type: "mcp_tool_call" }>,
  phase: CodexTurnItemPhase,
): WorkerRuntimeProgressEvent[] {
  if (phase === "started") {
    return [
      {
        type: "tool.started",
        summary: `Calling tool ${clipText(item.server, 36)}/${clipText(item.tool, 72)}...`,
      },
    ];
  }

  if (phase !== "completed") {
    return [];
  }

  const failed = item.status === "failed";
  const errorSuffix =
    failed && item.error?.message ? ` (${clipText(item.error.message, 140)})` : "";
  return [
    {
      type: "tool.completed",
      summary: failed
        ? `Tool failed: ${clipText(item.server, 36)}/${clipText(item.tool, 72)}${errorSuffix}`
        : `Tool completed: ${clipText(item.server, 36)}/${clipText(item.tool, 72)}`,
    },
  ];
}

function buildWebSearchProgress(
  item: Extract<ThreadItem, { type: "web_search" }>,
  phase: CodexTurnItemPhase,
): WorkerRuntimeProgressEvent[] {
  if (phase === "started") {
    return [
      {
        type: "tool.started",
        summary: `Web search: ${clipText(item.query, 180)}`,
      },
    ];
  }

  if (phase === "completed") {
    return [
      {
        type: "tool.completed",
        summary: `Web search completed: ${clipText(item.query, 180)}`,
      },
    ];
  }

  return [];
}

function buildFileChangeProgress(
  item: Extract<ThreadItem, { type: "file_change" }>,
  phase: CodexTurnItemPhase,
): WorkerRuntimeProgressEvent[] {
  if (phase !== "completed") {
    return [];
  }

  const fileCount = item.changes.length;
  const filesLabel = fileCount === 1 ? "1 file" : `${fileCount} files`;
  const status = item.status === "completed" ? "applied" : "failed";
  return [
    {
      type: "message",
      summary: `File changes ${status} (${filesLabel}).`,
    },
  ];
}

function buildAgentMessageProgress(phase: CodexTurnItemPhase): WorkerRuntimeProgressEvent[] {
  if (phase === "started") {
    return [
      {
        type: "message",
        summary: "Worker is drafting response...",
      },
    ];
  }

  if (phase === "completed") {
    return [
      {
        type: "message",
        summary: "Worker response draft completed.",
      },
    ];
  }

  return [];
}

function summarizeTodoList(
  item: Extract<ThreadItem, { type: "todo_list" }>,
): string | undefined {
  const total = item.items.length;
  if (total <= 0) {
    return undefined;
  }

  const completed = item.items.filter((candidate) => candidate.completed).length;
  return `Plan update: ${completed}/${total} steps complete.`;
}

function clipText(value: string, maxLength: number): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return "";
  }

  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  return `${trimmed.slice(0, Math.max(0, maxLength - 3))}...`;
}

function lastNonEmptyLine(value: string): string | undefined {
  const lines = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  if (lines.length === 0) {
    return undefined;
  }
  return lines[lines.length - 1];
}

export interface CodexTurnStreamInterpretOptions {
  maxContextTokens?: number;
}

export function interpretCodexTurnStreamEvent(
  event: ThreadEvent,
  state: CodexTurnState,
  options: CodexTurnStreamInterpretOptions,
): WorkerRuntimeProgressEvent[] {
  switch (event.type) {
    case "thread.started":
      state.sessionId =
        normalizeCodexSessionId(event.thread_id) ?? state.sessionId;
      return [];
    case "turn.started":
      return [];
    case "turn.completed":
      state.usage = toWorkerTokenUsage(
        event.usage,
        options.maxContextTokens,
      );
      return [];
    case "turn.failed":
      throw new Error(event.error.message || "Codex turn failed.");
    case "error":
      throw new Error(event.message || "Codex stream error.");
    case "item.started":
      return recordTurnItem(event.item, "started", state);
    case "item.updated":
      return recordTurnItem(event.item, "updated", state);
    case "item.completed":
      return recordTurnItem(event.item, "completed", state);
  }
}

function recordTurnItem(
  item: ThreadItem,
  phase: CodexTurnItemPhase,
  state: CodexTurnState,
): WorkerRuntimeProgressEvent[] {
  state.finalResponse = collectTurnResponseText(state.finalResponse, item);
  return interpretCodexThreadItemProgress(item, phase, state);
}

export interface CodexTaskRunPlan {
  workingDirectory: string;
  prompt: string;
  threadOptions: ThreadOptions;
  continueSessionId?: string;
  turnOptions?: {
    signal: AbortSignal;
  };
  trackerOptions: CodexTurnTrackerOptions;
}

export function buildCodexTaskRunPlan(
  task: Task,
  runtimeOptions: CodexWorkerRuntimeOptions,
  runOptions?: WorkerRunOptions,
): CodexTaskRunPlan {
  const workingDirectory = task.externalSessionCwd ?? runtimeOptions.workingDirectory;
  const trackerOptions: CodexTurnTrackerOptions = {};
  const threadOptions = buildCodexThreadOptions(
    runtimeOptions,
    task.model,
    task.reasoningEffort,
    workingDirectory,
  );

  if (task.externalSessionId) {
    trackerOptions.initialSessionId = task.externalSessionId;
  }

  if (typeof runtimeOptions.maxContextTokens === "number") {
    trackerOptions.maxContextTokens = runtimeOptions.maxContextTokens;
  }

  if (runOptions?.onProgress) {
    trackerOptions.onProgress = runOptions.onProgress;
  }

  if (task.taskKind === "mission-cycle") {
    threadOptions.skipGitRepoCheck = true;
    threadOptions.sandboxMode = "danger-full-access";
  }

  const plan: CodexTaskRunPlan = {
    workingDirectory,
    prompt: buildCodexTaskPrompt(task),
    threadOptions,
    trackerOptions,
  };

  if (task.externalSessionId) {
    plan.continueSessionId = task.externalSessionId;
  }

  if (runOptions?.signal) {
    plan.turnOptions = {
      signal: runOptions.signal,
    };
  }

  return plan;
}

export function resolveCodexResultSessionId(
  threadId: string | null | undefined,
  result: WorkerExecutionResult,
): string | undefined {
  return normalizeCodexSessionId(threadId) ?? result.externalSessionId;
}
