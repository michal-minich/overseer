import type {
  CreateMissionRequest,
  GetMissionResponse,
  ListMissionMessagesResponse,
  ListMissionsResponse,
  MissionTodoFileResponse,
  PostMissionMessageRequest,
  UpdateMissionModelRequest,
  UpdateMissionNextTaskMessageRequest,
  UpdateMissionPromptRequest,
} from "../../../shared/protocol.js";
import { readFile, stat } from "node:fs/promises";
import type { ServerResponse } from "node:http";
import { writeJson } from "../../http/response.js";
import { resolveModelSelection } from "../../model-catalog.js";
import type { ApiHandlerContext } from "../api.js";
import { MissionCreateRequestResolver } from "../MissionCreateRequestResolver.js";
import {
  normalizeMissionId,
  parseMissionMessageRequest,
  parseMissionModelRequest,
  parseMissionNextTaskMessageRequest,
  parseMissionPromptRequest,
} from "../api.js";
import { readBodyOrError, writeCoordinatorResult, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";

export function createMissionApiHandlers(
  context: ApiHandlerContext,
): Pick<
  ApiRouteHandlers,
  | "listMissions"
  | "createMission"
  | "getMission"
  | "getMissionTodo"
  | "deleteMission"
  | "listMissionMessages"
  | "postMissionMessage"
  | "pauseMission"
  | "resumeMission"
  | "updateMissionModel"
  | "updateMissionPrompt"
  | "updateMissionNextTaskMessage"
> {
  const missionCreateRequestResolver = new MissionCreateRequestResolver({
    findExistingProjectDirectory: (projectName) => context.projectDirectories.findExistingProjectDirectory(projectName),
    ensureMonthlyProjectDirectory: (projectName) => context.projectDirectories.ensureMonthlyProjectDirectory(projectName),
    defaultTodoFilePath: () => context.projectDirectories.getDefaultTodoFilePath(),
    resolveExecutionModel: (requestedModel) =>
      resolveModelSelection(requestedModel, {
        hasAgentsApiRuntime: context.hasAgentsApiRuntime,
      }),
  });

  return {
    listMissions({ response }) {
      const payload: ListMissionsResponse = {
        missions: context.missionCoordinator.listMissions(),
      };
      writeJson(response, 200, payload);
    },
    async createMission({ request, response }) {
      const body = await readBodyOrError<CreateMissionRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const resolvedRequest = await missionCreateRequestResolver.resolve(body);
      if (!resolvedRequest.ok) {
        writeError(response, resolvedRequest.statusCode, resolvedRequest.message);
        return;
      }

      const created = await context.missionCoordinator.createMission(resolvedRequest.value);
      writeCoordinatorResult(response, 201, created, (mission) => ({ mission }));
    },
    async getMission({ response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const mission = context.missionCoordinator.mission(requiredMissionId);
      if (!mission) {
        writeError(response, 404, "Mission not found.");
        return;
      }

      const payload: GetMissionResponse = {
        mission,
      };
      writeJson(response, 200, payload);
    },
    async getMissionTodo({ response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const mission = context.missionCoordinator.mission(requiredMissionId);
      if (!mission) {
        writeError(response, 404, "Mission not found.");
        return;
      }

      const payload = await readMissionTodoFile(mission.id, mission.todoFilePath);
      writeJson(response, 200, payload);
    },
    deleteMission({ response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const result = context.missionCoordinator.deleteMission(requiredMissionId);
      writeCoordinatorResult(response, 200, result, (value) => ({
        missionId: value.missionId,
      }));
    },
    listMissionMessages({ response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const mission = context.missionCoordinator.mission(requiredMissionId);
      if (!mission) {
        writeError(response, 404, "Mission not found.");
        return;
      }

      const payload: ListMissionMessagesResponse = {
        messages: context.missionCoordinator.listMissionMessages(requiredMissionId),
      };
      writeJson(response, 200, payload);
    },
    async postMissionMessage({ request, response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const body = await readBodyOrError<PostMissionMessageRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const parsed = parseMissionMessageRequest(body);
      if (!parsed.ok) {
        writeError(response, parsed.statusCode, parsed.message);
        return;
      }

      writeCoordinatorResult(
        response,
        201,
        context.missionCoordinator.postMissionMessage(requiredMissionId, parsed.value.text),
        (value) => ({
          mission: value.mission,
          message: value.message,
        }),
      );
    },
    pauseMission({ response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      writeCoordinatorResult(
        response,
        200,
        context.missionCoordinator.pauseMission(requiredMissionId),
        (mission) => ({ mission }),
      );
    },
    resumeMission({ response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      writeCoordinatorResult(
        response,
        200,
        context.missionCoordinator.resumeMission(requiredMissionId),
        (mission) => ({ mission }),
      );
    },
    async updateMissionModel({ request, response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const body = await readBodyOrError<UpdateMissionModelRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const parsed = parseMissionModelRequest(body);
      if (!parsed.ok) {
        writeError(response, parsed.statusCode, parsed.message);
        return;
      }

      const resolvedModel = resolveModelSelection(parsed.value.model, {
        hasAgentsApiRuntime: context.hasAgentsApiRuntime,
      });
      if (!resolvedModel.ok) {
        writeError(response, resolvedModel.statusCode, resolvedModel.message);
        return;
      }

      const result = context.missionCoordinator.updateMissionModel(
        requiredMissionId,
        resolvedModel.value.runtime,
        resolvedModel.value.model,
        parsed.value.reasoningEffort,
      );
      writeCoordinatorResult(response, 200, result, (value) => ({
        mission: value.mission,
      }));
    },
    async updateMissionPrompt({ request, response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const body = await readBodyOrError<UpdateMissionPromptRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const parsed = parseMissionPromptRequest(body);
      if (!parsed.ok) {
        writeError(response, parsed.statusCode, parsed.message);
        return;
      }

      const result = context.missionCoordinator.updateMissionPrompt(requiredMissionId, parsed.value.prompt);
      writeCoordinatorResult(response, 200, result, (value) => ({
        mission: value.mission,
      }));
    },
    async updateMissionNextTaskMessage({ request, response }, missionId) {
      const requiredMissionId = requireMissionId(response, missionId);
      if (!requiredMissionId) {
        return;
      }

      const body = await readBodyOrError<UpdateMissionNextTaskMessageRequest>(request, response, {
        tooLargeStatus: 413,
      });
      if (!body) {
        return;
      }

      const parsed = parseMissionNextTaskMessageRequest(body);
      if (!parsed.ok) {
        writeError(response, parsed.statusCode, parsed.message);
        return;
      }

      const result = context.missionCoordinator.updateMissionNextTaskMessage(
        requiredMissionId,
        parsed.value.text,
      );
      writeCoordinatorResult(response, 200, result, (value) => ({
        mission: value.mission,
      }));
    },
  };
}

async function readMissionTodoFile(
  missionId: string,
  todoFilePath: string,
): Promise<MissionTodoFileResponse> {
  try {
    const [content, details] = await Promise.all([
      readFile(todoFilePath, "utf8"),
      stat(todoFilePath),
    ]);

    return {
      missionId,
      todoFilePath,
      exists: true,
      content,
      updatedAt: details.mtime.toISOString(),
    };
  } catch (error) {
    if (isMissingFileError(error)) {
      return {
        missionId,
        todoFilePath,
        exists: false,
        content: "",
      };
    }

    throw error;
  }
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return !!error && typeof error === "object" && "code" in error && error.code === "ENOENT";
}

function requireMissionId(response: ServerResponse, missionId: string): string | undefined {
  const normalized = normalizeMissionId(missionId);
  if (!normalized) {
    writeError(response, 400, "Invalid mission id.");
    return undefined;
  }

  return normalized;
}
