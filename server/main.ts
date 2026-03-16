import type { IncomingMessage, ServerResponse } from "node:http";
import { createApiHandler } from "./api/api.js";
import { createRuntimeSystem, installGracefulShutdown, createNetworkServer } from "./bootstrap/bootstrap.js";
import { loadServerConfig, type ServerConfig } from "./config.js";
import { loadLocalEnvironment, type LoadedEnvironmentFile } from "./load-local-environment.js";
import { writeJson } from "./http/response.js";
import { MinimumSetupService } from "./setup/MinimumSetupService.js";
import { AuthSessionService } from "./auth/AuthSessionService.js";

await bootstrap();

async function bootstrap(): Promise<void> {
  const loadedEnvironmentFiles = loadLocalEnvironment();
  const config = loadServerConfig();
  logServerConfiguration(config, loadedEnvironmentFiles);

  const runtimeSystem = await createRuntimeSystem(config);
  const minimumSetup = new MinimumSetupService(config.basicAuth, config.setupStatePath);

  const authSessions = new AuthSessionService();

  const apiHandler = createApiHandler({
    basicAuth: config.basicAuth,
    setupStatePath: config.setupStatePath,
    minimumSetup,
    coordinator: runtimeSystem.coordinator,
    missionCoordinator: runtimeSystem.missionCoordinator,
    sseHub: runtimeSystem.sseHub,
    codexSessionImporter: runtimeSystem.codexSessionImporter,
    subscriptionRateLimits: runtimeSystem.subscriptionRateLimits,
    projectDirectories: runtimeSystem.projectDirectories,
    hasAgentsApiRuntime: config.agentsApiEnabled,
    authSessions,
    snapshot: () => {
      const baseSnapshot = runtimeSystem.coordinator.snapshot();
      const missionSnapshot = runtimeSystem.missionCoordinator.snapshotPart();
      return {
        ...baseSnapshot,
        missions: missionSnapshot.missions,
        missionMessages: missionSnapshot.missionMessages,
      };
    },
    persistSnapshot: () => {
      runtimeSystem.syncBridge.persistSnapshot();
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

  installGracefulShutdown({
    server,
    stateFileStore: runtimeSystem.stateFileStore,
    persistSnapshot: () => runtimeSystem.syncBridge.persistSnapshot(),
  });
}

function logServerConfiguration(
  config: ServerConfig,
  loadedEnvironmentFiles: readonly LoadedEnvironmentFile[],
): void {
  if (loadedEnvironmentFiles.length > 0) {
    console.log(
      `[server] loaded env files (${loadedEnvironmentFiles.map((file) => file.label).join(", ")}); precedence is shell > .env.local > .env`,
    );
  } else {
    console.log("[server] no .env.local or .env file found; using shell environment and built-in defaults");
  }

  console.log(
    `[server] api auth: ${config.basicAuth.enabled ? `basic-auth enabled (realm=${config.basicAuth.realm}, source=${config.basicAuth.source})` : "disabled"}`,
  );

  if (config.basicAuth.setupRequired) {
    console.log(
      `[server] minimum setup required: missing Basic Auth password. Open the web UI to complete onboarding, or run \`npm run setup:local\` to scaffold local config first. The first-run password will be stored at ${config.setupStatePath}.`,
    );
  }

  for (const warning of config.warnings) {
    console.warn(`[server] config warning: ${warning}`);
  }

  console.log(
    `[server] codex runtime sandbox=${config.codexRuntime.sandboxMode}, approvalPolicy=${config.codexRuntime.approvalPolicy}, reasoning=${config.codexRuntime.modelReasoningEffort}, maxContextTokens=${config.codexRuntime.maxContextTokens}`,
  );

  if (config.codexRuntime.networkAccessEnabled !== undefined) {
    console.log(`[server] codex runtime networkAccess=${String(config.codexRuntime.networkAccessEnabled)}`);
  }

  console.log(`[server] approval mode: ${config.approvalMode}`);
}
