import { registerSW } from "virtual:pwa-register";
import type { AuthStatusResponse, AuthUnlockResponse, CompleteSetupResponse, SetupStatusResponse } from "../shared/protocol";
import { AppManager, type ConnectionStatusBadgeState } from "./app-management/AppManager";
import { WorkersApp } from "./apps/workers/WorkersApp";
import { TaskDetailApp } from "./apps/task-detail/TaskDetailApp";
import { ApprovalsApp } from "./apps/approvals/ApprovalsApp";
import { SettingsApp } from "./apps/settings/SettingsApp";
import { MissionsApp } from "./apps/missions/MissionsApp";
import { shouldShowApprovalsTaskbarButton } from "./apps/shell/shell";
import { H } from "./helpers/h";
import { OverseerClient } from "./system/OverseerClient";
import { loadApiBaseUrl } from "./system/api-base";
import { NotificationCenter } from "./system/NotificationCenter";
import { PreferencesStore } from "./system/PreferencesStore";
import { SubscriptionRateLimitController } from "./system/SubscriptionRateLimitController";
import { applyServerEvent } from "./system/server-events";
import { OverseerStore } from "./system/OverseerStore";
import { dispatchNavigateIntent, onNavigateIntent } from "./system/ui-intents";
import { resolveBootstrapGate } from "./system/bootstrap-auth-gate";
import {
  describeOverseerCodexRuntimeFit,
  describeOverseerMissionPurpose,
} from "./system/onboarding-copy-model";
import { resolvePasswordManagerUsername } from "./system/password-manager-model";
import { shouldSubmitOnboardingAuthFormWithKey } from "./system/onboarding-auth-submit-model";
import { fetchAndApplySnapshot } from "./system/snapshot-refresh";
import {
  describeLiveReconnectHint,
  describeUnavailableStatus,
  hasActiveConnection,
  isConnecting,
  isReconnecting,
} from "./system/connection-state";
import { normalizeError } from "./system/ui-format";
import { AUTH_TOKEN_STORAGE_KEY } from "./system/storage-keys";
import "./styles/main.css";

if (window.isSecureContext && "serviceWorker" in navigator) {
  registerSW({ immediate: true });
}

document.addEventListener("DOMContentLoaded", () => {
  void main();
});

async function main(): Promise<void> {
  const container = H.single<HTMLDivElement>("#app");
  const configuredApiBasePath = import.meta.env["VITE_OVERSEER_API_URL"] || "/api";
  const apiBasePath = loadApiBaseUrl(configuredApiBasePath);
  const client = new OverseerClient(apiBasePath);

  const savedToken = sessionStorage.getItem(AUTH_TOKEN_STORAGE_KEY) ?? undefined;
  if (savedToken) {
    client.setAuthToken(savedToken);
  }

  const { authStatus, setupStatus } = await resolveBootstrapStatuses(container, client);
  const bootstrapGate = resolveBootstrapGate(setupStatus, authStatus);

  if (bootstrapGate === "setup") {
    await runFirstRunOnboarding(container, client, setupStatus);
  } else if (bootstrapGate === "unlock") {
    await ensureAuthenticated(container, client, authStatus);
  }

  const manager = new AppManager(container);
  const store = new OverseerStore();
  const preferences = new PreferencesStore();
  const notificationCenter = new NotificationCenter(store, preferences);
  const offConnectionBadge = store.subscribe((state) => {
    manager.setConnectionStatusBadge(buildHeaderConnectionStatusBadge(state));
  });

  notificationCenter.start();

  manager.mount(new MissionsApp(store, client, preferences));
  manager.mount(new TaskDetailApp(store, client, preferences));
  manager.mount(new WorkersApp(store, client));
  manager.mount(new ApprovalsApp(store, client));
  manager.mount(new SettingsApp(preferences, notificationCenter, client, store));
  const subscriptionRateLimitController = new SubscriptionRateLimitController(client, store, manager);
  subscriptionRateLimitController.start();

  const syncApprovalsTaskbarVisibility = () => {
    manager.setTaskbarButtonVisibility(
      "approvals",
      shouldShowApprovalsTaskbarButton({
        approvals: store.getState().approvals,
        taskApprovalsEnabled: preferences.get().taskApprovalsEnabled,
      }),
    );
  };
  const offApprovalsTaskbarFromStore = store.subscribe(() => {
    syncApprovalsTaskbarVisibility();
  });
  const offApprovalsTaskbarFromPreferences = preferences.subscribe(() => {
    syncApprovalsTaskbarVisibility();
  });

  manager.activate("task-detail");
  const offNavigate = onNavigateIntent((intent) => {
    manager.activate(intent.appId);
  });
  const offRateLimitActivate = manager.onSubscriptionRateLimitActivate(() => {
    dispatchNavigateIntent({ appId: "settings" });
  });

  const snapshotResult = await fetchAndApplySnapshot({
    client,
    store,
  });
  if (!snapshotResult.ok) {
    console.warn("[ui] failed to fetch initial snapshot", snapshotResult.error);
  }

  const disconnectEvents = client.connectEvents({
    onOpen: () => {
      store.setConnectionPhase("connected");
    },
    onError: (message) => {
      const state = store.getState();
      const hasSnapshotData =
        state.tasks.length > 0 ||
        state.workers.length > 0 ||
        state.events.length > 0 ||
        state.approvals.length > 0 ||
        state.missions.length > 0 ||
        state.missionMessages.length > 0;
      store.setConnectionPhase(hasSnapshotData ? "reconnecting" : "offline", message);
    },
    onMessage: (message) => {
      applyServerEvent(store, message);
    },
  });

  window.addEventListener("beforeunload", () => {
    offNavigate();
    offRateLimitActivate();
    offConnectionBadge();
    offApprovalsTaskbarFromStore();
    offApprovalsTaskbarFromPreferences();
    disconnectEvents();
    notificationCenter.stop();
    subscriptionRateLimitController.dispose();
    manager.dispose();
  });
}

function buildHeaderConnectionStatusBadge(
  state: {
    connected: boolean;
    connectionPhase: "connecting" | "connected" | "reconnecting" | "offline";
    connectionError?: string;
  },
): ConnectionStatusBadgeState {
  if (hasActiveConnection(state)) {
    return {
      text: "Connected",
      tooltip: "Backend connected. Live task updates enabled.",
      tone: "connected",
    };
  }

  if (isConnecting(state)) {
    return {
      text: "Connecting",
      tooltip: "Connecting to Overseer backend...",
      tone: "loading",
    };
  }

  if (isReconnecting(state)) {
    return {
      text: "Reconnecting",
      tooltip: describeLiveReconnectHint("state", state.connectionError),
      tone: "warning",
    };
  }

  return {
    text: "Offline",
    tooltip: describeUnavailableStatus({
      label: "Check status and retry.",
      connectionError: state.connectionError,
      includeErrorDetails: true,
    }),
    tone: "error",
  };
}

async function fetchSetupStatusSafe(client: OverseerClient): Promise<SetupStatusResponse | undefined> {
  try {
    return await client.fetchSetupStatus();
  } catch {
    return undefined;
  }
}

async function resolveBootstrapStatuses(
  container: HTMLElement,
  client: OverseerClient,
): Promise<{ authStatus: AuthStatusResponse; setupStatus?: SetupStatusResponse }> {
  let attempt = 0;

  while (true) {
    const authStatus = await fetchAuthStatusSafe(client);
    if (authStatus) {
      const setupStatus = authStatus.setupRequired ? await fetchSetupStatusSafe(client) : undefined;
      return setupStatus
        ? {
            authStatus,
            setupStatus,
          }
        : {
            authStatus,
          };
    }

    attempt += 1;
    renderBootstrapWait(container, attempt);
    await delay(1_000);
  }
}

function renderBootstrapWait(container: HTMLElement, attempt: number): void {
  const title = H.create("h1").class("onboarding__title").text("Starting Overseer").el();
  const message = H.create("p")
    .class("onboarding__message")
    .text(attempt === 1
      ? "Connecting to the local backend before deciding whether setup or unlock is needed."
      : "Waiting for the local backend so Overseer can show the correct setup or unlock screen.")
    .el();
  const purpose = H.create("p")
    .class("onboarding__hint")
    .text(`${describeOverseerMissionPurpose()} ${describeOverseerCodexRuntimeFit()}`)
    .el();
  const hint = H.create("p")
    .class("onboarding__hint")
    .text("Tip: keep `npm run dev:full` running and open the app at http://localhost:5173.")
    .el();
  const status = H.create("p")
    .class("onboarding__status")
    .text(attempt === 1 ? "Checking local startup..." : `Still waiting for backend response (attempt ${attempt}).`)
    .el();
  const card = H.div().class("onboarding__card").append(title, message, purpose, hint, status).el();
  const overlay = H.div().class("onboarding-overlay").append(card).el();
  container.replaceChildren(overlay);
}

function delay(milliseconds: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, milliseconds);
  });
}

async function ensureAuthenticated(
  container: HTMLElement,
  client: OverseerClient,
  initialStatus?: AuthStatusResponse,
): Promise<void> {
  const authStatus = initialStatus ?? await fetchAuthStatusSafe(client);
  if (!authStatus || authStatus.authenticated || authStatus.setupRequired) {
    return;
  }

  const title = H.create("h1").class("onboarding__title").text("Unlock Overseer").el();
  const message = H.create("p")
    .class("onboarding__message")
    .text("Enter your Overseer password to continue on this device.")
    .el();
  const purpose = H.create("p")
    .class("onboarding__hint")
    .text(`${describeOverseerMissionPurpose()} ${describeOverseerCodexRuntimeFit()}`)
    .el();
  const credentialUsernameInput = createPasswordManagerUsernameInput(window.location.hostname);
  const passwordInput = H.create("input")
    .class("onboarding__input")
    .attr("id", "overseer-unlock-password")
    .attr("name", "current-password")
    .attr("type", "password")
    .attr("autocomplete", "current-password")
    .attr("placeholder", "Password")
    .el();
  const hint = H.create("p")
    .class("onboarding__hint")
    .text(resolveUnlockHint(authStatus))
    .el();
  const submitButton = H.button()
    .class("onboarding__submit")
    .attr("type", "submit")
    .text("Unlock app")
    .el();
  const status = H.create("p")
    .class("onboarding__status")
    .text(authStatus.message || "Session locked. Unlock to continue.")
    .el();
  const unlockForm = H.create("form")
    .class("onboarding__form")
    .attr("autocomplete", "on")
    .append(credentialUsernameInput, passwordInput, hint, submitButton, status)
    .el();
  const card = H.div().class("onboarding__card").append(title, message, purpose, unlockForm).el();
  const overlay = H.div().class("onboarding-overlay").append(card).el();
  container.replaceChildren(overlay);

  await new Promise<void>((resolve) => {
    unlockForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void submit();
    });
    passwordInput.addEventListener("keydown", (event) => {
      if (!shouldSubmitOnboardingAuthFormWithKey(event)) {
        return;
      }
      event.preventDefault();
      void submit();
    });

    async function submit(): Promise<void> {
      const candidate = passwordInput.value.trim();
      if (!candidate) {
        status.textContent = "Password is required.";
        return;
      }

      submitButton.disabled = true;
      status.textContent = "Unlocking...";

      try {
        const auth: AuthUnlockResponse = await client.unlock(candidate);
        client.setAuthToken(auth.sessionToken);
        sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, auth.sessionToken);
        resolve();
      } catch (error) {
        status.textContent = normalizeError(error);
        submitButton.disabled = false;
      }
    }
  });
}

async function fetchAuthStatusSafe(client: OverseerClient): Promise<AuthStatusResponse | undefined> {
  try {
    return await client.fetchAuthStatus();
  } catch {
    return undefined;
  }
}

function resolveUnlockHint(authStatus: AuthStatusResponse): string {
  if (authStatus.passwordSourceDetail) {
    return authStatus.passwordSourceDetail;
  }

  return "Tip: use the password currently configured for Overseer on this backend.";
}

async function runFirstRunOnboarding(
  container: HTMLElement,
  client: OverseerClient,
  setupStatus?: SetupStatusResponse,
): Promise<void> {
  const title = H.create("h1").class("onboarding__title").text("Set your local Overseer password").el();
  const message = H.create("p")
    .class("onboarding__message")
    .text(setupStatus?.message || "First run needs one local password before Overseer can start normally.")
    .el();
  const purpose = H.create("p")
    .class("onboarding__hint")
    .text(`${describeOverseerMissionPurpose()} ${describeOverseerCodexRuntimeFit()}`)
    .el();

  const passwordInput = H.create("input")
    .class("onboarding__input")
    .attr("id", "overseer-setup-password")
    .attr("name", "new-password")
    .attr("type", "password")
    .attr("autocomplete", "new-password")
    .attr("placeholder", "Choose a password (minimum 8 characters)")
    .el();
  const credentialUsernameInput = createPasswordManagerUsernameInput(window.location.hostname);

  const hint = H.create("p")
    .class("onboarding__hint")
    .text("This password protects local API access and unlocks the app UI.")
    .el();

  const checklist = H.create("ul")
    .class("onboarding__list")
    .append(
      H.create("li").text("Use a unique password (do not reuse old defaults).").el(),
      H.create("li").text("Store it safely — you'll need it each time the session is locked.").el(),
    )
    .el();

  const status = H.create("p")
    .class("onboarding__status")
    .text("Setup required before normal use.")
    .el();

  const submitButton = H.button()
    .class("onboarding__submit")
    .attr("type", "submit")
    .text("Save password and continue")
    .el();

  const setupForm = H.create("form")
    .class("onboarding__form")
    .attr("autocomplete", "on")
    .append(credentialUsernameInput, passwordInput, hint, checklist, submitButton, status)
    .el();

  const card = H.div()
    .class("onboarding__card")
    .append(title, message, purpose, setupForm)
    .el();
  const overlay = H.div().class("onboarding-overlay").append(card).el();
  container.replaceChildren(overlay);

  await new Promise<void>((resolve) => {
    setupForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void submit();
    });
    passwordInput.addEventListener("keydown", (event) => {
      if (!shouldSubmitOnboardingAuthFormWithKey(event)) {
        return;
      }
      event.preventDefault();
      void submit();
    });

    async function submit(): Promise<void> {
      const candidate = passwordInput.value.trim();
      if (!candidate) {
        status.textContent = "Password is required.";
        return;
      }

      submitButton.disabled = true;
      status.textContent = "Saving setup...";

      try {
        const result: CompleteSetupResponse = await client.completeBasicAuthSetup(candidate);
        const auth: AuthUnlockResponse = await client.unlock(candidate);
        client.setAuthToken(auth.sessionToken);
        sessionStorage.setItem(AUTH_TOKEN_STORAGE_KEY, auth.sessionToken);
        status.textContent = result.message;
        resolve();
      } catch (error) {
        status.textContent = normalizeError(error);
        submitButton.disabled = false;
      }
    }
  });
}

function createPasswordManagerUsernameInput(hostname: string): HTMLInputElement {
  return H.create("input")
    .class("onboarding__sr-only")
    .attr("type", "text")
    .attr("name", "username")
    .attr("autocomplete", "username")
    .attr("tabindex", "-1")
    .attr("aria-hidden", "true")
    .attr("value", resolvePasswordManagerUsername(hostname))
    .el();
}
