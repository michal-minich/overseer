import type { Task, Worker } from "../../shared/protocol.js";

export interface WorkerSelection {
  worker: Worker;
  reason: string;
}

const WRITE_APPROVAL_PATTERNS: ReadonlyArray<{
  regex: RegExp;
  reason: string;
}> = [
  {
    regex: /\b(write|edit|modify|patch|rewrite|refactor|rename)\b/i,
    reason: "Prompt suggests source code write/edit actions.",
  },
  {
    regex: /\b(delete|remove|rm\b|unlink)\b/i,
    reason: "Prompt suggests destructive file operations.",
  },
  {
    regex: /\b(create\s+file|touch\s+|apply_patch|git\s+commit)\b/i,
    reason: "Prompt suggests creating/modifying repository files.",
  },
];

const EXPLICIT_WORKER_TYPE_PATTERN = /@(?<worker>coder|researcher|automation|general)\b/i;

const WORKER_TYPE_HEURISTICS: ReadonlyArray<{
  type: Worker["type"];
  regex: RegExp;
}> = [
  {
    type: "researcher",
    regex: /\b(research|sources?|citations?|compare|market scan|web)\b/i,
  },
  {
    type: "automation",
    regex: /\b(automation|script|cron|batch|pipeline|ci)\b/i,
  },
  {
    type: "coder",
    regex: /\b(code|implement|bug|fix|refactor|typescript|javascript|frontend|backend)\b/i,
  },
];

export function requiresWriteApproval(prompt: string): string | undefined {
  for (const pattern of WRITE_APPROVAL_PATTERNS) {
    if (pattern.regex.test(prompt)) {
      return pattern.reason;
    }
  }

  return undefined;
}

export function selectWorkerForTask(task: Task, workers: readonly Worker[]): WorkerSelection | undefined {
  const idleWorkers = workers.filter((worker) => worker.status === "idle");
  if (idleWorkers.length === 0) {
    return undefined;
  }

  if (task.externalSessionId) {
    const codexWorker = idleWorkers.find((worker) => worker.runtime === "codex-subscription");
    return codexWorker
      ? {
          worker: codexWorker,
          reason: "continue imported Codex session",
        }
      : undefined;
  }

  const explicitType = detectExplicitWorkerType(task.prompt);
  if (explicitType) {
    const explicitWorker = idleWorkers.find((worker) => worker.type === explicitType);
    if (explicitWorker) {
      return {
        worker: explicitWorker,
        reason: `explicit @${explicitType} directive`,
      };
    }
  }

  const preferredType = detectPreferredWorkerType(task.prompt);
  if (preferredType) {
    const preferredWorker = idleWorkers.find((worker) => worker.type === preferredType);
    if (preferredWorker) {
      return {
        worker: preferredWorker,
        reason: explicitType
          ? `@${explicitType} unavailable, used ${preferredType} heuristic`
          : `${preferredType} heuristic`,
      };
    }
  }

  return {
    worker: idleWorkers[0]!,
    reason: explicitType
      ? `@${explicitType} unavailable, using first idle worker`
      : "first idle worker fallback",
  };
}

function detectExplicitWorkerType(prompt: string): Worker["type"] | undefined {
  const directive = prompt.match(EXPLICIT_WORKER_TYPE_PATTERN)?.groups?.["worker"]?.toLowerCase();
  if (isWorkerType(directive)) {
    return directive;
  }

  return undefined;
}

function detectPreferredWorkerType(prompt: string): Worker["type"] | undefined {
  for (const pattern of WORKER_TYPE_HEURISTICS) {
    if (pattern.regex.test(prompt)) {
      return pattern.type;
    }
  }

  return undefined;
}

function isWorkerType(value: string | undefined): value is Worker["type"] {
  return value === "coder"
    || value === "researcher"
    || value === "automation"
    || value === "general";
}
