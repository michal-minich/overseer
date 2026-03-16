export interface OnboardingAuthSubmitKeyInput {
  key: string;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}

export function shouldSubmitOnboardingAuthFormWithKey(
  input: OnboardingAuthSubmitKeyInput,
): boolean {
  if (input.defaultPrevented || input.isComposing) {
    return false;
  }

  return input.key === "Enter" || input.key === "NumpadEnter";
}
