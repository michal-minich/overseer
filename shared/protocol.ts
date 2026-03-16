export type TaskStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export type WorkerStatus = "idle" | "busy" | "offline";

export type WorkerType = "coder" | "researcher" | "automation" | "general";

export type ExecutionRuntime = "codex-subscription" | "agents-api";
export type ReasoningEffort = "low" | "medium" | "high" | "xhigh";

export type ApprovalStatus = "pending" | "approved" | "denied";

export type ApprovalDecision = "approved" | "denied";

export type MissionStatus =
  | "queued"
  | "running"
  | "waiting_input"
  | "paused"
  | "completed"
  | "failed";

export type MissionReportStatus = "continue" | "done" | "needs_input" | "blocked";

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
  runtime?: ExecutionRuntime;
  model?: string;
  reasoningEffort?: ReasoningEffort;
  missionId?: string;
  autoApprove?: boolean;
  taskKind?: "one-off" | "mission-cycle";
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

export interface Mission {
  id: string;
  title: string;
  goalPrompt: string;
  projectPath: string;
  todoFilePath: string;
  status: MissionStatus;
  runtime?: ExecutionRuntime;
  model?: string;
  reasoningEffort?: ReasoningEffort;
  autoApprove: true;
  currentSessionId?: string;
  currentTaskId?: string;
  lastTaskId?: string;
  pendingOperatorNote?: string;
  pauseRequestedAt?: string;
  latestSummary?: string;
  latestReportStatus?: MissionReportStatus;
  nextStepPrompt?: string;
  lastOperatorQuestion?: string;
  lastRunStartedAt?: string;
  lastRunFinishedAt?: string;
  lastProgressAt?: string;
  lastError?: string;
  runCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MissionMessage {
  id: string;
  missionId: string;
  timestamp: string;
  role: "operator" | "overseer" | "agent";
  kind: "note" | "status" | "report" | "error";
  text: string;
  taskId?: string;
}

export interface StateSnapshot {
  tasks: Task[];
  workers: Worker[];
  events: TaskEvent[];
  approvals: ApprovalRequest[];
  missions: Mission[];
  missionMessages: MissionMessage[];
}

export interface CreateTaskRequest {
  prompt: string;
  title?: string;
  continueSessionId?: string;
  continueSessionCwd?: string;
  projectName?: string;
  model?: string;
  reasoningEffort?: ReasoningEffort;
  autoApprove?: boolean;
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
  roots: string[];
  defaultTodoFilePath: string;
}

export interface AvailableModelOption {
  id: string;
  label: string;
  runtime: ExecutionRuntime;
  description: string;
  supportedReasoningEfforts?: ReasoningEffort[];
  defaultReasoningEffort?: ReasoningEffort;
}

export interface ListAvailableModelsResponse {
  models: AvailableModelOption[];
  defaultModelId: string;
}

export interface UpdateProjectRootsRequest {
  roots: string[];
  defaultTodoFilePath?: string;
}

export interface UpdateProjectRootsResponse {
  roots: string[];
  defaultTodoFilePath: string;
}

export interface ProjectRootsSettings {
  roots: string[];
  defaultTodoFilePath: string;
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

export type SubscriptionRateLimitWindowId = "fiveHour" | "weekly";

export interface SubscriptionRateLimitWindow {
  windowId: SubscriptionRateLimitWindowId;
  usedPercent: number;
  remainingPercent: number;
  windowMinutes: number | null;
  resetsAt: number | null;
}

export interface SubscriptionRateLimitSnapshot {
  fetchedAt: string;
  source: "codex-session-log";
  sessionId: string;
  eventTimestamp?: string;
  fiveHour: SubscriptionRateLimitWindow | null;
  weekly: SubscriptionRateLimitWindow | null;
}

export interface RateLimitGuardrailSettings {
  fiveHourStopPercent: number;
  weeklyStopPercent: number;
}

export interface SubscriptionRateLimitGuardrailStatus {
  blocked: boolean;
  blockedWindows: SubscriptionRateLimitWindowId[];
  reason?: string;
}

export interface SubscriptionRateLimitsResponse {
  settings: RateLimitGuardrailSettings;
  status: SubscriptionRateLimitGuardrailStatus;
  available: boolean;
  snapshot?: SubscriptionRateLimitSnapshot;
  message: string;
}

export interface UpdateRateLimitGuardrailsRequest {
  fiveHourStopPercent: number;
  weeklyStopPercent: number;
}

export interface CreateMissionRequest {
  prompt: string;
  projectPath?: string;
  projectName?: string;
  todoFilePath?: string;
  title?: string;
  model?: string;
  reasoningEffort?: ReasoningEffort;
}

export interface CreateMissionResponse {
  mission: Mission;
}

export interface ListMissionsResponse {
  missions: Mission[];
}

export interface GetMissionResponse {
  mission: Mission;
}

export interface MissionTodoFileResponse {
  missionId: string;
  todoFilePath: string;
  exists: boolean;
  content: string;
  updatedAt?: string;
}

export interface ListMissionMessagesResponse {
  messages: MissionMessage[];
}

export interface PostMissionMessageRequest {
  text: string;
}

export interface PostMissionMessageResponse {
  mission: Mission;
  message: MissionMessage;
}

export interface UpdateMissionModelRequest {
  model: string;
  reasoningEffort?: ReasoningEffort;
}

export interface UpdateMissionModelResponse {
  mission: Mission;
}

export interface UpdateMissionPromptRequest {
  prompt: string;
}

export interface UpdateMissionPromptResponse {
  mission: Mission;
}

export interface UpdateMissionNextTaskMessageRequest {
  text: string;
}

export interface UpdateMissionNextTaskMessageResponse {
  mission: Mission;
}

export interface PauseMissionResponse {
  mission: Mission;
}

export interface ResumeMissionResponse {
  mission: Mission;
}

export interface DeleteMissionResponse {
  missionId: string;
}

export interface SetupRequiredField {
  key: "basicAuthPassword";
  label: string;
  description: string;
}

export interface SetupStatusResponse {
  setupRequired: boolean;
  basicAuthEnabled: boolean;
  authConfigured: boolean;
  reason?: "missing-basic-auth-password";
  requiredFields: SetupRequiredField[];
  message: string;
}

export interface CompleteSetupRequest {
  basicAuthPassword?: string;
  password?: string;
}

export interface CompleteSetupResponse {
  status: SetupStatusResponse;
  message: string;
}

export type AuthPasswordSource = "disabled" | "env" | "setup-state" | "onboarding" | "missing";

export interface AuthStatusResponse {
  authenticated: boolean;
  setupRequired: boolean;
  message: string;
  passwordSource?: AuthPasswordSource;
  passwordSourceDetail?: string;
  envPasswordKey?: "OVERSEER_BASIC_AUTH_PASSWORD";
}

export interface AuthUnlockRequest {
  password: string;
}

export interface AuthUnlockResponse {
  authenticated: true;
  sessionToken: string;
  message: string;
}

export interface AuthChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

export interface AuthChangePasswordResponse {
  message: string;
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
      kind: "mission.updated";
      mission: Mission;
    }
  | {
      kind: "mission.message";
      message: MissionMessage;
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

export interface ComposerCommand {
  prompt: string;
  sessionId?: string;
  projectName?: string;
}

export function isSessionId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function normalizeProjectName(rawName: string): string | undefined {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return undefined;
  }

  const normalized = trimmed
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);

  if (!normalized || normalized === "." || normalized === "..") {
    return undefined;
  }

  return normalized;
}

export function parseComposerCommand(
  draft: string,
  fallbackProjectName = "",
): ComposerCommand {
  let remaining = draft.trim();
  let sessionId: string | undefined;
  let inlineProjectName: string | undefined;

  while (remaining.length > 0) {
    const sessionMatch = remaining.match(/^@session:(?<id>[0-9a-f-]{36})\s+/i);
    if (sessionMatch) {
      const candidate = sessionMatch.groups?.["id"]?.toLowerCase();
      if (candidate && isSessionId(candidate)) {
        sessionId = candidate;
        remaining = remaining.slice(sessionMatch[0].length).trimStart();
        continue;
      }
    }

    const projectMatch = remaining.match(/^@project:(?<name>[^\s]+)\s+/i);
    if (projectMatch) {
      inlineProjectName = projectMatch.groups?.["name"];
      remaining = remaining.slice(projectMatch[0].length).trimStart();
      continue;
    }

    break;
  }

  const command: ComposerCommand = {
    prompt: remaining.trim() || draft.trim(),
  };
  const projectName = normalizeProjectName(inlineProjectName || fallbackProjectName);

  if (sessionId) {
    command.sessionId = sessionId;
  }

  if (projectName) {
    command.projectName = projectName;
  }

  return command;
}
