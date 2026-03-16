import { resolve } from "node:path";
import type { CodexWorkerRuntimeOptions } from "./runtimes/CodexRuntimeRequest.js";
import { readSetupStatePasswordSync } from "./setup/setup.js";
import type { WorkerSeed } from "./store/WorkerStore.js";

const DEFAULT_CODEX_MAX_CONTEXT_TOKENS = 272_000;
const DEFAULT_BASIC_AUTH_REALM = "Overseer";

export interface BasicAuthConfig {
  enabled: boolean;
  password: string;
  realm: string;
  source: "disabled" | "env" | "setup-state" | "onboarding" | "missing";
  setupRequired: boolean;
  setupReason?: "missing-basic-auth-password";
}

export interface ServerConfig {
  basicAuth: BasicAuthConfig;
  setupStatePath: string;
  statePath: string;
  host: string;
  port: number;
  tlsCertPath?: string;
  tlsKeyPath?: string;
  approvalMode: "off" | "strict";
  agentsApiEnabled: boolean;
  defaultWorkers: readonly WorkerSeed[];
  codexRuntime: Required<Pick<CodexWorkerRuntimeOptions, "workingDirectory" | "maxContextTokens">> &
  Omit<CodexWorkerRuntimeOptions, "workingDirectory" | "maxContextTokens">;
  warnings: readonly string[];
}

type CodexSandboxMode = Exclude<CodexWorkerRuntimeOptions["sandboxMode"], undefined>;
type CodexApprovalPolicy = Exclude<CodexWorkerRuntimeOptions["approvalPolicy"], undefined>;
type CodexReasoningEffort = Exclude<CodexWorkerRuntimeOptions["modelReasoningEffort"], undefined>;
type ApprovalMode = ServerConfig["approvalMode"];

const CODEX_SANDBOX_MODES = ["read-only", "workspace-write", "danger-full-access"] as const satisfies ReadonlyArray<CodexSandboxMode>;
const CODEX_APPROVAL_POLICIES = ["never", "on-request", "on-failure", "untrusted"] as const satisfies ReadonlyArray<CodexApprovalPolicy>;
const CODEX_REASONING_EFFORTS = ["minimal", "low", "medium", "high", "xhigh"] as const satisfies ReadonlyArray<CodexReasoningEffort>;
const APPROVAL_MODES = ["off", "strict"] as const satisfies ReadonlyArray<ApprovalMode>;

export function loadServerConfig(
  env: NodeJS.ProcessEnv = process.env,
  workingDirectory = process.cwd(),
): ServerConfig {
  const warnings: string[] = [];
  const agentsApiEnabled = Boolean(env["OPENAI_API_KEY"]);
  const setupStatePath = resolve(workingDirectory, env["OVERSEER_SETUP_STATE_PATH"] ?? ".overseer/setup-state.json");

  const config: ServerConfig = {
    basicAuth: buildBasicAuthConfig(env, setupStatePath, warnings),
    setupStatePath,
    statePath: resolve(workingDirectory, env["OVERSEER_STATE_PATH"] ?? ".overseer/state.json"),
    host: readOptionalTrimmed(env["OVERSEER_SERVER_HOST"]) ?? "127.0.0.1",
    port: toPort(env, "OVERSEER_SERVER_PORT", 8787, warnings),
    approvalMode: toOptionalEnum(env, "OVERSEER_APPROVAL_MODE", APPROVAL_MODES, warnings) ?? "off",
    agentsApiEnabled,
    defaultWorkers: buildDefaultWorkers(agentsApiEnabled),
    codexRuntime: buildCodexRuntimeConfig(env, workingDirectory, warnings),
    warnings,
  };

  applyTlsConfig(config, env, warnings);
  return config;
}

function toPort(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  warnings: string[],
): number {
  const parsed = toOptionalPositiveInteger(env, key, warnings);
  if (!parsed) {
    return fallback;
  }

  if (parsed > 65_535) {
    warnInvalidValue(env, key, `must be a positive integer between 1 and 65535; using ${fallback}`, warnings);
    return fallback;
  }

  return parsed;
}

function toOptionalBoolean(
  env: NodeJS.ProcessEnv,
  key: string,
  warnings?: string[],
): boolean | undefined {
  const normalized = normalizeRawValue(env[key]);
  if (!normalized) {
    return undefined;
  }

  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
    return true;
  }

  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") {
    return false;
  }

  warnInvalidValue(
    env,
    key,
    "must be one of: 1, true, yes, on, 0, false, no, off; ignoring it",
    warnings,
  );
  return undefined;
}

function toOptionalPositiveInteger(
  env: NodeJS.ProcessEnv,
  key: string,
  warnings?: string[],
): number | undefined {
  const normalized = readOptionalTrimmed(env[key]);
  if (!normalized) {
    return undefined;
  }

  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    warnInvalidValue(env, key, "must be a positive integer; ignoring it", warnings);
    return undefined;
  }

  return parsed;
}

function buildBasicAuthConfig(env: NodeJS.ProcessEnv, setupStatePath: string, warnings: string[]): BasicAuthConfig {
  const enabled = toOptionalBoolean(env, "OVERSEER_BASIC_AUTH_ENABLED", warnings) ?? true;
  const envPassword = normalizeBasicAuthPassword(readOptionalTrimmed(env["OVERSEER_BASIC_AUTH_PASSWORD"]), warnings);
  const persistedPassword = readSetupStatePasswordSync(setupStatePath);
  const password = envPassword ?? persistedPassword ?? "";

  if (!enabled) {
    return {
      enabled: false,
      password,
      realm: readOptionalTrimmed(env["OVERSEER_BASIC_AUTH_REALM"]) ?? DEFAULT_BASIC_AUTH_REALM,
      source: "disabled",
      setupRequired: false,
    };
  }

  const source = envPassword
    ? "env"
    : persistedPassword
    ? "setup-state"
    : "missing";

  return {
    enabled,
    password,
    realm: readOptionalTrimmed(env["OVERSEER_BASIC_AUTH_REALM"]) ?? DEFAULT_BASIC_AUTH_REALM,
    source,
    setupRequired: source === "missing",
    ...(source === "missing" ? { setupReason: "missing-basic-auth-password" as const } : {}),
  };
}

function buildDefaultWorkers(agentsApiEnabled: boolean): readonly WorkerSeed[] {
  return [
    {
      id: "coder-1",
      type: "coder",
      runtime: "codex-subscription",
      status: "idle",
    },
    {
      id: "researcher-1",
      type: "researcher",
      runtime: "codex-subscription",
      status: "idle",
    },
    {
      id: "automation-1",
      type: "automation",
      runtime: "local-runtime",
      status: "offline",
    },
    {
      id: "general-api-1",
      type: "general",
      runtime: "agents-api",
      status: agentsApiEnabled ? "idle" : "offline",
    },
  ];
}

function buildCodexRuntimeConfig(
  env: NodeJS.ProcessEnv,
  workingDirectory: string,
  warnings: string[],
): ServerConfig["codexRuntime"] {
  const codexRuntime: ServerConfig["codexRuntime"] = {
    workingDirectory,
    sandboxMode: toOptionalEnum(env, "OVERSEER_CODEX_SANDBOX_MODE", CODEX_SANDBOX_MODES, warnings) ?? "workspace-write",
    approvalPolicy: toOptionalEnum(env, "OVERSEER_CODEX_APPROVAL_POLICY", CODEX_APPROVAL_POLICIES, warnings) ?? "never",
    modelReasoningEffort: toOptionalEnum(env, "OVERSEER_CODEX_REASONING_EFFORT", CODEX_REASONING_EFFORTS, warnings) ?? "medium",
    maxContextTokens: toOptionalPositiveInteger(env, "OVERSEER_CODEX_MAX_CONTEXT_TOKENS", warnings) ??
      DEFAULT_CODEX_MAX_CONTEXT_TOKENS,
  };

  const networkAccessEnabled = toOptionalBoolean(env, "OVERSEER_CODEX_NETWORK_ACCESS", warnings);
  if (networkAccessEnabled !== undefined) {
    codexRuntime.networkAccessEnabled = networkAccessEnabled;
  }

  return codexRuntime;
}

function applyTlsConfig(config: ServerConfig, env: NodeJS.ProcessEnv, warnings: string[]): void {
  const tlsCertPath = readOptionalTrimmed(env["OVERSEER_TLS_CERT_PATH"]);
  if (tlsCertPath) {
    config.tlsCertPath = tlsCertPath;
  }

  const tlsKeyPath = readOptionalTrimmed(env["OVERSEER_TLS_KEY_PATH"]);
  if (tlsKeyPath) {
    config.tlsKeyPath = tlsKeyPath;
  }

  if ((tlsCertPath && !tlsKeyPath) || (!tlsCertPath && tlsKeyPath)) {
    warnings.push(
      "TLS requires both OVERSEER_TLS_CERT_PATH and OVERSEER_TLS_KEY_PATH; falling back to plain HTTP until both are set.",
    );
  }
}

function toOptionalEnum<T extends string>(
  env: NodeJS.ProcessEnv,
  key: string,
  allowedValues: readonly T[],
  warnings?: string[],
): T | undefined {
  const normalized = normalizeRawValue(env[key]);
  if (!normalized) {
    return undefined;
  }

  if (isOneOf(normalized, allowedValues)) {
    return normalized;
  }

  warnInvalidValue(env, key, `must be one of: ${allowedValues.join(", ")}; ignoring it`, warnings);
  return undefined;
}

function isOneOf<T extends string>(value: string, allowedValues: readonly T[]): value is T {
  return (allowedValues as readonly string[]).includes(value);
}

function normalizeRawValue(value: string | undefined): string | undefined {
  return value?.trim().toLowerCase();
}

function readOptionalTrimmed(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function normalizeBasicAuthPassword(value: string | undefined, warnings?: string[]): string | undefined {
  if (!value) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  if (
    normalized === "change-me-local-password" ||
    normalized === "change-me" ||
    normalized === "changeme" ||
    normalized === "replace-me"
  ) {
    warnings?.push(
      "OVERSEER_BASIC_AUTH_PASSWORD is set to a placeholder value; ignoring it and starting in first-run setup mode.",
    );
    return undefined;
  }

  return value;
}

function warnInvalidValue(
  env: NodeJS.ProcessEnv,
  key: string,
  detail: string,
  warnings?: string[],
): void {
  const rawValue = readOptionalTrimmed(env[key]);
  if (!warnings || !rawValue) {
    return;
  }

  warnings.push(`${key}=${JSON.stringify(rawValue)} ${detail}.`);
}
