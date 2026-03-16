import type { CreateTaskRequest } from "../../shared/protocol.js";
import type { ExecutionRuntime } from "../../shared/protocol.js";
import type { CreateTaskInput as CoordinatorCreateTaskInput } from "../coordinator/OverseerCoordinator.js";
import {
  resolveTaskCreateWorkingDirectory,
  type TaskCreateCwdPolicyDependencies,
  type TaskSessionLookup,
} from "./api.js";
import { validateTaskCreateRequest } from "./api.js";

export interface TaskCreateRequestResolverDependencies extends TaskCreateCwdPolicyDependencies {
  listTasks(): readonly TaskSessionLookup[];
  resolveExecutionModel(
    requestedModel: string | undefined,
    options: {
      continueSessionId?: string;
    },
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
}

export type TaskCreateResolution =
  | {
      ok: true;
      value: CoordinatorCreateTaskInput;
    }
  | {
      ok: false;
      statusCode: number;
      message: string;
    };

export class TaskCreateRequestResolver {
  constructor(private readonly dependencies: TaskCreateRequestResolverDependencies) {}

  async resolve(requestBody: CreateTaskRequest): Promise<TaskCreateResolution> {
    const validationResult = validateTaskCreateRequest(requestBody);
    if (!validationResult.ok) {
      return validationResult;
    }

    const modelSelection = this.dependencies.resolveExecutionModel(validationResult.value.model, {
      ...(validationResult.value.continueSessionId
        ? { continueSessionId: validationResult.value.continueSessionId }
        : {}),
    });
    if (!modelSelection.ok) {
      return modelSelection;
    }

    const resolvedSessionCwd = await resolveTaskCreateWorkingDirectory({
      dependencies: this.dependencies,
      ...(validationResult.value.continueSessionId
        ? { continueSessionId: validationResult.value.continueSessionId }
        : {}),
      ...(validationResult.value.continueSessionCwd
        ? { continueSessionCwd: validationResult.value.continueSessionCwd }
        : {}),
      ...(validationResult.value.projectName
        ? { projectName: validationResult.value.projectName }
        : {}),
    });

    const createTaskInput: CoordinatorCreateTaskInput = {
      prompt: validationResult.value.prompt,
      runtime: modelSelection.value.runtime,
      model: modelSelection.value.model,
    };

    if (validationResult.value.reasoningEffort) {
      createTaskInput.reasoningEffort = validationResult.value.reasoningEffort;
    }

    if (validationResult.value.autoApprove) {
      createTaskInput.autoApprove = true;
    }

    if (validationResult.value.title) {
      createTaskInput.title = validationResult.value.title;
    }

    if (validationResult.value.continueSessionId) {
      createTaskInput.externalSessionId = validationResult.value.continueSessionId;
    }

    if (resolvedSessionCwd) {
      createTaskInput.externalSessionCwd = resolvedSessionCwd;
    }

    return {
      ok: true,
      value: createTaskInput,
    };
  }
}
