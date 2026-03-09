import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer as createNetServer } from "node:net";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import type {
  ApprovalRequest,
  CreateTaskResponse,
  ListCodexSessionsResponse,
  ResetStateResponse,
  ResolveApprovalResponse,
  StateSnapshot,
  UpdateWorkerStatusResponse,
} from "../../shared/protocol.js";

const host = "127.0.0.1";
let port = 0;
const basicAuthHeader = `Basic ${Buffer.from(`overseer:mypassword`, "utf8").toString("base64")}`;

async function main(): Promise<void> {
  port = await allocatePort();
  const tempDirectory = await mkdtemp(join(tmpdir(), "overseer-api-test-"));
  const statePath = join(tempDirectory, "state.json");

  const serverProcess = spawn("./node_modules/.bin/tsx", ["server/main.ts"], {
    env: {
      ...process.env,
      OVERSEER_SERVER_HOST: host,
      OVERSEER_SERVER_PORT: String(port),
      OVERSEER_STATE_PATH: statePath,
      OVERSEER_APPROVAL_MODE: "strict",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  serverProcess.stdout.on("data", (chunk) => {
    process.stdout.write(`[api-test][server] ${String(chunk)}`);
  });
  serverProcess.stderr.on("data", (chunk) => {
    process.stderr.write(`[api-test][server][err] ${String(chunk)}`);
  });

  try {
    await waitForHealth();

    const state = await request<StateSnapshot>("GET", "/api/state");
    assert.ok(Array.isArray(state.tasks));
    assert.ok(Array.isArray(state.workers));
    assert.ok(Array.isArray(state.events));
    assert.ok(Array.isArray(state.approvals));

    const codexSessions = await request<ListCodexSessionsResponse>("GET", "/api/codex/sessions?limit=5");
    assert.ok(Array.isArray(codexSessions.sessions), "codex sessions endpoint should return array");

    const resetState = await request<ResetStateResponse>("POST", "/api/state/reset", {
      importCodexSessions: false,
    });
    assert.ok(Array.isArray(resetState.snapshot.tasks), "reset should return task snapshot");
    assert.equal(resetState.snapshot.tasks.length, 0, "reset without import should clear tasks");

    const offlineWorker = await request<UpdateWorkerStatusResponse>(
      "POST",
      "/api/workers/coder-1/status",
      {
        status: "offline",
      },
    );
    assert.equal(offlineWorker.worker.status, "offline");

    const idleWorker = await request<UpdateWorkerStatusResponse>(
      "POST",
      "/api/workers/coder-1/status",
      {
        status: "idle",
      },
    );
    assert.equal(idleWorker.worker.status, "idle");

    const createTask = await request<CreateTaskResponse>("POST", "/api/tasks", {
      prompt: "Please write changes to README and commit them.",
      projectName: "api-smoke",
    });
    assert.ok(createTask.task.blockedByApprovalId, "task should be blocked by approval");

    const continuedTask = await request<CreateTaskResponse>("POST", "/api/tasks", {
      prompt: "Please write another patch after continuing.",
      continueSessionId: "11111111-1111-1111-1111-111111111111",
    });
    assert.equal(
      continuedTask.task.externalSessionId,
      "11111111-1111-1111-1111-111111111111",
      "continued task should keep external session id",
    );
    assert.ok(
      continuedTask.task.blockedByApprovalId,
      "continued task should still obey strict approval mode",
    );

    const approvalsResult = await request<{ approvals: ApprovalRequest[] }>("GET", "/api/approvals");
    const pendingApproval = approvalsResult.approvals.find((approval) => approval.id === createTask.task.blockedByApprovalId);
    assert.ok(pendingApproval, "pending approval should exist");

    const resolve = await request<ResolveApprovalResponse>(
      "POST",
      `/api/approvals/${encodeURIComponent(createTask.task.blockedByApprovalId ?? "")}/resolve`,
      {
        decision: "denied",
      },
    );
    assert.equal(resolve.approval.status, "denied");
    assert.equal(resolve.task.status, "cancelled");

    console.log("API_TESTS_OK");
  } finally {
    serverProcess.kill("SIGTERM");
    await onceExit(serverProcess, 3000);
    await rm(tempDirectory, { recursive: true, force: true });
  }
}

async function waitForHealth(): Promise<void> {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      await request<{ ok: boolean }>("GET", "/api/health");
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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const init: RequestInit = {
    method,
    headers: {
      Authorization: basicAuthHeader,
    },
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
    const message = typeof payload["error"] === "string" ? payload["error"] : `HTTP ${response.status}`;
    throw new Error(message);
  }

  return payload as T;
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
    return {};
  } catch {
    return {};
  }
}

async function onceExit(child: ReturnType<typeof spawn>, timeoutMs: number): Promise<void> {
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

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
