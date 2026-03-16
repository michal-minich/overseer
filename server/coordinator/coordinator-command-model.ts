import type { Task, Worker } from "../../shared/protocol.js";
import type { ImportTaskInput, CreateTaskInput as StoreCreateTaskInput } from "../store/TaskStore.js";

export interface ImportCodexSessionInputShape {
  sessionId: string;
  title: string;
  prompt: string;
  output: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  cwd?: string | undefined;
}

export function buildImportedTaskInput(input: ImportCodexSessionInputShape): ImportTaskInput {
  const importedTask: ImportTaskInput = {
    title: input.title,
    prompt: input.prompt,
    summary: input.summary,
    output: input.output,
    externalSessionId: input.sessionId,
    createdAt: input.createdAt,
    updatedAt: input.updatedAt,
  };

  if (input.cwd) {
    importedTask.externalSessionCwd = input.cwd;
  }

  return importedTask;
}

export function buildRetryTaskInput(task: Task): StoreCreateTaskInput {
  const retryInput: StoreCreateTaskInput = {
    prompt: task.prompt,
    title: `${task.title} (retry)`,
  };

  if (task.runtime) {
    retryInput.runtime = task.runtime;
  }

  if (task.model) {
    retryInput.model = task.model;
  }

  if (task.reasoningEffort) {
    retryInput.reasoningEffort = task.reasoningEffort;
  }

  if (task.externalSessionId) {
    retryInput.externalSessionId = task.externalSessionId;
  }

  if (task.externalSessionCwd) {
    retryInput.externalSessionCwd = task.externalSessionCwd;
  }

  return retryInput;
}

export function isTerminalTaskStatus(status: Task["status"]): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}

export function isManuallySettableWorkerStatus(
  status: Worker["status"],
): status is Extract<Worker["status"], "idle" | "offline"> {
  return status === "idle" || status === "offline";
}
