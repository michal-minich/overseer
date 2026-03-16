import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { createServer as createSecureServer } from "node:https";
import type { Server as SecureServer } from "node:https";
import { dirname, join } from "node:path";
import { CoordinatorSyncBridge } from "../CoordinatorSyncBridge.js";
import { SseHub } from "../api/SseHub.js";
import type { ServerConfig } from "../config.js";
import { OverseerCoordinator } from "../coordinator/OverseerCoordinator.js";
import { CodexSessionImporter } from "../integrations/CodexSessionImporter.js";
import { MissionCoordinator } from "../missions/MissionCoordinator.js";
import { ProjectDirectoryService, ProjectRootsStore } from "../project-directories.js";
import { SubscriptionRateLimitService } from "../rate-limits/SubscriptionRateLimitService.js";
import { AgentsWorkerRuntime } from "../runtimes/AgentsWorkerRuntime.js";
import { CodexWorkerRuntime } from "../runtimes/CodexWorkerRuntime.js";
import { RuntimeRouter } from "../runtimes/RuntimeRouter.js";
import type { WorkerRuntime } from "../runtimes/WorkerRuntime.js";
import { ApprovalStore } from "../store/ApprovalStore.js";
import { EventStore } from "../store/EventStore.js";
import { MissionMessageStore } from "../store/MissionMessageStore.js";
import { MissionStore } from "../store/MissionStore.js";
import { StateFileStore } from "../store/StateFileStore.js";
import { TaskStore } from "../store/TaskStore.js";
import { WorkerStore } from "../store/WorkerStore.js";

export interface RuntimeSystem {
  coordinator: OverseerCoordinator;
  missionCoordinator: MissionCoordinator;
  stateFileStore: StateFileStore;
  sseHub: SseHub;
  codexSessionImporter: CodexSessionImporter;
  subscriptionRateLimits: SubscriptionRateLimitService;
  projectDirectories: ProjectDirectoryService;
  syncBridge: CoordinatorSyncBridge;
}

export interface NetworkServerConfig {
  tlsCertPath?: string;
  tlsKeyPath?: string;
}

export interface CreatedNetworkServer {
  server: AnyNetworkServer;
  scheme: "http" | "https";
}

export type AnyNetworkServer = Server | SecureServer;

interface GracefulShutdownContext {
  server: AnyNetworkServer;
  stateFileStore: StateFileStore;
  persistSnapshot(): void;
}

export async function createRuntimeSystem(config: ServerConfig): Promise<RuntimeSystem> {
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
  const missionStore = new MissionStore(hydratedSnapshot?.missions ?? [], hydratedCounters?.missionNextId);
  const missionMessageStore = new MissionMessageStore(
    hydratedSnapshot?.missionMessages ?? [],
    hydratedCounters?.missionMessageNextId,
  );

  enforceUnavailableWorkerStates(workerStore, config.agentsApiEnabled);

  const runtimeRouter = new RuntimeRouter(buildRuntimeMap(config));
  const sseHub = new SseHub();
  const codexSessionImporter = new CodexSessionImporter();
  const rateLimitGuardrailsPath = join(dirname(config.statePath), "rate-limit-guardrails.json");
  const subscriptionRateLimits = SubscriptionRateLimitService.create(rateLimitGuardrailsPath);
  const projectRootsPath = join(dirname(config.statePath), "project-roots.json");
  const projectRootsStore = new ProjectRootsStore(projectRootsPath);
  projectRootsStore.loadSync();
  const projectDirectories = new ProjectDirectoryService(projectRootsStore);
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
  const missionCoordinator = new MissionCoordinator(
    missionStore,
    missionMessageStore,
    taskStore,
    eventStore,
    runtimeRouter,
    syncBridge,
    {
      resolveCycleStartAllowance: async () => {
        return subscriptionRateLimits.evaluateStartAllowance();
      },
    },
  );

  syncBridge.attach(coordinator);
  syncBridge.attachMissionCoordinator(missionCoordinator);
  coordinator.resumeFromStore();
  await missionCoordinator.resumeFromStore();
  syncBridge.persistSnapshot();

  return {
    coordinator,
    missionCoordinator,
    stateFileStore,
    sseHub,
    codexSessionImporter,
    subscriptionRateLimits,
    projectDirectories,
    syncBridge,
  };
}

export function installGracefulShutdown(context: GracefulShutdownContext): void {
  let shuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
    if (shuttingDown) {
      return;
    }

    shuttingDown = true;
    console.log(`[server] received ${signal}, shutting down...`);

    try {
      context.persistSnapshot();
      await context.stateFileStore.flush();
      await closeNetworkServer(context.server);
      console.log("[server] shutdown complete");
      process.exit(0);
    } catch (error) {
      console.error("[server] shutdown failed", error);
      process.exit(1);
    }
  };

  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      void shutdown(signal);
    });
  }
}

export async function createNetworkServer(
  config: NetworkServerConfig,
  requestHandler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<CreatedNetworkServer> {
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

export async function closeNetworkServer(server: AnyNetworkServer): Promise<void> {
  await new Promise<void>((resolveClose) => {
    server.close(() => {
      resolveClose();
    });

    if (typeof server.closeAllConnections === "function") {
      server.closeAllConnections();
    }
  });
}

function buildRuntimeMap(config: ServerConfig): Record<string, WorkerRuntime> {
  const runtimes: Record<string, WorkerRuntime> = {
    "codex-subscription": new CodexWorkerRuntime(config.codexRuntime),
  };

  if (config.agentsApiEnabled) {
    runtimes["agents-api"] = new AgentsWorkerRuntime();
    console.log("[server] agents-api worker runtime is enabled");
  } else {
    console.log("[server] agents-api worker runtime is disabled (OPENAI_API_KEY missing)");
  }

  return runtimes;
}

function enforceUnavailableWorkerStates(
  workerStore: WorkerStore,
  agentsApiEnabled: boolean,
): void {
  workerStore.updateStatus("automation-1", "offline");
  if (!agentsApiEnabled) {
    workerStore.updateStatus("general-api-1", "offline");
  }
}
