import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";

const host = "127.0.0.1";
const defaultBasicAuthPassword = "integration-test-password";

export interface ApiTestHarness {
  request<T>(method: string, path: string, body?: unknown): Promise<T>;
  requestWithoutAuth<T>(method: string, path: string, body?: unknown): Promise<T>;
  requestWithSession<T>(sessionToken: string, method: string, path: string, body?: unknown): Promise<T>;
  stop(): Promise<void>;
}

interface StartApiTestHarnessOptions {
  basicAuthPassword?: string;
}

export async function startApiTestHarness(options: StartApiTestHarnessOptions = {}): Promise<ApiTestHarness> {
  const port = await allocatePort();
  const tempDirectory = await mkdtemp(join(tmpdir(), "overseer-api-test-"));
  const statePath = join(tempDirectory, "state.json");

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    OVERSEER_SERVER_HOST: host,
    OVERSEER_SERVER_PORT: String(port),
    OVERSEER_STATE_PATH: statePath,
    OVERSEER_SETUP_STATE_PATH: join(tempDirectory, "setup-state.json"),
    OVERSEER_APPROVAL_MODE: "strict",
  };

  const effectiveBasicAuthPassword = options.basicAuthPassword ?? defaultBasicAuthPassword;
  env["OVERSEER_BASIC_AUTH_PASSWORD"] = effectiveBasicAuthPassword;

  const serverProcess = spawn("./node_modules/.bin/tsx", ["server/main.ts"], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProcess.stdout.on("data", (chunk) => {
    process.stdout.write(`[api-test][server] ${String(chunk)}`);
  });
  serverProcess.stderr.on("data", (chunk) => {
    process.stderr.write(`[api-test][server][err] ${String(chunk)}`);
  });

  await waitForHealth(async () => {
    await requestAgainstPort<{ ok: boolean }>(port, "GET", "/api/health");
  });

  return {
    request<T>(method: string, path: string, body?: unknown): Promise<T> {
      return requestAgainstPort<T>(port, method, path, body, {
        authorizationHeader: buildBasicAuthHeader(effectiveBasicAuthPassword),
      });
    },
    requestWithoutAuth<T>(method: string, path: string, body?: unknown): Promise<T> {
      return requestAgainstPort<T>(port, method, path, body);
    },
    requestWithSession<T>(sessionToken: string, method: string, path: string, body?: unknown): Promise<T> {
      return requestAgainstPort<T>(port, method, path, body, {
        authorizationHeader: `Bearer ${sessionToken}`,
      });
    },
    async stop(): Promise<void> {
      serverProcess.kill("SIGTERM");
      await onceExit(serverProcess, 3000);
      await rm(tempDirectory, { recursive: true, force: true });
    },
  };
}

async function waitForHealth(checkHealth: () => Promise<void>): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      await checkHealth();
      return;
    } catch {
      await sleep(100);
    }
  }

  throw new Error("Server health endpoint did not become ready in time.");
}

async function allocatePort(): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = createNetServer();

    server.on("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("Unable to allocate test port."));
        return;
      }

      const selectedPort = address.port;
      server.close((closeError) => {
        if (closeError) {
          reject(closeError);
          return;
        }
        resolve(selectedPort);
      });
    });
  });
}

async function requestAgainstPort<T>(
  port: number,
  method: string,
  path: string,
  body: unknown = undefined,
  options: {
    authorizationHeader?: string;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.authorizationHeader) {
    headers["Authorization"] = options.authorizationHeader;
  }

  const init: RequestInit = {
    method,
    headers,
  };

  if (body !== undefined) {
    init.headers = {
      ...(init.headers ?? {}),
      "content-type": "application/json",
    };
    init.body = JSON.stringify(body);
  }

  const response = await fetch(`http://${host}:${port}${path}`, init);
  const text = await response.text();
  const payload = parseJson(text);

  if (!response.ok) {
    const message =
      typeof payload["error"] === "string"
        ? payload["error"]
        : `HTTP ${response.status}`;
    throw new Error(message);
  }

  return payload as T;
}

function buildBasicAuthHeader(password: string): string {
  return `Basic ${Buffer.from(`overseer:${password}`, "utf8").toString("base64")}`;
}

function parseJson(text: string): Record<string, unknown> {
  if (!text.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed && typeof parsed === "object") {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // treat malformed responses as empty payloads for test failure reporting
  }

  return {};
}

async function onceExit(
  child: ReturnType<typeof spawn>,
  timeoutMs: number,
): Promise<void> {
  if (child.exitCode !== null) {
    return;
  }

  const exitPromise = new Promise<void>((resolve) => {
    child.once("exit", () => {
      resolve();
    });
  });

  await Promise.race([
    exitPromise,
    sleep(timeoutMs).then(() => {
      child.kill("SIGKILL");
    }),
  ]);
}
