import type { ReasoningEffort } from "../../../shared/protocol";
import {
  buildTaskStartDialogActionCopyViewState,
  buildStartDialogErrorViewState,
  buildStartDialogHelperViewState,
  buildStartDialogVoiceStatusViewState,
} from "../../system/start-dialog-view-state";
import type { VoiceDictationRenderState } from "../../system/voice-dictation-model";
import type { TaskStartDialogState } from "./task-start-model";

export interface TaskStartDialogViewState {
  rootStartTaskMode: boolean;
  promptInputValue: string;
  sessionNoteHidden: boolean;
  sessionNoteText: string;
  selectorsSessionMode: boolean;
  projectSelectorHidden: boolean;
  projectSelectDisabled: boolean;
  modelSelectDisabled: boolean;
  reasoningSelectDisabled: boolean;
  projectSelectValue: string;
  modelSelectValue: string;
  reasoningSelectValue: ReasoningEffort;
  promptInputDisabled: boolean;
  errorHidden: boolean;
  errorText: string;
  voiceStatusHidden: boolean;
  voiceStatusText: string;
  voiceButtonDisabled: boolean;
  voiceButtonText: string;
  cancelButtonHidden: boolean;
  cancelButtonDisabled: boolean;
  cancelButtonText: string;
  submitButtonText: string;
  submitButtonDisabled: boolean;
  openQueuedButtonHidden: boolean;
  openQueuedButtonDisabled: boolean;
  helperHidden: boolean;
  helperText: string;
}

interface TaskStartDialogSelectorToggleState {
  selectorsSessionMode: boolean;
  projectSelectorHidden: boolean;
  projectSelectDisabled: boolean;
  modelSelectDisabled: boolean;
  reasoningSelectDisabled: boolean;
}

interface TaskStartDialogActionToggleState {
  promptInputDisabled: boolean;
  cancelButtonHidden: boolean;
  cancelButtonDisabled: boolean;
  submitButtonDisabled: boolean;
  openQueuedButtonHidden: boolean;
  openQueuedButtonDisabled: boolean;
}

export function buildTaskStartDialogViewState(options: {
  promptDraft: string;
  taskStartDialogOpen: boolean;
  taskStartContinueSessionId?: string;
  taskStartContinueSourceTaskId?: string;
  selectedProjectName: string;
  selectedModelId: string;
  selectedReasoningEffort: ReasoningEffort;
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
  sessionComposeMode: boolean;
  continuationMode: boolean;
  lastQueuedTaskId?: string;
  taskStartError: string;
  dialogState: TaskStartDialogState;
  voiceState: VoiceDictationRenderState;
  sessionVoiceState: VoiceDictationRenderState;
}): TaskStartDialogViewState {
  const sessionMode = options.continuationMode;
  const sessionNoteText = options.taskStartContinueSessionId
    ? options.taskStartContinueSourceTaskId
      ? `Continuing selected session from task ${options.taskStartContinueSourceTaskId}.`
      : "Continuing selected session."
    : "";
  const activeVoiceState = sessionMode ? options.sessionVoiceState : options.voiceState;
  const selectorToggleState = buildTaskStartDialogSelectorToggleState({
    sessionMode,
    loadingProjects: options.loadingProjects,
    loadingModels: options.loadingModels,
    submitting: options.submitting,
  });
  const actionToggleState = buildTaskStartDialogActionToggleState({
    sessionComposeMode: options.sessionComposeMode,
    taskStartDialogOpen: options.taskStartDialogOpen,
    taskStartContinueSessionId: options.taskStartContinueSessionId,
    lastQueuedTaskId: options.lastQueuedTaskId,
    submitting: options.submitting,
    submitDisabled: options.dialogState.submitDisabled,
  });
  const errorState = buildStartDialogErrorViewState(options.taskStartError);
  const voiceStatusState = buildStartDialogVoiceStatusViewState(activeVoiceState.statusText);
  const helperState = buildStartDialogHelperViewState(options.dialogState.helperText);
  const actionCopyState = buildTaskStartDialogActionCopyViewState({
    taskStartContinueSessionId: options.taskStartContinueSessionId,
    sessionComposeMode: options.sessionComposeMode,
  });

  return {
    rootStartTaskMode: options.taskStartDialogOpen,
    promptInputValue: options.promptDraft,
    sessionNoteHidden: !options.taskStartContinueSessionId,
    sessionNoteText,
    selectorsSessionMode: selectorToggleState.selectorsSessionMode,
    projectSelectorHidden: selectorToggleState.projectSelectorHidden,
    projectSelectDisabled: selectorToggleState.projectSelectDisabled,
    modelSelectDisabled: selectorToggleState.modelSelectDisabled,
    reasoningSelectDisabled: selectorToggleState.reasoningSelectDisabled,
    projectSelectValue: options.selectedProjectName || "",
    modelSelectValue: options.selectedModelId || "",
    reasoningSelectValue: options.selectedReasoningEffort,
    promptInputDisabled: actionToggleState.promptInputDisabled,
    errorHidden: errorState.errorHidden,
    errorText: errorState.errorText,
    voiceStatusHidden: voiceStatusState.voiceStatusHidden,
    voiceStatusText: voiceStatusState.voiceStatusText,
    voiceButtonDisabled: activeVoiceState.buttonDisabled,
    voiceButtonText: activeVoiceState.buttonText,
    cancelButtonHidden: actionToggleState.cancelButtonHidden,
    cancelButtonDisabled: actionToggleState.cancelButtonDisabled,
    cancelButtonText: actionCopyState.cancelButtonText,
    submitButtonText: actionCopyState.submitButtonText,
    submitButtonDisabled: actionToggleState.submitButtonDisabled,
    openQueuedButtonHidden: actionToggleState.openQueuedButtonHidden,
    openQueuedButtonDisabled: actionToggleState.openQueuedButtonDisabled,
    helperHidden: helperState.helperHidden,
    helperText: helperState.helperText,
  };
}

function buildTaskStartDialogSelectorToggleState(options: {
  sessionMode: boolean;
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
}): TaskStartDialogSelectorToggleState {
  return {
    selectorsSessionMode: options.sessionMode,
    projectSelectorHidden: options.sessionMode,
    projectSelectDisabled: options.sessionMode || options.loadingProjects || options.submitting,
    modelSelectDisabled: options.loadingModels || options.submitting,
    reasoningSelectDisabled: options.submitting,
  };
}

function buildTaskStartDialogActionToggleState(options: {
  sessionComposeMode: boolean;
  taskStartDialogOpen: boolean;
  taskStartContinueSessionId: string | undefined;
  lastQueuedTaskId: string | undefined;
  submitting: boolean;
  submitDisabled: boolean;
}): TaskStartDialogActionToggleState {
  const shouldShowCancelButton =
    !options.sessionComposeMode && (options.taskStartDialogOpen || !!options.taskStartContinueSessionId);
  const canOpenQueuedTask =
    !options.sessionComposeMode
    && !!options.lastQueuedTaskId
    && !options.taskStartContinueSessionId
    && !options.submitting;

  return {
    promptInputDisabled: options.submitting,
    cancelButtonHidden: !shouldShowCancelButton,
    cancelButtonDisabled: options.submitting,
    submitButtonDisabled: options.submitDisabled,
    openQueuedButtonHidden: !canOpenQueuedTask,
    openQueuedButtonDisabled: !canOpenQueuedTask,
  };
}
