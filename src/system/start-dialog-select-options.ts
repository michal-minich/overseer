import type { AvailableModelOption } from "../../shared/protocol";
import { buildModelOptions, type ModelOption } from "./model-options";
import { buildProjectOptions, type ProjectOption } from "./project-options";

export interface StartDialogSelectRenderState<TOption extends { value: string; label: string }> {
  options: TOption[];
  value: string;
}

export function buildStartDialogProjectSelectRenderState(
  projectNames: Iterable<string>,
  selectedProjectName: string,
): StartDialogSelectRenderState<ProjectOption> {
  return {
    options: buildProjectOptions(projectNames),
    value: selectedProjectName || "",
  };
}

export function buildStartDialogModelSelectRenderState(options: {
  availableModels: readonly AvailableModelOption[];
  selectedModelId: string;
  includeCurrentSelectionLabel?: string;
}): StartDialogSelectRenderState<ModelOption> {
  const modelOptions = buildModelOptions(options.availableModels);
  const selectedModelId = options.selectedModelId.trim();
  if (
    selectedModelId.length > 0
    && typeof options.includeCurrentSelectionLabel === "string"
    && !modelOptions.some((option) => option.value === selectedModelId)
  ) {
    modelOptions.splice(1, 0, {
      value: selectedModelId,
      label: `${selectedModelId} ${options.includeCurrentSelectionLabel}`.trim(),
    });
  }

  return {
    options: modelOptions,
    value: options.selectedModelId || "",
  };
}
