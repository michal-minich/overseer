import type { ServerResponse } from "node:http";
import type {
  ListCodexSessionsResponse,
  ListAvailableModelsResponse,
  ListProjectsResponse,
  UpdateProjectRootsRequest,
  UpdateProjectRootsResponse,
} from "../../../shared/protocol.js";
import { isSessionId } from "../../../shared/protocol.js";
import { toImportCodexSessionInput } from "../api.js";
import { writeJson } from "../../http/response.js";
import { listAvailableModels, refreshModelCatalog } from "../../model-catalog.js";
import { normalizeProjectTodoFilePath, parseProjectRootsInput } from "../../project-directories.js";
import type { ApiHandlerContext } from "../api.js";
import { readBodyOrError, readLimitedQueryParam, writeCoordinatorResult, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";

export function createSessionApiHandlers(
  context: ApiHandlerContext,
): Pick<
  ApiRouteHandlers,
  | "listCodexSessions"
  | "importCodexSession"
  | "listProjects"
  | "listAvailableModels"
  | "updateProjectRoots"
> {
  return {
    async listCodexSessions({ response, requestUrl }) {
      const sessions = await context.codexSessionImporter.listSessions(
        readLimitedQueryParam(requestUrl.query ?? undefined, "limit", 30, 1, 100),
      );
      const payload: ListCodexSessionsResponse = {
        sessions,
      };
      writeJson(response, 200, payload);
    },
    async importCodexSession({ response }, sessionId) {
      await handleCodexSessionImport(context, response, sessionId.trim().toLowerCase());
    },
    async listProjects({ response }) {
      const settings = context.projectDirectories.getSettings();
      const payload: ListProjectsResponse = {
        projects: await context.projectDirectories.listKnownProjects(),
        roots: settings.roots,
        defaultTodoFilePath: settings.defaultTodoFilePath,
      };
      writeJson(response, 200, payload);
    },
    async listAvailableModels({ response }) {
      await refreshModelCatalog();
      const payload: ListAvailableModelsResponse = listAvailableModels(context.hasAgentsApiRuntime);
      writeJson(response, 200, payload);
    },
    async updateProjectRoots({ request, response }) {
      const body = await readBodyOrError<UpdateProjectRootsRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const parsed = parseProjectRootsInput(body.roots);
      if (!parsed.ok) {
        writeError(response, 400, parsed.message);
        return;
      }

      if (body.defaultTodoFilePath !== undefined && !normalizeProjectTodoFilePath(body.defaultTodoFilePath)) {
        writeError(response, 400, "Project todo file path must be a relative file path inside the project.");
        return;
      }

      const settings = await context.projectDirectories.setSettings({
        roots: parsed.roots,
        ...(body.defaultTodoFilePath !== undefined ? { defaultTodoFilePath: body.defaultTodoFilePath } : {}),
      });

      const payload: UpdateProjectRootsResponse = {
        roots: settings.roots,
        defaultTodoFilePath: settings.defaultTodoFilePath,
      };
      writeJson(response, 200, payload);
    },
  };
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
    context.coordinator.importCodexSession(toImportCodexSessionInput(imported)),
    (task) => ({ task }),
  );
}
