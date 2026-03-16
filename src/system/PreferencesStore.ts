import {
  DEFAULT_MISSION_MEMORY_PROMPT,
  DEFAULT_TASK_MEMORY_PROMPT,
} from "./prompt-memory";
import { PREFERENCES_STORAGE_KEY } from "./storage-keys";

export interface AppPreferences {
  notificationsEnabled: boolean;
  speechPlaybackEnabled: boolean;
  speechInputEnabled: boolean;
  taskApprovalsEnabled: boolean;
  defaultModelId: string;
  defaultReasoningEffort: "low" | "medium" | "high" | "xhigh";
  defaultMissionMemoryPrompt: string;
  defaultTaskMemoryPrompt: string;
}

type Listener = (preferences: AppPreferences) => void;

const DEFAULT_PREFERENCES: AppPreferences = {
  notificationsEnabled: true,
  speechPlaybackEnabled: false,
  speechInputEnabled: true,
  taskApprovalsEnabled: false,
  defaultModelId: "",
  defaultReasoningEffort: "medium",
  defaultMissionMemoryPrompt: DEFAULT_MISSION_MEMORY_PROMPT,
  defaultTaskMemoryPrompt: DEFAULT_TASK_MEMORY_PROMPT,
};

export class PreferencesStore {
  private readonly listeners = new Set<Listener>();
  private preferences: AppPreferences;

  constructor() {
    this.preferences = this.readFromStorage();
  }

  get(): AppPreferences {
    return { ...this.preferences };
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.get());

    return () => {
      this.listeners.delete(listener);
    };
  }

  update(patch: Partial<AppPreferences>): void {
    this.preferences = {
      ...this.preferences,
      ...patch,
    };

    this.writeToStorage(this.preferences);
    this.emit();
  }

  private emit(): void {
    const snapshot = this.get();
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private readFromStorage(): AppPreferences {
    if (!isStorageAvailable()) {
      return { ...DEFAULT_PREFERENCES };
    }

    const raw = localStorage.getItem(PREFERENCES_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_PREFERENCES };
    }

    try {
      const parsed = JSON.parse(raw) as Partial<AppPreferences>;
      return {
        notificationsEnabled: typeof parsed.notificationsEnabled === "boolean"
          ? parsed.notificationsEnabled
          : DEFAULT_PREFERENCES.notificationsEnabled,
        speechPlaybackEnabled: typeof parsed.speechPlaybackEnabled === "boolean"
          ? parsed.speechPlaybackEnabled
          : DEFAULT_PREFERENCES.speechPlaybackEnabled,
        speechInputEnabled: typeof parsed.speechInputEnabled === "boolean"
          ? parsed.speechInputEnabled
          : DEFAULT_PREFERENCES.speechInputEnabled,
        taskApprovalsEnabled: typeof parsed.taskApprovalsEnabled === "boolean"
          ? parsed.taskApprovalsEnabled
          : DEFAULT_PREFERENCES.taskApprovalsEnabled,
        defaultModelId: typeof parsed.defaultModelId === "string" && parsed.defaultModelId.trim().length > 0
          ? parsed.defaultModelId.trim()
          : DEFAULT_PREFERENCES.defaultModelId,
        defaultReasoningEffort:
          parsed.defaultReasoningEffort === "low"
          || parsed.defaultReasoningEffort === "medium"
          || parsed.defaultReasoningEffort === "high"
          || parsed.defaultReasoningEffort === "xhigh"
            ? parsed.defaultReasoningEffort
            : DEFAULT_PREFERENCES.defaultReasoningEffort,
        defaultMissionMemoryPrompt: resolvePromptPreference(parsed, "defaultMissionMemoryPrompt"),
        defaultTaskMemoryPrompt: resolvePromptPreference(parsed, "defaultTaskMemoryPrompt"),
      };
    } catch {
      return { ...DEFAULT_PREFERENCES };
    }
  }

  private writeToStorage(preferences: AppPreferences): void {
    if (!isStorageAvailable()) {
      return;
    }

    try {
      localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage write errors.
    }
  }
}

function resolvePromptPreference(
  parsed: Partial<AppPreferences> & { defaultMemoryPrompt?: string },
  key: "defaultMissionMemoryPrompt" | "defaultTaskMemoryPrompt",
): string {
  const nextValue = parsed[key];
  if (typeof nextValue === "string") {
    return nextValue.trim();
  }

  if (typeof parsed.defaultMemoryPrompt === "string") {
    return parsed.defaultMemoryPrompt.trim();
  }

  return DEFAULT_PREFERENCES[key];
}

function isStorageAvailable(): boolean {
  try {
    return typeof localStorage !== "undefined";
  } catch {
    return false;
  }
}
