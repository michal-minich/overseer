import type { Mission } from "../../shared/protocol";
import {
  describeSubscriptionGuardrailSettingsTarget,
  isSubscriptionStartBlockedMessage,
} from "./subscription-rate-limit-copy";

export function missionHasRuntimeEnvironmentIssue(mission: Mission): boolean {
  const summaryText = mission.latestSummary?.toLowerCase() ?? "";
  const errorText = mission.lastError?.toLowerCase() ?? "";

  return summaryText.includes("runtime environment issue:")
    || errorText.includes("runtime precondition:");
}

export function missionHasSubscriptionGuardrailIssue(mission: Mission): boolean {
  const summaryText = mission.latestSummary?.toLowerCase() ?? "";
  return isSubscriptionStartBlockedMessage(mission.lastError)
    || summaryText.includes("rate-limit recovery");
}

export function missionHasProjectWorkflowBlockedIssue(mission: Mission): boolean {
  return mission.latestReportStatus === "blocked" && mission.status === "waiting_input";
}

export function isMissionQueuedByRateLimitGuardrail(mission: Mission): boolean {
  if (mission.status !== "queued") {
    return false;
  }

  return isSubscriptionStartBlockedMessage(mission.lastError)
    || mission.latestSummary?.toLowerCase().includes("rate-limit recovery")
    || false;
}

export function isMissionPauseAfterCurrentCycleRequested(mission: Mission): boolean {
  return mission.status === "running" && !!mission.pauseRequestedAt;
}

export function describeMissionStatusBadge(mission: Mission): string {
  return isMissionQueuedByRateLimitGuardrail(mission)
    ? "queued/guardrail"
    : isMissionPauseAfterCurrentCycleRequested(mission)
    ? "running/pause-after-task"
    : mission.status;
}

export function describeMissionIssueKind(mission: Mission): string | undefined {
  if (missionHasSubscriptionGuardrailIssue(mission)) {
    return "Subscription start guardrail";
  }

  if (missionHasRuntimeEnvironmentIssue(mission)) {
    return "Runtime environment precondition";
  }

  if (missionHasProjectWorkflowBlockedIssue(mission)) {
    return "Project/workflow blocked";
  }

  if (mission.status === "failed") {
    return "Project/workflow failure";
  }

  if (mission.status === "waiting_input") {
    return "Operator input required";
  }

  return undefined;
}

export function describeMissionNextStep(mission: Mission): string | undefined {
  if (missionHasSubscriptionGuardrailIssue(mission)) {
    return describeSubscriptionGuardrailSettingsTarget();
  }

  if (missionHasRuntimeEnvironmentIssue(mission)) {
    return "Fix the local path/trust condition on the backend host, then Resume.";
  }

  if (missionHasProjectWorkflowBlockedIssue(mission)) {
    const taskId = mission.lastTaskId ?? mission.currentTaskId;
    if (taskId) {
      return `Open task ${taskId} and inspect the blocked cycle output, then Resume.`;
    }

    return "Inspect the blocked cycle output, then Resume.";
  }

  if (mission.status === "waiting_input") {
    if (mission.lastOperatorQuestion) {
      return "Answer the operator question, then Resume.";
    }

    return "Add the missing operator input, then Resume.";
  }

  if (mission.status === "failed") {
    const taskId = mission.lastTaskId ?? mission.currentTaskId;
    if (taskId) {
      return `Open task ${taskId} and inspect the failed cycle output before restarting.`;
    }

    return "Inspect the failed cycle output before restarting.";
  }

  return undefined;
}

export function describeMissionIssueSummary(mission: Mission): string | undefined {
  const issueKind = describeMissionIssueKind(mission);
  if (!issueKind) {
    return undefined;
  }

  const nextStep = describeMissionNextStep(mission);
  if (!nextStep) {
    return issueKind;
  }

  return `${issueKind}. Next step: ${nextStep}`;
}
