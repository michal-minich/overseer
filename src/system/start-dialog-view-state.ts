export interface StartDialogErrorViewState {
  errorHidden: boolean;
  errorText: string;
}

export interface StartDialogVoiceStatusViewState {
  voiceStatusHidden: boolean;
  voiceStatusText: string;
}

export interface StartDialogHelperViewState {
  helperHidden: boolean;
  helperText: string;
}

export interface StartDialogActionCopyViewState {
  cancelButtonText: string;
  submitButtonText: string;
}

const TASK_START_DIALOG_CANCEL_TEXT = "Cancel";
const TASK_START_DIALOG_BACK_TEXT = "Back";
const TASK_START_DIALOG_QUEUE_TEXT = "Queue Task";
const TASK_START_DIALOG_SEND_TEXT = "Send";
const MISSION_START_DIALOG_CANCEL_TEXT = "Cancel";
const MISSION_START_DIALOG_SUBMIT_TEXT = "Start Mission";

export function resolveStartDialogControlsDisabled(options: {
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
}): boolean {
  return options.loadingProjects || options.loadingModels || options.submitting;
}

export function buildStartDialogErrorViewState(errorText: string): StartDialogErrorViewState {
  return {
    errorHidden: errorText.length === 0,
    errorText,
  };
}

export function buildStartDialogVoiceStatusViewState(statusText: string): StartDialogVoiceStatusViewState {
  return {
    voiceStatusHidden: statusText.length === 0,
    voiceStatusText: statusText,
  };
}

export function buildStartDialogHelperViewState(helperText: string): StartDialogHelperViewState {
  return {
    helperHidden: helperText.trim().length === 0,
    helperText,
  };
}

export function buildTaskStartDialogActionCopyViewState(options: {
  taskStartContinueSessionId: string | undefined;
  sessionComposeMode: boolean;
}): StartDialogActionCopyViewState {
  return {
    cancelButtonText: options.taskStartContinueSessionId ? TASK_START_DIALOG_CANCEL_TEXT : TASK_START_DIALOG_BACK_TEXT,
    submitButtonText: options.sessionComposeMode ? TASK_START_DIALOG_SEND_TEXT : TASK_START_DIALOG_QUEUE_TEXT,
  };
}

export function buildMissionStartDialogActionCopyViewState(): StartDialogActionCopyViewState {
  return {
    cancelButtonText: MISSION_START_DIALOG_CANCEL_TEXT,
    submitButtonText: MISSION_START_DIALOG_SUBMIT_TEXT,
  };
}
