import type { Task } from "../../shared/protocol.js";
import type { Worker } from "../../shared/protocol.js";
import type { TaskEventType } from "../../shared/protocol.js";

export interface WorkerTokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  totalTokens: number;
  maxContextTokens?: number;
}

export interface WorkerRuntimeProgressEvent {
  type: Extract<TaskEventType, "message" | "tool.started" | "tool.completed">;
  summary: string;
  payload?: Record<string, unknown>;
}

export interface WorkerExecutionResult {
  summary: string;
  output: string;
  usage?: WorkerTokenUsage;
  externalSessionId?: string;
  externalSessionCwd?: string;
}

export interface WorkerRunOptions {
  signal?: AbortSignal;
  onProgress?: (event: WorkerRuntimeProgressEvent) => void;
}

export interface WorkerRuntime {
  runTask(task: Task, worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult>;
}
