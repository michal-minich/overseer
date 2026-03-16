export interface SetupDoctorCheck {
  id:
    | "node"
    | "env"
    | "codex"
    | "codex-network"
    | "codex-control-plane"
    | "git-index-write"
    | "agents"
    | "bind"
    | "api-base"
    | "remote-auth";
  label: string;
  status: "pass" | "warn" | "fail";
  summary: string;
  detail?: string;
  optional?: boolean;
}

export interface SetupDoctorSummary {
  ok: boolean;
  hasWarnings: boolean;
}

export function evaluateNodeVersion(currentVersion: string, expectedMajor: number): SetupDoctorCheck {
  const currentMajor = parseNodeMajorVersion(currentVersion);

  if (currentMajor === undefined) {
    return {
      id: "node",
      label: "Node version",
      status: "fail",
      summary: `Could not parse current Node version (${currentVersion}).`,
      detail: `Expected Node ${expectedMajor}.x for this repo.`,
    };
  }

  if (currentMajor !== expectedMajor) {
    return {
      id: "node",
      label: "Node version",
      status: "fail",
      summary: `Running Node ${currentVersion}; expected ${expectedMajor}.x.`,
      detail: "Switch Node versions before starting Overseer.",
    };
  }

  return {
    id: "node",
    label: "Node version",
    status: "pass",
    summary: `Running supported Node ${currentVersion}.`,
  };
}

export function evaluateLocalEnvironment(hasLocalEnvironmentFile: boolean): SetupDoctorCheck {
  if (hasLocalEnvironmentFile) {
    return {
      id: "env",
      label: "Local env",
      status: "pass",
      summary: "Found local env file (.env.local or .env).",
    };
  }

  return {
    id: "env",
    label: "Local env",
    status: "fail",
    summary: "No .env.local or .env file found in the repo root.",
    detail: "Run `npm run setup:local` to scaffold `.env.local` from `.env.example`.",
  };
}

export function evaluateCodexLogin(hasCodexAuth: boolean, codexCliOnPath: boolean): SetupDoctorCheck {
  if (!hasCodexAuth) {
    return {
      id: "codex",
      label: "Codex login",
      status: "fail",
      summary: "No local Codex auth session found.",
      detail: "Run `codex login` on this machine before using the default Codex-backed workers.",
    };
  }

  if (!codexCliOnPath) {
    return {
      id: "codex",
      label: "Codex login",
      status: "pass",
      summary: "Found a local Codex auth session (~/.codex/auth.json).",
      detail: "The `codex` command is not on PATH in this shell, so if login refresh is needed, open a shell where Codex CLI is installed.",
    };
  }

  return {
    id: "codex",
    label: "Codex login",
    status: "pass",
    summary: "Found a local Codex auth session and Codex CLI is on PATH.",
  };
}

export function evaluateAgentsApiReadiness(
  hasApiKey: boolean,
  options: {
    requireApiKey?: boolean;
  } = {},
): SetupDoctorCheck {
  if (hasApiKey) {
    return {
      id: "agents",
      label: "Agents API",
      status: "pass",
      summary: "OPENAI_API_KEY is set; optional Agents runtime should be available.",
      optional: true,
    };
  }

  if (options.requireApiKey) {
    return {
      id: "agents",
      label: "Agents API",
      status: "fail",
      summary: "OPENAI_API_KEY is not set while SMOKE_AGENTS_REQUIRE_KEY is enabled.",
      detail: "Set OPENAI_API_KEY or disable SMOKE_AGENTS_REQUIRE_KEY before running strict agents smoke checks.",
    };
  }

  return {
    id: "agents",
    label: "Agents API",
    status: "warn",
    summary: "OPENAI_API_KEY is not set; optional Agents runtime will stay offline.",
    detail: "This is fine if you only want the default Codex-backed workflow.",
    optional: true,
  };
}

export function evaluateLoopbackBindReadiness(input: {
  canListenOnLoopback: boolean;
  requireLocalhostBind: boolean;
}): SetupDoctorCheck {
  if (input.canListenOnLoopback) {
    return {
      id: "bind",
      label: "Localhost bind",
      status: "pass",
      summary: "Loopback bind capability is available for API and localhost browser checks.",
    };
  }

  if (input.requireLocalhostBind) {
    return {
      id: "bind",
      label: "Localhost bind",
      status: "fail",
      summary: "Loopback bind is unavailable while OVERSEER_REQUIRE_LOCALHOST_BIND is enabled.",
      detail: "Run verification on a host that allows localhost bind or disable OVERSEER_REQUIRE_LOCALHOST_BIND.",
    };
  }

  return {
    id: "bind",
    label: "Localhost bind",
    status: "warn",
    summary: "Loopback bind is unavailable; API/e2e localhost checks will emit explicit skip markers.",
    detail: "Use OVERSEER_REQUIRE_LOCALHOST_BIND=1 on release/CI hosts to fail fast instead of skipping.",
    optional: true,
  };
}

export function evaluateCodexNetworkReadiness(input: {
  canReachCodexNetworkHost: boolean;
  requireCodexNetwork: boolean;
  host: string;
  port: number;
}): SetupDoctorCheck {
  if (input.canReachCodexNetworkHost) {
    return {
      id: "codex-network",
      label: "Codex network",
      status: "pass",
      summary: `Network preflight to ${input.host}:${input.port} is reachable.`,
      optional: true,
    };
  }

  if (input.requireCodexNetwork) {
    return {
      id: "codex-network",
      label: "Codex network",
      status: "fail",
      summary: `Network preflight to ${input.host}:${input.port} is unavailable while SMOKE_CODEX_REQUIRE_NETWORK is enabled.`,
      detail: "Restore outbound network access or disable SMOKE_CODEX_REQUIRE_NETWORK before running strict codex smoke checks.",
    };
  }

  return {
    id: "codex-network",
    label: "Codex network",
    status: "warn",
    summary: `Network preflight to ${input.host}:${input.port} is unavailable; codex smoke will emit skip marker.`,
    detail: "Use SMOKE_CODEX_REQUIRE_NETWORK=1 on release/CI hosts to fail fast instead of skipping.",
    optional: true,
  };
}

export function evaluateCodexControlPlaneReadiness(input: {
  codexSmokeMode: "runtime" | "control-plane";
  canReachControlPlaneHealth: boolean;
  requireCodexControlPlane: boolean;
  apiUrl: string;
}): SetupDoctorCheck {
  if (input.codexSmokeMode !== "control-plane") {
    return {
      id: "codex-control-plane",
      label: "Codex control-plane preflight",
      status: "pass",
      summary: "SMOKE_CODEX_MODE is runtime; control-plane preflight is not required.",
      detail: "Set SMOKE_CODEX_MODE=control-plane to verify backend /api/health before smoke:codex runtime execution.",
      optional: true,
    };
  }

  if (input.canReachControlPlaneHealth) {
    return {
      id: "codex-control-plane",
      label: "Codex control-plane preflight",
      status: "pass",
      summary: `Control-plane health preflight is reachable at ${input.apiUrl}/api/health.`,
      optional: true,
    };
  }

  if (input.requireCodexControlPlane) {
    return {
      id: "codex-control-plane",
      label: "Codex control-plane preflight",
      status: "fail",
      summary: `Control-plane health preflight is unavailable at ${input.apiUrl}/api/health while SMOKE_CODEX_REQUIRE_CONTROL_PLANE is enabled.`,
      detail: "Restore backend reachability or disable SMOKE_CODEX_REQUIRE_CONTROL_PLANE before strict control-plane smoke checks.",
    };
  }

  return {
    id: "codex-control-plane",
    label: "Codex control-plane preflight",
    status: "warn",
    summary: `Control-plane health preflight is unavailable at ${input.apiUrl}/api/health; control-plane smoke will emit skip marker.`,
    detail: "Use SMOKE_CODEX_REQUIRE_CONTROL_PLANE=1 on release/CI hosts to fail fast instead of skipping control-plane smoke.",
    optional: true,
  };
}

export function evaluateGitIndexWriteReadiness(input: {
  canWriteGitIndexLock: boolean;
  requireGitIndexWrite: boolean;
}): SetupDoctorCheck {
  if (input.canWriteGitIndexLock) {
    return {
      id: "git-index-write",
      label: "Git index write",
      status: "pass",
      summary: "Can create/write files in .git (commits should be possible).",
      optional: true,
    };
  }

  if (input.requireGitIndexWrite) {
    return {
      id: "git-index-write",
      label: "Git index write",
      status: "fail",
      summary: "Cannot write .git/index.lock while OVERSEER_REQUIRE_GIT_INDEX_WRITE is enabled.",
      detail: "Restore git index write permissions or disable OVERSEER_REQUIRE_GIT_INDEX_WRITE.",
    };
  }

  return {
    id: "git-index-write",
    label: "Git index write",
    status: "warn",
    summary: "Cannot write .git/index.lock; local commits will fail in this environment.",
    detail: "Use OVERSEER_REQUIRE_GIT_INDEX_WRITE=1 on release/CI hosts to fail fast when git writes are blocked.",
    optional: true,
  };
}

export function evaluateFrontendApiBase(apiBaseUrl: string | undefined): SetupDoctorCheck {
  if (!apiBaseUrl) {
    return {
      id: "api-base",
      label: "Frontend API base",
      status: "pass",
      summary: "VITE_OVERSEER_API_URL is not set; frontend will default to local /api.",
      optional: true,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(apiBaseUrl);
  } catch {
    return {
      id: "api-base",
      label: "Frontend API base",
      status: "warn",
      summary: "VITE_OVERSEER_API_URL is set but not a valid URL.",
      detail: "Use a full URL ending with /api, for example https://overseer.example.com/api.",
      optional: true,
    };
  }

  if (parsedUrl.username || parsedUrl.password) {
    return {
      id: "api-base",
      label: "Frontend API base",
      status: "warn",
      summary: "VITE_OVERSEER_API_URL includes embedded credentials.",
      detail: "Do not embed auth credentials in frontend API URLs; use Overseer unlock/session auth instead.",
      optional: true,
    };
  }

  if (!parsedUrl.pathname.endsWith("/api")) {
    return {
      id: "api-base",
      label: "Frontend API base",
      status: "warn",
      summary: "VITE_OVERSEER_API_URL does not end with /api.",
      detail: "Set the frontend API base to your backend /api path (for example https://overseer.example.com/api).",
      optional: true,
    };
  }

  if (isLoopbackHost(parsedUrl.hostname)) {
    return {
      id: "api-base",
      label: "Frontend API base",
      status: "warn",
      summary: "VITE_OVERSEER_API_URL points to localhost/loopback.",
      detail: "This is fine for same-machine usage, but remote devices resolve localhost to themselves.",
      optional: true,
    };
  }

  if (parsedUrl.protocol === "http:") {
    return {
      id: "api-base",
      label: "Frontend API base",
      status: "warn",
      summary: "VITE_OVERSEER_API_URL uses plain HTTP for a non-local host.",
      detail: "Use HTTPS when traffic leaves localhost or a trusted LAN boundary.",
      optional: true,
    };
  }

  return {
    id: "api-base",
    label: "Frontend API base",
    status: "pass",
    summary: `VITE_OVERSEER_API_URL is set to ${parsedUrl.origin}${parsedUrl.pathname}.`,
    optional: true,
  };
}

export function evaluateRemoteAuthReadiness(input: {
  apiBaseUrl: string | undefined;
  basicAuthEnabled: boolean;
  basicAuthSetupRequired: boolean;
  basicAuthSource: "disabled" | "env" | "setup-state" | "onboarding" | "missing";
}): SetupDoctorCheck {
  if (!input.apiBaseUrl) {
    return {
      id: "remote-auth",
      label: "Remote auth path",
      status: "pass",
      summary: "No remote frontend API base configured; remote auth checks are skipped.",
      optional: true,
    };
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(input.apiBaseUrl);
  } catch {
    return {
      id: "remote-auth",
      label: "Remote auth path",
      status: "warn",
      summary: "Cannot evaluate remote auth readiness because VITE_OVERSEER_API_URL is invalid.",
      detail: "Set a valid frontend API URL ending with /api, then rerun `npm run doctor`.",
      optional: true,
    };
  }

  if (isLoopbackHost(parsedUrl.hostname)) {
    return {
      id: "remote-auth",
      label: "Remote auth path",
      status: "pass",
      summary: "Frontend API base points to loopback; remote auth mismatch checks are not required.",
      optional: true,
    };
  }

  if (!input.basicAuthEnabled) {
    return {
      id: "remote-auth",
      label: "Remote auth path",
      status: "warn",
      summary: "Remote frontend target is configured while backend auth is disabled.",
      detail: "Set OVERSEER_BASIC_AUTH_ENABLED=true before exposing backend access beyond localhost.",
      optional: true,
    };
  }

  if (input.basicAuthSetupRequired || input.basicAuthSource === "missing") {
    return {
      id: "remote-auth",
      label: "Remote auth path",
      status: "warn",
      summary: "Remote frontend target is configured but backend password setup is incomplete.",
      detail: "Set OVERSEER_BASIC_AUTH_PASSWORD or complete first-run setup before remote frontend use.",
      optional: true,
    };
  }

  return {
    id: "remote-auth",
    label: "Remote auth path",
    status: "pass",
    summary: `Remote frontend target has backend auth configured (${input.basicAuthSource}).`,
    optional: true,
  };
}

export function summarizeSetupDoctorChecks(checks: readonly SetupDoctorCheck[]): SetupDoctorSummary {
  const hasRequiredFailure = checks.some((check) => check.status === "fail" && !check.optional);
  const hasWarnings = checks.some((check) => check.status === "warn");

  return {
    ok: !hasRequiredFailure,
    hasWarnings,
  };
}

function parseNodeMajorVersion(version: string): number | undefined {
  const match = version.trim().match(/^(?:v)?(\d+)/);
  const rawMajor = match?.[1];
  if (!rawMajor) {
    return undefined;
  }

  const major = Number.parseInt(rawMajor, 10);
  return Number.isFinite(major) ? major : undefined;
}

function isLoopbackHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}
