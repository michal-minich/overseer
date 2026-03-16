import type { Task } from "../../../shared/protocol";
import type {
  TaskDetailActionControlState,
  TaskDetailEmptyViewState,
  TaskDetailInteractionState,
  TaskDetailReadAloudButtonState,
} from "./task-detail-interaction-model";
import {
  buildTaskDetailActionControlState,
  buildTaskDetailEmptyViewState,
  buildTaskDetailReadAloudButtonState,
} from "./task-detail-interaction-model";
import { buildTaskSummaryState, type TaskSummaryState } from "./task-detail-summary";

export interface EmptyTaskDetailScreenState {
  summary: TaskDetailEmptyViewState;
  controls: TaskDetailActionControlState;
  readAloudButton: TaskDetailReadAloudButtonState;
  promptExpanded: boolean;
  outputExpanded: boolean;
}

export interface ActiveTaskDetailScreenState {
  summary: TaskSummaryState;
  controls: TaskDetailActionControlState;
  readAloudButton: TaskDetailReadAloudButtonState;
  promptExpanded: boolean;
  outputExpanded: boolean;
}

export function buildEmptyTaskDetailScreenState(options: {
  interactionState: TaskDetailInteractionState;
  readAloudSupported: boolean;
  readAloudActive: boolean;
}): EmptyTaskDetailScreenState {
  return {
    summary: buildTaskDetailEmptyViewState(),
    controls: buildTaskDetailActionControlState({
      hasTask: false,
      canCancel: false,
      canRetry: false,
      actionInFlight: options.interactionState.actionInFlight,
      sessionMessageInFlight: options.interactionState.sessionMessageInFlight,
    }),
    readAloudButton: buildTaskDetailReadAloudButtonState({
      hasTask: false,
      supported: options.readAloudSupported,
      active: options.readAloudActive,
    }),
    promptExpanded: false,
    outputExpanded: false,
  };
}

export function buildTaskDetailScreenState(options: {
  task: Task;
  interactionState: TaskDetailInteractionState;
  readAloudSupported: boolean;
  readAloudActive: boolean;
  promptExpanded: boolean;
  outputExpanded: boolean;
}): ActiveTaskDetailScreenState {
  const summary = buildTaskSummaryState(options.task);
  return {
    summary,
    controls: buildTaskDetailActionControlState({
      hasTask: true,
      canCancel: summary.canCancel,
      canRetry: summary.canRetry,
      actionInFlight: options.interactionState.actionInFlight,
      sessionMessageInFlight: options.interactionState.sessionMessageInFlight,
    }),
    readAloudButton: buildTaskDetailReadAloudButtonState({
      hasTask: true,
      supported: options.readAloudSupported,
      active: options.readAloudActive,
    }),
    promptExpanded: options.promptExpanded,
    outputExpanded: options.outputExpanded,
  };
}
