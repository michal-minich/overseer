import type { OverseerState } from "./OverseerStore";
import { OverseerStore } from "./OverseerStore";
import { PreferencesStore } from "./PreferencesStore";
import {
  createNotificationCenterBrowser,
  type NotificationCenterBrowser,
} from "./notification-center-browser";
import {
  buildNotificationCenterEffect,
  createNotificationCenterTracker,
  type NotificationCenterTracker,
} from "./notification-center-model";

export class NotificationCenter {
  private unsubscribeFromStore: (() => void) | undefined;
  private tracker: NotificationCenterTracker = createNotificationCenterTracker();

  constructor(
    private readonly store: OverseerStore,
    private readonly preferences: PreferencesStore,
    private readonly browser: NotificationCenterBrowser = createNotificationCenterBrowser(),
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
    return this.browser.getNotificationPermission();
  }

  requestPermission(): Promise<NotificationPermission | "unsupported"> {
    return this.browser.requestNotificationPermission();
  }

  private handleState(state: OverseerState): void {
    const effect = buildNotificationCenterEffect(
      state,
      this.tracker,
      this.preferences.get().notificationsEnabled,
    );
    this.tracker = effect.nextTracker;
    this.browser.setDocumentTitle(effect.title);

    if (this.browser.getNotificationPermission() !== "granted") {
      return;
    }

    for (const notification of effect.notifications) {
      this.browser.showNotification(notification);
    }
  }
}
