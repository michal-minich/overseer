export interface AgentsSmokeCredentialPolicy {
  hasCredentials: boolean;
  shouldSkip: boolean;
  skipMessage: string;
}

export interface CodexSmokeNetworkPolicy {
  shouldSkip: boolean;
  skipMessage: string;
}

export type CodexSmokeMode = "runtime" | "control-plane";

export interface CodexSmokeControlPlanePolicy {
  shouldSkip: boolean;
  skipMessage: string;
}

export function resolveAgentsSmokeCredentialPolicy(
  env: Record<string, string | undefined> = process.env,
): AgentsSmokeCredentialPolicy {
  const openAiApiKey = env["OPENAI_API_KEY"];
  if (openAiApiKey && openAiApiKey.trim().length > 0) {
    return {
      hasCredentials: true,
      shouldSkip: false,
      skipMessage: "",
    };
  }

  const strict = isStrictModeEnabled(env["SMOKE_AGENTS_REQUIRE_KEY"]);
  if (strict) {
    return {
      hasCredentials: false,
      shouldSkip: false,
      skipMessage: "",
    };
  }

  return {
    hasCredentials: false,
    shouldSkip: true,
    skipMessage: "SMOKE_AGENTS_SKIPPED_MISSING_OPENAI_API_KEY",
  };
}

export function resolveCodexSmokeNetworkPolicy(
  env: Record<string, string | undefined> = process.env,
  canReachNetworkHost: boolean,
): CodexSmokeNetworkPolicy {
  if (canReachNetworkHost) {
    return {
      shouldSkip: false,
      skipMessage: "",
    };
  }

  if (isStrictModeEnabled(env["SMOKE_CODEX_REQUIRE_NETWORK"])) {
    return {
      shouldSkip: false,
      skipMessage: "",
    };
  }

  return {
    shouldSkip: true,
    skipMessage: "SMOKE_CODEX_SKIPPED_NETWORK_UNAVAILABLE",
  };
}

export function resolveCodexSmokeMode(rawValue: string | undefined): CodexSmokeMode {
  if (typeof rawValue !== "string") {
    return "runtime";
  }

  const normalized = rawValue.trim().toLowerCase();
  if (normalized === "control-plane" || normalized === "controlplane") {
    return "control-plane";
  }

  return "runtime";
}

export function resolveCodexSmokeControlPlanePolicy(
  env: Record<string, string | undefined> = process.env,
  controlPlaneAvailable: boolean,
): CodexSmokeControlPlanePolicy {
  if (controlPlaneAvailable) {
    return {
      shouldSkip: false,
      skipMessage: "",
    };
  }

  if (isStrictModeEnabled(env["SMOKE_CODEX_REQUIRE_CONTROL_PLANE"])) {
    return {
      shouldSkip: false,
      skipMessage: "",
    };
  }

  return {
    shouldSkip: true,
    skipMessage: "SMOKE_CODEX_SKIPPED_CONTROL_PLANE_UNAVAILABLE",
  };
}

function isStrictModeEnabled(rawValue: string | undefined): boolean {
  if (typeof rawValue !== "string") {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
