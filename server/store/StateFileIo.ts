import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { StateSnapshot } from "../../shared/protocol.js";
import type { IdCounters } from "./IdCounters.js";
import {
  parsePersistedState,
  serializePersistedState,
  type PersistedState,
} from "./StateFileCodec.js";

export class StateFileIo {
  constructor(private readonly filePath: string) {}

  async load(): Promise<PersistedState | undefined> {
    try {
      const raw = await readFile(this.filePath, "utf8");
      return parsePersistedState(raw);
    } catch (error) {
      if (isMissingFileError(error)) {
        return undefined;
      }

      throw error;
    }
  }

  async save(snapshot: StateSnapshot, counters: IdCounters): Promise<void> {
    const serialized = serializePersistedState(snapshot, counters);
    await this.writeAtomically(serialized);
  }

  private async writeAtomically(serialized: string): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;

    await writeFile(tmpPath, serialized, "utf8");
    await rename(tmpPath, this.filePath);
  }
}

function isMissingFileError(error: unknown): error is NodeJS.ErrnoException {
  return !!error && typeof error === "object" && "code" in error && error.code === "ENOENT";
}
