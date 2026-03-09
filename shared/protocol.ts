export type TaskStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export type WorkerStatus = "idle" | "busy" | "offline";

export type WorkerType = "coder" | "researcher" | "automation" | "general";

export type ApprovalStatus = "pending" | "approved" | "denied";

export type ApprovalDecision = "approved" | "denied";

export type TaskEventType =
  | "task.created"
  | "task.assigned"
  | "worker.status_changed"
  | "message"
  | "tool.started"
  | "tool.completed"
  | "artifact.created"
  | "approval.requested"
  | "approval.resolved"
  | "task.completed"
  | "task.failed";

export interface Task {
  id: string;
  title: string;
  prompt: string;
  status: TaskStatus;
  source?: "overseer" | "codex-session";
  externalSessionId?: string;
  externalSessionCwd?: string;
  blockedByApprovalId?: string;
  assignedWorkerId?: string;
  summary?: string;
  output?: string;
  error?: string;
  usageInputTokens?: number;
  usageCachedInputTokens?: number;
  usageOutputTokens?: number;
  usageTotalTokens?: number;
  usageMaxContextTokens?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRequest {
  id: string;
  taskId: string;
  reason: string;
  status: ApprovalStatus;
  createdAt: string;
  resolvedAt?: string;
}

export interface Worker {
  id: string;
  type: WorkerType;
  runtime: string;
  status: WorkerStatus;
  currentTaskId?: string;
  updatedAt: string;
}

export interface TaskEvent {
  id: string;
  taskId: string;
  timestamp: string;
  type: TaskEventType;
  summary: string;
  payload?: Record<string, unknown>;
}

export interface StateSnapshot {
  tasks: Task[];
  workers: Worker[];
  events: TaskEvent[];
  approvals: ApprovalRequest[];
}

export interface CreateTaskRequest {
  prompt: string;
  title?: string;
  continueSessionId?: string;
  continueSessionCwd?: string;
  projectName?: string;
}

export interface CreateTaskResponse {
  task: Task;
}

export interface ResolveApprovalRequest {
  decision: ApprovalDecision;
}

export interface ResolveApprovalResponse {
  approval: ApprovalRequest;
  task: Task;
}

export interface CancelTaskResponse {
  task: Task;
}

export interface RetryTaskResponse {
  task: Task;
}

export interface TaskEventsResponse {
  events: TaskEvent[];
}

export interface UpdateWorkerStatusRequest {
  status: WorkerStatus;
}

export interface UpdateWorkerStatusResponse {
  worker: Worker;
}

export interface CodexSessionSummary {
  id: string;
  title: string;
  updatedAt: string;
  cwd?: string;
  source?: "vscode" | "cli" | "unknown";
}

export interface ListCodexSessionsResponse {
  sessions: CodexSessionSummary[];
}

export interface ListProjectsResponse {
  projects: string[];
}

export interface ImportCodexSessionResponse {
  task: Task;
}

export interface ResetStateRequest {
  importCodexSessions?: boolean;
  codexSessionLimit?: number;
}

export interface ResetStateResponse {
  snapshot: StateSnapshot;
  importedCount: number;
}

export type ServerEventMessage =
  | {
      kind: "snapshot";
      snapshot: StateSnapshot;
    }
  | {
      kind: "task.updated";
      task: Task;
    }
  | {
      kind: "worker.updated";
      worker: Worker;
    }
  | {
      kind: "task.event";
      event: TaskEvent;
    }
  | {
      kind: "approval.updated";
      approval: ApprovalRequest;
    }
  | {
      kind: "system.error";
      message: string;
    };

export function deriveTaskTitle(prompt: string): string {
  const trimmed = prompt.trim();
  if (!trimmed) {
    return "Untitled task";
  }

  const collapsed = trimmed.replace(/\s+/g, " ");
  if (collapsed.length <= 72) {
    return collapsed;
  }

  return `${collapsed.slice(0, 69)}...`;
}
