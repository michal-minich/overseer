export interface AppPreferences {
  notificationsEnabled: boolean;
  speechPlaybackEnabled: boolean;
  speechInputEnabled: boolean;
}

type Listener = (preferences: AppPreferences) => void;

const STORAGE_KEY = "overseer.preferences.v1";

const DEFAULT_PREFERENCES: AppPreferences = {
  notificationsEnabled: true,
  speechPlaybackEnabled: false,
  speechInputEnabled: true,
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

    const raw = localStorage.getItem(STORAGE_KEY);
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
      localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
    } catch {
      // Ignore storage write errors.
    }
  }
}

function isStorageAvailable(): boolean {
  try {
    return typeof localStorage !== "undefined";
  } catch {
    return false;
  }
}
