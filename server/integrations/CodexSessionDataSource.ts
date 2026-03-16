import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CodexSessionFileIndex } from "./CodexSessionFileIndex.js";
import {
  parseSessionIndexEntries,
  parseSessionRecords,
  type ParsedSessionRecord,
  type SessionIndexEntry,
} from "./integrations.js";

export class CodexSessionDataSource {
  private readonly fileIndex: CodexSessionFileIndex;

  constructor(private readonly codexHome: string) {
    this.fileIndex = new CodexSessionFileIndex(join(this.codexHome, "sessions"));
  }

  async readIndexEntries(): Promise<SessionIndexEntry[]> {
    const indexPath = join(this.codexHome, "session_index.jsonl");
    const content = await readTextFile(indexPath);
    if (!content) {
      return [];
    }

    return parseSessionIndexEntries(content);
  }

  async readSessionRecords(sessionId: string): Promise<ParsedSessionRecord[] | undefined> {
    const filePath = await this.fileIndex.findSessionFile(sessionId);
    if (!filePath) {
      return undefined;
    }

    const content = await readTextFile(filePath);
    if (!content) {
      return undefined;
    }

    return parseSessionRecords(content);
  }
}

async function readTextFile(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return undefined;
  }
}
