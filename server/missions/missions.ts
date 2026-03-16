import { deriveTaskTitle } from "../../shared/protocol.js";
import type {
  Mission,
  MissionReportStatus,
  MissionStatus,
} from "../../shared/protocol.js";
import { summarizeRateLimitGuardrailBlockReason } from "../rate-limits/rate-limits.js";

export interface MissionReport {
  status: MissionReportStatus;
  summary: string;
  nextStepPrompt: string;
  operatorQuestion: string;
}

export interface MissionStatusResolution {
  status: MissionStatus;
  continueLoop: boolean;
}

export interface MissionBlockedCycleStartCopy {
  startBlockMessage: string;
  summary: string;
  statusMessage: string;
}

export type MissionRuntimeFailureCategory = "environment" | "workflow";

export type MissionRuntimePreconditionCode =
  | "untrusted-git-directory"
  | "git-repository-required"
  | "working-directory-missing"
  | "working-directory-permission"
  | "working-directory-invalid";

export interface MissionRuntimeFailureClassification {
  category: MissionRuntimeFailureCategory;
  error: string;
  taskError: string;
  missionSummary: string;
  missionMessage: string;
  code?: MissionRuntimePreconditionCode;
  operatorHint?: string;
}

export function deriveMissionTitle(prompt: string, explicitTitle?: string): string {
  const title = explicitTitle?.trim();
  if (title) {
    return title;
  }

  return deriveTaskTitle(prompt);
}

export function isMissionRunnableStatus(status: MissionStatus): boolean {
  return status === "queued" || status === "running";
}

export function shouldAutoResumeMission(status: MissionStatus): boolean {
  return status === "queued" || status === "running";
}

export function resolveMissionStatusFromReport(
  report: MissionReport,
  pauseAfterCurrentCycle: boolean,
): MissionStatusResolution {
  if (pauseAfterCurrentCycle && report.status === "continue") {
    return {
      status: "paused",
      continueLoop: false,
    };
  }

  if (report.status === "continue") {
    return {
      status: "queued",
      continueLoop: true,
    };
  }

  if (report.status === "done") {
    return {
      status: "completed",
      continueLoop: false,
    };
  }

  return {
    status: "waiting_input",
    continueLoop: false,
  };
}

export function describeMissionReportMessage(report: MissionReport): string {
  const statusLabel = report.status.toUpperCase();
  const question = report.operatorQuestion
    ? `\nOperator question: ${report.operatorQuestion}`
    : "";
  return `[${statusLabel}] ${report.summary}${question}`;
}

export function describeMissionCycleReportMessage(
  cycleNumber: number,
  report: MissionReport,
): string {
  const baseMessage = describeMissionReportMessage(report);
  if (!Number.isFinite(cycleNumber) || cycleNumber <= 0) {
    return baseMessage;
  }

  return `Mission cycle ${Math.trunc(cycleNumber)} report: ${baseMessage}`;
}

export function buildMissionBlockedCycleStartCopy(
  reason: string | undefined,
): MissionBlockedCycleStartCopy {
  const startBlockMessage = reason ?? "Start blocked by rate-limit guardrail.";
  const guardrailSummary = summarizeRateLimitGuardrailBlockReason(startBlockMessage);
  if (guardrailSummary) {
    return {
      startBlockMessage,
      summary: `Mission queued: waiting for rate-limit recovery (${guardrailSummary}).`,
      statusMessage:
        `Mission cycle start paused by rate-limit guardrail (${guardrailSummary}). Cycles auto-resume once limits recover.`,
    };
  }

  return {
    startBlockMessage,
    summary: "Mission queued: waiting for rate-limit recovery.",
    statusMessage: `${startBlockMessage} Mission cycles will resume automatically once limits recover.`,
  };
}

export function describeMissionStatusLine(mission: Mission): string {
  return [
    `${mission.id} · ${mission.status}`,
    mission.latestSummary ?? "No summary yet.",
    mission.currentTaskId ? `Task ${mission.currentTaskId}` : "",
  ]
    .filter((part) => part.length > 0)
    .join(" · ");
}

export function classifyMissionRuntimeFailure(error: unknown): MissionRuntimeFailureClassification {
  const normalizedError = normalizeMissionRuntimeError(error);
  const precondition = findPreconditionSignature(normalizedError);
  if (!precondition) {
    return {
      category: "workflow",
      error: normalizedError,
      taskError: normalizedError,
      missionSummary:
        "Workflow failure: mission cycle failed during project execution. Review the failed cycle task output.",
      missionMessage: `Mission cycle failed during project/workflow execution: ${normalizedError}`,
    };
  }

  const taskError = `Runtime precondition: ${normalizedError} Action: ${precondition.operatorHint}`;
  return {
    category: "environment",
    code: precondition.code,
    error: normalizedError,
    taskError,
    missionSummary: `Runtime environment issue: ${precondition.summary}.`,
    missionMessage:
      `Mission cycle blocked by runtime environment precondition (${precondition.label}). ` +
      `Error: ${normalizedError} Action: ${precondition.operatorHint}`,
    operatorHint: precondition.operatorHint,
  };
}

export function normalizeMissionRuntimeError(error: unknown): string {
  if (!error) {
    return "Mission runtime failed.";
  }

  if (error instanceof Error) {
    return error.message.trim() || "Mission runtime failed.";
  }

  return String(error).trim() || "Mission runtime failed.";
}

interface MissionRuntimePreconditionSignature {
  code: MissionRuntimePreconditionCode;
  label: string;
  summary: string;
  operatorHint: string;
  matches(errorMessage: string): boolean;
}

const SIGNATURES: readonly MissionRuntimePreconditionSignature[] = [
  {
    code: "untrusted-git-directory",
    label: "untrusted git directory",
    summary: "Codex rejected this project directory as untrusted",
    operatorHint:
      "Trust the repository in Codex, or rerun with --skip-git-repo-check for this mission folder, then resume.",
    matches: (errorMessage) => {
      if (/\bskip[-\s]?git[-\s]?repo[-\s]?check\b/i.test(errorMessage)) {
        return true;
      }

      if (!/\b(untrusted|not trusted|trust)\b/i.test(errorMessage)) {
        return false;
      }

      return /\b(git|repo|repository|working directory|directory|cwd)\b/i.test(errorMessage);
    },
  },
  {
    code: "git-repository-required",
    label: "git repository required",
    summary: "mission working directory is missing an accepted git repository context",
    operatorHint:
      "Initialize a git repository in the mission folder, or allow --skip-git-repo-check, then resume.",
    matches: (errorMessage) => {
      if (/\bnot a git repo(?:sitory)?\b/i.test(errorMessage)) {
        return true;
      }

      return /\bgit repository\b/i.test(errorMessage)
        && /\b(require|requires|required|must|needs)\b/i.test(errorMessage);
    },
  },
  {
    code: "working-directory-missing",
    label: "working directory missing",
    summary: "mission project path was not found on the backend host",
    operatorHint: "Confirm the mission project path exists on the backend host, then resume.",
    matches: (errorMessage) => {
      if (/\benoent\b/i.test(errorMessage)) {
        return true;
      }

      if (!/\b(no such file or directory|does not exist|not found|cannot find)\b/i.test(errorMessage)) {
        return false;
      }

      return /\b(working directory|directory|project path|path|cwd)\b/i.test(errorMessage);
    },
  },
  {
    code: "working-directory-permission",
    label: "working directory permission denied",
    summary: "mission project path is not accessible with current backend permissions",
    operatorHint: "Grant the backend process access to the mission project path, then resume.",
    matches: (errorMessage) => {
      if (/\b(eacces|eperm)\b/i.test(errorMessage)) {
        return true;
      }

      if (!/\b(permission denied|operation not permitted|access is denied)\b/i.test(errorMessage)) {
        return false;
      }

      return /\b(working directory|directory|project path|path|cwd)\b/i.test(errorMessage);
    },
  },
  {
    code: "working-directory-invalid",
    label: "invalid working directory",
    summary: "mission working directory value is invalid for Codex runtime startup",
    operatorHint: "Set a valid absolute mission project path and resume.",
    matches: (errorMessage) => {
      if (!/\b(working directory|cwd|project path)\b/i.test(errorMessage)) {
        return false;
      }

      return /\b(invalid|must be absolute|is not a directory|failed to resolve)\b/i.test(errorMessage);
    },
  },
];

function findPreconditionSignature(
  errorMessage: string,
): MissionRuntimePreconditionSignature | undefined {
  for (const signature of SIGNATURES) {
    if (signature.matches(errorMessage)) {
      return signature;
    }
  }

  return undefined;
}
