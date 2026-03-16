export interface TaskStartDialogState {
  submitDisabled: boolean;
  helperText: string;
}

interface TaskStartDialogPredicates {
  submitting: boolean;
  continuationMode: boolean;
  projectsLoading: boolean;
  modelsLoading: boolean;
  projectSelected: boolean;
  modelSelected: boolean;
  reasoningSelected: boolean;
  promptPresent: boolean;
}

export type TaskStartDraftResolution =
  | {
      ok: true;
      prompt: string;
      projectName?: string | undefined;
      continueSessionId?: string | undefined;
      model?: string | undefined;
      reasoningEffort?: "low" | "medium" | "high" | "xhigh" | undefined;
    }
  | {
      ok: false;
      message: string;
      focusTarget: "prompt" | "project" | "model" | "reasoningEffort";
    };

export function resolveTaskStartDraft(
  promptDraft: string,
  selectedProjectName: string,
  selectedModel: string,
  selectedReasoningEffort: "low" | "medium" | "high" | "xhigh",
  continueSessionId?: string,
): TaskStartDraftResolution {
  const prompt = promptDraft.trim();
  const model = selectedModel.trim();
  if (!prompt) {
    return {
      ok: false,
      message: "Write the task prompt first.",
      focusTarget: "prompt",
    };
  }

  if (!model) {
    return {
      ok: false,
      message: "Choose a model first.",
      focusTarget: "model",
    };
  }

  if (continueSessionId) {
    return {
      ok: true,
      prompt,
      continueSessionId,
      model,
      reasoningEffort: selectedReasoningEffort,
    };
  }

  if (!selectedProjectName.trim()) {
    return {
      ok: false,
      message: "Choose a project name first.",
      focusTarget: "project",
    };
  }

  return {
    ok: true,
    prompt,
    projectName: selectedProjectName.trim(),
    model,
    reasoningEffort: selectedReasoningEffort,
  };
}

export function buildTaskStartDialogState(options: {
  promptDraft: string;
  selectedProjectName: string;
  selectedModel: string;
  selectedReasoningEffort: "low" | "medium" | "high" | "xhigh";
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
  continueSessionId?: string;
}): TaskStartDialogState {
  const predicates = buildTaskStartDialogPredicates(options);
  return {
    submitDisabled: isTaskStartSubmitDisabled(predicates),
    helperText: resolveTaskStartDialogHelperText(predicates),
  };
}

function buildTaskStartDialogPredicates(options: {
  promptDraft: string;
  selectedProjectName: string;
  selectedModel: string;
  selectedReasoningEffort: "low" | "medium" | "high" | "xhigh";
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
  continueSessionId?: string;
}): TaskStartDialogPredicates {
  return {
    submitting: options.submitting,
    continuationMode: isTaskStartContinuationMode(options.continueSessionId),
    projectsLoading: options.loadingProjects,
    modelsLoading: options.loadingModels,
    projectSelected: hasTaskStartProjectSelection(options.selectedProjectName),
    modelSelected: hasTaskStartModelSelection(options.selectedModel),
    reasoningSelected: hasTaskStartReasoningSelection(options.selectedReasoningEffort),
    promptPresent: hasTaskStartPrompt(options.promptDraft),
  };
}

function isTaskStartSubmitDisabled(predicates: TaskStartDialogPredicates): boolean {
  if (predicates.submitting || !predicates.promptPresent || predicates.modelsLoading || !predicates.modelSelected) {
    return true;
  }

  if (!predicates.continuationMode && (predicates.projectsLoading || !predicates.projectSelected)) {
    return true;
  }

  return false;
}

function resolveTaskStartDialogHelperText(predicates: TaskStartDialogPredicates): string {
  if (predicates.submitting) {
    return predicates.continuationMode
      ? "Queueing follow-up task in the current session."
      : "Queueing task and resolving the project directory.";
  }

  if (predicates.continuationMode) {
    return "";
  }

  if (predicates.projectsLoading) {
    return "Loading known projects.";
  }

  if (predicates.modelsLoading) {
    return "Loading available models.";
  }

  if (!predicates.projectSelected) {
    return "";
  }

  if (!predicates.modelSelected) {
    return "Choose the model for this task.";
  }

  if (!predicates.reasoningSelected) {
    return "Choose the reasoning effort for this task.";
  }

  if (!predicates.promptPresent) {
    return "Write the task prompt for this project.";
  }

  return "Task will be queued in the selected project directory using the chosen model and reasoning effort.";
}

function isTaskStartContinuationMode(continueSessionId: string | undefined): boolean {
  return typeof continueSessionId === "string" && continueSessionId.trim().length > 0;
}

function hasTaskStartProjectSelection(selectedProjectName: string): boolean {
  return selectedProjectName.trim().length > 0;
}

function hasTaskStartModelSelection(selectedModel: string): boolean {
  return selectedModel.trim().length > 0;
}

function hasTaskStartReasoningSelection(selectedReasoningEffort: "low" | "medium" | "high" | "xhigh"): boolean {
  return selectedReasoningEffort.trim().length > 0;
}

function hasTaskStartPrompt(promptDraft: string): boolean {
  return promptDraft.trim().length > 0;
}
