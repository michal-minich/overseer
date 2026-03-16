import type {
  RateLimitGuardrailSettings,
  SubscriptionRateLimitGuardrailStatus,
  SubscriptionRateLimitSnapshot,
  SubscriptionRateLimitWindow,
  SubscriptionRateLimitWindowId,
} from "../../shared/protocol.js";

export const DEFAULT_RATE_LIMIT_GUARDRAIL_SETTINGS: RateLimitGuardrailSettings = {
  fiveHourStopPercent: 20,
  weeklyStopPercent: 20,
};

export const RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX = "Start blocked by rate-limit guardrail:";
export const RATE_LIMIT_GUARDRAIL_RETRY_DELAY_MS = 3 * 60 * 1000;

export function normalizeRateLimitGuardrailSettings(
  settings: RateLimitGuardrailSettings,
): RateLimitGuardrailSettings {
  return {
    fiveHourStopPercent: normalizeRateLimitGuardrailThreshold(settings.fiveHourStopPercent),
    weeklyStopPercent: normalizeRateLimitGuardrailThreshold(settings.weeklyStopPercent),
  };
}

export function normalizeRateLimitGuardrailThreshold(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }

  if (value <= 0) {
    return 0;
  }

  const normalized = Math.trunc(value);
  if (normalized <= 0) {
    return 1;
  }

  return clampPercent(normalized);
}

export function evaluateRateLimitGuardrails(
  settings: RateLimitGuardrailSettings,
  snapshot: SubscriptionRateLimitSnapshot | undefined,
): SubscriptionRateLimitGuardrailStatus {
  const normalized = normalizeRateLimitGuardrailSettings(settings);
  const blockedWindows: SubscriptionRateLimitWindowId[] = [];

  if (isWindowBlocked(snapshot?.fiveHour ?? null, normalized.fiveHourStopPercent)) {
    blockedWindows.push("fiveHour");
  }

  if (isWindowBlocked(snapshot?.weekly ?? null, normalized.weeklyStopPercent)) {
    blockedWindows.push("weekly");
  }

  if (blockedWindows.length === 0) {
    return {
      blocked: false,
      blockedWindows: [],
    };
  }

  return {
    blocked: true,
    blockedWindows,
    reason: buildRateLimitGuardrailBlockReason(blockedWindows, normalized, snapshot),
  };
}

export function isRateLimitGuardrailBlockReason(message: string | undefined): boolean {
  if (!message) {
    return false;
  }

  return message.startsWith(RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX);
}

export function summarizeRateLimitGuardrailBlockReason(message: string | undefined): string | undefined {
  if (!message || !isRateLimitGuardrailBlockReason(message)) {
    return undefined;
  }

  const detail = message
    .slice(RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX.length)
    .trim()
    .replace(/\.+$/, "");
  if (!detail) {
    return undefined;
  }

  return detail
    .replace(/\bremaining\s+/gi, "")
    .replace(/\s+is below\s+/gi, " < ")
    .replace(/\s*;\s*/g, "; ");
}

function buildRateLimitGuardrailBlockReason(
  blockedWindows: readonly SubscriptionRateLimitWindowId[],
  settings: RateLimitGuardrailSettings,
  snapshot: SubscriptionRateLimitSnapshot | undefined,
): string {
  const details = blockedWindows.map((windowId) => {
    const threshold = windowId === "fiveHour"
      ? settings.fiveHourStopPercent
      : settings.weeklyStopPercent;
    const windowSnapshot = windowId === "fiveHour" ? snapshot?.fiveHour ?? null : snapshot?.weekly ?? null;
    const remaining = windowSnapshot ? formatPercent(windowSnapshot.remainingPercent) : "unknown";
    const label = windowId === "fiveHour" ? "5h" : "weekly";
    return `${label} remaining ${remaining}% is below ${threshold}%`;
  });

  return `${RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX} ${details.join("; ")}.`;
}

function isWindowBlocked(
  windowSnapshot: SubscriptionRateLimitWindow | null,
  threshold: number,
): boolean {
  if (threshold <= 0 || !windowSnapshot) {
    return false;
  }

  return windowSnapshot.remainingPercent < threshold;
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

function formatPercent(value: number): string {
  const normalized = Math.round(clampPercent(value) * 10) / 10;
  if (Number.isInteger(normalized)) {
    return String(normalized);
  }

  return normalized.toFixed(1);
}
