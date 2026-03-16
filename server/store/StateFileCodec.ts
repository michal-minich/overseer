import type { StateSnapshot } from "../../shared/protocol.js";
import type { IdCounters } from "./IdCounters.js";

interface PersistedFile {
  version: number;
  savedAt: string;
  snapshot: StateSnapshot;
  counters?: IdCounters;
}

export interface PersistedState {
  snapshot: StateSnapshot;
  counters?: IdCounters;
}

export function parsePersistedState(raw: string): PersistedState | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }

  if (!parsed || typeof parsed !== "object" || !("snapshot" in parsed)) {
    return undefined;
  }

  const parsedRecord = parsed as Record<string, unknown>;
  const snapshot = extractSnapshot(parsedRecord["snapshot"]);
  if (!snapshot) {
    return undefined;
  }

  const counters = extractCounters(parsedRecord["counters"]);
  if (counters) {
    return { snapshot, counters };
  }

  return { snapshot };
}

export function serializePersistedState(
  snapshot: StateSnapshot,
  counters: IdCounters,
): string {
  const payload: PersistedFile = {
    version: 1,
    savedAt: new Date().toISOString(),
    snapshot,
    counters,
  };

  return JSON.stringify(payload, null, 2);
}

function extractSnapshot(value: unknown): StateSnapshot | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const snapshotRecord = value as Record<string, unknown>;
  if (!Array.isArray(snapshotRecord["tasks"])) {
    return undefined;
  }
  if (!Array.isArray(snapshotRecord["workers"])) {
    return undefined;
  }
  if (!Array.isArray(snapshotRecord["events"])) {
    return undefined;
  }
  if (!Array.isArray(snapshotRecord["approvals"])) {
    return undefined;
  }
  const missions = Array.isArray(snapshotRecord["missions"])
    ? (snapshotRecord["missions"] as StateSnapshot["missions"])
    : [];
  const missionMessages = Array.isArray(snapshotRecord["missionMessages"])
    ? (snapshotRecord["missionMessages"] as StateSnapshot["missionMessages"])
    : [];

  return {
    tasks: snapshotRecord["tasks"] as StateSnapshot["tasks"],
    workers: snapshotRecord["workers"] as StateSnapshot["workers"],
    events: snapshotRecord["events"] as StateSnapshot["events"],
    approvals: snapshotRecord["approvals"] as StateSnapshot["approvals"],
    missions,
    missionMessages,
  };
}

function extractCounters(value: unknown): IdCounters | undefined {
  if (!value || typeof value !== "object") {
    return undefined;
  }

  const record = value as Record<string, unknown>;
  const taskNextId = readPositiveInt(record["taskNextId"]);
  const eventNextId = readPositiveInt(record["eventNextId"]);
  const approvalNextId = readPositiveInt(record["approvalNextId"]);
  const missionNextId = readPositiveInt(record["missionNextId"]) ?? 1;
  const missionMessageNextId = readPositiveInt(record["missionMessageNextId"]) ?? 1;

  if (!taskNextId || !eventNextId || !approvalNextId) {
    return undefined;
  }

  return {
    taskNextId,
    eventNextId,
    approvalNextId,
    missionNextId,
    missionMessageNextId,
  };
}

function readPositiveInt(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return undefined;
  }

  const normalized = Math.trunc(value);
  if (normalized < 1) {
    return undefined;
  }

  return normalized;
}
