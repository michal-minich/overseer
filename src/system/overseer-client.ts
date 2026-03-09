import type {
  ApprovalDecision,
  CancelTaskResponse,
  CodexSessionSummary,
  CreateTaskRequest,
  CreateTaskResponse,
  ImportCodexSessionResponse,
  ListCodexSessionsResponse,
  ListProjectsResponse,
  ResetStateRequest,
  ResetStateResponse,
  ResolveApprovalResponse,
  TaskEvent,
  TaskEventsResponse,
  RetryTaskResponse,
  ServerEventMessage,
  StateSnapshot,
  UpdateWorkerStatusResponse,
  WorkerStatus,
} from "../../shared/protocol";

export interface EventStreamHandlers {
  onOpen?: () => void;
  onError?: (message: string) => void;
  onMessage: (message: ServerEventMessage) => void;
}

export interface CreateTaskInput {
  prompt: string;
  title?: string | undefined;
  continueSessionId?: string | undefined;
  continueSessionCwd?: string | undefined;
  projectName?: string | undefined;
}

export class OverseerClient {
  private basePath: string;

  constructor(basePath = "/api") {
    this.basePath = normalizeBasePath(basePath);
  }

  getBasePath(): string {
    return this.basePath;
  }

  setBasePath(basePath: string): void {
    this.basePath = normalizeBasePath(basePath);
  }

  async fetchSnapshot(): Promise<StateSnapshot> {
    return this.request<StateSnapshot>("GET", "/state");
  }

  async createTask(input: CreateTaskInput): Promise<CreateTaskResponse> {
    return this.request<CreateTaskResponse>("POST", "/tasks", buildCreateTaskRequest(input));
  }

  async resolveApproval(approvalId: string, decision: ApprovalDecision): Promise<ResolveApprovalResponse> {
    return this.request<ResolveApprovalResponse>("POST", `/approvals/${encodeURIComponent(approvalId)}/resolve`, {
      decision,
    });
  }

  async cancelTask(taskId: string): Promise<CancelTaskResponse> {
    return this.request<CancelTaskResponse>("POST", `/tasks/${encodeURIComponent(taskId)}/cancel`);
  }

  async retryTask(taskId: string): Promise<RetryTaskResponse> {
    return this.request<RetryTaskResponse>("POST", `/tasks/${encodeURIComponent(taskId)}/retry`);
  }

  async fetchTaskEvents(taskId: string): Promise<TaskEvent[]> {
    const response = await this.request<TaskEventsResponse>("GET", `/tasks/${encodeURIComponent(taskId)}/events`);
    return response.events;
  }

  async updateWorkerStatus(workerId: string, status: WorkerStatus): Promise<UpdateWorkerStatusResponse> {
    return this.request<UpdateWorkerStatusResponse>("POST", `/workers/${encodeURIComponent(workerId)}/status`, {
      status,
    });
  }

  async listCodexSessions(limit = 30): Promise<CodexSessionSummary[]> {
    const response = await this.request<ListCodexSessionsResponse>(
      "GET",
      `/codex/sessions?limit=${encodeURIComponent(String(limit))}`,
    );
    return response.sessions;
  }

  async importCodexSession(sessionId: string): Promise<ImportCodexSessionResponse> {
    return this.request<ImportCodexSessionResponse>(
      "POST",
      `/codex/sessions/${encodeURIComponent(sessionId)}/import`,
    );
  }

  async listProjects(): Promise<string[]> {
    const response = await this.request<ListProjectsResponse>("GET", "/projects");
    return response.projects;
  }

  async resetState(importCodexSessions = true, codexSessionLimit = 30): Promise<ResetStateResponse> {
    const body: ResetStateRequest = {
      importCodexSessions,
      codexSessionLimit,
    };

    return this.request<ResetStateResponse>("POST", "/state/reset", body);
  }

  connectEvents(handlers: EventStreamHandlers): () => void {
    const eventSource = new EventSource(`${this.basePath}/events`);

    eventSource.onopen = () => {
      handlers.onOpen?.();
    };

    eventSource.onerror = () => {
      handlers.onError?.("Event stream connection failed.");
    };

    eventSource.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data) as ServerEventMessage;
        handlers.onMessage(parsed);
      } catch {
        handlers.onError?.("Event stream payload parse error.");
      }
    };

    return () => {
      eventSource.close();
    };
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const init: RequestInit = {
      method,
    };

    if (body !== undefined) {
      init.headers = {
        "Content-Type": "application/json",
      };
      init.body = JSON.stringify(body);
    }

    const response = await fetch(`${this.basePath}${path}`, init);
    const payload = await readJsonPayload(response);

    if (!response.ok) {
      const errorMessage =
        typeof payload["error"] === "string" ? payload["error"] : `Request failed with status ${response.status}.`;
      throw new Error(errorMessage);
    }

    return payload as T;
  }
}

function normalizeBasePath(basePath: string): string {
  const trimmed = basePath.trim();
  if (!trimmed) {
    return "/api";
  }

  const normalized = trimmed.replace(/\/+$/, "");
  return normalized || "/api";
}

async function readJsonPayload(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text.trim()) {
    return {};
  }

  try {
    return parseJsonObject(text);
  } catch {
    return {
      error: text.trim(),
    };
  }
}

function buildCreateTaskRequest(input: CreateTaskInput): CreateTaskRequest {
  const body: CreateTaskRequest = {
    prompt: input.prompt,
  };

  setTrimmedString(body, "title", input.title);
  setTrimmedString(body, "continueSessionId", input.continueSessionId);
  setTrimmedString(body, "continueSessionCwd", input.continueSessionCwd);
  setTrimmedString(body, "projectName", input.projectName);

  return body;
}

function setTrimmedString<T extends object, K extends keyof T>(
  record: T,
  key: K,
  value: string | undefined,
): void {
  const normalized = value?.trim();
  if (!normalized) {
    return;
  }

  (record as Record<keyof T, unknown>)[key] = normalized;
}

function parseJsonObject(text: string): Record<string, unknown> {
  const parsed = JSON.parse(text) as unknown;
  if (parsed && typeof parsed === "object") {
    return parsed as Record<string, unknown>;
  }

  return {};
}
