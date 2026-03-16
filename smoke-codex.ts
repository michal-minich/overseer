import { Codex } from "@openai/codex-sdk";
import { canReachTcpHost, parsePositiveInt } from "./server/smoke/network-reachability.js";
import { canReachControlPlaneHealth, parseControlPlaneTimeout } from "./server/smoke/control-plane-health.js";
import {
  resolveCodexSmokeControlPlanePolicy,
  resolveCodexSmokeMode,
  resolveCodexSmokeNetworkPolicy,
} from "./server/smoke/smoke.js";

const SMOKE_TIMEOUT_MS = parsePositiveInt(process.env["SMOKE_CODEX_TIMEOUT_MS"], 15_000);
const NETWORK_HOST = process.env["SMOKE_CODEX_NETWORK_HOST"] || "api.openai.com";
const NETWORK_PORT = parsePositiveInt(process.env["SMOKE_CODEX_NETWORK_PORT"], 443);
const NETWORK_TIMEOUT_MS = parsePositiveInt(process.env["SMOKE_CODEX_NETWORK_TIMEOUT_MS"], 1_500);
const API_URL = process.env["SMOKE_CODEX_API_URL"] || "http://127.0.0.1:8787";
const API_TIMEOUT_MS = parseControlPlaneTimeout(process.env["SMOKE_CODEX_API_TIMEOUT_MS"]);
const mode = resolveCodexSmokeMode(process.env["SMOKE_CODEX_MODE"]);

const reachable = await canReachTcpHost(NETWORK_HOST, NETWORK_PORT, NETWORK_TIMEOUT_MS);
const networkPolicy = resolveCodexSmokeNetworkPolicy(process.env, reachable);
if (networkPolicy.shouldSkip) {
  console.log(networkPolicy.skipMessage);
  process.exit(0);
}

if (mode === "control-plane") {
  const controlPlaneReady = await canReachControlPlaneHealth(API_URL, API_TIMEOUT_MS);
  const controlPlanePolicy = resolveCodexSmokeControlPlanePolicy(process.env, controlPlaneReady);
  if (controlPlanePolicy.shouldSkip) {
    console.log(controlPlanePolicy.skipMessage);
    process.exit(0);
  }

  if (!controlPlaneReady) {
    throw new Error(
      `smoke:codex control-plane health check failed for ${API_URL}/api/health`,
    );
  }
}

const codex = new Codex();
const thread = codex.startThread({ workingDirectory: process.cwd() });
const controller = new AbortController();
const timeout = setTimeout(() => {
  controller.abort();
}, SMOKE_TIMEOUT_MS);

try {
  const turn = await thread.run("Reply with exactly: SUBSCRIPTION_OK", {
    signal: controller.signal,
  });
  const response = (turn.finalResponse || "").trim();
  if (response !== "SUBSCRIPTION_OK") {
    throw new Error(`Unexpected smoke response: ${JSON.stringify(response)}`);
  }

  console.log(response);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (controller.signal.aborted) {
    console.error(`smoke:codex timed out after ${SMOKE_TIMEOUT_MS}ms`);
    process.exitCode = 1;
  } else {
    console.error(`smoke:codex failed: ${message}`);
    process.exitCode = 1;
  }
} finally {
  clearTimeout(timeout);
}
