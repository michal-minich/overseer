import { homedir } from "node:os";
import { join } from "node:path";
import type { CodexSessionSummary } from "../../shared/protocol.js";
import {
  extractSessionMeta,
  extractSessionMessages,
  type SessionMeta,
} from "./integrations.js";
import {
  buildCodexSessionSummary,
  buildImportableCodexSession,
  type ImportableCodexSession,
} from "./integrations.js";
import { CodexSessionDataSource } from "./CodexSessionDataSource.js";
import {
  findSessionIndexEntry,
  selectRecentSessionIndexEntries,
} from "./integrations.js";
import type {
  ParsedSessionRecord,
  SessionIndexEntry,
} from "./integrations.js";

export class CodexSessionImporter {
  private readonly dataSource: CodexSessionDataSource;

  constructor(codexHome = join(homedir(), ".codex")) {
    this.dataSource = new CodexSessionDataSource(codexHome);
  }

  async listSessions(limit = 30): Promise<CodexSessionSummary[]> {
    const entries = selectRecentSessionIndexEntries(await this.dataSource.readIndexEntries(), limit);
    return Promise.all(entries.map((entry) => this.buildSessionSummary(entry)));
  }

  async importSession(sessionId: string): Promise<ImportableCodexSession | undefined> {
    const indexEntry = await this.findIndexEntry(sessionId);
    if (!indexEntry) {
      return undefined;
    }

    const records = await this.dataSource.readSessionRecords(sessionId);
    if (!records) {
      return undefined;
    }

    return this.buildImportedSession(sessionId, indexEntry, records);
  }

  async resolveSessionCwd(sessionId: string): Promise<string | undefined> {
    const meta = await this.readSessionMeta(sessionId);
    return meta.cwd;
  }

  private async readSessionMeta(sessionId: string): Promise<SessionMeta> {
    const records = await this.dataSource.readSessionRecords(sessionId);
    if (!records) {
      return {};
    }

    return extractSessionMeta(records);
  }

  private async findIndexEntry(sessionId: string): Promise<SessionIndexEntry | undefined> {
    return findSessionIndexEntry(await this.dataSource.readIndexEntries(), sessionId);
  }

  private async buildSessionSummary(entry: SessionIndexEntry): Promise<CodexSessionSummary> {
    const meta = await this.readSessionMeta(entry.id);
    return buildCodexSessionSummary(entry, meta, new Date().toISOString());
  }

  private buildImportedSession(
    sessionId: string,
    indexEntry: SessionIndexEntry,
    records: ParsedSessionRecord[],
  ): ImportableCodexSession {
    const meta = extractSessionMeta(records);
    const messages = extractSessionMessages(records);
    return buildImportableCodexSession(
      sessionId,
      indexEntry,
      records,
      meta,
      messages,
      new Date().toISOString(),
    );
  }
}
