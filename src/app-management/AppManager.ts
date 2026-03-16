import { Taskbar } from "../apps/shell/Taskbar";
import { H } from "../helpers/h";
import type { AppId, AppView } from "../system/common";

interface RunningView {
  view: AppView;
  windowElement: HTMLDivElement;
}

export interface ConnectionStatusBadgeState {
  text: string;
  tooltip: string;
  tone?: "connected" | "loading" | "warning" | "error";
}

export interface SubscriptionRateLimitBadgeState {
  text: string;
  tooltip: string;
  blocked?: boolean;
  loading?: boolean;
  actionable?: boolean;
}

export class AppManager {
  readonly root: HTMLDivElement;

  private readonly taskbar: Taskbar;
  private readonly appArea: HTMLDivElement;
  private readonly connectionBadge: HTMLSpanElement;
  private readonly rateLimitBadge: HTMLButtonElement;
  private readonly runningViews = new Map<AppId, RunningView>();
  private readonly taskbarVisibility = new Map<AppId, boolean>();
  private rateLimitBadgeActionable = false;

  private activeId: AppId | undefined;

  constructor(container: HTMLElement) {
    const headerTitle = H.strong().class("shell-header__title").text("Overseer").el();
    this.connectionBadge = H.span()
      .class("shell-header__status", "is-loading")
      .attr("role", "status")
      .attr("aria-live", "polite")
      .attr("tabindex", "0")
      .attr("title", "Connecting to Overseer backend...")
      .text("Connecting")
      .el();
    this.rateLimitBadge = H.button()
      .class("shell-header__rate-limit", "is-loading")
      .attr("type", "button")
      .attr("role", "status")
      .attr("aria-live", "polite")
      .attr("title", "Rate limit remaining 5h / weekly")
      .text("--% / --%")
      .el();

    const header = H.div()
      .class("shell-header")
      .append(
        H.div().class("shell-header__identity").append(headerTitle).el(),
        H.div().class("shell-header__meta").append(this.connectionBadge, this.rateLimitBadge).el(),
      )
      .el();

    this.taskbar = new Taskbar();
    this.appArea = H.div().class("app-area").el();

    this.root = H.div().class("app-shell").append(header, this.appArea, this.taskbar.root).el();
    container.replaceChildren(this.root);
  }

  mount(view: AppView): void {
    if (this.runningViews.has(view.id)) {
      return;
    }

    const windowElement = H.div().class("app-window").el();
    windowElement.append(view.root);

    this.runningViews.set(view.id, { view, windowElement });
    this.taskbarVisibility.set(view.id, true);
    this.appArea.append(windowElement);

    this.taskbar.addButton({
      id: view.id,
      title: view.title,
      onClick: () => {
        this.activate(view.id);
      },
    });

    if (!this.activeId) {
      this.activate(view.id);
    }
  }

  activate(id: AppId): boolean {
    const running = this.runningViews.get(id);
    if (!running) {
      return false;
    }

    this.activeId = id;

    for (const [runningId, item] of this.runningViews.entries()) {
      item.windowElement.classList.toggle("is-active", runningId === id);
    }

    this.taskbar.setActive(id);
    running.view.onActivate?.();
    return true;
  }

  setTaskbarButtonVisibility(appId: AppId, visible: boolean): void {
    if (!this.runningViews.has(appId)) {
      return;
    }

    this.taskbarVisibility.set(appId, visible);
    this.taskbar.setButtonVisible(appId, visible);

    if (!visible && this.activeId === appId) {
      const fallbackId = this.findFirstVisibleAppId();
      if (fallbackId) {
        this.activate(fallbackId);
      }
    }
  }

  setSubscriptionRateLimitBadge(state: SubscriptionRateLimitBadgeState): void {
    this.rateLimitBadge.textContent = state.text;
    this.rateLimitBadge.title = state.tooltip;
    this.rateLimitBadge.classList.toggle("is-blocked", state.blocked === true);
    this.rateLimitBadge.classList.toggle("is-loading", state.loading === true);
    this.rateLimitBadgeActionable = state.actionable === true;
    this.rateLimitBadge.classList.toggle("is-actionable", this.rateLimitBadgeActionable);
    this.rateLimitBadge.setAttribute("aria-disabled", this.rateLimitBadgeActionable ? "false" : "true");
  }

  setConnectionStatusBadge(state: ConnectionStatusBadgeState): void {
    this.connectionBadge.textContent = state.text;
    this.connectionBadge.title = state.tooltip;
    const tone = state.tone ?? "connected";
    this.connectionBadge.classList.toggle("is-loading", tone === "loading");
    this.connectionBadge.classList.toggle("is-warning", tone === "warning");
    this.connectionBadge.classList.toggle("is-error", tone === "error");
  }

  onSubscriptionRateLimitPointerEnter(listener: () => void): () => void {
    const handleEnter = () => {
      listener();
    };

    this.rateLimitBadge.addEventListener("mouseenter", handleEnter);
    this.rateLimitBadge.addEventListener("focus", handleEnter);

    return () => {
      this.rateLimitBadge.removeEventListener("mouseenter", handleEnter);
      this.rateLimitBadge.removeEventListener("focus", handleEnter);
    };
  }

  onSubscriptionRateLimitActivate(listener: () => void): () => void {
    const handleActivate = () => {
      if (!this.rateLimitBadgeActionable) {
        return;
      }

      listener();
    };

    this.rateLimitBadge.addEventListener("click", handleActivate);
    return () => {
      this.rateLimitBadge.removeEventListener("click", handleActivate);
    };
  }

  dispose(): void {
    for (const item of this.runningViews.values()) {
      item.view.dispose();
    }
    this.runningViews.clear();
  }

  private findFirstVisibleAppId(): AppId | undefined {
    for (const appId of this.runningViews.keys()) {
      if (this.taskbarVisibility.get(appId) !== false) {
        return appId;
      }
    }

    return undefined;
  }
}
