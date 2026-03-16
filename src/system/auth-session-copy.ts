export function describeAuthStatusLoading(): string {
  return "Loading auth status...";
}

export function describeAuthStatusSummary(options: {
  authenticated: boolean;
  passwordSource: string;
}): string {
  const sessionText = options.authenticated ? "Session unlocked" : "Session locked";
  return `${sessionText} · Password source: ${options.passwordSource}`;
}

export function describeAuthStatusLoadFailure(errorMessage: string): string {
  return `Failed to load auth status: ${errorMessage}`;
}

export function describeUnauthorizedSessionLockedGuidance(): string {
  return "Session locked. Unlock again with your Overseer password.";
}
