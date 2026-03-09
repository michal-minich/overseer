import type { TaskStatus } from "../../shared/protocol";
import type { OverseerState } from "./overseer-store";
import { OverseerStore } from "./overseer-store";
import { PreferencesStore } from "./preferences";

export class NotificationCenter {
  private unsubscribeFromStore: (() => void) | undefined;

  private latestState: OverseerState | undefined;
  private initialized = false;

  private knownPendingApprovals = new Set<string>();
  private knownTaskStatus = new Map<string, TaskStatus>();

  constructor(
    private readonly store: OverseerStore,
    private readonly preferences: PreferencesStore,
  ) {}

  start(): void {
    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.handleState(state);
    });
  }

  stop(): void {
    this.unsubscribeFromStore?.();
  }

  getPermission(): NotificationPermission | "unsupported" {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }

    return window.Notification.permission;
  }

  async requestPermission(): Promise<NotificationPermission | "unsupported"> {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return "unsupported";
    }

    if (window.Notification.permission === "granted") {
      return "granted";
    }

    return window.Notification.requestPermission();
  }

  private handleState(state: OverseerState): void {
    this.latestState = state;
    this.updateDocumentTitle();

    if (!this.initialized) {
      this.refreshKnownSets(state);
      this.initialized = true;
      return;
    }

    const preferences = this.preferences.get();
    if (!preferences.notificationsEnabled) {
      this.refreshKnownSets(state);
      return;
    }

    for (const approval of state.approvals) {
      if (approval.status !== "pending") {
        continue;
      }

      if (this.knownPendingApprovals.has(approval.id)) {
        continue;
      }

      this.knownPendingApprovals.add(approval.id);
      this.notify("Approval required", `${approval.taskId}: ${approval.reason}`);
    }

    for (const task of state.tasks) {
      const previousStatus = this.knownTaskStatus.get(task.id);
      if (previousStatus && previousStatus !== task.status) {
        if (task.status === "completed") {
          this.notify("Task completed", `${task.id}: ${task.title}`);
        } else if (task.status === "failed") {
          this.notify("Task failed", `${task.id}: ${task.error ?? "Unknown error"}`);
        }
      }

      this.knownTaskStatus.set(task.id, task.status);
    }
  }

  private refreshKnownSets(state: OverseerState): void {
    this.knownPendingApprovals = new Set(
      state.approvals
        .filter((approval) => approval.status === "pending")
        .map((approval) => approval.id),
    );

    this.knownTaskStatus = new Map(state.tasks.map((task) => [task.id, task.status]));
  }

  private notify(title: string, body: string): void {
    const permission = this.getPermission();
    if (permission !== "granted") {
      return;
    }

    new Notification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: "overseer-status",
    });
  }

  private updateDocumentTitle(): void {
    if (!this.latestState) {
      document.title = "Overseer";
      return;
    }

    const pendingApprovals = this.latestState.approvals.filter((approval) => approval.status === "pending").length;
    const runningTasks = this.latestState.tasks.filter((task) => task.status === "running").length;

    const parts: string[] = ["Overseer"];
    if (pendingApprovals > 0) {
      parts.push(`${pendingApprovals} approvals`);
    }
    if (runningTasks > 0) {
      parts.push(`${runningTasks} running`);
    }

    document.title = parts.join(" · ");
  }
}
