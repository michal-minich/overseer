export namespace H {
  export type Child = Node | string | undefined | null | readonly Child[];

  export function single<E extends HTMLElement = HTMLElement>(
    selector: string,
    parent?: Document | Element,
  ): E {
    const element = (parent ?? document).querySelector<E>(selector);
    if (!element) {
      throw new Error(`No element '${selector}' found.`);
    }
    return element;
  }

  export class FluentElement<T extends HTMLElement> {
    readonly element: T;

    constructor(element: T) {
      this.element = element;
    }

    class(...names: string[]): this {
      for (const name of names) {
        if (name) {
          this.element.classList.add(name);
        }
      }
      return this;
    }

    attr(name: string, value: string): this {
      this.element.setAttribute(name, value);
      return this;
    }

    text(value: string): this {
      this.element.textContent = value;
      return this;
    }

    append(...children: Child[]): this {
      append(this.element, children);
      return this;
    }

    on<K extends keyof HTMLElementEventMap>(
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
      options?: AddEventListenerOptions | boolean,
    ): this {
      this.element.addEventListener(type, handler as EventListener, options);
      return this;
    }

    el(): T {
      return this.element;
    }
  }

  export function create<K extends keyof HTMLElementTagNameMap>(
    tagName: K,
  ): FluentElement<HTMLElementTagNameMap[K]> {
    return new FluentElement(document.createElement(tagName));
  }

  export function append<T extends Element>(element: T, ...children: Child[]): T {
    for (const child of children) {
      appendChild(element, child);
    }

    return element;
  }

  export function clear<T extends Element>(element: T, ...children: Child[]): T {
    element.replaceChildren();
    return append(element, ...children);
  }

  export function option(value: string, label: string): HTMLOptionElement {
    return create("option").attr("value", value).text(label).el();
  }

  export function div(): FluentElement<HTMLDivElement> {
    return create("div");
  }

  export function span(): FluentElement<HTMLSpanElement> {
    return create("span");
  }

  export function strong(): FluentElement<HTMLElementTagNameMap["strong"]> {
    return create("strong");
  }

  export function button(): FluentElement<HTMLButtonElement> {
    return create("button");
  }

  function appendChild(element: Element, child: Child): void {
    if (child === undefined || child === null) {
      return;
    }

    if (typeof child === "string") {
      element.append(document.createTextNode(child));
      return;
    }

    if (child instanceof Node) {
      element.append(child);
      return;
    }

    for (const nestedChild of child) {
      appendChild(element, nestedChild);
    }
  }
}
