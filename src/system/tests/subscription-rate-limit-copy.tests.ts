import assert from "node:assert/strict";
import {
  describeSubscriptionGuardrailSettingsAction,
  describeSubscriptionGuardrailSettingsTarget,
  describeSubscriptionStartBlockedAction,
  isSubscriptionStartBlockedMessage,
  summarizeSubscriptionStartBlockedDetail,
} from "../subscription-rate-limit-copy.js";

export function testSubscriptionRateLimitCopy(): void {
  testSubscriptionStartBlockedMessageDetection();
  testSubscriptionStartBlockedDetailSummaries();
  testSubscriptionStartBlockedActionCopy();
  console.log("SUBSCRIPTION_RATE_LIMIT_COPY_TESTS_OK");
}

function testSubscriptionStartBlockedMessageDetection(): void {
  assert.equal(
    isSubscriptionStartBlockedMessage("Start blocked by rate-limit guardrail: 5h remaining 12% is below 20%."),
    true,
  );
  assert.equal(
    isSubscriptionStartBlockedMessage("Task start blocked by subscription guardrails (weekly 9% < 20%)."),
    true,
  );
  assert.equal(isSubscriptionStartBlockedMessage("Task failed: network"), false);
}

function testSubscriptionStartBlockedDetailSummaries(): void {
  assert.equal(
    summarizeSubscriptionStartBlockedDetail("Start blocked by rate-limit guardrail: weekly remaining 9% is below 20%."),
    "weekly 9% < 20%",
  );
  assert.equal(
    summarizeSubscriptionStartBlockedDetail("Task start blocked by subscription guardrails (5h 12% < 20%)."),
    "5h 12% < 20%",
  );
}

function testSubscriptionStartBlockedActionCopy(): void {
  const copy = describeSubscriptionStartBlockedAction({
    actionLabel: "Task start",
    message: "Start blocked by rate-limit guardrail: 5h remaining 12% is below 20%.",
  });
  assert.equal(
    copy,
    "Task start blocked by subscription guardrails. Threshold hit: 5h 12% < 20%. Next step: Open Settings -> Subscription Rate Limits.",
  );

  assert.equal(
    describeSubscriptionStartBlockedAction({
      actionLabel: "Mission cycle start",
      message: "Start blocked by rate-limit guardrail.",
      includeSettingsHint: false,
    }),
    "Mission cycle start blocked by subscription guardrails.",
  );
  assert.equal(
    describeSubscriptionGuardrailSettingsAction(),
    "Next step: Open Settings -> Subscription Rate Limits.",
  );
  assert.equal(
    describeSubscriptionGuardrailSettingsTarget(),
    "Open Settings -> Subscription Rate Limits.",
  );
}
