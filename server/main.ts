import "dotenv/config";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer as createSecureServer } from "node:https";
import type { Server as SecureServer } from "node:https";
import { readFile } from "node:fs/promises";
import { CoordinatorSyncBridge } from "./CoordinatorSyncBridge.js";
import { createApiHandler } from "./api/create-api-handler.js";
import { SseHub } from "./api/SseHub.js";
import { loadServerConfig, type ServerConfig } from "./config.js";
import { OverseerCoordinator } from "./coordinator/OverseerCoordinator.js";
import { writeJson } from "./http/response.js";
import { CodexSessionImporter } from "./integrations/CodexSessionImporter.js";
import { AgentsWorkerRuntime } from "./runtimes/AgentsWorkerRuntime.js";
import { CodexWorkerRuntime } from "./runtimes/CodexWorkerRuntime.js";
import { RuntimeRouter } from "./runtimes/RuntimeRouter.js";
import { ApprovalStore } from "./store/ApprovalStore.js";
import { EventStore } from "./store/EventStore.js";
import { StateFileStore } from "./store/StateFileStore.js";
import { TaskStore } from "./store/TaskStore.js";
import { WorkerStore } from "./store/WorkerStore.js";

await bootstrap();

async function bootstrap(): Promise<void> {
  const config = loadServerConfig();
  logServerConfiguration(config);

  const stateFileStore = new StateFileStore(config.statePath);
  const hydratedState = await stateFileStore.loadState();
  const hydratedSnapshot = hydratedState?.snapshot;
  const hydratedCounters = hydratedState?.counters;

  console.log(
    hydratedSnapshot
      ? `[server] loaded persisted state from ${config.statePath}`
      : `[server] no persisted state at ${config.statePath}`,
  );

  const taskStore = new TaskStore(hydratedSnapshot?.tasks ?? [], hydratedCounters?.taskNextId);
  const workerStore = new WorkerStore(config.defaultWorkers, hydratedSnapshot?.workers ?? []);
  const eventStore = new EventStore(hydratedSnapshot?.events ?? [], hydratedCounters?.eventNextId);
  const approvalStore = new ApprovalStore(hydratedSnapshot?.approvals ?? [], hydratedCounters?.approvalNextId);

  enforceUnavailableWorkerStates(workerStore, config);

  const runtimeByName: Record<string, CodexWorkerRuntime | AgentsWorkerRuntime> = {
    "codex-subscription": new CodexWorkerRuntime(config.codexRuntime),
  };

  if (config.agentsApiEnabled) {
    runtimeByName["agents-api"] = new AgentsWorkerRuntime();
    console.log("[server] agents-api worker runtime is enabled");
  } else {
    console.log("[server] agents-api worker runtime is disabled (OPENAI_API_KEY missing)");
  }

  const runtimeRouter = new RuntimeRouter(runtimeByName);
  const sseHub = new SseHub();
  const codexSessionImporter = new CodexSessionImporter();
  const syncBridge = new CoordinatorSyncBridge(sseHub, stateFileStore);

  const coordinator = new OverseerCoordinator(
    taskStore,
    workerStore,
    eventStore,
    approvalStore,
    runtimeRouter,
    syncBridge,
    {
      approvalMode: config.approvalMode,
    },
  );
  syncBridge.attach(coordinator);

  coordinator.resumeFromStore();
  syncBridge.persistSnapshot();

  const apiHandler = createApiHandler({
    basicAuth: config.basicAuth,
    coordinator,
    sseHub,
    codexSessionImporter,
    hasAgentsApiRuntime: config.agentsApiEnabled,
    persistSnapshot: () => {
      syncBridge.persistSnapshot();
    },
  });

  const requestHandler = (request: IncomingMessage, response: ServerResponse): void => {
    void apiHandler(request, response).catch((error) => {
      console.error("[server] unhandled request error", error);
      writeJson(response, 500, {
        error: "Internal server error.",
      });
    });
  };

  const { server, scheme } = await createNetworkServer(config, requestHandler);
  server.listen(config.port, config.host, () => {
    console.log(`[server] listening on ${scheme}://${config.host}:${config.port}`);
  });

  installShutdownHandlers(server, stateFileStore, coordinator);
}

function logServerConfiguration(config: ServerConfig): void {
  console.log(
    `[server] api auth: ${config.basicAuth.enabled ? `basic-auth enabled (realm=${config.basicAuth.realm})` : "disabled"}`,
  );
  console.log(
    `[server] codex runtime sandbox=${config.codexRuntime.sandboxMode}, approvalPolicy=${config.codexRuntime.approvalPolicy}, reasoning=${config.codexRuntime.modelReasoningEffort}, maxContextTokens=${config.codexRuntime.maxContextTokens}`,
  );

  if (config.codexRuntime.networkAccessEnabled !== undefined) {
    console.log(`[server] codex runtime networkAccess=${String(config.codexRuntime.networkAccessEnabled)}`);
  }

  console.log(`[server] approval mode: ${config.approvalMode}`);
}

function enforceUnavailableWorkerStates(workerStore: WorkerStore, config: ServerConfig): void {
  workerStore.updateStatus("automation-1", "offline");
  if (!config.agentsApiEnabled) {
    workerStore.updateStatus("general-api-1", "offline");
  }
}

async function createNetworkServer(
  config: ServerConfig,
  requestHandler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<{ server: AnyServer; scheme: "http" | "https" }> {
  if (!config.tlsCertPath || !config.tlsKeyPath) {
    return {
      server: createServer(requestHandler),
      scheme: "http",
    };
  }

  const [certificate, privateKey] = await Promise.all([
    readFile(config.tlsCertPath),
    readFile(config.tlsKeyPath),
  ]);

  console.log(`[server] https enabled (cert=${config.tlsCertPath}, key=${config.tlsKeyPath})`);
  return {
    server: createSecureServer(
      {
        cert: certificate,
        key: privateKey,
      },
      requestHandler,
    ),
    scheme: "https",
  };
}

function installShutdownHandlers(
  server: AnyServer,
  stateFileStore: StateFileStore,
  coordinator: OverseerCoordinator,
): void {
  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    console.log(`[server] received ${signal}, shutting down...`);

    try {
      stateFileStore.scheduleSave(coordinator.snapshot(), coordinator.idCounters());
      await stateFileStore.flush();
      await closeServer(server);
      console.log("[server] shutdown complete");
      process.exit(0);
    } catch (error) {
      console.error("[server] shutdown failed", error);
      process.exit(1);
    }
  };

  process.on("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.on("SIGTERM", () => {
    void shutdown("SIGTERM");
  });
}

async function closeServer(server: AnyServer): Promise<void> {
  await new Promise<void>((resolveClose) => {
    server.close(() => {
      resolveClose();
    });

    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
  });
}

type AnyServer = Server | SecureServer;
