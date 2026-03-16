export function resolveAgentsSmokeCredentialPolicy(env = process.env) {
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

function isStrictModeEnabled(rawValue) {
  if (typeof rawValue !== "string") {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
