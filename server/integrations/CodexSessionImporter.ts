import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { CodexSessionSummary } from "../../shared/protocol.js";
import {
  deriveImportedSessionTitle,
  extractSessionMessages,
  extractSessionMeta,
  parseSessionIndexEntries,
  parseSessionRecords,
  selectPrompt,
  summarizeImportedOutput,
  type ParsedSessionRecord,
  type SessionIndexEntry,
  type SessionMessages,
  type SessionMeta,
  type SessionSource,
} from "./CodexSessionData.js";
import { CodexSessionFileIndex } from "./CodexSessionFileIndex.js";

export interface ImportableCodexSession {
  id: string;
  title: string;
  prompt: string;
  output: string;
  summary: string;
  createdAt: string;
  updatedAt: string;
  cwd?: string;
  source?: SessionSource;
}

export class CodexSessionImporter {
  private readonly fileIndex: CodexSessionFileIndex;

  constructor(
    private readonly codexHome = join(homedir(), ".codex"),
  ) {
    this.fileIndex = new CodexSessionFileIndex(join(this.codexHome, "sessions"));
  }

  async listSessions(limit = 30): Promise<CodexSessionSummary[]> {
    const entries = (await this.readSortedIndexEntries()).slice(0, limit);
    return Promise.all(entries.map((entry) => this.buildSessionSummary(entry)));
  }

  async importSession(sessionId: string): Promise<ImportableCodexSession | undefined> {
    const indexEntry = await this.findIndexEntry(sessionId);
    if (!indexEntry) {
      return undefined;
    }

    const records = await this.readSessionRecords(sessionId);
    if (!records) {
      return undefined;
    }

    return this.buildImportedSession(sessionId, indexEntry, records);
  }

  async resolveSessionCwd(sessionId: string): Promise<string | undefined> {
    const meta = await this.readSessionMeta(sessionId);
    return meta.cwd;
  }

  private async readIndexEntries(): Promise<SessionIndexEntry[]> {
    const indexPath = join(this.codexHome, "session_index.jsonl");
    const content = await readTextFile(indexPath);
    if (!content) {
      return [];
    }

    return parseSessionIndexEntries(content);
  }

  private async readSessionMeta(sessionId: string): Promise<SessionMeta> {
    const records = await this.readSessionRecords(sessionId);
    if (!records) {
      return {};
    }

    return this.extractMeta(records);
  }

  private async readSessionRecords(sessionId: string): Promise<ParsedSessionRecord[] | undefined> {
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

  private extractMeta(records: ParsedSessionRecord[]): SessionMeta {
    return extractSessionMeta(records);
  }

  private extractMessages(records: ParsedSessionRecord[]): SessionMessages {
    return extractSessionMessages(records);
  }

  private async readSortedIndexEntries(): Promise<SessionIndexEntry[]> {
    const entries = await this.readIndexEntries();
    return [...entries].sort((left, right) =>
      (right.updated_at ?? "").localeCompare(left.updated_at ?? ""),
    );
  }

  private async findIndexEntry(sessionId: string): Promise<SessionIndexEntry | undefined> {
    const entries = await this.readIndexEntries();
    return entries.find((entry) => entry.id === sessionId);
  }

  private async buildSessionSummary(entry: SessionIndexEntry): Promise<CodexSessionSummary> {
    const meta = await this.readSessionMeta(entry.id);
    const session: CodexSessionSummary = {
      id: entry.id,
      title: entry.thread_name?.trim() || "Codex session",
      updatedAt: entry.updated_at ?? new Date().toISOString(),
    };

    if (meta.cwd) {
      session.cwd = meta.cwd;
    }

    if (meta.source) {
      session.source = meta.source;
    }

    return session;
  }

  private buildImportedSession(
    sessionId: string,
    indexEntry: SessionIndexEntry,
    records: ParsedSessionRecord[],
  ): ImportableCodexSession {
    const meta = this.extractMeta(records);
    const messages = this.extractMessages(records);
    const timestamps = this.collectTimestamps(records);
    const prompt = selectPrompt(messages.userMessages);
    const output = this.selectOutput(messages);
    const createdAt = meta.createdAt ??
      timestamps[0] ??
      indexEntry.updated_at ??
      new Date().toISOString();
    const imported: ImportableCodexSession = {
      id: sessionId,
      title: indexEntry.thread_name?.trim() || deriveImportedSessionTitle(prompt),
      prompt,
      output,
      summary: summarizeImportedOutput(output),
      createdAt,
      updatedAt: timestamps.at(-1) ??
        indexEntry.updated_at ??
        createdAt,
    };

    if (meta.cwd) {
      imported.cwd = meta.cwd;
    }

    if (meta.source) {
      imported.source = meta.source;
    }

    return imported;
  }

  private collectTimestamps(records: ParsedSessionRecord[]): string[] {
    return records
      .map((record) => record.timestamp)
      .filter((value): value is string => typeof value === "string" && value.length > 0);
  }

  private selectOutput(messages: SessionMessages): string {
    return messages.assistantMessages.at(-1) ??
      messages.assistantFallbackMessages.at(-1) ??
      "No assistant output captured in session.";
  }
}

async function readTextFile(filePath: string): Promise<string | undefined> {
  try {
    return await readFile(filePath, "utf8");
  } catch {
    return undefined;
  }
}
