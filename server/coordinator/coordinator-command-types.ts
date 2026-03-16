import type { Worker } from "../../shared/protocol.js";

import type { ExecutionRuntime } from "../../shared/protocol.js";

export interface CreateTaskInput {
  prompt: string;
  title?: string;
  runtime?: ExecutionRuntime;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh";
  externalSessionId?: string;
  externalSessionCwd?: string;
  autoApprove?: boolean;
}

export interface ImportCodexSessionInput {
  sessionId: string;
  title: string;
  prompt: string;
  output: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  cwd?: string;
}

export interface ResetCoordinatorStateOptions {
  workerStatusOverrides?: Partial<Record<string, Worker["status"]>>;
}
