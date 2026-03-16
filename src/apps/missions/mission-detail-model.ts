import type { Mission, MissionMessage } from "../../../shared/protocol";
import type { ModelOption } from "../../system/model-options";
import { describeExecutionTarget } from "../../system/execution-target";
import type { ReasoningEffortOption } from "../../system/reasoning-effort-options";
import {
  describeMissionQueuedForSubscriptionGuardrailRecovery,
  describeSubscriptionGuardrailBlockFallbackMessage,
  describeSubscriptionStartBlockedAction,
} from "../../system/subscription-rate-limit-copy";
import { formatClockTime } from "../../system/ui-format";
import {
  describeMissionIssueKind,
  describeMissionNextStep,
  describeMissionStatusBadge,
  isMissionPauseAfterCurrentCycleRequested,
  isMissionQueuedByRateLimitGuardrail,
} from "../../system/mission-status-copy";
import {
  describeMissionDetailSectionToggleText,
  type MissionDetailSectionState,
} from "./mission-detail-view-state";

export interface MissionDetailState {
  title: string;
  metaLine: string;
  summary: string;
  activityText: string;
  issueKindText?: string;
  nextStepText?: string;
  errorText?: string;
  statusBadge: string;
  pauseHintText?: string;
  guardrailHintText?: string;
  showOpenSettingsAction: boolean;
  showOpenTaskAction: boolean;
  openTaskId?: string;
  missionModelOptions: readonly ModelOption[];
  missionModelValue: string;
  missionReasoningOptions: readonly ReasoningEffortOption[];
  missionReasoningEffort: "low" | "medium" | "high" | "xhigh";
  missionModelDisabled: boolean;
  saveMissionModelDisabled: boolean;
  missionModelHint: string;
  missionPromptText: string;
  missionPromptRows: number;
  saveMissionPromptDisabled: boolean;
  missionPromptHint: string;
  nextTaskMessageText: string;
  nextTaskMessageRows: number;
  saveNextTaskMessageDisabled: boolean;
  nextTaskMessageHint: string;
  todoFilePath: string;
  todoText: string;
  todoRows: number;
  todoHint: string;
  messagesCollapsed: boolean;
  messagesToggleText: string;
  messagesCollapsedNote: string;
  showDeleteMissionAction: boolean;
  deleteMissionDisabled: boolean;
  deleteMissionHint: string;
  messageRows: Array<{
    id: string;
    text: string;
    meta: string;
    kind: MissionMessage["kind"];
    role: MissionMessage["role"];
    taskId?: string;
  }>;
}

export function buildMissionDetailState(input: {
  mission: Mission;
  missionDurationText?: string;
  missionModelOptions: readonly ModelOption[];
  missionModelValue: string;
  missionReasoningOptions: readonly ReasoningEffortOption[];
  missionReasoningEffort: "low" | "medium" | "high" | "xhigh";
  missionPromptText: string;
  missionPromptDirty: boolean;
  missionPromptSaving: boolean;
  nextTaskMessageText: string;
  nextTaskMessageDirty: boolean;
  nextTaskMessageSaving: boolean;
  todoFilePath: string;
  todoText: string;
  todoHint: string;
  modelDirty: boolean;
  modelSaving: boolean;
  loadingModels: boolean;
  messages: readonly MissionMessage[];
  sectionState: MissionDetailSectionState;
  modelError?: string;
  modelStatus?: string;
  missionPromptError?: string;
  missionPromptStatus?: string;
  nextTaskMessageError?: string;
  nextTaskMessageStatus?: string;
  deletingMission?: boolean;
  deleteMissionError?: string;
  deleteMissionStatus?: string;
}): MissionDetailState {
  const mission = input.mission;
  const metaParts = [mission.id, mission.projectPath];
  const executionTarget = describeExecutionTarget(mission);
  if (executionTarget) {
    metaParts.push(executionTarget);
  }

  const statusBadge = describeMissionStatusBadge(mission);
  const pauseHintText = resolveMissionPauseHintText(mission);
  const guardrailHintText = resolveMissionGuardrailHintText(mission);
  const openTaskId = mission.currentTaskId ?? mission.lastTaskId;
  const issueKindText = describeMissionIssueKind(mission);
  const nextStepText = describeMissionNextStep(mission);
  const activityText = describeMissionActivity(mission, input.missionDurationText);

  const missionModelEditorState = buildMissionModelEditorState({
    mission,
    missionModelOptions: input.missionModelOptions,
    missionModelValue: input.missionModelValue,
    missionReasoningOptions: input.missionReasoningOptions,
    missionReasoningEffort: input.missionReasoningEffort,
    modelDirty: input.modelDirty,
    modelSaving: input.modelSaving,
    loadingModels: input.loadingModels,
    ...(input.modelError ? { modelError: input.modelError } : {}),
    ...(input.modelStatus ? { modelStatus: input.modelStatus } : {}),
  });
  const missionPromptEditorState = buildMissionPromptEditorState({
    mission: input.mission,
    missionPromptText: input.missionPromptText,
    missionPromptDirty: input.missionPromptDirty,
    missionPromptSaving: input.missionPromptSaving,
    ...(input.missionPromptError ? { missionPromptError: input.missionPromptError } : {}),
    ...(input.missionPromptStatus ? { missionPromptStatus: input.missionPromptStatus } : {}),
  });
  const nextTaskMessageEditorState = buildMissionNextTaskMessageEditorState({
    mission: input.mission,
    nextTaskMessageText: input.nextTaskMessageText,
    nextTaskMessageDirty: input.nextTaskMessageDirty,
    nextTaskMessageSaving: input.nextTaskMessageSaving,
    ...(input.nextTaskMessageError ? { nextTaskMessageError: input.nextTaskMessageError } : {}),
    ...(input.nextTaskMessageStatus ? { nextTaskMessageStatus: input.nextTaskMessageStatus } : {}),
  });
  const missionDeleteState = buildMissionDeleteState({
    mission: input.mission,
    deletingMission: !!input.deletingMission,
    ...(input.deleteMissionError ? { deleteMissionError: input.deleteMissionError } : {}),
    ...(input.deleteMissionStatus ? { deleteMissionStatus: input.deleteMissionStatus } : {}),
  });
  const messageRows = input.messages
    .slice(-25)
    .map((message) => ({
      id: message.id,
      text: message.text,
      meta: `${message.role} · ${message.kind} · ${formatClockTime(message.timestamp)}`,
      kind: message.kind,
      role: message.role,
      ...(message.taskId ? { taskId: message.taskId } : {}),
    }));

  return {
    title: mission.title,
    metaLine: metaParts.join(" · "),
    summary: mission.latestSummary ?? "No summary yet.",
    activityText,
    ...(issueKindText ? { issueKindText } : {}),
    ...(nextStepText ? { nextStepText } : {}),
    ...(mission.lastError ? { errorText: mission.lastError } : {}),
    statusBadge,
    ...(pauseHintText ? { pauseHintText } : {}),
    ...(guardrailHintText ? { guardrailHintText } : {}),
    showOpenSettingsAction: !!guardrailHintText,
    showOpenTaskAction: !!openTaskId,
    ...(openTaskId ? { openTaskId } : {}),
    missionModelOptions: input.missionModelOptions,
    missionModelValue: input.missionModelValue,
    missionReasoningOptions: input.missionReasoningOptions,
    missionReasoningEffort: input.missionReasoningEffort,
    missionModelDisabled: missionModelEditorState.missionModelDisabled,
    saveMissionModelDisabled: missionModelEditorState.saveMissionModelDisabled,
    missionModelHint: missionModelEditorState.missionModelHint,
    missionPromptText: input.missionPromptText,
    missionPromptRows: missionPromptEditorState.missionPromptRows,
    saveMissionPromptDisabled: missionPromptEditorState.saveMissionPromptDisabled,
    missionPromptHint: missionPromptEditorState.missionPromptHint,
    nextTaskMessageText: input.nextTaskMessageText,
    nextTaskMessageRows: nextTaskMessageEditorState.nextTaskMessageRows,
    saveNextTaskMessageDisabled: nextTaskMessageEditorState.saveNextTaskMessageDisabled,
    nextTaskMessageHint: nextTaskMessageEditorState.nextTaskMessageHint,
    todoFilePath: input.todoFilePath,
    todoText: input.todoText,
    todoRows: resolveMissionPromptRows(input.todoText),
    todoHint: input.todoHint,
    messagesCollapsed: input.sectionState.messagesCollapsed,
    messagesToggleText: describeMissionDetailSectionToggleText({
      collapsed: input.sectionState.messagesCollapsed,
      messageCount: messageRows.length,
    }),
    messagesCollapsedNote: input.sectionState.messagesCollapsed
      ? `${messageRows.length} recent ${pluralize("message", messageRows.length)} hidden.`
      : "",
    showDeleteMissionAction: missionDeleteState.showDeleteMissionAction,
    deleteMissionDisabled: missionDeleteState.deleteMissionDisabled,
    deleteMissionHint: missionDeleteState.deleteMissionHint,
    messageRows,
  };
}

export interface MissionModelEditorState {
  missionModelDisabled: boolean;
  saveMissionModelDisabled: boolean;
  missionModelHint: string;
}

export function buildMissionModelEditorState(input: {
  mission: Mission;
  missionModelOptions: readonly ModelOption[];
  missionModelValue: string;
  missionReasoningOptions: readonly ReasoningEffortOption[];
  missionReasoningEffort: "low" | "medium" | "high" | "xhigh";
  modelDirty: boolean;
  modelSaving: boolean;
  loadingModels: boolean;
  modelError?: string;
  modelStatus?: string;
}): MissionModelEditorState {
  const missionClosed = input.mission.status === "completed" || input.mission.status === "failed";
  const hasSelectableModel = input.missionModelOptions.some((option) => option.value.trim().length > 0);
  const missionModelDisabled = missionClosed || input.modelSaving || input.loadingModels || !hasSelectableModel;

  let missionModelHint = "Future mission-cycle tasks will use the saved model.";
  if (missionClosed) {
    missionModelHint = `Mission is ${input.mission.status} and will not start future tasks.`;
  } else if (input.modelError) {
    missionModelHint = input.modelError;
  } else if (input.loadingModels) {
    missionModelHint = "Loading available models.";
  } else if (!hasSelectableModel) {
    missionModelHint = "No models are available for this installation.";
  } else if (input.modelSaving) {
    missionModelHint = "Saving mission model...";
  } else if (!input.missionModelValue.trim()) {
    missionModelHint = "Choose the model for future mission-cycle tasks.";
  } else if (input.modelStatus) {
    missionModelHint = input.modelStatus;
  } else if (input.modelDirty) {
    missionModelHint = "Unsaved model change. Future tasks will use it after save.";
  }

  return {
    missionModelDisabled,
    saveMissionModelDisabled:
      missionModelDisabled || !input.modelDirty || input.missionModelValue.trim().length === 0,
    missionModelHint,
  };
}

export interface MissionPromptEditorState {
  missionPromptRows: number;
  saveMissionPromptDisabled: boolean;
  missionPromptHint: string;
}

export function buildMissionPromptEditorState(input: {
  mission: Mission;
  missionPromptText: string;
  missionPromptDirty: boolean;
  missionPromptSaving: boolean;
  missionPromptError?: string;
  missionPromptStatus?: string;
}): MissionPromptEditorState {
  const promptText = input.missionPromptText.trim();
  const missionClosed = input.mission.status === "completed";

  return {
    missionPromptRows: resolveMissionPromptRows(input.missionPromptText),
    saveMissionPromptDisabled:
      missionClosed || input.missionPromptSaving || !input.missionPromptDirty || promptText.length === 0,
    missionPromptHint: missionClosed
      ? "Mission is completed; updating prompt will not schedule new cycles."
      : input.missionPromptError
      ? input.missionPromptError
      : input.missionPromptSaving
      ? "Saving mission prompt..."
      : input.missionPromptStatus
      ? input.missionPromptStatus
      : !promptText
      ? "Write the prompt used for future mission-cycle tasks."
      : input.missionPromptDirty
      ? "Unsaved prompt change. Save to apply on the next cycle."
      : "Prompt synced.",
  };
}

export function resolveMissionPromptRows(promptText: string): number {
  const normalized = promptText.replace(/\r\n/g, "\n");
  const lineCount = normalized.length > 0 ? normalized.split("\n").length : 1;
  return Math.max(5, Math.min(14, lineCount + 1));
}

export interface MissionNextTaskMessageEditorState {
  nextTaskMessageRows: number;
  saveNextTaskMessageDisabled: boolean;
  nextTaskMessageHint: string;
}

export function buildMissionNextTaskMessageEditorState(input: {
  mission: Mission;
  nextTaskMessageText: string;
  nextTaskMessageDirty: boolean;
  nextTaskMessageSaving: boolean;
  nextTaskMessageError?: string;
  nextTaskMessageStatus?: string;
}): MissionNextTaskMessageEditorState {
  const messageText = input.nextTaskMessageText.trim();
  const missionClosed = input.mission.status === "completed";

  return {
    nextTaskMessageRows: resolveMissionPromptRows(input.nextTaskMessageText),
    saveNextTaskMessageDisabled:
      missionClosed
      || input.nextTaskMessageSaving
      || !input.nextTaskMessageDirty,
    nextTaskMessageHint: missionClosed
      ? "Mission is completed; no future mission-cycle task will start."
      : input.nextTaskMessageError
      ? input.nextTaskMessageError
      : input.nextTaskMessageSaving
      ? "Saving message for next task..."
      : input.nextTaskMessageStatus
      ? input.nextTaskMessageStatus
      : input.nextTaskMessageDirty
      ? "Unsaved message change for next mission-cycle task."
      : messageText
      ? "Saved. Appended after the mission prompt when the next mission-cycle task starts."
      : "No message queued for the next mission-cycle task.",
  };
}

export interface MissionDeleteState {
  showDeleteMissionAction: boolean;
  deleteMissionDisabled: boolean;
  deleteMissionHint: string;
}

export function buildMissionDeleteState(input: {
  mission: Mission;
  deletingMission: boolean;
  deleteMissionError?: string;
  deleteMissionStatus?: string;
}): MissionDeleteState {
  if (input.mission.status === "running") {
    return {
      showDeleteMissionAction: false,
      deleteMissionDisabled: true,
      deleteMissionHint: "Pause mission execution before deleting.",
    };
  }

  if (input.deleteMissionError) {
    return {
      showDeleteMissionAction: true,
      deleteMissionDisabled: false,
      deleteMissionHint: input.deleteMissionError,
    };
  }

  if (input.deletingMission) {
    return {
      showDeleteMissionAction: true,
      deleteMissionDisabled: true,
      deleteMissionHint: "Deleting mission...",
    };
  }

  if (input.deleteMissionStatus) {
    return {
      showDeleteMissionAction: true,
      deleteMissionDisabled: false,
      deleteMissionHint: input.deleteMissionStatus,
    };
  }

  return {
    showDeleteMissionAction: true,
    deleteMissionDisabled: false,
    deleteMissionHint: "Delete mission and its mission-message history.",
  };
}

function pluralize(noun: string, count: number): string {
  return count === 1 ? noun : `${noun}s`;
}

function resolveMissionPauseHintText(mission: Mission): string | undefined {
  if (!isMissionPauseAfterCurrentCycleRequested(mission)) {
    return undefined;
  }

  return "Pause after next task is active. Current task will finish and no new cycle will start until Resume.";
}

function resolveMissionGuardrailHintText(mission: Mission): string | undefined {
  if (!isMissionQueuedByRateLimitGuardrail(mission)) {
    return undefined;
  }

  return describeSubscriptionStartBlockedAction({
    actionLabel: "Mission cycle start",
    message: mission.lastError ?? describeSubscriptionGuardrailBlockFallbackMessage(),
  });
}

function describeMissionActivity(mission: Mission, missionDurationText: string | undefined): string {
  const taskId = mission.currentTaskId ?? mission.lastTaskId;
  const sessionId = mission.currentSessionId;
  const latestProgressAt = mission.lastProgressAt ?? mission.lastRunStartedAt;
  const progressText = latestProgressAt
    ? ` Last progress ${formatClockTime(latestProgressAt)}.`
    : "";
  const durationSuffix = missionDurationText ? ` Total task duration ${missionDurationText}.` : "";

  if (isMissionPauseAfterCurrentCycleRequested(mission)) {
    return `Running current cycle${taskId ? ` on ${taskId}` : ""}. Pause after task is queued.${progressText}${durationSuffix}`;
  }

  if (isMissionQueuedByRateLimitGuardrail(mission)) {
    return `${describeMissionQueuedForSubscriptionGuardrailRecovery()}.${durationSuffix}`;
  }

  switch (mission.status) {
    case "running":
      return `Running current cycle${taskId ? ` on ${taskId}` : ""}${sessionId ? ` (session ${sessionId})` : ""}.${progressText}${durationSuffix}`;
    case "queued":
      return `Queued for the next mission cycle start.${durationSuffix}`;
    case "waiting_input":
      return `Waiting for operator/runtime input before the next cycle can start.${durationSuffix}`;
    case "paused":
      return `Paused. Resume to continue mission cycles.${durationSuffix}`;
    case "failed":
      return `Last cycle failed${taskId ? ` on ${taskId}` : ""}.${durationSuffix}`;
    case "completed":
      return `Mission completed; no additional cycles are scheduled.${durationSuffix}`;
    default:
      return `Mission activity state unavailable.${durationSuffix}`;
  }
}
