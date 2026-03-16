import type { ReasoningEffort } from "../../../shared/protocol";
import { TASK_START_DRAFT_STORAGE_KEY } from "../../system/storage-keys";

export interface TaskStartDraftPersistence {
  promptDraft?: string;
  selectedProjectName?: string;
  selectedModelId?: string;
  selectedReasoningEffort?: ReasoningEffort;
}

export function readTaskStartDraft(): TaskStartDraftPersistence {
  if (!isStorageAvailable()) {
    return {};
  }

  try {
    const raw = window.localStorage.getItem(TASK_START_DRAFT_STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as TaskStartDraftPersistence;
    return {
      ...(typeof parsed.promptDraft === "string" ? { promptDraft: parsed.promptDraft } : {}),
      ...(typeof parsed.selectedProjectName === "string" ? { selectedProjectName: parsed.selectedProjectName } : {}),
      ...(typeof parsed.selectedModelId === "string" ? { selectedModelId: parsed.selectedModelId } : {}),
      ...(isReasoningEffort(parsed.selectedReasoningEffort) ? { selectedReasoningEffort: parsed.selectedReasoningEffort } : {}),
    };
  } catch {
    return {};
  }
}

export function writeTaskStartDraft(draft: TaskStartDraftPersistence): void {
  if (!isStorageAvailable()) {
    return;
  }

  try {
    window.localStorage.setItem(TASK_START_DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // Ignore storage write failures.
  }
}

export function clearTaskStartDraft(): void {
  if (!isStorageAvailable()) {
    return;
  }

  try {
    window.localStorage.removeItem(TASK_START_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup failures.
  }
}

function isReasoningEffort(value: unknown): value is ReasoningEffort {
  return value === "low" || value === "medium" || value === "high" || value === "xhigh";
}

function isStorageAvailable(): boolean {
  try {
    return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
  } catch {
    return false;
  }
}
