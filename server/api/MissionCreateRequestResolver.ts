import type { CreateMissionRequest, ExecutionRuntime } from "../../shared/protocol.js";
import type { CreateMissionInput } from "../missions/MissionCoordinator.js";
import { parseCreateMissionRequest } from "./api.js";
import {
  resolveProjectDirectoryForName,
  type ProjectDirectoryDependencies,
} from "./api.js";

export type MissionCreateResolution =
  | {
      ok: true;
      value: CreateMissionInput;
    }
  | {
      ok: false;
      statusCode: number;
      message: string;
    };

export class MissionCreateRequestResolver {
  constructor(
    private readonly dependencies: ProjectDirectoryDependencies & {
      defaultTodoFilePath(): string;
      resolveExecutionModel(
        requestedModel: string | undefined,
      ):
        | {
            ok: true;
            value: {
              runtime: ExecutionRuntime;
              model: string;
            };
          }
        | {
            ok: false;
            statusCode: number;
            message: string;
          };
    },
  ) {}

  async resolve(requestBody: CreateMissionRequest): Promise<MissionCreateResolution> {
    const parsed = parseCreateMissionRequest(requestBody);
    if (!parsed.ok) {
      return parsed;
    }

    const modelSelection = this.dependencies.resolveExecutionModel(parsed.value.model);
    if (!modelSelection.ok) {
      return modelSelection;
    }

    let projectPath = parsed.value.projectPath;
    if (!projectPath && parsed.value.projectName) {
      projectPath = await resolveProjectDirectoryForName(parsed.value.projectName, this.dependencies);
    }

    if (!projectPath) {
      return {
        ok: false,
        statusCode: 400,
        message: "Mission projectPath could not be resolved.",
      };
    }

    const todoFilePath = parsed.value.todoFilePath ?? this.dependencies.defaultTodoFilePath();

    return {
      ok: true,
      value: {
        prompt: parsed.value.prompt,
        projectPath,
        todoFilePath,
        runtime: modelSelection.value.runtime,
        model: modelSelection.value.model,
        ...(parsed.value.reasoningEffort ? { reasoningEffort: parsed.value.reasoningEffort } : {}),
        ...(parsed.value.title ? { title: parsed.value.title } : {}),
      },
    };
  }
}
