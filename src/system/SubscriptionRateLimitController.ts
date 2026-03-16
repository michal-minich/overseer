import type { TaskStatus } from "../../shared/protocol";
import type { AppManager } from "../app-management/AppManager";
import { OverseerClient } from "./OverseerClient";
import type { OverseerState } from "./OverseerStore";
import { OverseerStore } from "./OverseerStore";
import { buildSubscriptionRateLimitBadgeState } from "./subscription-rate-limit-badge";

const DEFAULT_POLL_INTERVAL_MS = 60 * 1000;

export class SubscriptionRateLimitController {
  private intervalId: number | undefined;
  private unsubscribeFromStore: (() => void) | undefined;
  private unsubscribeFromHover: (() => void) | undefined;
  private handleManualRefreshEvent: (() => void) | undefined;

  private seededTaskStatuses = false;
  private readonly taskStatusById = new Map<string, TaskStatus>();
  private refreshInFlight = false;
  private refreshQueued = false;

  constructor(
    private readonly client: OverseerClient,
    private readonly store: OverseerStore,
    private readonly manager: AppManager,
    private readonly pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
  ) {}

  start(): void {
    this.manager.setSubscriptionRateLimitBadge({
      text: "--% / --%",
      tooltip: "Rate limit remaining 5h / weekly",
      loading: true,
    });

    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.handleStoreUpdate(state);
    });

    this.unsubscribeFromHover = this.manager.onSubscriptionRateLimitPointerEnter(() => {
      this.requestRefresh();
    });

    this.intervalId = window.setInterval(() => {
      this.requestRefresh();
    }, this.pollIntervalMs);

    const handleManualRefresh = () => {
      this.requestRefresh();
    };
    window.addEventListener("overseer:subscription-rate-limits-refresh", handleManualRefresh);
    this.handleManualRefreshEvent = () => {
      window.removeEventListener("overseer:subscription-rate-limits-refresh", handleManualRefresh);
    };

    this.requestRefresh();
  }

  dispose(): void {
    if (this.intervalId !== undefined) {
      window.clearInterval(this.intervalId);
      this.intervalId = undefined;
    }

    this.unsubscribeFromStore?.();
    this.unsubscribeFromStore = undefined;

    this.unsubscribeFromHover?.();
    this.unsubscribeFromHover = undefined;

    this.handleManualRefreshEvent?.();
    this.handleManualRefreshEvent = undefined;
  }

  private handleStoreUpdate(state: OverseerState): void {
    if (!this.seededTaskStatuses) {
      this.seedTaskStatuses(state.tasks);
      return;
    }

    let terminalTaskChanged = false;
    const seenTaskIds = new Set<string>();

    for (const task of state.tasks) {
      seenTaskIds.add(task.id);
      const previousStatus = this.taskStatusById.get(task.id);
      this.taskStatusById.set(task.id, task.status);
      if (previousStatus !== task.status && isTerminalTaskStatus(task.status)) {
        terminalTaskChanged = true;
      }
    }

    for (const taskId of this.taskStatusById.keys()) {
      if (!seenTaskIds.has(taskId)) {
        this.taskStatusById.delete(taskId);
      }
    }

    if (terminalTaskChanged) {
      this.requestRefresh();
    }
  }

  private seedTaskStatuses(tasks: readonly OverseerState["tasks"][number][]): void {
    this.taskStatusById.clear();
    for (const task of tasks) {
      this.taskStatusById.set(task.id, task.status);
    }

    this.seededTaskStatuses = true;
  }

  private requestRefresh(): void {
    if (this.refreshInFlight) {
      this.refreshQueued = true;
      return;
    }

    void this.refreshNow();
  }

  private async refreshNow(): Promise<void> {
    this.refreshInFlight = true;

    try {
      const response = await this.client.fetchSubscriptionRateLimits();
      this.manager.setSubscriptionRateLimitBadge(buildSubscriptionRateLimitBadgeState(response));
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      this.manager.setSubscriptionRateLimitBadge({
        text: "--% / --%",
        tooltip: `Rate limit remaining 5h / weekly. Failed to refresh: ${message}`,
      });
    } finally {
      this.refreshInFlight = false;
      if (this.refreshQueued) {
        this.refreshQueued = false;
        this.requestRefresh();
      }
    }
  }
}

function isTerminalTaskStatus(status: TaskStatus): boolean {
  return status === "completed" || status === "failed" || status === "cancelled";
}
