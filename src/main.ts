import { registerSW } from "virtual:pwa-register";
import { AppManager } from "./app-management/AppManager";
import { InboxApp } from "./apps/inbox/InboxApp";
import { WorkersApp } from "./apps/workers/WorkersApp";
import { TaskDetailApp } from "./apps/task-detail/TaskDetailApp";
import { ApprovalsApp } from "./apps/approvals/ApprovalsApp";
import { SettingsApp } from "./apps/settings/SettingsApp";
import { H } from "./helpers/h";
import { OverseerClient } from "./system/overseer-client";
import { loadApiBaseUrl } from "./system/api-base";
import { NotificationCenter } from "./system/notification-center";
import { PreferencesStore } from "./system/preferences";
import { applyServerEvent } from "./system/server-events";
import { OverseerStore } from "./system/overseer-store";
import { normalizeError } from "./system/ui-format";
import { onNavigateIntent } from "./system/ui-intents";
import "./styles/main.css";

if (window.isSecureContext && "serviceWorker" in navigator) {
  registerSW({ immediate: true });
}

document.addEventListener("DOMContentLoaded", () => {
  void main();
});

async function main(): Promise<void> {
  const container = H.single<HTMLDivElement>("#app");
  const manager = new AppManager(container);
  const store = new OverseerStore();
  const configuredApiBasePath = import.meta.env["VITE_OVERSEER_API_URL"] || "/api";
  const apiBasePath = loadApiBaseUrl(configuredApiBasePath);
  const client = new OverseerClient(apiBasePath);
  const preferences = new PreferencesStore();
  const notificationCenter = new NotificationCenter(store, preferences);

  notificationCenter.start();

  manager.mount(new InboxApp(client, store, preferences));
  manager.mount(new TaskDetailApp(store, client));
  manager.mount(new WorkersApp(store, client));
  manager.mount(new ApprovalsApp(store, client));
  manager.mount(new SettingsApp(preferences, notificationCenter, client));

  manager.activate("inbox");
  const offNavigate = onNavigateIntent((intent) => {
    manager.activate(intent.appId);
  });

  try {
    const snapshot = await client.fetchSnapshot();
    store.replaceSnapshot(snapshot);
    store.setConnection(true);
  } catch (error) {
    const message = normalizeError(error);
    store.setConnection(false, message);
    console.warn("[ui] failed to fetch initial snapshot", message);
  }

  const disconnectEvents = client.connectEvents({
    onOpen: () => {
      store.setConnection(true);
    },
    onError: (message) => {
      store.setConnection(false, message);
    },
    onMessage: (message) => {
      applyServerEvent(store, message);
    },
  });

  window.addEventListener("beforeunload", () => {
    offNavigate();
    disconnectEvents();
    notificationCenter.stop();
    manager.dispose();
  });
}
