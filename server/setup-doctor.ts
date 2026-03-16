import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { loadServerConfig } from "./config.js";
import { loadLocalEnvironment } from "./load-local-environment.js";
import {
  evaluateAgentsApiReadiness,
  evaluateCodexLogin,
  evaluateCodexControlPlaneReadiness,
  evaluateCodexNetworkReadiness,
  evaluateFrontendApiBase,
  evaluateGitIndexWriteReadiness,
  evaluateRemoteAuthReadiness,
  evaluateLoopbackBindReadiness,
  evaluateLocalEnvironment,
  evaluateNodeVersion,
  summarizeSetupDoctorChecks,
  type SetupDoctorCheck,
} from "./setup-doctor-model.js";
import {
  canListenOnLoopback,
  shouldRequireLocalhostBind,
} from "./network-bind-capability.js";
import { canReachTcpHost, parsePositiveInt } from "./smoke/network-reachability.js";
import { canReachControlPlaneHealth, parseControlPlaneTimeout } from "./smoke/control-plane-health.js";
import { resolveCodexSmokeMode } from "./smoke/smoke.js";
import {
  canWriteGitIndexLock,
  shouldRequireGitIndexWrite,
} from "./git-index-write-capability.js";

void main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});

async function main(): Promise<void> {
  const workingDirectory = process.cwd();
  const loadedEnvironmentFiles = loadLocalEnvironment(workingDirectory);
  const expectedNodeMajor = readExpectedNodeMajor(workingDirectory) ?? 22;
  const codexAuthPath = resolve(homedir(), ".codex/auth.json");
  const codexCliOnPath = isCommandAvailable("codex", ["--version"]);
  const serverConfig = loadServerConfig(process.env, workingDirectory);
  const loopbackBindAvailable = await canListenOnLoopback();
  const codexNetworkHost = process.env["SMOKE_CODEX_NETWORK_HOST"] || "api.openai.com";
  const codexNetworkPort = parsePositiveInt(process.env["SMOKE_CODEX_NETWORK_PORT"], 443);
  const codexNetworkTimeoutMs = parsePositiveInt(process.env["SMOKE_CODEX_NETWORK_TIMEOUT_MS"], 1_500);
  const codexSmokeMode = resolveCodexSmokeMode(process.env["SMOKE_CODEX_MODE"]);
  const codexControlPlaneApiUrl = process.env["SMOKE_CODEX_API_URL"] || "http://127.0.0.1:8787";
  const codexControlPlaneTimeoutMs = parseControlPlaneTimeout(process.env["SMOKE_CODEX_API_TIMEOUT_MS"]);
  const codexNetworkReachable = await canReachTcpHost(
    codexNetworkHost,
    codexNetworkPort,
    codexNetworkTimeoutMs,
  );
  const codexControlPlaneReachable = codexSmokeMode === "control-plane"
    ? await canReachControlPlaneHealth(codexControlPlaneApiUrl, codexControlPlaneTimeoutMs)
    : false;
  const gitIndexWriteAvailable = await canWriteGitIndexLock(workingDirectory);
  const requireLocalhostBind = shouldRequireLocalhostBind(process.env);
  const requireCodexNetwork = isStrictModeEnabled(process.env["SMOKE_CODEX_REQUIRE_NETWORK"]);
  const requireCodexControlPlane = isStrictModeEnabled(process.env["SMOKE_CODEX_REQUIRE_CONTROL_PLANE"]);
  const requireGitIndexWrite = shouldRequireGitIndexWrite(process.env);
  const requireAgentsApiKey = isStrictModeEnabled(process.env["SMOKE_AGENTS_REQUIRE_KEY"]);

  const checks: readonly SetupDoctorCheck[] = [
    evaluateNodeVersion(process.versions.node, expectedNodeMajor),
    evaluateLocalEnvironment(loadedEnvironmentFiles.length > 0),
    evaluateCodexLogin(existsSync(codexAuthPath), codexCliOnPath),
    evaluateCodexNetworkReadiness({
      canReachCodexNetworkHost: codexNetworkReachable,
      requireCodexNetwork,
      host: codexNetworkHost,
      port: codexNetworkPort,
    }),
    evaluateCodexControlPlaneReadiness({
      codexSmokeMode,
      canReachControlPlaneHealth: codexControlPlaneReachable,
      requireCodexControlPlane,
      apiUrl: codexControlPlaneApiUrl,
    }),
    evaluateGitIndexWriteReadiness({
      canWriteGitIndexLock: gitIndexWriteAvailable,
      requireGitIndexWrite,
    }),
    evaluateAgentsApiReadiness(Boolean(process.env["OPENAI_API_KEY"]), {
      requireApiKey: requireAgentsApiKey,
    }),
    evaluateLoopbackBindReadiness({
      canListenOnLoopback: loopbackBindAvailable,
      requireLocalhostBind,
    }),
    evaluateFrontendApiBase(process.env["VITE_OVERSEER_API_URL"]),
    evaluateRemoteAuthReadiness({
      apiBaseUrl: process.env["VITE_OVERSEER_API_URL"],
      basicAuthEnabled: serverConfig.basicAuth.enabled,
      basicAuthSetupRequired: serverConfig.basicAuth.setupRequired,
      basicAuthSource: serverConfig.basicAuth.source,
    }),
  ];

  const summary = summarizeSetupDoctorChecks(checks);

  console.log("[doctor] Overseer local setup check");
  console.log(`[doctor] cwd: ${workingDirectory}`);
  console.log(
    loadedEnvironmentFiles.length > 0
      ? `[doctor] loaded env files: ${loadedEnvironmentFiles.map((file) => file.label).join(", ")} (precedence: shell > .env.local > .env)`
      : "[doctor] loaded env files: none",
  );
  console.log("");

  for (const check of checks) {
    const marker = toStatusMarker(check.status);
    const optionalLabel = check.optional ? " [optional]" : "";
    console.log(`${marker} ${check.label}${optionalLabel}: ${check.summary}`);
    if (check.detail) {
      console.log(`  ${check.detail}`);
    }
  }

  console.log("");

  if (summary.ok) {
    console.log(summary.hasWarnings ? "[doctor] READY WITH WARNINGS" : "[doctor] READY");
    console.log("[doctor] next: run `npm run dev:full` and `npm run smoke:codex` for a live runtime check.");
    process.exitCode = 0;
    return;
  }

  console.log("[doctor] NOT READY");
  console.log("[doctor] fix the failing checks above, then run `npm run doctor` again.");
  process.exitCode = 1;
}

function readExpectedNodeMajor(workingDirectory: string): number | undefined {
  const nvmrcPath = resolve(workingDirectory, ".nvmrc");
  if (!existsSync(nvmrcPath)) {
    return undefined;
  }

  const rawValue = readFileSync(nvmrcPath, "utf8").trim();
  const parsed = Number.parseInt(rawValue, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function isCommandAvailable(command: string, args: readonly string[]): boolean {
  const result = spawnSync(command, args, {
    stdio: "ignore",
  });

  return !result.error;
}

function toStatusMarker(status: SetupDoctorCheck["status"]): string {
  switch (status) {
    case "pass":
      return "✓";
    case "warn":
      return "!";
    case "fail":
      return "✗";
  }
}

function isStrictModeEnabled(rawValue: string | undefined): boolean {
  if (typeof rawValue !== "string") {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
