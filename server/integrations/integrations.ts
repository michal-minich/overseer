import type { CodexSessionSummary } from "../../shared/protocol.js";

export interface SessionIndexEntry {
  id: string;
  thread_name?: string;
  updated_at?: string;
}

export interface ParsedSessionRecord {
  timestamp?: string;
  type?: string;
  payload?: unknown;
}

export function parseSessionIndexEntries(content: string): SessionIndexEntry[] {
  return parseJsonLines(content, buildSessionIndexEntry);
}

export function parseSessionRecords(content: string): ParsedSessionRecord[] {
  return parseJsonLines(content, buildParsedSessionRecord);
}

function parseJsonLines<T>(
  content: string,
  mapParsedLine: (parsed: Record<string, unknown>) => T | undefined,
): T[] {
  const items: T[] = [];

  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const mapped = mapParsedLine(asRecord(parsed));
      if (mapped !== undefined) {
        items.push(mapped);
      }
    } catch {
      // Skip malformed lines.
    }
  }

  return items;
}

function buildSessionIndexEntry(
  parsed: Record<string, unknown>,
): SessionIndexEntry | undefined {
  const id = readString(parsed["id"]);
  if (!id) {
    return undefined;
  }

  const entry: SessionIndexEntry = { id };
  const threadName = readString(parsed["thread_name"]);
  const updatedAt = readString(parsed["updated_at"]);

  if (threadName) {
    entry.thread_name = threadName;
  }

  if (updatedAt) {
    entry.updated_at = updatedAt;
  }

  return entry;
}

function buildParsedSessionRecord(
  parsed: Record<string, unknown>,
): ParsedSessionRecord {
  const record: ParsedSessionRecord = {};
  const timestamp = readString(parsed["timestamp"]);
  const recordType = readString(parsed["type"]);

  if (timestamp) {
    record.timestamp = timestamp;
  }

  if (recordType) {
    record.type = recordType;
  }

  if (parsed["payload"] !== undefined) {
    record.payload = parsed["payload"];
  }

  return record;
}


export function readSessionIdFromFilename(filename: string): string | undefined {
  const match = filename.match(
    /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jsonl$/i,
  );
  return match?.[1]?.toLowerCase();
}

export function findSessionIndexEntry(
  entries: readonly SessionIndexEntry[],
  sessionId: string,
): SessionIndexEntry | undefined {
  return selectLatestSessionIndexEntries(entries).find((entry) => entry.id === sessionId);
}

export function selectRecentSessionIndexEntries(
  entries: readonly SessionIndexEntry[],
  limit: number,
): SessionIndexEntry[] {
  return selectLatestSessionIndexEntries(entries).slice(0, limit);
}

function selectLatestSessionIndexEntries(
  entries: readonly SessionIndexEntry[],
): SessionIndexEntry[] {
  const selectedEntriesById = new Map<string, SessionIndexEntry>();

  for (const entry of sortSessionIndexEntries(entries)) {
    if (!selectedEntriesById.has(entry.id)) {
      selectedEntriesById.set(entry.id, entry);
    }
  }

  return [...selectedEntriesById.values()];
}

function sortSessionIndexEntries(
  entries: readonly SessionIndexEntry[],
): SessionIndexEntry[] {
  return [...entries].sort((left, right) =>
    (right.updated_at ?? "").localeCompare(left.updated_at ?? ""),
  );
}

export type SessionSource = "vscode" | "cli" | "unknown";

export interface SessionMeta {
  cwd?: string;
  source?: SessionSource;
  createdAt?: string;
}

export interface SessionMessages {
  userMessages: string[];
  assistantMessages: string[];
  assistantFallbackMessages: string[];
}

export function extractSessionMeta(
  records: readonly ParsedSessionRecord[],
): SessionMeta {
  for (const record of records) {
    if (record.type !== "session_meta") {
      continue;
    }

    const payload = asRecord(record.payload);
    const rawSource = payload["source"];
    const cwd = readString(payload["cwd"]);
    const createdAt = readString(payload["timestamp"]);

    const meta: SessionMeta = {};
    meta.source = readSessionSource(rawSource);

    if (cwd) {
      meta.cwd = cwd;
    }

    if (createdAt) {
      meta.createdAt = createdAt;
    }

    return meta;
  }

  return {};
}

export function extractSessionMessages(
  records: readonly ParsedSessionRecord[],
): SessionMessages {
  const userMessages: string[] = [];
  const assistantMessages: string[] = [];
  const assistantFallbackMessages: string[] = [];

  for (const record of records) {
    if (record.type === "response_item") {
      appendResponseItemMessages(
        record,
        userMessages,
        assistantMessages,
        assistantFallbackMessages,
      );
      continue;
    }

    if (record.type === "event_msg") {
      appendEventMessages(
        record,
        userMessages,
        assistantMessages,
        assistantFallbackMessages,
      );
    }
  }

  return {
    userMessages,
    assistantMessages,
    assistantFallbackMessages,
  };
}

export function collectSessionTimestamps(
  records: readonly ParsedSessionRecord[],
): string[] {
  return records
    .map((record) => record.timestamp)
    .filter((value): value is string => typeof value === "string" && value.length > 0);
}

export function selectPrompt(userMessages: readonly string[]): string {
  if (userMessages.length === 0) {
    return "Imported Codex session.";
  }

  for (let index = userMessages.length - 1; index >= 0; index -= 1) {
    const candidate = userMessages[index]?.trim();
    if (!candidate || looksLikeBootstrapPayload(candidate)) {
      continue;
    }

    return candidate;
  }

  return userMessages[userMessages.length - 1] ?? "Imported Codex session.";
}

export function selectImportedOutput(messages: SessionMessages): string {
  return (
    messages.assistantMessages.at(-1) ??
    messages.assistantFallbackMessages.at(-1) ??
    "No assistant output captured in session."
  );
}

export function summarizeImportedOutput(output: string): string {
  const trimmed = output.trim();
  if (!trimmed) {
    return "Imported Codex session.";
  }

  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.trim() ?? "";
  if (!firstLine) {
    return "Imported Codex session.";
  }

  if (firstLine.length <= 120) {
    return firstLine;
  }

  return `${firstLine.slice(0, 117)}...`;
}

export function deriveImportedSessionTitle(prompt: string): string {
  const cleaned = prompt.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return "Imported Codex session";
  }

  if (cleaned.length <= 72) {
    return cleaned;
  }

  return `${cleaned.slice(0, 69)}...`;
}

function appendResponseItemMessages(
  record: ParsedSessionRecord,
  userMessages: string[],
  assistantMessages: string[],
  assistantFallbackMessages: string[],
): void {
  const payload = asRecord(record.payload);
  if (readString(payload["type"]) !== "message") {
    return;
  }

  const role = readString(payload["role"]);
  const content = extractContentText(payload["content"]);
  if (!content) {
    return;
  }

  if (role === "user") {
    const cleaned = sanitizeUserMessage(content);
    if (cleaned) {
      userMessages.push(cleaned);
    }
    return;
  }

  if (role === "assistant") {
    appendAssistantMessage(
      content,
      readString(payload["phase"]),
      assistantMessages,
      assistantFallbackMessages,
    );
  }
}

function appendEventMessages(
  record: ParsedSessionRecord,
  userMessages: string[],
  assistantMessages: string[],
  assistantFallbackMessages: string[],
): void {
  const payload = asRecord(record.payload);
  const eventType = readString(payload["type"]);

  if (eventType === "user_message") {
    const cleaned = sanitizeUserMessage(readString(payload["message"]) ?? "");
    if (cleaned) {
      userMessages.push(cleaned);
    }
    return;
  }

  if (eventType === "agent_message") {
    appendAssistantMessage(
      readString(payload["message"]) ?? "",
      readString(payload["phase"]),
      assistantMessages,
      assistantFallbackMessages,
    );
  }
}

function appendAssistantMessage(
  message: string,
  phase: string | undefined,
  assistantMessages: string[],
  assistantFallbackMessages: string[],
): void {
  const normalized = message.trim();
  if (!normalized) {
    return;
  }

  if (phase !== "commentary") {
    assistantMessages.push(normalized);
  }
  assistantFallbackMessages.push(normalized);
}

function readSessionSource(rawSource: unknown): SessionSource {
  if (rawSource === "vscode") {
    return "vscode";
  }

  if (rawSource === "cli") {
    return "cli";
  }

  return "unknown";
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function extractContentText(value: unknown): string {
  if (!Array.isArray(value)) {
    return "";
  }

  const parts: string[] = [];
  for (const item of value) {
    const record = asRecord(item);
    const text = readString(record["text"]);
    if (text) {
      parts.push(text);
    }
  }

  return parts.join("\n").trim();
}

function sanitizeUserMessage(message: string): string {
  const trimmed = message.trim();
  if (!trimmed || trimmed.includes("<environment_context>")) {
    return "";
  }

  return trimmed;
}

function looksLikeBootstrapPayload(value: string): boolean {
  const normalized = value.toLowerCase();
  return (
    normalized.includes("# agents.md instructions") ||
    normalized.includes("<instructions>") ||
    normalized.includes("<environment_context>")
  );
}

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

export function buildCodexSessionSummary(
  entry: SessionIndexEntry,
  meta: SessionMeta,
  now: string,
): CodexSessionSummary {
  const session: CodexSessionSummary = {
    id: entry.id,
    title: entry.thread_name?.trim() || "Codex session",
    updatedAt: entry.updated_at ?? now,
  };

  if (meta.cwd) {
    session.cwd = meta.cwd;
  }

  if (meta.source) {
    session.source = meta.source;
  }

  return session;
}

export function buildImportableCodexSession(
  sessionId: string,
  indexEntry: SessionIndexEntry,
  records: readonly ParsedSessionRecord[],
  meta: SessionMeta,
  messages: SessionMessages,
  now: string,
): ImportableCodexSession {
  const timestamps = collectSessionTimestamps(records);
  const prompt = selectPrompt(messages.userMessages);
  const output = selectImportedOutput(messages);
  const createdAt =
    meta.createdAt ??
    timestamps[0] ??
    indexEntry.updated_at ??
    now;

  const imported: ImportableCodexSession = {
    id: sessionId,
    title: indexEntry.thread_name?.trim() || deriveImportedSessionTitle(prompt),
    prompt,
    output,
    summary: summarizeImportedOutput(output),
    createdAt,
    updatedAt: timestamps.at(-1) ?? indexEntry.updated_at ?? createdAt,
  };

  if (meta.cwd) {
    imported.cwd = meta.cwd;
  }

  if (meta.source) {
    imported.source = meta.source;
  }

  return imported;
}
