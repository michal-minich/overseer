import type { IncomingMessage, ServerResponse } from "node:http";
import type { UpdateWorkerStatusRequest } from "../../../shared/protocol.js";
import { writeJson } from "../../http/response.js";
import type { ApiHandlerContext } from "../api.js";
import { readBodyOrError, writeCoordinatorResult, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";
import {
  getWorkerStatusConflictMessage,
  normalizeWorkerId,
  selectManualWorkerStatus,
} from "../api.js";

export function createWorkerApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "listWorkers" | "updateWorkerStatus"> {
  return {
    listWorkers({ response }) {
      writeWorkerList(response, context);
    },
    async updateWorkerStatus({ request, response }, workerId) {
      await handleWorkerStatusUpdate(context, request, response, workerId);
    },
  };
}

async function handleWorkerStatusUpdate(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
  workerId: string,
): Promise<void> {
  const normalizedWorkerId = normalizeWorkerId(workerId);
  if (!normalizedWorkerId) {
    writeError(response, 400, "Worker id is required.");
    return;
  }

  const requestBody = await readBodyOrError<UpdateWorkerStatusRequest>(request, response);
  if (!requestBody) {
    return;
  }

  const status = selectManualWorkerStatus(requestBody);
  if (!status) {
    writeError(response, 400, "Worker status must be 'idle' or 'offline'.");
    return;
  }

  const worker = context.snapshot().workers.find(
    (candidate) => candidate.id === normalizedWorkerId,
  );
  if (!worker) {
    writeError(response, 404, "Worker not found.");
    return;
  }

  const conflictMessage = getWorkerStatusConflictMessage(
    worker,
    status,
    context.hasAgentsApiRuntime,
  );
  if (conflictMessage) {
    writeError(response, 409, conflictMessage);
    return;
  }

  writeCoordinatorResult(
    response,
    200,
    context.coordinator.setWorkerStatus(normalizedWorkerId, status),
    (nextWorker) => ({ worker: nextWorker }),
  );
}

function writeWorkerList(
  response: ServerResponse,
  context: ApiHandlerContext,
): void {
  writeJson(response, 200, {
    workers: context.snapshot().workers,
  });
}
