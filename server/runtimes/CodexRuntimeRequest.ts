import type {
  ApprovalMode,
  ModelReasoningEffort,
  SandboxMode,
  ThreadOptions,
} from "@openai/codex-sdk";
import type { Task } from "../../shared/protocol.js";

export interface CodexWorkerRuntimeOptions {
  workingDirectory: string;
  model?: string;
  sandboxMode?: SandboxMode;
  approvalPolicy?: ApprovalMode;
  modelReasoningEffort?: ModelReasoningEffort;
  networkAccessEnabled?: boolean;
  maxContextTokens?: number;
}

export function buildCodexThreadOptions(
  options: CodexWorkerRuntimeOptions,
  model: string | undefined,
  reasoningEffort: "low" | "medium" | "high" | "xhigh" | undefined,
  workingDirectory: string,
): ThreadOptions {
  const threadOptions: ThreadOptions = {
    workingDirectory,
    ...(model ?? options.model ? { model: model ?? options.model } : {}),
    sandboxMode: options.sandboxMode ?? "workspace-write",
    approvalPolicy: options.approvalPolicy ?? "never",
    modelReasoningEffort: reasoningEffort ?? options.modelReasoningEffort ?? "high",
  };

  if (options.networkAccessEnabled !== undefined) {
    threadOptions.networkAccessEnabled = options.networkAccessEnabled;
  }

  return threadOptions;
}

export function buildCodexTaskPrompt(task: Task): string {
  return [
    "You are a coding worker managed by Overseer.",
    "Respond with a concise execution summary and useful final output.",
    `Task ID: ${task.id}`,
    task.externalSessionId ? `Continue Codex thread: ${task.externalSessionId}` : "",
    "User request:",
    task.prompt,
  ]
    .filter((part) => part.trim().length > 0)
    .join("\n\n");
}
