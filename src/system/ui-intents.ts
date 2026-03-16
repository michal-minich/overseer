import type { AppId } from "./common";
import { normalizeLowercaseTrimmedText, normalizeTrimmedText } from "./normalized-text";

const CONTINUE_SESSION_EVENT = "overseer:continue-session";
const NAVIGATE_EVENT = "overseer:navigate";
const OPEN_TASK_EVENT = "overseer:open-task";
const OPEN_MISSION_EVENT = "overseer:open-mission";
const OPEN_TASK_START_EVENT = "overseer:open-task-start";
const OPEN_MISSION_START_EVENT = "overseer:open-mission-start";
const MISSION_NOTE_EVENT = "overseer:mission-note";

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

export interface OpenMissionIntent {
  missionId: string;
}

export interface OpenTaskStartIntent {}

export interface OpenMissionStartIntent {}

export interface MissionNoteIntent {
  missionId: string;
}

export function dispatchContinueSessionIntent(intent: ContinueSessionIntent): void {
  dispatchWindowIntent(CONTINUE_SESSION_EVENT, intent);
}

export function onContinueSessionIntent(
  handler: (intent: ContinueSessionIntent) => void,
): () => void {
  return subscribeWindowIntent(CONTINUE_SESSION_EVENT, (intent) => {
    const sessionId = normalizeLowercaseTrimmedText(intent?.sessionId);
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
    const taskId = normalizeTrimmedText(intent?.taskId);
    return taskId ? { taskId } : undefined;
  }, handler);
}

export function dispatchOpenMissionIntent(intent: OpenMissionIntent): void {
  dispatchWindowIntent(OPEN_MISSION_EVENT, intent);
}

export function onOpenMissionIntent(handler: (intent: OpenMissionIntent) => void): () => void {
  return subscribeWindowIntent(OPEN_MISSION_EVENT, (intent) => {
    const missionId = normalizeMissionId(intent?.missionId);
    return missionId ? { missionId } : undefined;
  }, handler);
}

export function dispatchOpenTaskStartIntent(intent: OpenTaskStartIntent = {}): void {
  dispatchWindowIntent(OPEN_TASK_START_EVENT, intent);
}

export function onOpenTaskStartIntent(handler: (intent: OpenTaskStartIntent) => void): () => void {
  return subscribeWindowIntent(OPEN_TASK_START_EVENT, (intent) => intent ?? {}, handler);
}

export function dispatchOpenMissionStartIntent(intent: OpenMissionStartIntent = {}): void {
  dispatchWindowIntent(OPEN_MISSION_START_EVENT, intent);
}

export function onOpenMissionStartIntent(handler: (intent: OpenMissionStartIntent) => void): () => void {
  return subscribeWindowIntent(OPEN_MISSION_START_EVENT, (intent) => intent ?? {}, handler);
}

export function dispatchMissionNoteIntent(intent: MissionNoteIntent): void {
  dispatchWindowIntent(MISSION_NOTE_EVENT, intent);
}

export function onMissionNoteIntent(handler: (intent: MissionNoteIntent) => void): () => void {
  return subscribeWindowIntent(MISSION_NOTE_EVENT, (intent) => {
    const missionId = normalizeMissionId(intent?.missionId);
    return missionId ? { missionId } : undefined;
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

function normalizeMissionId(value: string | undefined): string | undefined {
  const normalized = normalizeLowercaseTrimmedText(value);
  if (!normalized || !/^mission-\d+$/i.test(normalized)) {
    return undefined;
  }

  return normalized;
}
