import type {
  ApprovalDecision,
  AuthChangePasswordResponse,
  AuthStatusResponse,
  AuthUnlockResponse,
  CancelTaskResponse,
  CodexSessionSummary,
  CompleteSetupResponse,
  CreateMissionResponse,
  DeleteMissionResponse,
  CreateTaskResponse,
  GetMissionResponse,
  ListAvailableModelsResponse,
  ImportCodexSessionResponse,
  ListCodexSessionsResponse,
  ListMissionMessagesResponse,
  ListMissionsResponse,
  ListProjectsResponse,
  Mission,
  MissionMessage,
  MissionTodoFileResponse,
  PauseMissionResponse,
  PostMissionMessageResponse,
  ResetStateRequest,
  ResetStateResponse,
  SubscriptionRateLimitsResponse,
  ResumeMissionResponse,
  ResolveApprovalResponse,
  RetryTaskResponse,
  SetupStatusResponse,
  StateSnapshot,
  TaskEvent,
  TaskEventsResponse,
  UpdateRateLimitGuardrailsRequest,
  UpdateProjectRootsResponse,
  UpdateWorkerStatusResponse,
  UpdateMissionModelResponse,
  UpdateMissionNextTaskMessageResponse,
  UpdateMissionPromptResponse,
  WorkerStatus,
} from "../../shared/protocol";
import {
  buildCreateTaskRequest,
  normalizeBasePath,
  type CreateTaskInput,
} from "./overseer-client-model";
import { connectOverseerEventStream, type OverseerEventStreamHandlers } from "./overseer-event-stream";
import { requestOverseerJson } from "./overseer-request";

export class OverseerClient {
  private basePath: string;
  private authToken: string | undefined;

  constructor(basePath = "/api") {
    this.basePath = normalizeBasePath(basePath);
  }

  getBasePath(): string {
    return this.basePath;
  }

  setBasePath(basePath: string): void {
    this.basePath = normalizeBasePath(basePath);
  }

  setAuthToken(token: string | undefined): void {
    this.authToken = token;
  }

  async fetchAuthStatus(): Promise<AuthStatusResponse> {
    return this.get<AuthStatusResponse>("/auth/status");
  }

  async unlock(password: string): Promise<AuthUnlockResponse> {
    return this.post<AuthUnlockResponse>("/auth/unlock", { password });
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<AuthChangePasswordResponse> {
    return this.post<AuthChangePasswordResponse>("/auth/change-password", {
      currentPassword,
      newPassword,
    });
  }

  async fetchSetupStatus(): Promise<SetupStatusResponse> {
    return this.get<SetupStatusResponse>("/setup/status");
  }

  async completeBasicAuthSetup(basicAuthPassword: string): Promise<CompleteSetupResponse> {
    return this.post<CompleteSetupResponse>("/setup/basic-auth-password", {
      basicAuthPassword,
    });
  }

  async fetchSnapshot(): Promise<StateSnapshot> {
    return this.get<StateSnapshot>("/state");
  }

  async fetchSubscriptionRateLimits(): Promise<SubscriptionRateLimitsResponse> {
    return this.get<SubscriptionRateLimitsResponse>(
      `/subscription/rate-limits?refresh=${encodeURIComponent(String(Date.now()))}`,
    );
  }

  async updateSubscriptionRateLimitGuardrails(
    settings: UpdateRateLimitGuardrailsRequest,
  ): Promise<SubscriptionRateLimitsResponse> {
    return this.post<SubscriptionRateLimitsResponse>("/subscription/rate-limits/guardrails", settings);
  }

  async createTask(input: CreateTaskInput): Promise<CreateTaskResponse> {
    return this.post<CreateTaskResponse>("/tasks", buildCreateTaskRequest(input));
  }

  async resolveApproval(approvalId: string, decision: ApprovalDecision): Promise<ResolveApprovalResponse> {
    return this.post<ResolveApprovalResponse>(`/approvals/${encodeURIComponent(approvalId)}/resolve`, {
      decision,
    });
  }

  async cancelTask(taskId: string): Promise<CancelTaskResponse> {
    return this.post<CancelTaskResponse>(`/tasks/${encodeURIComponent(taskId)}/cancel`);
  }

  async retryTask(taskId: string): Promise<RetryTaskResponse> {
    return this.post<RetryTaskResponse>(`/tasks/${encodeURIComponent(taskId)}/retry`);
  }

  async fetchTaskEvents(taskId: string): Promise<TaskEvent[]> {
    const response = await this.get<TaskEventsResponse>(`/tasks/${encodeURIComponent(taskId)}/events`);
    return response.events;
  }

  async updateWorkerStatus(workerId: string, status: WorkerStatus): Promise<UpdateWorkerStatusResponse> {
    return this.post<UpdateWorkerStatusResponse>(`/workers/${encodeURIComponent(workerId)}/status`, {
      status,
    });
  }

  async listCodexSessions(limit = 30): Promise<CodexSessionSummary[]> {
    const response = await this.get<ListCodexSessionsResponse>(
      `/codex/sessions?limit=${encodeURIComponent(String(limit))}`,
    );
    return response.sessions;
  }

  async importCodexSession(sessionId: string): Promise<ImportCodexSessionResponse> {
    return this.post<ImportCodexSessionResponse>(
      `/codex/sessions/${encodeURIComponent(sessionId)}/import`,
    );
  }

  async listProjects(): Promise<ListProjectsResponse> {
    return this.get<ListProjectsResponse>("/projects");
  }

  async listAvailableModels(): Promise<ListAvailableModelsResponse> {
    return this.get<ListAvailableModelsResponse>("/models");
  }

  async updateProjectRoots(roots: string[], defaultTodoFilePath?: string): Promise<UpdateProjectRootsResponse> {
    return this.post<UpdateProjectRootsResponse>("/projects/roots", {
      roots,
      ...(defaultTodoFilePath ? { defaultTodoFilePath } : {}),
    });
  }

  async listMissions(): Promise<Mission[]> {
    const response = await this.get<ListMissionsResponse>("/missions");
    return response.missions;
  }

  async createMission(input: {
    prompt: string;
    projectPath?: string;
    projectName?: string;
    todoFilePath?: string;
    title?: string;
    model?: string;
    reasoningEffort?: "low" | "medium" | "high" | "xhigh";
  }): Promise<CreateMissionResponse> {
    return this.post<CreateMissionResponse>("/missions", input);
  }

  async getMission(missionId: string): Promise<GetMissionResponse> {
    return this.get<GetMissionResponse>(`/missions/${encodeURIComponent(missionId)}`);
  }

  async fetchMissionTodo(missionId: string): Promise<MissionTodoFileResponse> {
    return this.get<MissionTodoFileResponse>(`/missions/${encodeURIComponent(missionId)}/todo`);
  }

  async deleteMission(missionId: string): Promise<DeleteMissionResponse> {
    return this.delete<DeleteMissionResponse>(`/missions/${encodeURIComponent(missionId)}`);
  }

  async listMissionMessages(missionId: string): Promise<MissionMessage[]> {
    const response = await this.get<ListMissionMessagesResponse>(
      `/missions/${encodeURIComponent(missionId)}/messages`,
    );
    return response.messages;
  }

  async postMissionMessage(missionId: string, text: string): Promise<PostMissionMessageResponse> {
    return this.post<PostMissionMessageResponse>(`/missions/${encodeURIComponent(missionId)}/message`, {
      text,
    });
  }

  async pauseMission(missionId: string): Promise<PauseMissionResponse> {
    return this.post<PauseMissionResponse>(`/missions/${encodeURIComponent(missionId)}/pause`);
  }

  async resumeMission(missionId: string): Promise<ResumeMissionResponse> {
    return this.post<ResumeMissionResponse>(`/missions/${encodeURIComponent(missionId)}/resume`);
  }

  async updateMissionModel(
    missionId: string,
    model: string,
    reasoningEffort?: "low" | "medium" | "high" | "xhigh",
  ): Promise<UpdateMissionModelResponse> {
    return this.post<UpdateMissionModelResponse>(`/missions/${encodeURIComponent(missionId)}/model`, {
      model,
      ...(reasoningEffort ? { reasoningEffort } : {}),
    });
  }

  async updateMissionPrompt(missionId: string, prompt: string): Promise<UpdateMissionPromptResponse> {
    return this.post<UpdateMissionPromptResponse>(`/missions/${encodeURIComponent(missionId)}/prompt`, {
      prompt,
    });
  }

  async updateMissionNextTaskMessage(
    missionId: string,
    text: string,
  ): Promise<UpdateMissionNextTaskMessageResponse> {
    return this.post<UpdateMissionNextTaskMessageResponse>(
      `/missions/${encodeURIComponent(missionId)}/next-task-message`,
      {
        text,
      },
    );
  }

  async resetState(importCodexSessions = true, codexSessionLimit = 30): Promise<ResetStateResponse> {
    const body: ResetStateRequest = {
      importCodexSessions,
      codexSessionLimit,
    };

    return this.post<ResetStateResponse>("/state/reset", body);
  }

  connectEvents(handlers: OverseerEventStreamHandlers): () => void {
    return connectOverseerEventStream(this.basePath, handlers, undefined, this.authToken);
  }

  private get<T>(path: string): Promise<T> {
    return this.request<T>("GET", path);
  }

  private post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>("POST", path, body);
  }

  private delete<T>(path: string): Promise<T> {
    return this.request<T>("DELETE", path);
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return await requestOverseerJson<T>({
        basePath: this.basePath,
        method,
        path,
        body,
        ...(this.authToken ? { authToken: this.authToken } : {}),
      });
    } catch (error) {
      throw normalizeOverseerRequestError(error);
    }
  }
}

function normalizeOverseerRequestError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }

  if (typeof error === "string" && error.trim().length > 0) {
    return new Error(error);
  }

  return new Error("Request failed.");
}
