import { homedir } from "node:os";
import { join } from "node:path";
import type { SubscriptionRateLimitSnapshot, SubscriptionRateLimitWindow } from "../../shared/protocol.js";
import { CodexSessionDataSource } from "../integrations/CodexSessionDataSource.js";
import { selectRecentSessionIndexEntries } from "../integrations/integrations.js";
import type { ParsedSessionRecord } from "../integrations/integrations.js";

const FIVE_HOUR_WINDOW_MINUTES = 300;
const WEEKLY_WINDOW_MINUTES = 10_080;

export interface CodexSessionRateLimitReadResult {
  available: boolean;
  snapshot?: SubscriptionRateLimitSnapshot;
  message: string;
}

interface RawRateLimitWindow {
  usedPercent: number;
  remainingPercent: number;
  windowMinutes: number | null;
  resetsAt: number | null;
}

interface RawRateLimitSnapshot {
  fiveHour: RawRateLimitWindow | null;
  weekly: RawRateLimitWindow | null;
}

interface SessionRateLimitRecord {
  timestamp?: string;
  rateLimits: RawRateLimitSnapshot;
}

export class CodexSessionRateLimitReader {
  private readonly dataSource: CodexSessionDataSource;

  constructor(
    codexHome = join(homedir(), ".codex"),
    private readonly searchDepth = 16,
  ) {
    this.dataSource = new CodexSessionDataSource(codexHome);
  }

  async readLatestSnapshot(): Promise<CodexSessionRateLimitReadResult> {
    const entries = selectRecentSessionIndexEntries(await this.dataSource.readIndexEntries(), this.searchDepth);
    if (entries.length === 0) {
      return {
        available: false,
        message: "No local Codex sessions found yet. Start guardrails remain open until a snapshot is available.",
      };
    }

    for (const entry of entries) {
      const records = await this.dataSource.readSessionRecords(entry.id);
      if (!records || records.length === 0) {
        continue;
      }

      const latest = findLatestRateLimitRecord(records);
      if (!latest) {
        continue;
      }

      return {
        available: true,
        message: "Rate limits loaded from local Codex session logs.",
        snapshot: {
          fetchedAt: new Date().toISOString(),
          source: "codex-session-log",
          sessionId: entry.id,
          ...(latest.timestamp ? { eventTimestamp: latest.timestamp } : {}),
          fiveHour: toRateLimitWindow("fiveHour", latest.rateLimits.fiveHour),
          weekly: toRateLimitWindow("weekly", latest.rateLimits.weekly),
        },
      };
    }

    return {
      available: false,
      message: "No recent Codex session rate-limit snapshots are available yet. Start guardrails remain open until a snapshot is available.",
    };
  }
}

function findLatestRateLimitRecord(
  records: readonly ParsedSessionRecord[],
): SessionRateLimitRecord | undefined {
  for (let index = records.length - 1; index >= 0; index -= 1) {
    const record = records[index];
    if (!record) {
      continue;
    }

    const rateLimits = parseRateLimitsRecord(record.payload);
    if (!rateLimits) {
      continue;
    }

    return {
      ...(record.timestamp ? { timestamp: record.timestamp } : {}),
      rateLimits,
    };
  }

  return undefined;
}

function parseRateLimitsRecord(payload: unknown): RawRateLimitSnapshot | undefined {
  const payloadRecord = asRecord(payload);
  if (readString(payloadRecord["type"]) !== "token_count") {
    return undefined;
  }

  const rateLimits = asRecord(payloadRecord["rate_limits"]);
  const parsedPrimary = parseRawWindow(rateLimits["primary"]);
  const parsedSecondary = parseRawWindow(rateLimits["secondary"]);
  if (!parsedPrimary && !parsedSecondary) {
    return undefined;
  }

  const windows = [parsedPrimary, parsedSecondary].filter(
    (candidate): candidate is RawRateLimitWindow => !!candidate,
  );
  const fiveHour = findWindowByMinutes(windows, FIVE_HOUR_WINDOW_MINUTES) ?? parsedPrimary ?? null;
  const weekly = findWindowByMinutes(windows, WEEKLY_WINDOW_MINUTES) ?? parsedSecondary ?? null;

  return {
    fiveHour,
    weekly,
  };
}

function findWindowByMinutes(
  windows: readonly RawRateLimitWindow[],
  windowMinutes: number,
): RawRateLimitWindow | undefined {
  return windows.find((candidate) => candidate.windowMinutes === windowMinutes);
}

function parseRawWindow(value: unknown): RawRateLimitWindow | undefined {
  const record = asRecord(value);
  const usedPercentRaw = toFiniteNumber(record["used_percent"]);
  const remainingPercentRaw = toFiniteNumber(record["remaining_percent"]);
  if (usedPercentRaw === undefined && remainingPercentRaw === undefined) {
    return undefined;
  }

  const scale = resolvePercentScale(usedPercentRaw, remainingPercentRaw);
  const usedPercent = toNormalizedPercent(usedPercentRaw, scale);
  const remainingPercent = toNormalizedPercent(remainingPercentRaw, scale);

  const resolvedUsedPercent =
    usedPercent ?? (remainingPercent !== undefined ? clampPercent(100 - remainingPercent) : undefined);
  const resolvedRemainingPercent =
    remainingPercent ?? (resolvedUsedPercent !== undefined ? clampPercent(100 - resolvedUsedPercent) : undefined);

  if (resolvedUsedPercent === undefined || resolvedRemainingPercent === undefined) {
    return undefined;
  }

  return {
    usedPercent: resolvedUsedPercent,
    remainingPercent: resolvedRemainingPercent,
    windowMinutes: toFiniteNumber(record["window_minutes"]) ?? null,
    resetsAt: normalizeResetTimestamp(toFiniteNumber(record["resets_at"])),
  };
}

function toRateLimitWindow(
  windowId: SubscriptionRateLimitWindow["windowId"],
  raw: RawRateLimitWindow | null,
): SubscriptionRateLimitWindow | null {
  if (!raw) {
    return null;
  }

  return {
    windowId,
    usedPercent: raw.usedPercent,
    remainingPercent: raw.remainingPercent,
    windowMinutes: raw.windowMinutes,
    resetsAt: raw.resetsAt,
  };
}

function resolvePercentScale(
  usedPercent: number | undefined,
  remainingPercent: number | undefined,
): "ratio" | "percent" {
  const values = [usedPercent, remainingPercent].filter((value): value is number => typeof value === "number");
  if (values.some((value) => value > 1)) {
    return "percent";
  }

  if (usedPercent !== undefined && remainingPercent !== undefined) {
    const total = usedPercent + remainingPercent;
    if (total > 1.5 && total <= 100.5) {
      return "percent";
    }
  }

  return "ratio";
}

function toNormalizedPercent(value: number | undefined, scale: "ratio" | "percent"): number | undefined {
  if (value === undefined) {
    return undefined;
  }

  return clampPercent(scale === "ratio" ? value * 100 : value);
}

function normalizeResetTimestamp(value: number | undefined): number | null {
  if (value === undefined) {
    return null;
  }

  if (value <= 0) {
    return value;
  }

  // Codex logs can emit Unix epoch seconds while UI formatting expects ms.
  return value < 1_000_000_000_000 ? value * 1000 : value;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function toFiniteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function clampPercent(value: number): number {
  if (value < 0) {
    return 0;
  }

  if (value > 100) {
    return 100;
  }

  return value;
}
