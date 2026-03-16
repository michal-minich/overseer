export type E2eOnboardingGate = "setup" | "unlock" | "app";

export function resolveE2eTargetUrls(env: Record<string, unknown> | undefined): {
  appUrl: string;
  apiUrl: string;
};

export function resolveE2eOnboardingGate(input: {
  headingText?: string;
} | undefined): E2eOnboardingGate;

export function resolveE2eUnlockPassword(env: Record<string, unknown> | undefined): string;

export function resolveE2eEffectiveUnlockPassword(input: {
  explicitUnlockPassword?: string;
  setupPassword?: string;
  setupPasswordProvidedByEnv?: boolean;
  setupPasswordAppliedThisRun?: boolean;
} | undefined): string;

export function shouldTreatResetStateStatusAsSkippable(statusCode: number): boolean;
