import { Taskbar } from "../apps/shell/Taskbar";
import { H } from "../helpers/h";
import type { AppId, AppView } from "../system/common";

interface RunningView {
  view: AppView;
  windowElement: HTMLDivElement;
}

export class AppManager {
  readonly root: HTMLDivElement;

  private readonly taskbar: Taskbar;
  private readonly appArea: HTMLDivElement;
  private readonly runningViews = new Map<AppId, RunningView>();

  private activeId: AppId | undefined;

  constructor(container: HTMLElement) {
    const headerTitle = H.strong().class("shell-header__title").text("Overseer").el();
    const headerSubtitle = H.span().class("shell-header__subtitle").text("control panel").el();

    const header = H.div()
      .class("shell-header")
      .append(H.div().class("shell-header__identity").append(headerTitle, headerSubtitle).el())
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

  dispose(): void {
    for (const item of this.runningViews.values()) {
      item.view.dispose();
    }
    this.runningViews.clear();
  }
}
