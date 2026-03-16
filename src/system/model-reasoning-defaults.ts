import type { AvailableModelOption, ReasoningEffort } from "../../shared/protocol";
import { REASONING_EFFORT_OPTIONS, resolveReasoningEffortOptions } from "./reasoning-effort-options";

export function resolvePreferredModelSelection(options: {
  availableModels: readonly AvailableModelOption[];
  currentModelId: string;
  preferredModelId: string;
  fallbackModelId: string;
}): string {
  const currentModelId = options.currentModelId.trim();
  if (currentModelId.length > 0 && options.availableModels.some((model) => model.id === currentModelId)) {
    return currentModelId;
  }

  if (options.availableModels.some((model) => model.id === options.preferredModelId)) {
    return options.preferredModelId;
  }

  return options.fallbackModelId;
}

export function resolvePreferredReasoningEffort(options: {
  availableModels: readonly AvailableModelOption[];
  selectedModelId: string;
  currentReasoningEffort: ReasoningEffort;
}): ReasoningEffort {
  const reasoningOptions = resolveReasoningEffortOptions(options.availableModels, options.selectedModelId);
  if (reasoningOptions.some((option) => option.value === options.currentReasoningEffort)) {
    return options.currentReasoningEffort;
  }

  return reasoningOptions[0]?.value ?? REASONING_EFFORT_OPTIONS[0]!.value;
}
