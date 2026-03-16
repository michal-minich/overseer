import type { SubscriptionRateLimitsResponse } from "../../shared/protocol";
import { describeSubscriptionGuardrailSettingsAction } from "./subscription-rate-limit-copy";

export interface SubscriptionRateLimitBadgeViewState {
  text: string;
  tooltip: string;
  blocked?: boolean;
  loading?: boolean;
  actionable?: boolean;
}

export function buildSubscriptionRateLimitBadgeState(
  response: SubscriptionRateLimitsResponse,
): SubscriptionRateLimitBadgeViewState {
  const fiveHourRemaining = response.snapshot?.fiveHour?.remainingPercent;
  const weeklyRemaining = response.snapshot?.weekly?.remainingPercent;
  const text = `${formatSubscriptionRateLimitPercent(fiveHourRemaining)} / ${formatSubscriptionRateLimitPercent(weeklyRemaining)}`;

  const tooltipParts = ["Rate limit remaining 5h / weekly"];
  const resetHints = buildResetHints(response);
  if (resetHints.length > 0) {
    tooltipParts.push(`Resets: ${resetHints.join("; ")}`);
  }
  let actionable = false;

  if (response.status.blocked) {
    if (response.status.reason) {
      tooltipParts.push(response.status.reason);
    }

    tooltipParts.push(describeSubscriptionGuardrailSettingsAction());
    actionable = true;
  } else if (!response.available) {
    tooltipParts.push("Snapshot unavailable; starts stay allowed.");
    tooltipParts.push(response.message);
  }

  return {
    text,
    tooltip: tooltipParts.join(" · "),
    blocked: response.status.blocked,
    actionable,
  };
}

export function formatSubscriptionRateLimitPercent(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "--%";
  }

  return `${Math.round(Math.max(0, Math.min(100, value)))}%`;
}

function buildResetHints(response: SubscriptionRateLimitsResponse): string[] {
  const hints: string[] = [];
  const fiveHourReset = formatResetTimestamp(response.snapshot?.fiveHour?.resetsAt);
  if (fiveHourReset) {
    hints.push(`5h ${fiveHourReset}`);
  }

  const weeklyReset = formatResetTimestamp(response.snapshot?.weekly?.resetsAt);
  if (weeklyReset) {
    hints.push(`weekly ${weeklyReset}`);
  }

  return hints;
}

function formatResetTimestamp(value: number | null | undefined): string | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }

  return new Date(value).toISOString().replace(".000Z", "Z");
}
