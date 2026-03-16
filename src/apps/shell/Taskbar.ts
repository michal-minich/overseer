import { H } from "../../helpers/h";
import type { AppId } from "../../system/common";
import { iconCommandsForApp } from "./shell";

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

    const icon = createTaskbarIcon(item.id);
    icon.classList.add("taskbar-button__icon");
    icon.setAttribute("aria-hidden", "true");

    const button = H.button()
      .class("taskbar-button")
      .attr("type", "button")
      .attr("aria-label", item.title)
      .append(icon, H.span().class("taskbar-button__label").text(item.title).el())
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

  setButtonVisible(appId: AppId, visible: boolean): void {
    const button = this.buttons.get(appId);
    if (!button) {
      return;
    }

    button.hidden = !visible;
  }
}

function createTaskbarIcon(appId: AppId): SVGSVGElement {
  const icon = createSvgElement("svg");
  icon.setAttribute("viewBox", "0 0 24 24");
  icon.setAttribute("fill", "none");
  icon.setAttribute("stroke", "currentColor");
  icon.setAttribute("stroke-width", "2");
  icon.setAttribute("stroke-linecap", "round");
  icon.setAttribute("stroke-linejoin", "round");

  for (const command of iconCommandsForApp(appId)) {
    const element = createSvgElement(command.tag);
    for (const [key, value] of Object.entries(command.attrs)) {
      element.setAttribute(key, value);
    }
    icon.append(element);
  }

  return icon;
}

function createSvgElement<K extends "svg" | "path" | "circle" | "line">(
  name: K,
): SVGElementTagNameMap[K] {
  return document.createElementNS("http://www.w3.org/2000/svg", name);
}
