import type { StateSnapshot } from "../../shared/protocol.js";
import type { IdCounters } from "./IdCounters.js";
import type { PersistedState } from "./StateFileCodec.js";
import { StateFileIo } from "./StateFileIo.js";

interface PendingStateWrite {
  snapshot: StateSnapshot;
  counters: IdCounters;
}

export class StateFileStore {
  private readonly io: StateFileIo;
  private pendingWrite: PendingStateWrite | undefined;
  private writeTimer: NodeJS.Timeout | undefined;
  private writeChain: Promise<void> = Promise.resolve();

  constructor(
    filePath: string,
    private readonly flushDelayMs = 180,
  ) {
    this.io = new StateFileIo(filePath);
  }

  async loadState(): Promise<PersistedState | undefined> {
    return this.io.load();
  }

  scheduleSave(snapshot: StateSnapshot, counters: IdCounters): void {
    this.pendingWrite = { snapshot, counters };
    this.ensureWriteTimer();
  }

  async flush(): Promise<void> {
    this.clearWriteTimer();
    this.enqueuePendingWrite();
    await this.writeChain;
  }

  private ensureWriteTimer(): void {
    if (this.writeTimer) {
      return;
    }

    this.writeTimer = setTimeout(() => {
      this.writeTimer = undefined;
      this.enqueuePendingWrite();
    }, this.flushDelayMs);
  }

  private clearWriteTimer(): void {
    if (!this.writeTimer) {
      return;
    }

    clearTimeout(this.writeTimer);
    this.writeTimer = undefined;
  }

  private enqueuePendingWrite(): void {
    const pendingWrite = this.takePendingWrite();
    if (!pendingWrite) {
      return;
    }

    this.writeChain = this.writeChain
      .then(async () => {
        await this.io.save(pendingWrite.snapshot, pendingWrite.counters);
      })
      .catch((error) => {
        console.error("[state-file-store] failed to persist runtime state", error);
      });
  }

  private takePendingWrite(): PendingStateWrite | undefined {
    const pendingWrite = this.pendingWrite;
    if (!pendingWrite) {
      return undefined;
    }

    this.pendingWrite = undefined;
    return pendingWrite;
  }
}
