import { resolve } from "node:path";
import type { CodexWorkerRuntimeOptions } from "./runtimes/CodexWorkerRuntime.js";
import type { WorkerSeed } from "./store/WorkerStore.js";

const DEFAULT_CODEX_MAX_CONTEXT_TOKENS = 272_000;
const DEFAULT_BASIC_AUTH_PASSWORD = "mypassword";
const DEFAULT_BASIC_AUTH_REALM = "Overseer";

export interface BasicAuthConfig {
  enabled: boolean;
  password: string;
  realm: string;
}

export interface ServerConfig {
  basicAuth: BasicAuthConfig;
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
}

export function loadServerConfig(
  env: NodeJS.ProcessEnv = process.env,
  workingDirectory = process.cwd(),
): ServerConfig {
  const agentsApiEnabled = !!env["OPENAI_API_KEY"];
  const networkAccessEnabled = toOptionalBoolean(env["OVERSEER_CODEX_NETWORK_ACCESS"]);
  const codexRuntime: ServerConfig["codexRuntime"] = {
    workingDirectory,
    sandboxMode: toCodexSandboxMode(env["OVERSEER_CODEX_SANDBOX_MODE"]) ?? "workspace-write",
    approvalPolicy: toCodexApprovalPolicy(env["OVERSEER_CODEX_APPROVAL_POLICY"]) ?? "never",
    modelReasoningEffort: toCodexReasoningEffort(env["OVERSEER_CODEX_REASONING_EFFORT"]) ?? "high",
    maxContextTokens: toOptionalPositiveInteger(env["OVERSEER_CODEX_MAX_CONTEXT_TOKENS"]) ??
      DEFAULT_CODEX_MAX_CONTEXT_TOKENS,
  };

  if (networkAccessEnabled !== undefined) {
    codexRuntime.networkAccessEnabled = networkAccessEnabled;
  }

  const config: ServerConfig = {
    basicAuth: {
      enabled: toOptionalBoolean(env["OVERSEER_BASIC_AUTH_ENABLED"]) ?? true,
      password: env["OVERSEER_BASIC_AUTH_PASSWORD"] ?? DEFAULT_BASIC_AUTH_PASSWORD,
      realm: env["OVERSEER_BASIC_AUTH_REALM"] ?? DEFAULT_BASIC_AUTH_REALM,
    },
    statePath: resolve(workingDirectory, env["OVERSEER_STATE_PATH"] ?? ".overseer/state.json"),
    host: env["OVERSEER_SERVER_HOST"] ?? "127.0.0.1",
    port: toPort(env["OVERSEER_SERVER_PORT"], 8787),
    approvalMode: env["OVERSEER_APPROVAL_MODE"] === "strict" ? "strict" : "off",
    agentsApiEnabled,
    defaultWorkers: [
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
    ],
    codexRuntime,
  };

  const tlsCertPath = env["OVERSEER_TLS_CERT_PATH"]?.trim();
  if (tlsCertPath) {
    config.tlsCertPath = tlsCertPath;
  }

  const tlsKeyPath = env["OVERSEER_TLS_KEY_PATH"]?.trim();
  if (tlsKeyPath) {
    config.tlsKeyPath = tlsKeyPath;
  }

  return config;
}

function toPort(rawValue: string | undefined, fallback: number): number {
  if (!rawValue) {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return parsed;
}

function toCodexSandboxMode(value: string | undefined): CodexWorkerRuntimeOptions["sandboxMode"] | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (normalized === "read-only" || normalized === "workspace-write" || normalized === "danger-full-access") {
    return normalized;
  }

  return undefined;
}

function toCodexApprovalPolicy(value: string | undefined): CodexWorkerRuntimeOptions["approvalPolicy"] | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (normalized === "never" || normalized === "on-request" || normalized === "on-failure" || normalized === "untrusted") {
    return normalized;
  }

  return undefined;
}

function toCodexReasoningEffort(
  value: string | undefined,
): CodexWorkerRuntimeOptions["modelReasoningEffort"] | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (
    normalized === "minimal" ||
    normalized === "low" ||
    normalized === "medium" ||
    normalized === "high" ||
    normalized === "xhigh"
  ) {
    return normalized;
  }

  return undefined;
}

function toOptionalBoolean(value: string | undefined): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (!normalized) {
    return undefined;
  }

  if (normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on") {
    return true;
  }

  if (normalized === "0" || normalized === "false" || normalized === "no" || normalized === "off") {
    return false;
  }

  return undefined;
}

function toOptionalPositiveInteger(value: string | undefined): number | undefined {
  const normalized = value?.trim();
  if (!normalized) {
    return undefined;
  }

  const parsed = Number.parseInt(normalized, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return undefined;
  }

  return parsed;
}
