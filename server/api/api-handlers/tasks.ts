import type { IncomingMessage, ServerResponse } from "node:http";
import type { CreateTaskRequest } from "../../../shared/protocol.js";
import { writeJson } from "../../http/response.js";
import { resolveModelSelection } from "../../model-catalog.js";
import { summarizeRateLimitGuardrailBlockReason } from "../../rate-limits/rate-limits.js";
import { TaskCreateRequestResolver } from "../TaskCreateRequestResolver.js";
import type { ApiHandlerContext } from "../api.js";
import { readBodyOrError, writeCoordinatorResult, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";

export function createTaskApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "listTasks" | "taskEvents" | "cancelTask" | "retryTask" | "createTask"> {
  const taskCreateRequestResolver = new TaskCreateRequestResolver({
    listTasks: () => context.snapshot().tasks,
    resolveSessionCwd: (sessionId) => context.codexSessionImporter.resolveSessionCwd(sessionId),
    findExistingProjectDirectory: (projectName) => context.projectDirectories.findExistingProjectDirectory(projectName),
    ensureMonthlyProjectDirectory: (projectName) => context.projectDirectories.ensureMonthlyProjectDirectory(projectName),
    resolveExecutionModel: (requestedModel, options) =>
      resolveModelSelection(requestedModel, {
        hasAgentsApiRuntime: context.hasAgentsApiRuntime,
        ...(options.continueSessionId ? { allowedRuntimes: ["codex-subscription"] } : {}),
      }),
  });

  return {
    listTasks({ response }) {
      writeTaskList(response, context);
    },
    taskEvents({ response }, taskId) {
      const requiredTaskId = requireTaskId(response, taskId, "Missing task id.");
      if (!requiredTaskId) {
        return;
      }

      writeJson(response, 200, {
        events: context.coordinator.taskEvents(requiredTaskId),
      });
    },
    cancelTask({ response }, taskId) {
      handleTaskCancel(context, response, taskId);
    },
    async retryTask({ response }, taskId) {
      await handleTaskRetry(context, response, taskId);
    },
    async createTask({ request, response }) {
      await handleTaskCreate(context, taskCreateRequestResolver, request, response);
    },
  };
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

async function handleTaskRetry(
  context: ApiHandlerContext,
  response: ServerResponse,
  taskId: string,
): Promise<void> {
  if (!taskId) {
    writeError(response, 400, "Task id is required.");
    return;
  }

  const startAllowed = await ensureTaskRunStartAllowed(context, response);
  if (!startAllowed) {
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
  taskCreateRequestResolver: TaskCreateRequestResolver,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const requestBody = await readBodyOrError<CreateTaskRequest>(request, response, {
    tooLargeStatus: 413,
  });
  if (!requestBody) {
    return;
  }

  const resolvedRequest = await taskCreateRequestResolver.resolve(requestBody);
  if (!resolvedRequest.ok) {
    writeError(response, resolvedRequest.statusCode, resolvedRequest.message);
    return;
  }

  const startAllowed = await ensureTaskRunStartAllowed(context, response);
  if (!startAllowed) {
    return;
  }

  const task = context.coordinator.createTask(resolvedRequest.value);
  writeJson(response, 201, {
    task,
  });
}

async function ensureTaskRunStartAllowed(
  context: ApiHandlerContext,
  response: ServerResponse,
): Promise<boolean> {
  const startAllowance = await context.subscriptionRateLimits.evaluateStartAllowance();
  if (startAllowance.allowed) {
    return true;
  }

  writeError(
    response,
    429,
    describeTaskStartBlockedMessage(startAllowance.reason),
  );
  return false;
}

function describeTaskStartBlockedMessage(reason: string | undefined): string {
  const summary = summarizeRateLimitGuardrailBlockReason(reason);
  if (summary) {
    return `Task start blocked by subscription guardrails (${summary}). Running tasks continue.`;
  }

  return reason ?? "Start blocked by rate-limit guardrail.";
}

function writeTaskList(response: ServerResponse, context: ApiHandlerContext): void {
  writeJson(response, 200, {
    tasks: context.snapshot().tasks,
  });
}

function requireTaskId(
  response: ServerResponse,
  taskId: string,
  message: string,
): string | undefined {
  const normalizedTaskId = taskId.trim();
  if (!normalizedTaskId) {
    writeError(response, 400, message);
    return undefined;
  }

  return normalizedTaskId;
}
