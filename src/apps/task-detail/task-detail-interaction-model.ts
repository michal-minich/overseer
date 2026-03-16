export interface TaskDetailInteractionState {
  actionInFlight: boolean;
  sessionMessageInFlight: boolean;
  noteText: string;
}

export interface TaskDetailInteractionPatch {
  actionInFlight?: boolean | undefined;
  sessionMessageInFlight?: boolean | undefined;
  noteText?: string | undefined;
}

import {
  describeReconnectHint,
  describeUnavailableHint,
  hasActiveConnection,
  isConnecting,
} from "../../system/connection-state";
import {
  describeSubscriptionStartBlockedAction,
  isSubscriptionStartBlockedMessage,
} from "../../system/subscription-rate-limit-copy";

export interface TaskDetailHintState {
  hidden: boolean;
  text: string;
}

export interface TaskDetailActionControlState {
  controlsDisabled: boolean;
  cancelHidden: boolean;
  retryHidden: boolean;
}

export interface TaskDetailReadAloudButtonState {
  hidden: boolean;
  disabled: boolean;
  text: string;
}

export function shouldHideTaskDetailActionRow(options: {
  readAloudHidden: boolean;
  openSettingsHidden: boolean;
  cancelHidden: boolean;
  retryHidden: boolean;
}): boolean {
  return (
    options.readAloudHidden
    && options.openSettingsHidden
    && options.cancelHidden
    && options.retryHidden
  );
}

export function shouldShowTaskDetailOpenSettingsAction(noteText: string): boolean {
  return isSubscriptionStartBlockedMessage(noteText);
}

export interface TaskDetailEmptyViewState {
  statusText: string;
  statusClassName: string;
  metaText: string;
  promptText: string;
  summaryText: string;
  usageText: string;
  outputText: string;
}

export function createTaskDetailInteractionState(): TaskDetailInteractionState {
  return {
    actionInFlight: false,
    sessionMessageInFlight: false,
    noteText: "",
  };
}

export function patchTaskDetailInteractionState(
  state: TaskDetailInteractionState,
  patch: TaskDetailInteractionPatch,
): TaskDetailInteractionState {
  return {
    actionInFlight:
      typeof patch.actionInFlight === "boolean" ? patch.actionInFlight : state.actionInFlight,
    sessionMessageInFlight:
      typeof patch.sessionMessageInFlight === "boolean"
        ? patch.sessionMessageInFlight
        : state.sessionMessageInFlight,
    noteText: typeof patch.noteText === "string" ? patch.noteText : state.noteText,
  };
}

export function hasTaskDetailInteractionInFlight(state: TaskDetailInteractionState): boolean {
  return state.actionInFlight || state.sessionMessageInFlight;
}

export function buildTaskDetailHintState(options: {
  hasTask: boolean;
  connected: boolean;
  connectionPhase: "connecting" | "connected" | "reconnecting" | "offline";
  connectionError?: string;
}): TaskDetailHintState {
  if (!options.hasTask) {
    if (isConnecting(options)) {
      return {
        hidden: false,
        text: "Loading tasks from backend...",
      };
    }

    return {
      hidden: false,
      text: hasActiveConnection(options)
        ? "No tasks yet. Create one from Tasks."
        : describeUnavailableHint("Task detail appears after reconnect.", options.connectionError),
    };
  }

  if (hasActiveConnection(options)) {
    return {
      hidden: true,
      text: "",
    };
  }

  return {
    hidden: false,
    text: describeReconnectHint("task state", options.connectionError),
  };
}

export function buildTaskDetailActionControlState(options: {
  hasTask: boolean;
  canCancel: boolean;
  canRetry: boolean;
  actionInFlight: boolean;
  sessionMessageInFlight: boolean;
}): TaskDetailActionControlState {
  if (!options.hasTask) {
    return {
      controlsDisabled: true,
      cancelHidden: true,
      retryHidden: true,
    };
  }

  const controlsDisabled = options.actionInFlight || options.sessionMessageInFlight;
  return {
    controlsDisabled,
    cancelHidden: !options.canCancel,
    retryHidden: !options.canRetry,
  };
}

export function buildTaskDetailReadAloudButtonState(options: {
  hasTask: boolean;
  supported: boolean;
  active: boolean;
}): TaskDetailReadAloudButtonState {
  if (!options.hasTask) {
    return {
      hidden: true,
      disabled: true,
      text: "Read Aloud",
    };
  }

  return {
    hidden: false,
    disabled: !options.supported,
    text: options.active ? "Stop Reading" : "Read Aloud",
  };
}

export function buildTaskDetailEmptyViewState(): TaskDetailEmptyViewState {
  return {
    statusText: "idle",
    statusClassName: "detail-summary__status",
    metaText: "No task selected",
    promptText: "Create a task from Tasks.",
    summaryText: "",
    usageText: "",
    outputText: "",
  };
}

export function describeTaskCancelStart(): string {
  return "Cancelling task...";
}

export function describeTaskCancelSuccess(): string {
  return "Cancellation requested. The task status will update when the worker confirms stop.";
}

export function describeTaskCancelFailure(errorMessage: string): string {
  return `Cancel failed: ${errorMessage}`;
}

export function describeTaskRetryStart(): string {
  return "Creating retry task...";
}

export function describeTaskRetrySuccess(taskId: string): string {
  return `Retry started as ${taskId}. Opening the new task.`;
}

export function describeTaskRetryFailure(errorMessage: string): string {
  if (isSubscriptionStartBlockedMessage(errorMessage)) {
    return describeSubscriptionStartBlockedAction({
      actionLabel: "Retry",
      message: errorMessage,
    });
  }

  return `Retry failed: ${errorMessage}`;
}
