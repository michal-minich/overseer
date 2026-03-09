import type { IncomingMessage, ServerResponse } from "node:http";
import { parse } from "node:url";
import type {
  CreateTaskRequest,
  ListCodexSessionsResponse,
  ListProjectsResponse,
  ResetStateRequest,
  ResetStateResponse,
  ResolveApprovalRequest,
  UpdateWorkerStatusRequest,
} from "../../shared/protocol.js";
import { isSessionId, normalizeProjectName } from "../../shared/task-routing.js";
import type {
  CoordinatorResult,
  CreateTaskInput as CoordinatorCreateTaskInput,
  ImportCodexSessionInput,
  OverseerCoordinator,
} from "../coordinator/OverseerCoordinator.js";
import { isAuthorizedByBasicAuth } from "../http/basic-auth.js";
import { readJsonBody, readOptionalJsonBody } from "../http/request-body.js";
import { writeBasicAuthChallenge, writeCors, writeJson } from "../http/response.js";
import type { CodexSessionImporter, ImportableCodexSession } from "../integrations/CodexSessionImporter.js";
import { ensureMonthlyProjectDirectory, findExistingProjectDirectory, listKnownProjects } from "../project-directories.js";
import type { BasicAuthConfig } from "../config.js";
import type { SseHub } from "./SseHub.js";

interface ApiHandlerContext {
  basicAuth: BasicAuthConfig;
  coordinator: OverseerCoordinator;
  sseHub: SseHub;
  codexSessionImporter: CodexSessionImporter;
  hasAgentsApiRuntime: boolean;
  persistSnapshot(): void;
}

interface ApiRequestContext {
  request: IncomingMessage;
  response: ServerResponse;
  requestUrl: ReturnType<typeof parse>;
  pathname: string;
}

type ApiRouteHandler = (
  requestContext: ApiRequestContext,
  params: readonly string[],
) => Promise<void> | void;

interface ApiRoute {
  method: string;
  match(pathname: string): readonly string[] | undefined;
  handle: ApiRouteHandler;
}

export function createApiHandler(context: ApiHandlerContext) {
  const routes = createRoutes(context);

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

    if (pathname.startsWith("/api") && context.basicAuth.enabled) {
      if (!isAuthorizedByBasicAuth(request, context.basicAuth.password)) {
        writeBasicAuthChallenge(response, context.basicAuth.realm);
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

function createRoutes(context: ApiHandlerContext): readonly ApiRoute[] {
  return [
    exactRoute("GET", "/api/health", ({ response }) => {
      writeJson(response, 200, {
        ok: true,
        clients: context.sseHub.size(),
        now: new Date().toISOString(),
      });
    }),
    exactRoute("GET", "/api/state", ({ response }) => {
      writeJson(response, 200, context.coordinator.snapshot());
    }),
    exactRoute("POST", "/api/state/reset", ({ request, response }) =>
      handleStateReset(context, request, response)),
    exactRoute("GET", "/api/tasks", ({ response }) => {
      writeJson(response, 200, {
        tasks: context.coordinator.snapshot().tasks,
      });
    }),
    exactRoute("GET", "/api/workers", ({ response }) => {
      writeJson(response, 200, {
        workers: context.coordinator.snapshot().workers,
      });
    }),
    exactRoute("GET", "/api/codex/sessions", async ({ response, requestUrl }) => {
      const sessions = await context.codexSessionImporter.listSessions(
        toLimitParam(requestUrl.query ?? undefined, 30, 1, 100),
      );
      const payload: ListCodexSessionsResponse = {
        sessions,
      };
      writeJson(response, 200, payload);
    }),
    exactRoute("GET", "/api/projects", async ({ response }) => {
      const payload: ListProjectsResponse = {
        projects: await listKnownProjects(),
      };
      writeJson(response, 200, payload);
    }),
    patternRoute("POST", /^\/api\/workers\/([^/]+)\/status$/, ({ request, response }, [workerId = ""]) =>
      handleWorkerStatusUpdate(context, request, response, workerId)),
    exactRoute("GET", "/api/approvals", ({ response }) => {
      writeJson(response, 200, {
        approvals: context.coordinator.listApprovals(),
      });
    }),
    patternRoute("POST", /^\/api\/codex\/sessions\/([^/]+)\/import$/, ({ response }, [sessionId = ""]) =>
      handleCodexSessionImport(context, response, sessionId.trim().toLowerCase())),
    patternRoute("GET", /^\/api\/tasks\/([^/]+)\/events$/, ({ response }, [taskId = ""]) => {
      if (!taskId) {
        writeError(response, 400, "Missing task id.");
        return;
      }

      writeJson(response, 200, {
        events: context.coordinator.taskEvents(taskId),
      });
    }),
    exactRoute("GET", "/api/events", ({ request, response }) => {
      context.sseHub.connect(request, response, {
        kind: "snapshot",
        snapshot: context.coordinator.snapshot(),
      });
    }),
    patternRoute("POST", /^\/api\/approvals\/([^/]+)\/resolve$/, ({ request, response }, [approvalId = ""]) =>
      handleApprovalResolve(context, request, response, approvalId)),
    patternRoute("POST", /^\/api\/tasks\/([^/]+)\/cancel$/, ({ response }, [taskId = ""]) =>
      handleTaskCancel(context, response, taskId)),
    patternRoute("POST", /^\/api\/tasks\/([^/]+)\/retry$/, ({ response }, [taskId = ""]) =>
      handleTaskRetry(context, response, taskId)),
    exactRoute("POST", "/api/tasks", ({ request, response }) =>
      handleTaskCreate(context, request, response)),
  ];
}

async function handleStateReset(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const requestBody = await readBodyOrError<ResetStateRequest>(request, response, {
    optional: true,
  });
  if (!requestBody) {
    return;
  }

  const hasRunningTasks = context.coordinator.snapshot().tasks.some((task) => task.status === "running");
  if (hasRunningTasks) {
    writeError(response, 409, "Cannot reset state while tasks are running.");
    return;
  }

  context.coordinator.resetState({
    workerStatusOverrides: {
      "automation-1": "offline",
      "general-api-1": context.hasAgentsApiRuntime ? "idle" : "offline",
    },
  });

  const importedCount = requestBody.importCodexSessions === false
    ? 0
    : await importRecentCodexSessions(context, clamp(requestBody.codexSessionLimit ?? 30, 1, 100));

  const snapshot = context.coordinator.snapshot();
  context.sseHub.broadcast({
    kind: "snapshot",
    snapshot,
  });
  context.persistSnapshot();

  const payload: ResetStateResponse = {
    snapshot,
    importedCount,
  };
  writeJson(response, 200, payload);
}

async function handleWorkerStatusUpdate(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
  workerId: string,
): Promise<void> {
  if (!workerId) {
    writeError(response, 400, "Worker id is required.");
    return;
  }

  const requestBody = await readBodyOrError<UpdateWorkerStatusRequest>(request, response);
  if (!requestBody) {
    return;
  }

  const status = requestBody.status;
  if (status !== "idle" && status !== "offline") {
    writeError(response, 400, "Worker status must be 'idle' or 'offline'.");
    return;
  }

  const worker = context.coordinator.snapshot().workers.find((candidate) => candidate.id === workerId);
  if (!worker) {
    writeError(response, 404, "Worker not found.");
    return;
  }

  if (status === "idle" && worker.runtime === "agents-api" && !context.hasAgentsApiRuntime) {
    writeError(response, 409, "agents-api runtime is unavailable without OPENAI_API_KEY.");
    return;
  }

  if (status === "idle" && worker.runtime === "local-runtime") {
    writeError(response, 409, "local-runtime worker is not implemented yet.");
    return;
  }

  writeCoordinatorResult(
    response,
    200,
    context.coordinator.setWorkerStatus(workerId, status),
    (nextWorker) => ({ worker: nextWorker }),
  );
}

async function handleCodexSessionImport(
  context: ApiHandlerContext,
  response: ServerResponse,
  sessionId: string,
): Promise<void> {
  if (!isSessionId(sessionId)) {
    writeError(response, 400, "Invalid Codex session id.");
    return;
  }

  const imported = await context.codexSessionImporter.importSession(sessionId);
  if (!imported) {
    writeError(response, 404, "Codex session not found.");
    return;
  }

  writeCoordinatorResult(
    response,
    201,
    context.coordinator.importCodexSession(toImportTaskInput(imported)),
    (task) => ({ task }),
  );
}

async function handleApprovalResolve(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
  approvalId: string,
): Promise<void> {
  if (!approvalId) {
    writeError(response, 400, "Approval id is required.");
    return;
  }

  const requestBody = await readBodyOrError<ResolveApprovalRequest>(request, response);
  if (!requestBody) {
    return;
  }

  if (requestBody.decision !== "approved" && requestBody.decision !== "denied") {
    writeError(response, 400, "Decision must be 'approved' or 'denied'.");
    return;
  }

  writeCoordinatorResult(
    response,
    200,
    context.coordinator.resolveApproval(approvalId, requestBody.decision),
    (value) => ({
      approval: value.approval,
      task: value.task,
    }),
  );
}

function handleTaskCancel(
  context: ApiHandlerContext,
  response: ServerResponse,
  taskId: string,
): void {
  if (!taskId) {
    writeError(response, 400, "Task id is required.");
    return;
  }

  writeCoordinatorResult(
    response,
    200,
    context.coordinator.cancelTask(taskId),
    (task) => ({ task }),
  );
}

function handleTaskRetry(
  context: ApiHandlerContext,
  response: ServerResponse,
  taskId: string,
): void {
  if (!taskId) {
    writeError(response, 400, "Task id is required.");
    return;
  }

  writeCoordinatorResult(
    response,
    201,
    context.coordinator.retryTask(taskId),
    (task) => ({ task }),
  );
}

async function handleTaskCreate(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const requestBody = await readBodyOrError<CreateTaskRequest>(request, response, {
    tooLargeStatus: 413,
  });
  if (!requestBody) {
    return;
  }

  const prompt = requestBody.prompt?.trim();
  if (!prompt) {
    writeError(response, 400, "Prompt is required.");
    return;
  }

  const continueSessionId = requestBody.continueSessionId?.trim().toLowerCase();
  const projectName = normalizeProjectName(requestBody.projectName ?? "");

  if (continueSessionId && !isSessionId(continueSessionId)) {
    writeError(response, 400, "continueSessionId must be a valid session id.");
    return;
  }

  if (requestBody.projectName && !projectName) {
    writeError(response, 400, "projectName contains unsupported characters.");
    return;
  }

  if (projectName && continueSessionId) {
    writeError(response, 400, "projectName cannot be combined with continueSessionId.");
    return;
  }

  if (!continueSessionId && !projectName) {
    writeError(response, 400, "projectName is required when continueSessionId is not provided.");
    return;
  }

  let resolvedSessionCwd = requestBody.continueSessionCwd?.trim() || undefined;
  if (continueSessionId && !resolvedSessionCwd) {
    resolvedSessionCwd = await context.codexSessionImporter.resolveSessionCwd(continueSessionId);
  }

  if (continueSessionId && !resolvedSessionCwd) {
    resolvedSessionCwd = findTaskByExternalSessionId(context.coordinator.snapshot().tasks, continueSessionId)?.externalSessionCwd;
  }

  if (projectName && !resolvedSessionCwd) {
    resolvedSessionCwd = await findExistingProjectDirectory(projectName);
  }

  if (projectName && !resolvedSessionCwd) {
    resolvedSessionCwd = await ensureMonthlyProjectDirectory(projectName);
  }

  const createTaskInput: CoordinatorCreateTaskInput = {
    prompt,
  };

  const title = requestBody.title?.trim();
  if (title) {
    createTaskInput.title = title;
  }

  if (continueSessionId) {
    createTaskInput.externalSessionId = continueSessionId;
  }

  if (resolvedSessionCwd) {
    createTaskInput.externalSessionCwd = resolvedSessionCwd;
  }

  const task = context.coordinator.createTask(createTaskInput);

  writeJson(response, 201, {
    task,
  });
}

async function importRecentCodexSessions(context: ApiHandlerContext, limit: number): Promise<number> {
  let importedCount = 0;
  const sessions = await context.codexSessionImporter.listSessions(limit);

  for (const session of sessions) {
    const imported = await context.codexSessionImporter.importSession(session.id);
    if (!imported) {
      continue;
    }

    const result = context.coordinator.importCodexSession(toImportTaskInput(imported));
    if (result.ok) {
      importedCount += 1;
    }
  }

  return importedCount;
}

function toImportTaskInput(imported: ImportableCodexSession): ImportCodexSessionInput {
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

async function readBodyOrError<T>(
  request: IncomingMessage,
  response: ServerResponse,
  options: {
    optional?: boolean;
    tooLargeStatus?: number;
  } = {},
): Promise<T | undefined> {
  try {
    return options.optional ? await readOptionalJsonBody<T>(request) : await readJsonBody<T>(request);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid JSON body.";
    const statusCode = message.includes("too large") ? options.tooLargeStatus ?? 400 : 400;
    writeError(response, statusCode, message);
    return undefined;
  }
}

function findTaskByExternalSessionId(
  tasks: readonly {
    externalSessionId?: string;
    externalSessionCwd?: string;
  }[],
  sessionId: string,
): { externalSessionCwd?: string } | undefined {
  return tasks.find((task) => task.externalSessionId === sessionId);
}

function toLimitParam(
  rawQuery: string | Record<string, unknown> | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (!rawQuery || typeof rawQuery !== "string") {
    return fallback;
  }

  const rawLimit = new URLSearchParams(rawQuery).get("limit");
  if (!rawLimit) {
    return fallback;
  }

  const parsed = Number.parseInt(rawLimit, 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return clamp(parsed, min, max);
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function writeError(response: ServerResponse, statusCode: number, message: string): void {
  writeJson(response, statusCode, {
    error: message,
  });
}

function exactRoute(
  method: string,
  path: string,
  handle: ApiRouteHandler,
): ApiRoute {
  return {
    method,
    match(pathname) {
      return pathname === path ? [] : undefined;
    },
    handle,
  };
}

function patternRoute(
  method: string,
  pattern: RegExp,
  handle: ApiRouteHandler,
): ApiRoute {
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

function matchRoute(
  routes: readonly ApiRoute[],
  method: string,
  pathname: string,
): { route: ApiRoute; params: readonly string[] } | undefined {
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

function writeCoordinatorResult<T>(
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
