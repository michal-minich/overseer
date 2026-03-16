export interface NotificationCenterBrowserNotification {
  title: string;
  body: string;
}

export interface NotificationCenterBrowser {
  getNotificationPermission(): NotificationPermission | "unsupported";
  requestNotificationPermission(): Promise<NotificationPermission | "unsupported">;
  showNotification(notification: NotificationCenterBrowserNotification): void;
  setDocumentTitle(title: string): void;
}

export function createNotificationCenterBrowser(): NotificationCenterBrowser {
  return {
    getNotificationPermission(): NotificationPermission | "unsupported" {
      if (typeof window === "undefined" || !("Notification" in window)) {
        return "unsupported";
      }

      return window.Notification.permission;
    },

    async requestNotificationPermission(): Promise<NotificationPermission | "unsupported"> {
      if (typeof window === "undefined" || !("Notification" in window)) {
        return "unsupported";
      }

      if (window.Notification.permission === "granted") {
        return "granted";
      }

      return window.Notification.requestPermission();
    },

    showNotification(notification: NotificationCenterBrowserNotification): void {
      if (typeof window === "undefined" || !("Notification" in window)) {
        return;
      }

      new Notification(notification.title, {
        body: notification.body,
        icon: "/icons/icon-192.png",
        badge: "/icons/icon-192.png",
        tag: "overseer-status",
      });
    },

    setDocumentTitle(title: string): void {
      document.title = title;
    },
  };
}
