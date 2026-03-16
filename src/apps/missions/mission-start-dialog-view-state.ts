import type { ReasoningEffort } from "../../../shared/protocol";
import {
  buildMissionStartDialogActionCopyViewState,
  buildStartDialogErrorViewState,
  buildStartDialogVoiceStatusViewState,
  resolveStartDialogControlsDisabled,
} from "../../system/start-dialog-view-state";
import type { VoiceDictationRenderState } from "../../system/voice-dictation-model";
import type { MissionStartDialogState } from "./mission-start-model";

export interface MissionStartDialogViewState {
  dialogHidden: boolean;
  promptValue: string;
  todoPathValue: string;
  projectSelectDisabled: boolean;
  projectValue: string;
  todoPathDisabled: boolean;
  modelSelectDisabled: boolean;
  modelValue: string;
  reasoningSelectDisabled: boolean;
  reasoningValue: ReasoningEffort;
  promptDisabled: boolean;
  helperText: string;
  errorHidden: boolean;
  errorText: string;
  voiceStatusHidden: boolean;
  voiceStatusText: string;
  voiceButtonDisabled: boolean;
  voiceButtonText: string;
  voiceButtonHidden: boolean;
  cancelButtonText: string;
  submitButtonText: string;
  cancelButtonDisabled: boolean;
  submitButtonDisabled: boolean;
}

export function buildMissionStartDialogViewState(options: {
  dialogOpen: boolean;
  promptDraft: string;
  todoFilePath: string;
  selectedProjectName: string;
  selectedModelId: string;
  selectedReasoningEffort: ReasoningEffort;
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
  missionStartError: string;
  voiceState: VoiceDictationRenderState;
  dialogState: MissionStartDialogState;
}): MissionStartDialogViewState {
  const controlsDisabled = resolveStartDialogControlsDisabled({
    loadingProjects: options.loadingProjects,
    loadingModels: options.loadingModels,
    submitting: options.submitting,
  });
  const actionCopyState = buildMissionStartDialogActionCopyViewState();
  const errorState = buildStartDialogErrorViewState(options.missionStartError);
  const voiceStatusState = buildStartDialogVoiceStatusViewState(options.voiceState.statusText);

  return {
    dialogHidden: !options.dialogOpen,
    promptValue: options.promptDraft,
    todoPathValue: options.todoFilePath,
    projectSelectDisabled: controlsDisabled,
    projectValue: options.selectedProjectName || "",
    todoPathDisabled: controlsDisabled,
    modelSelectDisabled: controlsDisabled,
    modelValue: options.selectedModelId || "",
    reasoningSelectDisabled: controlsDisabled,
    reasoningValue: options.selectedReasoningEffort,
    promptDisabled: options.submitting,
    helperText: options.dialogState.helperText,
    errorHidden: errorState.errorHidden,
    errorText: errorState.errorText,
    voiceStatusHidden: voiceStatusState.voiceStatusHidden,
    voiceStatusText: voiceStatusState.voiceStatusText,
    voiceButtonDisabled: options.voiceState.buttonDisabled,
    voiceButtonText: options.voiceState.buttonText,
    voiceButtonHidden: options.voiceState.buttonHidden,
    cancelButtonText: actionCopyState.cancelButtonText,
    submitButtonText: actionCopyState.submitButtonText,
    cancelButtonDisabled: options.submitting,
    submitButtonDisabled: options.dialogState.submitDisabled,
  };
}
