import type { IncomingMessage, ServerResponse } from "node:http";
import type { ResetStateRequest, ResetStateResponse } from "../../../shared/protocol.js";
import { writeJson } from "../../http/response.js";
import { importRecentCodexSessionsIntoCoordinator } from "../api.js";
import type { ApiHandlerContext } from "../api.js";
import { clampNumber, readBodyOrError, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";
import {
  buildResetWorkerStatusOverrides,
  hasRunningTasks,
} from "../api.js";

export function createStateApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "health" | "state" | "resetState" | "events"> {
  return {
    health({ response }) {
      writeJson(response, 200, {
        ok: true,
        clients: context.sseHub.size(),
        now: new Date().toISOString(),
      });
    },
    state({ response }) {
      writeJson(response, 200, context.snapshot());
    },
    async resetState({ request, response }) {
      await handleStateReset(context, request, response);
    },
    events({ request, response }) {
      context.sseHub.connect(request, response, {
        kind: "snapshot",
        snapshot: context.snapshot(),
      });
    },
  };
}

async function handleStateReset(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const requestBody = (await readBodyOrError<ResetStateRequest>(request, response, {
    optional: true,
  })) ?? {};

  const snapshotBeforeReset = context.snapshot();
  if (hasRunningTasks(snapshotBeforeReset)) {
    writeError(response, 409, "Cannot reset state while tasks are running.");
    return;
  }

  context.coordinator.resetState({
    workerStatusOverrides: buildResetWorkerStatusOverrides(
      context.hasAgentsApiRuntime,
    ),
  });
  context.missionCoordinator.resetState();

  const importedCount = requestBody.importCodexSessions === false
    ? 0
    : await importRecentCodexSessionsIntoCoordinator(
      context.codexSessionImporter,
      context.coordinator,
      clampNumber(requestBody.codexSessionLimit ?? 30, 1, 100),
    );

  const snapshot = context.snapshot();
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
