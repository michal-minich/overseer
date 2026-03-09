import {
  Codex,
  type ApprovalMode,
  type ModelReasoningEffort,
  type SandboxMode,
  type ThreadItem,
  type ThreadOptions,
  type Usage,
} from "@openai/codex-sdk";
import type { Task, Worker } from "../../shared/protocol.js";
import type {
  WorkerExecutionResult,
  WorkerRuntimeProgressEvent,
  WorkerRunOptions,
  WorkerRuntime,
  WorkerTokenUsage,
} from "./WorkerRuntime.js";

export interface CodexWorkerRuntimeOptions {
  workingDirectory: string;
  sandboxMode?: SandboxMode;
  approvalPolicy?: ApprovalMode;
  modelReasoningEffort?: ModelReasoningEffort;
  networkAccessEnabled?: boolean;
  maxContextTokens?: number;
}

export class CodexWorkerRuntime implements WorkerRuntime {
  private readonly codex = new Codex();

  constructor(private readonly options: CodexWorkerRuntimeOptions) {}

  async runTask(task: Task, _worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    const workingDirectory = task.externalSessionCwd ?? this.options.workingDirectory;

    const threadOptions: ThreadOptions = {
      workingDirectory,
      sandboxMode: this.options.sandboxMode ?? "workspace-write",
      approvalPolicy: this.options.approvalPolicy ?? "never",
      modelReasoningEffort: this.options.modelReasoningEffort ?? "high",
    };

    if (this.options.networkAccessEnabled !== undefined) {
      threadOptions.networkAccessEnabled = this.options.networkAccessEnabled;
    }

    const thread = task.externalSessionId
      ? this.codex.resumeThread(task.externalSessionId, threadOptions)
      : this.codex.startThread(threadOptions);
    const prompt = [
      "You are a coding worker managed by Overseer.",
      "Respond with a concise execution summary and useful final output.",
      `Task ID: ${task.id}`,
      task.externalSessionId ? `Continue Codex thread: ${task.externalSessionId}` : "",
      "User request:",
      task.prompt,
    ]
      .filter((part) => part.trim().length > 0)
      .join("\n\n");

    const turnOptions = options?.signal ? { signal: options.signal } : undefined;
    const streamedTurn = await thread.runStreamed(prompt, turnOptions);
    const streamState: StreamProgressState = {
      thinkingAnnounced: false,
      commandTailById: new Map(),
    };

    let finalResponse = "";
    let usage: WorkerTokenUsage | undefined;
    let sessionId = normalizeSessionId(task.externalSessionId);

    for await (const event of streamedTurn.events) {
      if (event.type === "thread.started") {
        sessionId = normalizeSessionId(event.thread_id) ?? sessionId;
        continue;
      }

      if (event.type === "turn.completed") {
        usage = toTokenUsage(event.usage, this.options.maxContextTokens);
        continue;
      }

      if (event.type === "turn.failed") {
        throw new Error(event.error.message || "Codex turn failed.");
      }

      if (event.type === "error") {
        throw new Error(event.message || "Codex stream error.");
      }

      if (event.type === "item.started" || event.type === "item.updated" || event.type === "item.completed") {
        const phase: ItemPhase = event.type === "item.started"
          ? "started"
          : event.type === "item.updated"
            ? "updated"
            : "completed";

        finalResponse = collectResponseText(finalResponse, event.item);
        publishItemProgress(event.item, phase, streamState, options);
      }
    }

    sessionId = normalizeSessionId(thread.id) ?? sessionId;
    const output = finalResponse.trim();
    const summary = toSummary(output);

    const result: WorkerExecutionResult = {
      summary,
      output: output || "Worker finished without text output.",
      externalSessionCwd: workingDirectory,
    };

    if (usage) {
      result.usage = usage;
    }

    if (sessionId) {
      result.externalSessionId = sessionId;
    }

    return result;
  }
}

interface StreamProgressState {
  thinkingAnnounced: boolean;
  todoSummary?: string;
  commandTailById: Map<string, string>;
}

type ItemPhase = "started" | "updated" | "completed";

function publishItemProgress(
  item: ThreadItem,
  phase: ItemPhase,
  streamState: StreamProgressState,
  options: WorkerRunOptions | undefined,
): void {
  if (item.type === "reasoning") {
    if (!streamState.thinkingAnnounced) {
      streamState.thinkingAnnounced = true;
      emitProgress(options, {
        type: "message",
        summary: "Worker is thinking...",
      });
    }
    return;
  }

  if (item.type === "todo_list") {
    const summary = summarizeTodoList(item);
    if (summary && summary !== streamState.todoSummary) {
      streamState.todoSummary = summary;
      emitProgress(options, {
        type: "message",
        summary,
      });
    }
    return;
  }

  if (item.type === "command_execution") {
    if (phase === "started") {
      emitProgress(options, {
        type: "tool.started",
        summary: `Running command: ${clipText(item.command, 180)}`,
      });
      return;
    }

    if (phase === "updated") {
      emitCommandOutputProgress(item, streamState, options);
      return;
    }

    emitCommandOutputProgress(item, streamState, options);
    streamState.commandTailById.delete(item.id);

    const failed = item.status === "failed" || (typeof item.exit_code === "number" && item.exit_code !== 0);
    const exitCodeSuffix = typeof item.exit_code === "number" ? ` (exit ${item.exit_code})` : "";
    emitProgress(options, {
      type: "tool.completed",
      summary: `Command ${failed ? "failed" : "completed"}${exitCodeSuffix}: ${clipText(item.command, 160)}`,
    });
    return;
  }

  if (item.type === "mcp_tool_call") {
    if (phase === "started") {
      emitProgress(options, {
        type: "tool.started",
        summary: `Calling tool ${clipText(item.server, 36)}/${clipText(item.tool, 72)}...`,
      });
      return;
    }

    if (phase === "completed") {
      const failed = item.status === "failed";
      const errorSuffix = failed && item.error?.message ? ` (${clipText(item.error.message, 140)})` : "";
      emitProgress(options, {
        type: "tool.completed",
        summary: failed
          ? `Tool failed: ${clipText(item.server, 36)}/${clipText(item.tool, 72)}${errorSuffix}`
          : `Tool completed: ${clipText(item.server, 36)}/${clipText(item.tool, 72)}`,
      });
    }
    return;
  }

  if (item.type === "web_search") {
    if (phase === "started") {
      emitProgress(options, {
        type: "tool.started",
        summary: `Web search: ${clipText(item.query, 180)}`,
      });
      return;
    }

    if (phase === "completed") {
      emitProgress(options, {
        type: "tool.completed",
        summary: `Web search completed: ${clipText(item.query, 180)}`,
      });
    }
    return;
  }

  if (item.type === "file_change") {
    if (phase === "completed") {
      const fileCount = item.changes.length;
      const filesLabel = fileCount === 1 ? "1 file" : `${fileCount} files`;
      const status = item.status === "completed" ? "applied" : "failed";
      emitProgress(options, {
        type: "message",
        summary: `File changes ${status} (${filesLabel}).`,
      });
    }
    return;
  }

  if (item.type === "agent_message") {
    if (phase === "started") {
      emitProgress(options, {
        type: "message",
        summary: "Worker is drafting response...",
      });
    }

    if (phase === "completed") {
      emitProgress(options, {
        type: "message",
        summary: "Worker response draft completed.",
      });
    }
    return;
  }

  if (item.type === "error" && phase !== "updated") {
    emitProgress(options, {
      type: "message",
      summary: `Runtime reported error: ${clipText(item.message, 180)}`,
    });
  }
}

function emitCommandOutputProgress(
  item: Extract<ThreadItem, { type: "command_execution" }>,
  streamState: StreamProgressState,
  options: WorkerRunOptions | undefined,
): void {
  const line = lastNonEmptyLine(item.aggregated_output);
  if (!line) {
    return;
  }

  const previousLine = streamState.commandTailById.get(item.id);
  if (previousLine === line) {
    return;
  }

  streamState.commandTailById.set(item.id, line);
  emitProgress(options, {
    type: "message",
    summary: `Command output: ${clipText(line, 200)}`,
  });
}

function summarizeTodoList(item: Extract<ThreadItem, { type: "todo_list" }>): string | undefined {
  const total = item.items.length;
  if (total <= 0) {
    return undefined;
  }

  const completed = item.items.filter((candidate) => candidate.completed).length;
  return `Plan update: ${completed}/${total} steps complete.`;
}

function collectResponseText(current: string, item: ThreadItem): string {
  if (item.type !== "agent_message") {
    return current;
  }

  const normalized = item.text.trim();
  return normalized || current;
}

function emitProgress(options: WorkerRunOptions | undefined, event: WorkerRuntimeProgressEvent): void {
  if (!options?.onProgress) {
    return;
  }

  try {
    options.onProgress(event);
  } catch {
    // Progress callbacks should never break execution.
  }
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

function normalizeSessionId(value: string | null | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(normalized)) {
    return undefined;
  }

  return normalized;
}

function toSummary(output: string): string {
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

function toTokenUsage(rawUsage: Usage | null | undefined, maxContextTokens: number | undefined): WorkerTokenUsage | undefined {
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

  if (typeof maxContextTokens === "number" && Number.isFinite(maxContextTokens) && maxContextTokens > 0) {
    usage.maxContextTokens = Math.floor(maxContextTokens);
  }

  return usage;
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
