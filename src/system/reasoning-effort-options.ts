import type { AvailableModelOption, ReasoningEffort } from "../../shared/protocol";

export interface ReasoningEffortOption {
  value: ReasoningEffort;
  label: string;
}

export const REASONING_EFFORT_OPTIONS: readonly ReasoningEffortOption[] = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "X-High" },
];

export function resolveReasoningEffortOptions(
  models: readonly AvailableModelOption[],
  selectedModelId: string,
): readonly ReasoningEffortOption[] {
  const selectedModel = models.find((model) => model.id === selectedModelId);
  const allowed = selectedModel?.supportedReasoningEfforts ?? [];
  if (allowed.length === 0) {
    return REASONING_EFFORT_OPTIONS;
  }

  const allowedSet = new Set<ReasoningEffort>(allowed);
  const filtered = REASONING_EFFORT_OPTIONS.filter((option) => allowedSet.has(option.value));
  return filtered.length > 0 ? filtered : REASONING_EFFORT_OPTIONS;
}
