import type { AppId } from "./common";

const CONTINUE_SESSION_EVENT = "overseer:continue-session";
const NAVIGATE_EVENT = "overseer:navigate";
const OPEN_TASK_EVENT = "overseer:open-task";

export interface ContinueSessionIntent {
  sessionId: string;
  prompt?: string;
  sourceTaskId?: string;
}

export interface NavigateIntent {
  appId: AppId;
}

export interface OpenTaskIntent {
  taskId: string;
}

export function dispatchContinueSessionIntent(intent: ContinueSessionIntent): void {
  dispatchWindowIntent(CONTINUE_SESSION_EVENT, intent);
}

export function onContinueSessionIntent(
  handler: (intent: ContinueSessionIntent) => void,
): () => void {
  return subscribeWindowIntent(CONTINUE_SESSION_EVENT, (intent) => {
    const sessionId = intent?.sessionId?.trim().toLowerCase();
    if (!sessionId) {
      return undefined;
    }

    return {
      ...intent,
      sessionId,
    };
  }, handler);
}

export function dispatchNavigateIntent(intent: NavigateIntent): void {
  dispatchWindowIntent(NAVIGATE_EVENT, intent);
}

export function onNavigateIntent(handler: (intent: NavigateIntent) => void): () => void {
  return subscribeWindowIntent(NAVIGATE_EVENT, (intent) => {
    return intent?.appId ? intent : undefined;
  }, handler);
}

export function dispatchOpenTaskIntent(intent: OpenTaskIntent): void {
  dispatchWindowIntent(OPEN_TASK_EVENT, intent);
}

export function onOpenTaskIntent(handler: (intent: OpenTaskIntent) => void): () => void {
  return subscribeWindowIntent(OPEN_TASK_EVENT, (intent) => {
    const taskId = intent?.taskId?.trim();
    return taskId ? { taskId } : undefined;
  }, handler);
}

function dispatchWindowIntent<T>(eventName: string, detail: T): void {
  window.dispatchEvent(new CustomEvent<T>(eventName, {
    detail,
  }));
}

function subscribeWindowIntent<T>(
  eventName: string,
  normalize: (intent: T | undefined) => T | undefined,
  handler: (intent: T) => void,
): () => void {
  const listener: EventListener = (event) => {
    const intent = normalize((event as CustomEvent<T>).detail);
    if (intent) {
      handler(intent);
    }
  };

  window.addEventListener(eventName, listener);
  return () => {
    window.removeEventListener(eventName, listener);
  };
}
