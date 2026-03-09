import { H } from "../../helpers/h";
import type { AppId } from "../../system/common";

export interface TaskbarButtonItem {
  id: AppId;
  title: string;
  onClick: () => void;
}

export class Taskbar {
  readonly root: HTMLDivElement;

  private readonly buttons = new Map<AppId, HTMLButtonElement>();

  constructor() {
    this.root = H.div().class("taskbar").el();
  }

  addButton(item: TaskbarButtonItem): void {
    if (this.buttons.has(item.id)) {
      return;
    }

    const button = H.button()
      .class("taskbar-button")
      .attr("type", "button")
      .attr("aria-label", item.title)
      .text(item.title)
      .on("click", item.onClick)
      .el();

    this.buttons.set(item.id, button);
    this.root.append(button);
  }

  setActive(activeId: AppId): void {
    for (const [id, button] of this.buttons.entries()) {
      button.classList.toggle("is-active", id === activeId);
    }
  }
}
