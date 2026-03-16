const DEFAULT_E2E_APP_URL = "http://127.0.0.1:5174";
const DEFAULT_E2E_API_URL = "http://127.0.0.1:8788";

export function resolveE2eTargetUrls(env) {
  return {
    appUrl: readEnvString(env, "E2E_APP_URL") || DEFAULT_E2E_APP_URL,
    apiUrl: readEnvString(env, "E2E_API_URL") || DEFAULT_E2E_API_URL,
  };
}

export function resolveE2eOnboardingGate(input) {
  if (!input || typeof input !== "object") {
    return "app";
  }

  const heading = typeof input.headingText === "string" ? input.headingText.toLowerCase() : "";
  if (heading.includes("set your local overseer password")) {
    return "setup";
  }
  if (heading.includes("unlock overseer")) {
    return "unlock";
  }
  return "app";
}

export function resolveE2eUnlockPassword(env) {
  const explicit = readEnvString(env, "E2E_UNLOCK_PASSWORD");
  if (explicit) {
    return explicit;
  }
  return readEnvString(env, "E2E_SETUP_PASSWORD");
}

export function resolveE2eEffectiveUnlockPassword(input) {
  if (!input || typeof input !== "object") {
    return "";
  }

  const explicit = typeof input.explicitUnlockPassword === "string" ? input.explicitUnlockPassword.trim() : "";
  if (explicit) {
    return explicit;
  }

  const setupPassword = typeof input.setupPassword === "string" ? input.setupPassword.trim() : "";
  if (!setupPassword) {
    return "";
  }

  if (input.setupPasswordProvidedByEnv || input.setupPasswordAppliedThisRun) {
    return setupPassword;
  }

  return "";
}

export function shouldTreatResetStateStatusAsSkippable(statusCode) {
  return statusCode === 401 || statusCode === 403;
}

function readEnvString(env, key) {
  if (!env || typeof env !== "object") {
    return "";
  }
  const value = env[key];
  return typeof value === "string" ? value.trim() : "";
}
