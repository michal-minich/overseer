import type { Dirent } from "node:fs";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { readSessionIdFromFilename } from "./CodexSessionData.js";

export class CodexSessionFileIndex {
  private readonly sessionFilesById = new Map<string, string>();
  private loaded = false;

  constructor(private readonly sessionsDirectoryPath: string) {}

  async findSessionFile(sessionId: string): Promise<string | undefined> {
    await this.ensureLoaded();

    const cachedPath = this.sessionFilesById.get(sessionId);
    if (cachedPath) {
      return cachedPath;
    }

    await this.rebuild();
    return this.sessionFilesById.get(sessionId);
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) {
      return;
    }

    await this.rebuild();
  }

  private async rebuild(): Promise<void> {
    this.sessionFilesById.clear();
    await this.walk(this.sessionsDirectoryPath);
    this.loaded = true;
  }

  private async walk(directoryPath: string): Promise<void> {
    const entries = await readDirectoryEntries(directoryPath);
    if (!entries) {
      return;
    }

    for (const entry of entries) {
      const entryPath = join(directoryPath, entry.name);
      if (entry.isDirectory()) {
        await this.walk(entryPath);
        continue;
      }

      if (!entry.isFile() || !entry.name.endsWith(".jsonl")) {
        continue;
      }

      const sessionId = readSessionIdFromFilename(entry.name);
      if (sessionId) {
        this.sessionFilesById.set(sessionId, entryPath);
      }
    }
  }
}

async function readDirectoryEntries(directoryPath: string): Promise<Dirent[] | undefined> {
  try {
    return await readdir(directoryPath, {
      withFileTypes: true,
      encoding: "utf8",
    });
  } catch {
    return undefined;
  }
}
