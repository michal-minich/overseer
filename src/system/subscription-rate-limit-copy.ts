const RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX = "start blocked by rate-limit guardrail:";
const SUBSCRIPTION_GUARDRAIL_BLOCK_PHRASE = "blocked by subscription guardrails";
const SUBSCRIPTION_GUARDRAIL_SETTINGS_TARGET = "Open Settings -> Subscription Rate Limits.";
const SUBSCRIPTION_RATE_LIMIT_STATUS_LOADING_TEXT = "Loading subscription rate-limit status...";
const SUBSCRIPTION_RATE_LIMIT_STATUS_AND_GUARDRAILS_LOADING_TEXT =
  "Loading subscription rate-limit status and start guardrail thresholds...";
const SUBSCRIPTION_RATE_LIMIT_GUARDRAIL_SAVE_START_TEXT = "Saving rate-limit guardrail thresholds...";
const SUBSCRIPTION_RATE_LIMIT_GUARDRAIL_BLOCK_FALLBACK_MESSAGE = "Start blocked by rate-limit guardrail.";
const MISSION_QUEUED_SUBSCRIPTION_BUDGET_RECOVERY_TEXT = "Queued: waiting for subscription budget recovery.";
const MISSION_QUEUED_SUBSCRIPTION_GUARDRAIL_RECOVERY_TEXT =
  "Queued for the next cycle start and waiting for subscription guardrail recovery";

export function isSubscriptionStartBlockedMessage(message: string | undefined): boolean {
  if (!message) {
    return false;
  }

  const normalized = message.trim().toLowerCase();
  return normalized.startsWith(RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX)
    || normalized.includes(SUBSCRIPTION_GUARDRAIL_BLOCK_PHRASE);
}

export function summarizeSubscriptionStartBlockedDetail(message: string | undefined): string | undefined {
  if (!message || !isSubscriptionStartBlockedMessage(message)) {
    return undefined;
  }

  const trimmed = message.trim();
  const normalized = trimmed.toLowerCase();
  if (normalized.startsWith(RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX)) {
    return normalizeDetail(trimmed.slice(RATE_LIMIT_GUARDRAIL_BLOCK_PREFIX.length));
  }

  const detailMatch = trimmed.match(/\(([^)]+)\)/);
  if (!detailMatch?.[1]) {
    return undefined;
  }

  return normalizeDetail(detailMatch[1]);
}

function normalizeDetail(detailText: string): string | undefined {
  const detail = detailText.trim().replace(/\.+$/, "");
  if (!detail) {
    return undefined;
  }

  return detail
    .replace(/\bremaining\s+/gi, "")
    .replace(/\s+is below\s+/gi, " < ")
    .replace(/\s*;\s*/g, "; ");
}

export function describeSubscriptionStartBlockedAction(options: {
  actionLabel: string;
  message: string;
  includeSettingsHint?: boolean;
}): string {
  const detail = summarizeSubscriptionStartBlockedDetail(options.message);
  const parts = [`${options.actionLabel} blocked by subscription guardrails.`];
  if (detail) {
    parts.push(`Threshold hit: ${detail}.`);
  }

  if (options.includeSettingsHint !== false) {
    parts.push(describeSubscriptionGuardrailSettingsAction());
  }

  return parts.join(" ");
}

export function describeSubscriptionGuardrailSettingsAction(): string {
  return `Next step: ${describeSubscriptionGuardrailSettingsTarget()}`;
}

export function describeSubscriptionGuardrailSettingsTarget(): string {
  return SUBSCRIPTION_GUARDRAIL_SETTINGS_TARGET;
}

export function describeSubscriptionRateLimitStatusLoading(): string {
  return SUBSCRIPTION_RATE_LIMIT_STATUS_LOADING_TEXT;
}

export function describeSubscriptionRateLimitStatusAndGuardrailsLoading(): string {
  return SUBSCRIPTION_RATE_LIMIT_STATUS_AND_GUARDRAILS_LOADING_TEXT;
}

export function describeSubscriptionRateLimitGuardrailSaveStart(): string {
  return SUBSCRIPTION_RATE_LIMIT_GUARDRAIL_SAVE_START_TEXT;
}

export function describeSubscriptionGuardrailBlockFallbackMessage(): string {
  return SUBSCRIPTION_RATE_LIMIT_GUARDRAIL_BLOCK_FALLBACK_MESSAGE;
}

export function describeMissionQueuedForSubscriptionBudgetRecovery(): string {
  return MISSION_QUEUED_SUBSCRIPTION_BUDGET_RECOVERY_TEXT;
}

export function describeMissionQueuedForSubscriptionGuardrailRecovery(): string {
  return MISSION_QUEUED_SUBSCRIPTION_GUARDRAIL_RECOVERY_TEXT;
}
