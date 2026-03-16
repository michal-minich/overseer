import type { CreateTaskResponse, RetryTaskResponse } from "../../../shared/protocol";
import type { OverseerClient } from "../../system/OverseerClient";
import { normalizeError } from "../../system/ui-format";
import {
  describeTaskCancelFailure,
  describeTaskCancelStart,
  describeTaskCancelSuccess,
  describeTaskRetryFailure,
  describeTaskRetryStart,
  describeTaskRetrySuccess,
  type TaskDetailInteractionPatch,
} from "./task-detail-interaction-model";

export interface TaskDetailActionStatePatcher {
  (patch: TaskDetailInteractionPatch): void;
}

export async function executeTaskDetailCancelAction(options: {
  client: OverseerClient;
  taskId: string;
  patchInteractionState: TaskDetailActionStatePatcher;
}): Promise<void> {
  options.patchInteractionState({
    actionInFlight: true,
    noteText: describeTaskCancelStart(),
  });

  try {
    await options.client.cancelTask(options.taskId);
    options.patchInteractionState({
      noteText: describeTaskCancelSuccess(),
    });
  } catch (error) {
    options.patchInteractionState({
      noteText: describeTaskCancelFailure(normalizeError(error)),
    });
  } finally {
    options.patchInteractionState({
      actionInFlight: false,
    });
  }
}

export async function executeTaskDetailRetryAction(options: {
  client: OverseerClient;
  taskId: string;
  patchInteractionState: TaskDetailActionStatePatcher;
  onRetryCreated(response: RetryTaskResponse): void;
}): Promise<void> {
  options.patchInteractionState({
    actionInFlight: true,
    noteText: describeTaskRetryStart(),
  });

  try {
    const response = await options.client.retryTask(options.taskId);
    options.onRetryCreated(response);
    options.patchInteractionState({
      noteText: describeTaskRetrySuccess(response.task.id),
    });
  } catch (error) {
    options.patchInteractionState({
      noteText: describeTaskRetryFailure(normalizeError(error)),
    });
  } finally {
    options.patchInteractionState({
      actionInFlight: false,
    });
  }
}

export async function executeTaskDetailSessionMessageAction(options: {
  client: OverseerClient;
  sessionId: string;
  continueSessionCwd: string | undefined;
  prompt: string;
  model: string | undefined;
  reasoningEffort: "low" | "medium" | "high" | "xhigh" | undefined;
  patchInteractionState: TaskDetailActionStatePatcher;
  onMessageTaskCreated(response: CreateTaskResponse): void;
  describeStart(): string;
  describeSuccess(taskId: string, blockedByApprovalId: string | undefined): string;
  describeFailure(errorMessage: string): string;
}): Promise<void> {
  options.patchInteractionState({
    sessionMessageInFlight: true,
    noteText: options.describeStart(),
  });

  try {
    const response = await options.client.createTask({
      prompt: options.prompt,
      continueSessionId: options.sessionId,
      continueSessionCwd: options.continueSessionCwd,
      ...(options.model ? { model: options.model } : {}),
      ...(options.reasoningEffort ? { reasoningEffort: options.reasoningEffort } : {}),
    });
    options.onMessageTaskCreated(response);
    options.patchInteractionState({
      noteText: options.describeSuccess(response.task.id, response.task.blockedByApprovalId),
    });
  } catch (error) {
    options.patchInteractionState({
      noteText: options.describeFailure(normalizeError(error)),
    });
  } finally {
    options.patchInteractionState({
      sessionMessageInFlight: false,
    });
  }
}
