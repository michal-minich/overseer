export interface TaskDetailReadAloudUtterance {
  rate: number;
  pitch: number;
  onend: (() => void) | null;
  onerror: (() => void) | null;
}

export interface TaskDetailReadAloudEngine {
  cancel(): void;
  speak(utterance: TaskDetailReadAloudUtterance): void;
}

export interface TaskDetailReadAloudDependencies {
  engine?: TaskDetailReadAloudEngine | undefined;
  createUtterance?: ((text: string) => TaskDetailReadAloudUtterance) | undefined;
}

export interface TaskDetailReadAloudCallbacks {
  onEnded?: (() => void) | undefined;
  onError?: ((message: string) => void) | undefined;
}

export type TaskDetailReadAloudStartResult =
  | {
      ok: true;
    }
  | {
      ok: false;
      message: string;
    };

export class TaskDetailReadAloud {
  private activeTaskId: string | undefined;

  constructor(private readonly dependencies: TaskDetailReadAloudDependencies = {}) {}

  isSupported(): boolean {
    return !!this.resolveEngine();
  }

  isActive(): boolean {
    return !!this.activeTaskId;
  }

  isActiveFor(taskId: string | undefined): boolean {
    return !!taskId && this.activeTaskId === taskId;
  }

  start(
    taskId: string,
    text: string,
    callbacks: TaskDetailReadAloudCallbacks = {},
  ): TaskDetailReadAloudStartResult {
    const normalizedText = text.trim();
    if (!normalizedText) {
      return {
        ok: false,
        message: "No task text available to read aloud.",
      };
    }

    const engine = this.resolveEngine();
    if (!engine) {
      return {
        ok: false,
        message: "Read aloud is not available in this browser.",
      };
    }

    const utterance = this.createUtterance(normalizedText);

    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.onend = () => {
      this.stop(false);
      callbacks.onEnded?.();
    };
    utterance.onerror = () => {
      this.stop(false);
      callbacks.onError?.("Read aloud failed.");
    };

    this.stop();
    engine.cancel();
    engine.speak(utterance);
    this.activeTaskId = taskId;

    return {
      ok: true,
    };
  }

  stop(cancelPlayback = true): void {
    const engine = this.resolveEngine();
    if (cancelPlayback && engine && this.activeTaskId) {
      engine.cancel();
    }

    this.activeTaskId = undefined;
  }

  private resolveEngine(): TaskDetailReadAloudEngine | undefined {
    if (this.dependencies.engine) {
      return this.dependencies.engine;
    }

    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return undefined;
    }

    return window.speechSynthesis as unknown as TaskDetailReadAloudEngine;
  }

  private createUtterance(text: string): TaskDetailReadAloudUtterance {
    if (this.dependencies.createUtterance) {
      return this.dependencies.createUtterance(text);
    }

    return new SpeechSynthesisUtterance(text) as unknown as TaskDetailReadAloudUtterance;
  }
}
