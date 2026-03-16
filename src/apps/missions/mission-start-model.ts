export interface MissionStartDialogState {
  submitDisabled: boolean;
  helperText: string;
}

export type MissionStartDraftResolution =
  | {
      ok: true;
      prompt: string;
      projectName: string;
      todoFilePath: string;
      model: string;
      reasoningEffort: "low" | "medium" | "high" | "xhigh";
    }
  | {
      ok: false;
      message: string;
      focusTarget: "prompt" | "project" | "todoFilePath" | "model" | "reasoningEffort";
    };

export function resolveMissionStartDraft(
  promptDraft: string,
  selectedProjectName: string,
  todoFilePathDraft: string,
  selectedModel: string,
  selectedReasoningEffort: "low" | "medium" | "high" | "xhigh",
): MissionStartDraftResolution {
  const prompt = promptDraft.trim();
  const todoFilePath = normalizeMissionTodoFilePath(todoFilePathDraft);
  if (!prompt) {
    return {
      ok: false,
      message: "Write the initial mission prompt first.",
      focusTarget: "prompt",
    };
  }

  if (!todoFilePath) {
    return {
      ok: false,
      message: "Choose a relative todo file path inside the project.",
      focusTarget: "todoFilePath",
    };
  }

  if (!selectedProjectName.trim()) {
    return {
      ok: false,
      message: "Choose a project name first.",
      focusTarget: "project",
    };
  }

  if (!selectedModel.trim()) {
    return {
      ok: false,
      message: "Choose a model first.",
      focusTarget: "model",
    };
  }

  return {
    ok: true,
    prompt,
    projectName: selectedProjectName.trim(),
    todoFilePath,
    model: selectedModel.trim(),
    reasoningEffort: selectedReasoningEffort,
  };
}

export function buildMissionStartDialogState(options: {
  promptDraft: string;
  selectedProjectName: string;
  todoFilePath: string;
  selectedModel: string;
  selectedReasoningEffort: "low" | "medium" | "high" | "xhigh";
  loadingProjects: boolean;
  loadingModels: boolean;
  submitting: boolean;
}): MissionStartDialogState {
  const submitDisabled =
    options.submitting
    || options.loadingProjects
    || options.loadingModels
    || !normalizeMissionTodoFilePath(options.todoFilePath)
    || !options.selectedProjectName.trim()
    || !options.selectedModel.trim()
    || !options.promptDraft.trim();

  if (options.submitting) {
    return {
      submitDisabled,
      helperText: "Starting mission and resolving the project directory.",
    };
  }

  if (options.loadingProjects) {
    return {
      submitDisabled,
      helperText: "Loading known projects.",
    };
  }

  if (options.loadingModels) {
    return {
      submitDisabled,
      helperText: "Loading available models.",
    };
  }

  if (!normalizeMissionTodoFilePath(options.todoFilePath)) {
    return {
      submitDisabled,
      helperText: "Use a relative todo file path like docs/todo.md.",
    };
  }

  if (!options.selectedProjectName.trim()) {
    return {
      submitDisabled,
      helperText: "Choose a project name. New names create the monthly project folder automatically.",
    };
  }

  if (!options.selectedModel.trim()) {
    return {
      submitDisabled,
      helperText: "Choose the model for the first mission cycle.",
    };
  }

  if (!options.selectedReasoningEffort) {
    return {
      submitDisabled,
      helperText: "Choose the reasoning effort for the first mission cycle.",
    };
  }

  if (!options.promptDraft.trim()) {
    return {
      submitDisabled,
      helperText: "Write the initial mission prompt for this project.",
    };
  }

  return {
    submitDisabled,
    helperText: "Mission will start with auto approvals in the selected project directory using the chosen model and reasoning effort.",
  };
}

function normalizeMissionTodoFilePath(candidate: string): string | undefined {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return undefined;
  }

  const slashNormalized = trimmed.replace(/\\/g, "/");
  if (
    slashNormalized.startsWith("/")
    || /^[a-zA-Z]:\//.test(slashNormalized)
    || slashNormalized.startsWith("//")
  ) {
    return undefined;
  }

  const normalized = slashNormalized.replace(/^\.\/+/, "");
  if (!normalized || normalized.endsWith("/")) {
    return undefined;
  }

  if (normalized.startsWith("../") || normalized.includes("/../")) {
    return undefined;
  }

  return normalized;
}
