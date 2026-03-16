import type { Mission, MissionMessage, Task } from "../../../shared/protocol";
import { describeExecutionTarget } from "../../system/execution-target";
import { formatClockTime, formatMissionDuration } from "../../system/ui-format";
import {
  describeMissionQueuedForSubscriptionBudgetRecovery,
  describeSubscriptionGuardrailBlockFallbackMessage,
  describeSubscriptionStartBlockedAction,
} from "../../system/subscription-rate-limit-copy";
import {
  describeMissionStatusBadge,
  describeMissionIssueSummary,
  isMissionPauseAfterCurrentCycleRequested as hasPauseAfterTaskRequestedStatus,
  isMissionQueuedByRateLimitGuardrail as hasQueuedByGuardrailStatus,
} from "../../system/mission-status-copy";

export interface MissionSectionState {
  key: "running" | "waiting_input" | "paused" | "failed" | "completed";
  title: string;
  missions: Mission[];
}

export type MissionListFilterScope = "all" | "active" | "waiting" | "paused" | "failed" | "completed";

export type MissionCardStatusTone = "running" | "queued" | "guardrail" | "waiting" | "paused" | "failed" | "completed";

export interface MissionListSelectionState {
  selectedMissionId: string | undefined;
  activeMissionId: string | undefined;
}

export interface MissionCardState {
  id: string;
  title: string;
  status: Mission["status"];
  statusText: string;
  statusTone: MissionCardStatusTone;
  projectPath: string;
  summaryText: string;
  runtimeText: string;
  runCountText: string;
  durationText?: string;
  pendingNoteText?: string;
  updatedText: string;
  progressText: string;
  healthHintText?: string;
  healthTone?: "warning" | "stalled";
}

export interface MissionActionState {
  canPause: boolean;
  canResume: boolean;
  openSettingsForGuardrail: boolean;
  pauseLabel: string;
  openTaskId?: string;
}

export interface MissionFilterSummaryOptions {
  totalCount: number;
  visibleCount: number;
  hasActiveFilters: boolean;
}

export function filterMissionsForList(
  missions: readonly Mission[],
  filterText: string,
  scope: MissionListFilterScope,
): Mission[] {
  const normalizedFilter = filterText.trim().toLowerCase();

  return missions.filter((mission) => {
    if (!missionMatchesScope(mission, scope)) {
      return false;
    }

    if (!normalizedFilter) {
      return true;
    }

    const searchableText = [
      mission.id,
      mission.title,
      mission.projectPath,
      mission.status,
      mission.latestSummary ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return searchableText.includes(normalizedFilter);
  });
}

export function hasActiveMissionListFilters(filterText: string, scope: MissionListFilterScope): boolean {
  return scope !== "all" || filterText.trim().length > 0;
}

export function describeMissionFilterSummary(options: MissionFilterSummaryOptions): string | undefined {
  if (!options.hasActiveFilters) {
    return undefined;
  }

  const totalCount = Math.max(0, options.totalCount);
  const visibleCount = Math.max(0, Math.min(options.visibleCount, totalCount));
  const noun = totalCount === 1 ? "mission" : "missions";
  return `Showing ${visibleCount} of ${totalCount} ${noun}.`;
}

export function resolveMissionListSelection(options: {
  missions: readonly Mission[];
  filteredMissions: readonly Mission[];
  selectedMissionId: string | undefined;
}): MissionListSelectionState {
  const { missions, filteredMissions, selectedMissionId } = options;
  const selectedMissionStillExists = selectedMissionId
    ? missions.some((mission) => mission.id === selectedMissionId)
    : false;

  if (filteredMissions.length === 0) {
    return {
      selectedMissionId: selectedMissionStillExists ? selectedMissionId : undefined,
      activeMissionId: undefined,
    };
  }

  const selectedMissionVisible = selectedMissionId
    ? filteredMissions.some((mission) => mission.id === selectedMissionId)
    : false;
  if (selectedMissionVisible && selectedMissionId) {
    return {
      selectedMissionId,
      activeMissionId: selectedMissionId,
    };
  }

  const fallbackMissionId = filteredMissions[0]?.id;
  if (selectedMissionStillExists && selectedMissionId) {
    return {
      selectedMissionId,
      activeMissionId: fallbackMissionId,
    };
  }

  return {
    selectedMissionId: fallbackMissionId,
    activeMissionId: fallbackMissionId,
  };
}

export function buildMissionSections(missions: readonly Mission[]): MissionSectionState[] {
  const groups = new Map<MissionSectionState["key"], Mission[]>();
  for (const key of ["running", "waiting_input", "paused", "failed", "completed"] as const) {
    groups.set(key, []);
  }

  for (const mission of missions) {
    const key = mission.status === "queued" ? "running" : mission.status;
    groups.get(key)?.push(mission);
  }

  const sections: MissionSectionState[] = [];
  for (const key of ["running", "waiting_input", "paused", "failed", "completed"] as const) {
    const groupedMissions = groups.get(key) ?? [];
    if (groupedMissions.length === 0) {
      continue;
    }

    sections.push({
      key,
      title: describeMissionSectionTitle(key, groupedMissions.length),
      missions: sortMissionsForScan(groupedMissions),
    });
  }

  return sections;
}

export function sortMissionsForScan(missions: readonly Mission[]): Mission[] {
  return [...missions].sort((left, right) => {
    const statusDelta = missionScanOrder(left) - missionScanOrder(right);
    if (statusDelta !== 0) {
      return statusDelta;
    }

    const timeDelta = Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
    if (timeDelta !== 0) {
      return timeDelta;
    }

    return left.id.localeCompare(right.id);
  });
}

export function buildMissionCardState(
  mission: Mission,
  input:
    | number
    | {
        nowMs?: number;
        missionTasks?: readonly Task[];
      } = {},
): MissionCardState {
  const options = typeof input === "number" ? { nowMs: input } : input;
  const nowMs = options.nowMs ?? Date.now();
  const progressTimestamp = mission.lastProgressAt ?? mission.lastRunStartedAt ?? mission.updatedAt;
  const progressAge = describeElapsedFromTimestamp(progressTimestamp, nowMs);
  const healthHint = describeMissionHealthHint(mission, nowMs);
  const queuedByGuardrail = hasQueuedByGuardrailStatus(mission);
  const pauseAfterTaskRequested = hasPauseAfterTaskRequestedStatus(mission);

  const taskText = mission.currentTaskId ?? mission.lastTaskId ?? "none";
  const sessionText = mission.currentSessionId ?? "none";
  const executionTarget = describeExecutionTarget(mission);
  return {
    id: mission.id,
    title: mission.title,
    status: mission.status,
    statusText: describeMissionStatusBadge(mission),
    statusTone: resolveMissionCardStatusTone(mission, queuedByGuardrail),
    projectPath: mission.projectPath,
    summaryText: mission.latestSummary ?? "No cycle summary yet.",
    runtimeText: [
      executionTarget,
      `Task: ${taskText}`,
      `Session: ${sessionText}`,
    ]
      .filter((part): part is string => typeof part === "string" && part.length > 0)
      .join(" · "),
    runCountText: `${mission.runCount} cycles`,
    ...(options.missionTasks && options.missionTasks.length > 0
      ? {
          durationText: `Duration ${formatMissionDuration(sumMissionTaskDurationMilliseconds(options.missionTasks, nowMs))}`,
        }
      : {}),
    ...(mission.pendingOperatorNote ? { pendingNoteText: "Message for next task queued." } : {}),
    updatedText: `Updated ${formatClockTime(mission.updatedAt)}`,
    progressText: pauseAfterTaskRequested
      ? "Pause after task requested: waiting for the current task to finish."
      : queuedByGuardrail
      ? describeMissionQueuedForSubscriptionBudgetRecovery()
      : progressAge
      ? `Last progress ${progressAge}`
      : "Last progress unavailable",
    ...(healthHint ? { healthHintText: healthHint.text, healthTone: healthHint.tone } : {}),
  };
}

export function sumMissionTaskDurationMilliseconds(tasks: readonly Task[], nowMs = Date.now()): number {
  let total = 0;
  for (const task of tasks) {
    const startMs = Date.parse(task.createdAt);
    if (!Number.isFinite(startMs)) {
      continue;
    }
    const endMs =
      task.status === "running" || task.status === "queued"
        ? nowMs
        : Date.parse(task.updatedAt);
    if (!Number.isFinite(endMs)) {
      continue;
    }
    total += Math.max(0, endMs - startMs);
  }

  return total;
}

export function resolveMissionActionState(mission: Mission): MissionActionState {
  const pauseAfterTaskRequested = hasPauseAfterTaskRequestedStatus(mission);
  const openTaskId = shouldShowOpenTaskAction(mission)
    ? mission.currentTaskId ?? mission.lastTaskId
    : undefined;
  return {
    canPause:
      !pauseAfterTaskRequested
      && (mission.status === "running" || mission.status === "queued" || mission.status === "waiting_input"),
    canResume:
      mission.status === "paused"
      || mission.status === "waiting_input"
      || mission.status === "failed",
    openSettingsForGuardrail: hasQueuedByGuardrailStatus(mission),
    pauseLabel: mission.status === "running" ? "Pause After Task" : "Pause",
    ...(openTaskId ? { openTaskId } : {}),
  };
}

export function buildMissionMessagePreview(messages: readonly MissionMessage[]): MissionMessage[] {
  const filteredMessages = filterSupersededCycleStartMessages(messages);
  if (filteredMessages.length <= 10) {
    return [...filteredMessages];
  }

  return filteredMessages.slice(filteredMessages.length - 10);
}

function filterSupersededCycleStartMessages(messages: readonly MissionMessage[]): MissionMessage[] {
  return messages.filter((message, index) => {
    const cycleNumber = parseMissionCycleStartNumber(message);
    if (cycleNumber === undefined) {
      return true;
    }

    return !messages.slice(index + 1).some((candidate) => {
      if (candidate.role !== "agent" || candidate.kind !== "report" || !candidate.taskId) {
        return false;
      }

      const reportCycleNumber = parseMissionCycleReportNumber(candidate);
      return reportCycleNumber === undefined || reportCycleNumber === cycleNumber;
    });
  });
}

function parseMissionCycleStartNumber(message: MissionMessage): number | undefined {
  if (message.role !== "overseer" || message.kind !== "status") {
    return undefined;
  }

  const match = /^Mission cycle (\d+) started\.$/.exec(message.text);
  if (!match) {
    return undefined;
  }

  const parsed = Number.parseInt(match[1] ?? "", 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseMissionCycleReportNumber(message: MissionMessage): number | undefined {
  const match = /^Mission cycle (\d+) report:/.exec(message.text);
  if (!match) {
    return undefined;
  }

  const parsed = Number.parseInt(match[1] ?? "", 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function describeMissionSectionTitle(key: MissionSectionState["key"], count: number): string {
  const suffix = ` (${count})`;
  switch (key) {
    case "running":
      return `Running${suffix}`;
    case "waiting_input":
      return `Waiting Input${suffix}`;
    case "paused":
      return `Paused${suffix}`;
    case "failed":
      return `Failed${suffix}`;
    case "completed":
      return `Completed${suffix}`;
    default:
      return `Missions${suffix}`;
  }
}

function describeMissionHealthHint(
  mission: Mission,
  nowMs: number,
): { text: string; tone: "warning" | "stalled" } | undefined {
  if (mission.status !== "running" && mission.status !== "queued") {
    if (mission.status === "failed") {
      const issueSummary = describeMissionIssueSummary(mission) ?? "Project/workflow failure";
      return {
        text: issueSummary,
        tone: "warning",
      };
    }

    if (mission.status === "waiting_input") {
      const issueSummary = describeMissionIssueSummary(mission) ?? "Operator input required";
      return {
        text: issueSummary,
        tone: "warning",
      };
    }

    return undefined;
  }

  if (hasPauseAfterTaskRequestedStatus(mission)) {
    return {
      text: "Pause after next task requested. Current task will finish before this mission pauses.",
      tone: "warning",
    };
  }

  if (mission.status === "queued" && hasQueuedByGuardrailStatus(mission)) {
    return {
      text: describeSubscriptionStartBlockedAction({
        actionLabel: "Mission cycle start",
        message: mission.lastError ?? describeSubscriptionGuardrailBlockFallbackMessage(),
      }),
      tone: "warning",
    };
  }

  const progressTimestamp = mission.lastProgressAt ?? mission.lastRunStartedAt ?? mission.updatedAt;
  const elapsedMilliseconds = readElapsedMilliseconds(progressTimestamp, nowMs);
  if (elapsedMilliseconds === undefined) {
    return {
      text: "No mission progress timestamp yet.",
      tone: "warning",
    };
  }

  if (elapsedMilliseconds >= 15 * 60 * 1_000) {
    return {
      text: `Stalled hint: no progress for ${describeElapsedDuration(elapsedMilliseconds)} while mission is active.`,
      tone: "stalled",
    };
  }

  if (elapsedMilliseconds >= 5 * 60 * 1_000) {
    return {
      text: `No progress for ${describeElapsedDuration(elapsedMilliseconds)}. Mission may still be working.`,
      tone: "warning",
    };
  }

  return undefined;
}

function describeElapsedFromTimestamp(isoTimestamp: string | undefined, nowMs: number): string | undefined {
  const elapsedMilliseconds = readElapsedMilliseconds(isoTimestamp, nowMs);
  if (elapsedMilliseconds === undefined) {
    return undefined;
  }

  return `${describeElapsedDuration(elapsedMilliseconds)} ago`;
}

function readElapsedMilliseconds(isoTimestamp: string | undefined, nowMs: number): number | undefined {
  if (!isoTimestamp) {
    return undefined;
  }

  const timestampMs = Date.parse(isoTimestamp);
  if (!Number.isFinite(timestampMs)) {
    return undefined;
  }

  return Math.max(0, nowMs - timestampMs);
}

function describeElapsedDuration(milliseconds: number): string {
  const elapsedSeconds = Math.floor(milliseconds / 1_000);
  if (elapsedSeconds < 60) {
    return `${elapsedSeconds}s`;
  }

  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  if (elapsedMinutes < 60) {
    return `${elapsedMinutes}m`;
  }

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) {
    return `${elapsedHours}h`;
  }

  const elapsedDays = Math.floor(elapsedHours / 24);
  return `${elapsedDays}d`;
}

export function isMissionQueuedByRateLimitGuardrail(mission: Mission): boolean {
  return hasQueuedByGuardrailStatus(mission);
}

export function isMissionPauseAfterCurrentCycleRequested(mission: Mission): boolean {
  return hasPauseAfterTaskRequestedStatus(mission);
}

function resolveMissionCardStatusTone(mission: Mission, queuedByGuardrail: boolean): MissionCardStatusTone {
  if (queuedByGuardrail) {
    return "guardrail";
  }

  switch (mission.status) {
    case "running":
      return "running";
    case "queued":
      return "queued";
    case "waiting_input":
      return "waiting";
    case "paused":
      return "paused";
    case "failed":
      return "failed";
    case "completed":
      return "completed";
    default:
      return "queued";
  }
}

function missionScanOrder(mission: Mission): number {
  switch (mission.status) {
    case "running":
      return 0;
    case "queued":
      return 1;
    case "waiting_input":
      return 2;
    case "paused":
      return 3;
    case "failed":
      return 4;
    case "completed":
      return 5;
    default:
      return 6;
  }
}

function missionMatchesScope(mission: Mission, scope: MissionListFilterScope): boolean {
  switch (scope) {
    case "all":
      return true;
    case "active":
      return mission.status === "running" || mission.status === "queued";
    case "waiting":
      return mission.status === "waiting_input";
    case "paused":
      return mission.status === "paused";
    case "failed":
      return mission.status === "failed";
    case "completed":
      return mission.status === "completed";
    default:
      return true;
  }
}

function shouldShowOpenTaskAction(mission: Mission): boolean {
  if (!mission.currentTaskId && !mission.lastTaskId) {
    return false;
  }

  return mission.status === "running"
    || mission.status === "paused"
    || mission.status === "waiting_input"
    || mission.status === "failed";
}
