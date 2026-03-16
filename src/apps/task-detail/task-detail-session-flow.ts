import type { Task } from "../../../shared/protocol";
import { normalizeTrimmedText } from "../../system/normalized-text";
import {
  describeSubscriptionStartBlockedAction,
  isSubscriptionStartBlockedMessage,
} from "../../system/subscription-rate-limit-copy";
import {
  describeTaskSessionSendFailureCopy,
  describeTaskSessionSendSuccessCopy,
} from "../../system/task-action-copy";

export interface ActiveSessionTarget {
  task: Task;
  sessionId: string;
}

export function resolveTaskDetailSessionTarget(task: Task | undefined): ActiveSessionTarget | undefined {
  const sessionId = normalizeTrimmedText(task?.externalSessionId);
  if (!task || !sessionId) {
    return undefined;
  }

  return {
    task,
    sessionId,
  };
}

export function describeTaskDetailSessionMissing(): string {
  return "Selected task has no linked session.";
}

export function describeTaskDetailSessionSendStart(): string {
  return "Sending message to active session...";
}

export function describeTaskDetailSessionSendSuccess(taskId: string, blockedByApprovalId: string | undefined): string {
  return describeTaskSessionSendSuccessCopy({
    taskId,
    ...(blockedByApprovalId ? { blockedByApprovalId } : {}),
  });
}

export function describeTaskDetailSessionSendFailure(errorMessage: string): string {
  if (isSubscriptionStartBlockedMessage(errorMessage)) {
    return describeSubscriptionStartBlockedAction({
      actionLabel: "Session send",
      message: errorMessage,
    });
  }

  return describeTaskSessionSendFailureCopy(errorMessage);
}
