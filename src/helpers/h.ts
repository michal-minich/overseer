export namespace H {
  export type Child = Node | string | undefined | null;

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
      for (const child of children) {
        if (child === undefined || child === null) {
          continue;
        }

        const node = typeof child === "string" ? document.createTextNode(child) : child;
        this.element.append(node);
      }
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
}
