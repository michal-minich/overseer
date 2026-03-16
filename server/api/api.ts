import type { IncomingMessage, ServerResponse } from "node:http";
import { parse } from "node:url";
import type {
  ApprovalDecision,
  CreateMissionRequest,
  CreateTaskRequest,
  Mission,
  MissionReportStatus,
  PostMissionMessageRequest,
  ResolveApprovalRequest,
  ServerEventMessage,
  StateSnapshot,
  UpdateMissionModelRequest,
  UpdateMissionNextTaskMessageRequest,
  UpdateMissionPromptRequest,
  UpdateWorkerStatusRequest,
  Worker,
} from "../../shared/protocol.js";
import {
  isSessionId,
  normalizeProjectName,
} from "../../shared/protocol.js";
import type { OverseerCoordinator, ImportCodexSessionInput } from "../coordinator/OverseerCoordinator.js";
import type { CoordinatorResult } from "../coordinator/CoordinatorResult.js";
import type { BasicAuthConfig } from "../config.js";
import type { CodexSessionImporter } from "../integrations/CodexSessionImporter.js";
import type { ImportableCodexSession } from "../integrations/integrations.js";
import type { MissionCoordinator } from "../missions/MissionCoordinator.js";
import { normalizeProjectTodoFilePath } from "../project-directories.js";
import type { ProjectDirectoryService } from "../project-directories.js";
import type { SubscriptionRateLimitService } from "../rate-limits/SubscriptionRateLimitService.js";
import type { AuthSessionService } from "../auth/AuthSessionService.js";
import { isAuthorizedByBasicAuth, readJsonBody, readOptionalJsonBody, readSessionToken } from "../http/http.js";
import { writeCors, writeJson, writeUnauthorized } from "../http/response.js";
import type { MinimumSetupService } from "../setup/MinimumSetupService.js";
import { createApprovalApiHandlers } from "./api-handlers/approvals.js";
import { createAuthApiHandlers } from "./api-handlers/auth.js";
import { createMissionApiHandlers } from "./api-handlers/missions.js";
import { createSessionApiHandlers } from "./api-handlers/sessions.js";
import { createSetupApiHandlers } from "./api-handlers/setup.js";
import { createStateApiHandlers } from "./api-handlers/state.js";
import { createSubscriptionApiHandlers } from "./api-handlers/subscription.js";
import { createTaskApiHandlers } from "./api-handlers/tasks.js";
import { createWorkerApiHandlers } from "./api-handlers/workers.js";
import type { SseHub } from "./SseHub.js";

export interface ApiHandlerContext {
  basicAuth: BasicAuthConfig;
  setupStatePath: string;
  minimumSetup: MinimumSetupService;
  coordinator: OverseerCoordinator;
  missionCoordinator: MissionCoordinator;
  sseHub: SseHub;
  codexSessionImporter: CodexSessionImporter;
  subscriptionRateLimits: SubscriptionRateLimitService;
  projectDirectories: ProjectDirectoryService;
  hasAgentsApiRuntime: boolean;
  authSessions: AuthSessionService;
  snapshot(): StateSnapshot;
  persistSnapshot(): void;
}

export interface ApiRequestContext {
  request: IncomingMessage;
  response: ServerResponse;
  requestUrl: ReturnType<typeof parse>;
  pathname: string;
}

export type ApiRouteHandler<TContext> = (
  requestContext: TContext,
  params: readonly string[],
) => Promise<void> | void;

export interface ApiRoute<TContext> {
  method: string;
  match(pathname: string): readonly string[] | undefined;
  handle: ApiRouteHandler<TContext>;
}

export interface ApiRouteHandlers {
  health(requestContext: ApiRequestContext): void;
  getSetupStatus(requestContext: ApiRequestContext): void;
  completeBasicAuthSetup(requestContext: ApiRequestContext): Promise<void>;
  getAuthStatus(requestContext: ApiRequestContext): void;
  unlockAuth(requestContext: ApiRequestContext): Promise<void>;
  changeAuthPassword(requestContext: ApiRequestContext): Promise<void>;
  getSubscriptionRateLimits(requestContext: ApiRequestContext): Promise<void>;
  updateSubscriptionRateLimitGuardrails(requestContext: ApiRequestContext): Promise<void>;
  state(requestContext: ApiRequestContext): void;
  resetState(requestContext: ApiRequestContext): Promise<void>;
  listTasks(requestContext: ApiRequestContext): void;
  listWorkers(requestContext: ApiRequestContext): void;
  listMissions(requestContext: ApiRequestContext): void;
  listCodexSessions(requestContext: ApiRequestContext): Promise<void>;
  listProjects(requestContext: ApiRequestContext): Promise<void>;
  listAvailableModels(requestContext: ApiRequestContext): Promise<void>;
  updateProjectRoots(requestContext: ApiRequestContext): Promise<void>;
  updateWorkerStatus(requestContext: ApiRequestContext, workerId: string): Promise<void>;
  listApprovals(requestContext: ApiRequestContext): void;
  importCodexSession(requestContext: ApiRequestContext, sessionId: string): Promise<void>;
  taskEvents(requestContext: ApiRequestContext, taskId: string): void;
  events(requestContext: ApiRequestContext): void;
  getMission(requestContext: ApiRequestContext, missionId: string): Promise<void>;
  getMissionTodo(requestContext: ApiRequestContext, missionId: string): Promise<void>;
  deleteMission(requestContext: ApiRequestContext, missionId: string): void;
  listMissionMessages(requestContext: ApiRequestContext, missionId: string): void;
  createMission(requestContext: ApiRequestContext): Promise<void>;
  postMissionMessage(requestContext: ApiRequestContext, missionId: string): Promise<void>;
  pauseMission(requestContext: ApiRequestContext, missionId: string): void;
  resumeMission(requestContext: ApiRequestContext, missionId: string): void;
  updateMissionModel(requestContext: ApiRequestContext, missionId: string): Promise<void>;
  updateMissionPrompt(requestContext: ApiRequestContext, missionId: string): Promise<void>;
  updateMissionNextTaskMessage(requestContext: ApiRequestContext, missionId: string): Promise<void>;
  resolveApproval(requestContext: ApiRequestContext, approvalId: string): Promise<void>;
  cancelTask(requestContext: ApiRequestContext, taskId: string): void;
  retryTask(requestContext: ApiRequestContext, taskId: string): Promise<void>;
  createTask(requestContext: ApiRequestContext): Promise<void>;
}

export interface MissionRequestFailure {
  ok: false;
  statusCode: number;
  message: string;
}

export interface MissionRequestSuccess<T> {
  ok: true;
  value: T;
}

export type MissionRequestResult<T> = MissionRequestSuccess<T> | MissionRequestFailure;

export interface NormalizedMissionCreateRequest {
  prompt: string;
  projectPath?: string;
  projectName?: string;
  todoFilePath?: string;
  title?: string;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh";
}

export interface ProjectDirectoryDependencies {
  findExistingProjectDirectory(projectName: string): Promise<string | undefined>;
  ensureMonthlyProjectDirectory(projectName: string): Promise<string>;
}

export interface TaskSessionLookup {
  externalSessionId?: string;
  externalSessionCwd?: string;
}

export interface TaskCreateCwdPolicyDependencies extends ProjectDirectoryDependencies {
  listTasks(): readonly TaskSessionLookup[];
  resolveSessionCwd(sessionId: string): Promise<string | undefined>;
}

export interface NormalizedTaskCreateRequest {
  prompt: string;
  title?: string;
  continueSessionId?: string;
  continueSessionCwd?: string;
  projectName?: string;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh";
  autoApprove?: true;
}

export type TaskCreateValidationResult =
  | {
      ok: true;
      value: NormalizedTaskCreateRequest;
    }
  | {
      ok: false;
      statusCode: number;
      message: string;
    };

export interface SseClient {
  id: number;
  response: ServerResponse;
  heartbeat: NodeJS.Timeout;
}

export function createApiRouteHandlers(context: ApiHandlerContext): ApiRouteHandlers {
  return {
    ...createStateApiHandlers(context),
    ...createSetupApiHandlers(context),
    ...createAuthApiHandlers(context),
    ...createTaskApiHandlers(context),
    ...createMissionApiHandlers(context),
    ...createSubscriptionApiHandlers(context),
    ...createWorkerApiHandlers(context),
    ...createSessionApiHandlers(context),
    ...createApprovalApiHandlers(context),
  };
}

export function exactRoute<TContext>(
  method: string,
  path: string,
  handle: ApiRouteHandler<TContext>,
): ApiRoute<TContext> {
  return {
    method,
    match(pathname) {
      return pathname === path ? [] : undefined;
    },
    handle,
  };
}

export function patternRoute<TContext>(
  method: string,
  pattern: RegExp,
  handle: ApiRouteHandler<TContext>,
): ApiRoute<TContext> {
  return {
    method,
    match(pathname) {
      const match = pathname.match(pattern);
      if (!match) {
        return undefined;
      }

      return match.slice(1).map((value) => decodeURIComponent(value ?? ""));
    },
    handle,
  };
}

export function matchRoute<TContext>(
  routes: readonly ApiRoute<TContext>[],
  method: string,
  pathname: string,
): { route: ApiRoute<TContext>; params: readonly string[] } | undefined {
  for (const route of routes) {
    if (route.method !== method) {
      continue;
    }

    const params = route.match(pathname);
    if (params) {
      return { route, params };
    }
  }

  return undefined;
}

export function createApiRoutes(context: ApiHandlerContext): readonly ApiRoute<ApiRequestContext>[] {
  const handlers = createApiRouteHandlers(context);

  return [
    exactRoute("GET", "/api/health", handlers.health),
    exactRoute("GET", "/api/setup/status", handlers.getSetupStatus),
    exactRoute("POST", "/api/setup/basic-auth-password", handlers.completeBasicAuthSetup),
    exactRoute("GET", "/api/auth/status", handlers.getAuthStatus),
    exactRoute("POST", "/api/auth/unlock", handlers.unlockAuth),
    exactRoute("POST", "/api/auth/change-password", handlers.changeAuthPassword),
    exactRoute("GET", "/api/subscription/rate-limits", handlers.getSubscriptionRateLimits),
    exactRoute("POST", "/api/subscription/rate-limits/guardrails", handlers.updateSubscriptionRateLimitGuardrails),
    exactRoute("GET", "/api/state", handlers.state),
    exactRoute("POST", "/api/state/reset", handlers.resetState),
    exactRoute("GET", "/api/tasks", handlers.listTasks),
    exactRoute("POST", "/api/tasks", handlers.createTask),
    exactRoute("GET", "/api/missions", handlers.listMissions),
    exactRoute("POST", "/api/missions", handlers.createMission),
    patternRoute("GET", /^\/api\/missions\/([^/]+)$/, (requestContext, [missionId = ""]) =>
      handlers.getMission(requestContext, missionId)),
    patternRoute("GET", /^\/api\/missions\/([^/]+)\/todo$/, (requestContext, [missionId = ""]) =>
      handlers.getMissionTodo(requestContext, missionId)),
    patternRoute("DELETE", /^\/api\/missions\/([^/]+)$/, (requestContext, [missionId = ""]) =>
      handlers.deleteMission(requestContext, missionId)),
    patternRoute("GET", /^\/api\/missions\/([^/]+)\/messages$/, (requestContext, [missionId = ""]) =>
      handlers.listMissionMessages(requestContext, missionId)),
    patternRoute("POST", /^\/api\/missions\/([^/]+)\/message$/, (requestContext, [missionId = ""]) =>
      handlers.postMissionMessage(requestContext, missionId)),
    patternRoute("POST", /^\/api\/missions\/([^/]+)\/pause$/, (requestContext, [missionId = ""]) =>
      handlers.pauseMission(requestContext, missionId)),
    patternRoute("POST", /^\/api\/missions\/([^/]+)\/resume$/, (requestContext, [missionId = ""]) =>
      handlers.resumeMission(requestContext, missionId)),
    patternRoute("POST", /^\/api\/missions\/([^/]+)\/model$/, (requestContext, [missionId = ""]) =>
      handlers.updateMissionModel(requestContext, missionId)),
    patternRoute("POST", /^\/api\/missions\/([^/]+)\/prompt$/, (requestContext, [missionId = ""]) =>
      handlers.updateMissionPrompt(requestContext, missionId)),
    patternRoute("POST", /^\/api\/missions\/([^/]+)\/next-task-message$/, (requestContext, [missionId = ""]) =>
      handlers.updateMissionNextTaskMessage(requestContext, missionId)),
    patternRoute("GET", /^\/api\/tasks\/([^/]+)\/events$/, (requestContext, [taskId = ""]) =>
      handlers.taskEvents(requestContext, taskId)),
    patternRoute("POST", /^\/api\/tasks\/([^/]+)\/cancel$/, (requestContext, [taskId = ""]) =>
      handlers.cancelTask(requestContext, taskId)),
    patternRoute("POST", /^\/api\/tasks\/([^/]+)\/retry$/, (requestContext, [taskId = ""]) =>
      handlers.retryTask(requestContext, taskId)),
    exactRoute("GET", "/api/workers", handlers.listWorkers),
    patternRoute("POST", /^\/api\/workers\/([^/]+)\/status$/, (requestContext, [workerId = ""]) =>
      handlers.updateWorkerStatus(requestContext, workerId)),
    exactRoute("GET", "/api/approvals", handlers.listApprovals),
    patternRoute("POST", /^\/api\/approvals\/([^/]+)\/resolve$/, (requestContext, [approvalId = ""]) =>
      handlers.resolveApproval(requestContext, approvalId)),
    exactRoute("GET", "/api/codex/sessions", handlers.listCodexSessions),
    patternRoute("POST", /^\/api\/codex\/sessions\/([^/]+)\/import$/, (requestContext, [sessionId = ""]) =>
      handlers.importCodexSession(requestContext, sessionId)),
    exactRoute("GET", "/api/projects", handlers.listProjects),
    exactRoute("GET", "/api/models", handlers.listAvailableModels),
    exactRoute("POST", "/api/projects/roots", handlers.updateProjectRoots),
    exactRoute("GET", "/api/events", handlers.events),
  ];
}

export function createApiHandler(context: ApiHandlerContext) {
  const routes = createApiRoutes(context);

  return async function handleApiRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const method = request.method ?? "GET";
    const requestUrl = parse(request.url ?? "/", false);
    const pathname = requestUrl.pathname ?? "/";

    if (method === "OPTIONS") {
      writeCors(response);
      response.writeHead(204);
      response.end();
      return;
    }

    const isApiRoute = pathname.startsWith("/api");
    const isSetupRoute = pathname === "/api/setup/status" || pathname === "/api/setup/basic-auth-password";
    const isPublicAuthRoute = pathname === "/api/auth/status" || pathname === "/api/auth/unlock";
    const isHealthRoute = pathname === "/api/health";

    if (isApiRoute && context.minimumSetup.isSetupRequired() && !isSetupRoute && !isPublicAuthRoute && !isHealthRoute) {
      writeError(response, 503, "Minimum setup required. Open the app and complete onboarding first.");
      return;
    }

    if (isApiRoute && context.basicAuth.enabled && !isSetupRoute && !isPublicAuthRoute && !isHealthRoute) {
      const sessionToken = readSessionToken(request, request.url);
      const authorizedBySession = context.authSessions.isValid(sessionToken);
      const authorizedByBasicAuth = isAuthorizedByBasicAuth(request, context.basicAuth.password);

      if (!authorizedBySession && !authorizedByBasicAuth) {
        writeUnauthorized(response, "Authentication required.");
        return;
      }
    }

    const matchedRoute = matchRoute(routes, method, pathname);
    if (matchedRoute) {
      await matchedRoute.route.handle(
        {
          request,
          response,
          requestUrl,
          pathname,
        },
        matchedRoute.params,
      );
      return;
    }

    writeError(response, 404, "Not found.");
  };
}

export async function readBodyOrError<T>(
  request: IncomingMessage,
  response: ServerResponse,
  options: {
    optional?: boolean;
    tooLargeStatus?: number;
  } = {},
): Promise<T | undefined> {
  try {
    if (options.optional) {
      return await readOptionalJsonBody<T>(request);
    }

    return await readJsonBody<T>(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid JSON body.";
    const statusCode = message.includes("too large") ? options.tooLargeStatus ?? 400 : 400;
    writeError(response, statusCode, message);
    return undefined;
  }
}

export function writeError(response: ServerResponse, statusCode: number, message: string): void {
  writeJson(response, statusCode, {
    error: message,
  });
}

export function writeCoordinatorResult<T>(
  response: ServerResponse,
  statusCode: number,
  result: CoordinatorResult<T>,
  toBody: (value: T) => Record<string, unknown>,
): void {
  if (!result.ok) {
    writeError(response, result.statusCode, result.message);
    return;
  }

  writeJson(response, statusCode, toBody(result.value));
}

export function readLimitedQueryParam(
  rawQuery: string | Record<string, unknown> | undefined,
  paramName: string,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!rawQuery || typeof rawQuery !== "string") {
    return fallback;
  }

  const rawValue = new URLSearchParams(rawQuery).get(paramName);
  if (!rawValue) {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return clampNumber(parsed, min, max);
}

export function clampNumber(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }

  if (value > max) {
    return max;
  }

  return value;
}

export function normalizeApprovalId(value: string): string | undefined {
  const normalized = value.trim();
  return normalized || undefined;
}

export function selectApprovalDecision(
  requestBody: ResolveApprovalRequest,
): ApprovalDecision | undefined {
  return isApprovalDecision(requestBody.decision)
    ? requestBody.decision
    : undefined;
}

export function isApprovalDecision(
  value: unknown,
): value is ApprovalDecision {
  return value === "approved" || value === "denied";
}

export function toImportCodexSessionInput(
  imported: ImportableCodexSession,
): ImportCodexSessionInput {
  const input: ImportCodexSessionInput = {
    sessionId: imported.id,
    title: imported.title,
    prompt: imported.prompt,
    output: imported.output,
    summary: imported.summary,
    createdAt: imported.createdAt,
    updatedAt: imported.updatedAt,
  };

  if (imported.cwd) {
    input.cwd = imported.cwd;
  }

  return input;
}

export async function importRecentCodexSessionsIntoCoordinator(
  importer: CodexSessionImporter,
  coordinator: OverseerCoordinator,
  limit: number,
): Promise<number> {
  let importedCount = 0;
  const sessions = await importer.listSessions(limit);

  for (const session of sessions) {
    const imported = await importer.importSession(session.id);
    if (!imported) {
      continue;
    }

    const result = coordinator.importCodexSession(
      toImportCodexSessionInput(imported),
    );
    if (result.ok) {
      importedCount += 1;
    }
  }

  return importedCount;
}

export function parseCreateMissionRequest(
  input: CreateMissionRequest | undefined,
): MissionRequestResult<NormalizedMissionCreateRequest> {
  if (!input || typeof input !== "object") {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission create request body is required.",
    };
  }

  const prompt = normalizeTrimmedString(input.prompt);
  const projectPath = normalizeTrimmedString(input.projectPath);
  const projectName = normalizeProjectName(input.projectName ?? "");
  const todoFilePath = normalizeProjectTodoFilePath(input.todoFilePath);
  const title = normalizeTrimmedString(input.title);
  const model = normalizeTrimmedString(input.model);
  const reasoningEffort = normalizeReasoningEffort(input.reasoningEffort);

  if (!prompt) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission prompt is required.",
    };
  }

  if (input.projectName && !projectName) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission projectName contains unsupported characters.",
    };
  }

  if (projectPath && projectName) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission projectPath cannot be combined with projectName.",
    };
  }

  if (!projectPath && !projectName) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission projectPath or projectName is required.",
    };
  }

  if (input.todoFilePath !== undefined && !todoFilePath) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission todoFilePath must be a relative file path inside the project.",
    };
  }

  return {
    ok: true,
    value: {
      prompt,
      ...(projectPath ? { projectPath } : {}),
      ...(projectName ? { projectName } : {}),
      ...(todoFilePath ? { todoFilePath } : {}),
      ...(title ? { title } : {}),
      ...(model ? { model } : {}),
      ...(reasoningEffort ? { reasoningEffort } : {}),
    },
  };
}

export function parseMissionMessageRequest(
  input: PostMissionMessageRequest | undefined,
): MissionRequestResult<PostMissionMessageRequest> {
  if (!input || typeof input !== "object") {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission message request body is required.",
    };
  }

  const text = normalizeTrimmedString(input.text);
  if (!text) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission message text is required.",
    };
  }

  return {
    ok: true,
    value: {
      text,
    },
  };
}

export function parseMissionModelRequest(
  input: UpdateMissionModelRequest | undefined,
): MissionRequestResult<UpdateMissionModelRequest> {
  if (!input || typeof input !== "object") {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission model request body is required.",
    };
  }

  const model = normalizeTrimmedString(input.model);
  const reasoningEffort = normalizeReasoningEffort(input.reasoningEffort);
  if (!model) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission model is required.",
    };
  }

  return {
    ok: true,
    value: {
      model,
      ...(reasoningEffort ? { reasoningEffort } : {}),
    },
  };
}

export function parseMissionPromptRequest(
  input: UpdateMissionPromptRequest | undefined,
): MissionRequestResult<UpdateMissionPromptRequest> {
  if (!input || typeof input !== "object") {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission prompt request body is required.",
    };
  }

  const prompt = normalizeRawString(input.prompt);
  if (!prompt.trim()) {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission prompt is required.",
    };
  }

  return {
    ok: true,
    value: {
      prompt,
    },
  };
}

export function parseMissionNextTaskMessageRequest(
  input: UpdateMissionNextTaskMessageRequest | undefined,
): MissionRequestResult<UpdateMissionNextTaskMessageRequest> {
  if (!input || typeof input !== "object") {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission next-task message request body is required.",
    };
  }

  if (typeof input.text !== "string") {
    return {
      ok: false,
      statusCode: 400,
      message: "Mission next-task message text must be a string.",
    };
  }

  return {
    ok: true,
    value: {
      text: normalizeRawString(input.text),
    },
  };
}

export function normalizeMissionId(input: string): string | undefined {
  const missionId = normalizeTrimmedString(input);
  if (!missionId || !/^mission-\d+$/i.test(missionId)) {
    return undefined;
  }

  return missionId.toLowerCase();
}

export function buildSseHeaders(): Record<string, string> {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*",
  };
}

export function serializeSseEvent(message: ServerEventMessage): string {
  return `event: message\ndata: ${JSON.stringify(message)}\n\n`;
}

export function serializeSseComment(value: string): string {
  return `: ${value}\n\n`;
}

export function hasRunningTasks(snapshot: StateSnapshot): boolean {
  return snapshot.tasks.some((task) => task.status === "running");
}

export function buildResetWorkerStatusOverrides(
  hasAgentsApiRuntime: boolean,
): Partial<Record<string, Worker["status"]>> {
  return {
    "automation-1": "offline",
    "general-api-1": hasAgentsApiRuntime ? "idle" : "offline",
  };
}

export async function resolveTaskCreateWorkingDirectory(options: {
  continueSessionId?: string;
  continueSessionCwd?: string;
  projectName?: string;
  dependencies: TaskCreateCwdPolicyDependencies;
}): Promise<string | undefined> {
  let resolvedSessionCwd = options.continueSessionCwd;

  if (options.continueSessionId && !resolvedSessionCwd) {
    resolvedSessionCwd = await options.dependencies.resolveSessionCwd(options.continueSessionId);
  }

  if (options.continueSessionId && !resolvedSessionCwd) {
    resolvedSessionCwd = findTaskByExternalSessionId(
      options.dependencies.listTasks(),
      options.continueSessionId,
    )?.externalSessionCwd;
  }

  if (options.projectName && !resolvedSessionCwd) {
    resolvedSessionCwd = await resolveProjectDirectoryForName(options.projectName, options.dependencies);
  }

  return resolvedSessionCwd;
}

export async function resolveProjectDirectoryForName(
  projectName: string,
  dependencies: ProjectDirectoryDependencies,
): Promise<string> {
  const existingDirectory = await dependencies.findExistingProjectDirectory(projectName);
  if (existingDirectory) {
    return existingDirectory;
  }

  return dependencies.ensureMonthlyProjectDirectory(projectName);
}

export function validateTaskCreateRequest(requestBody: CreateTaskRequest): TaskCreateValidationResult {
  const prompt = requestBody.prompt?.trim();
  if (!prompt) {
    return failTaskCreateValidation(400, "Prompt is required.");
  }

  const continueSessionId = normalizeSessionId(requestBody.continueSessionId);
  if (requestBody.continueSessionId && !continueSessionId) {
    return failTaskCreateValidation(400, "continueSessionId must be a valid session id.");
  }

  const projectName = normalizeProjectName(requestBody.projectName ?? "");
  if (requestBody.projectName && !projectName) {
    return failTaskCreateValidation(400, "projectName contains unsupported characters.");
  }

  if (projectName && continueSessionId) {
    return failTaskCreateValidation(400, "projectName cannot be combined with continueSessionId.");
  }

  if (!continueSessionId && !projectName) {
    return failTaskCreateValidation(400, "projectName is required when continueSessionId is not provided.");
  }

  const normalized: NormalizedTaskCreateRequest = {
    prompt,
  };

  const title = requestBody.title?.trim();
  if (title) {
    normalized.title = title;
  }

  if (continueSessionId) {
    normalized.continueSessionId = continueSessionId;
  }

  const continueSessionCwd = requestBody.continueSessionCwd?.trim();
  if (continueSessionCwd) {
    normalized.continueSessionCwd = continueSessionCwd;
  }

  if (projectName) {
    normalized.projectName = projectName;
  }

  const model = requestBody.model?.trim();
  if (model) {
    normalized.model = model;
  }

  const reasoningEffort = normalizeReasoningEffort(requestBody.reasoningEffort);
  if (reasoningEffort) {
    normalized.reasoningEffort = reasoningEffort;
  }

  if (requestBody.autoApprove === true) {
    normalized.autoApprove = true;
  }

  return {
    ok: true,
    value: normalized,
  };
}

export function normalizeWorkerId(value: string): string | undefined {
  const normalized = value.trim();
  return normalized || undefined;
}

export function selectManualWorkerStatus(
  requestBody: UpdateWorkerStatusRequest,
): Extract<Worker["status"], "idle" | "offline"> | undefined {
  return requestBody.status === "idle" || requestBody.status === "offline"
    ? requestBody.status
    : undefined;
}

export function getWorkerStatusConflictMessage(
  worker: Worker,
  status: Extract<Worker["status"], "idle" | "offline">,
  hasAgentsApiRuntime: boolean,
): string | undefined {
  if (status !== "idle") {
    return undefined;
  }

  if (worker.runtime === "agents-api" && !hasAgentsApiRuntime) {
    return "agents-api runtime is unavailable without OPENAI_API_KEY.";
  }

  if (worker.runtime === "local-runtime") {
    return "local-runtime worker is not implemented yet.";
  }

  return undefined;
}

function normalizeTrimmedString(value: string | undefined): string | undefined {
  const normalized = value?.trim();
  return normalized && normalized.length > 0 ? normalized : undefined;
}

function normalizeRawString(value: string | undefined): string {
  return typeof value === "string" ? value : "";
}

function normalizeReasoningEffort(
  value: string | undefined,
): "low" | "medium" | "high" | "xhigh" | undefined {
  return value === "low" || value === "medium" || value === "high" || value === "xhigh" ? value : undefined;
}

function findTaskByExternalSessionId(
  tasks: readonly TaskSessionLookup[],
  sessionId: string,
): TaskSessionLookup | undefined {
  return tasks.find((task) => task.externalSessionId === sessionId);
}

function normalizeSessionId(value: string | undefined): string | undefined {
  const normalized = value?.trim().toLowerCase();
  return normalized && isSessionId(normalized) ? normalized : undefined;
}

function failTaskCreateValidation(statusCode: number, message: string): TaskCreateValidationResult {
  return {
    ok: false,
    statusCode,
    message,
  };
}
