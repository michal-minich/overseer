import type { Task, Worker, WorkerType } from "../../shared/protocol.js";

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
const EXPLICIT_WORKER_ID_PATTERN = /@worker:(?<workerId>[a-z0-9][a-z0-9-_]*)\b/i;

const WORKER_TYPE_SELECTION_ORDER: Readonly<Record<WorkerType, readonly WorkerType[]>> = {
  coder: ["coder", "general", "researcher", "automation"],
  researcher: ["researcher", "general", "coder", "automation"],
  automation: ["automation", "coder", "general", "researcher"],
  general: ["general", "coder", "researcher", "automation"],
};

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

  if (task.runtime) {
    const runtimeWorker = idleWorkers.find((worker) => worker.runtime === task.runtime);
    return runtimeWorker
      ? {
          worker: runtimeWorker,
          reason: `explicit runtime ${task.runtime}`,
        }
      : undefined;
  }

  const explicitWorkerId = detectExplicitWorkerId(task.prompt);
  if (explicitWorkerId) {
    const explicitWorker = findIdleWorkerById(idleWorkers, explicitWorkerId);
    if (explicitWorker) {
      return {
        worker: explicitWorker,
        reason: `explicit @worker:${explicitWorker.id} directive`,
      };
    }
  }

  const explicitType = detectExplicitWorkerType(task.prompt);
  if (explicitType) {
    const explicitSelection = selectIdleWorkerForType(idleWorkers, explicitType);
    if (explicitSelection) {
      return {
        worker: explicitSelection.worker,
        reason: buildTypeSelectionReason({
          explicitWorkerId,
          requestedType: explicitType,
          selectedType: explicitSelection.selectedType,
          fromDirective: true,
        }),
      };
    }
  }

  const preferredType = detectPreferredWorkerType(task.prompt);
  if (preferredType) {
    const preferredSelection = selectIdleWorkerForType(idleWorkers, preferredType);
    if (preferredSelection) {
      return {
        worker: preferredSelection.worker,
        reason: buildTypeSelectionReason({
          explicitWorkerId,
          requestedType: preferredType,
          selectedType: preferredSelection.selectedType,
          fromDirective: false,
        }),
      };
    }
  }

  return {
    worker: idleWorkers[0]!,
    reason: buildIdleFallbackReason({
      explicitWorkerId,
      explicitType,
      preferredType,
    }),
  };
}

function buildIdleFallbackReason(input: {
  explicitWorkerId: string | undefined;
  explicitType: WorkerType | undefined;
  preferredType: WorkerType | undefined;
}): string {
  const reasons: string[] = [];

  if (input.explicitWorkerId) {
    reasons.push(`@worker:${input.explicitWorkerId} unavailable`);
  }

  if (input.explicitType) {
    reasons.push(`@${input.explicitType} unavailable`);
  } else if (input.preferredType) {
    reasons.push(`${input.preferredType} heuristic unavailable`);
  }

  reasons.push("using first idle worker");
  return reasons.join(", ");
}

function buildTypeSelectionReason(input: {
  explicitWorkerId: string | undefined;
  requestedType: WorkerType;
  selectedType: WorkerType;
  fromDirective: boolean;
}): string {
  const reasons: string[] = [];
  if (input.explicitWorkerId) {
    reasons.push(`@worker:${input.explicitWorkerId} unavailable`);
  }

  if (input.selectedType === input.requestedType) {
    reasons.push(
      input.fromDirective
        ? `explicit @${input.requestedType} directive`
        : `${input.requestedType} heuristic`,
    );
    return reasons.join(", ");
  }

  reasons.push(
    input.fromDirective
      ? `@${input.requestedType} unavailable`
      : `${input.requestedType} heuristic unavailable`,
  );
  reasons.push(`used ${input.selectedType} compatibility fallback`);
  return reasons.join(", ");
}

function findIdleWorkerById(idleWorkers: readonly Worker[], workerId: string): Worker | undefined {
  const normalizedWorkerId = workerId.toLowerCase();
  return idleWorkers.find((worker) => worker.id.toLowerCase() === normalizedWorkerId);
}

function selectIdleWorkerForType(
  idleWorkers: readonly Worker[],
  requestedType: WorkerType,
): { worker: Worker; selectedType: WorkerType } | undefined {
  const workerTypeOrder = WORKER_TYPE_SELECTION_ORDER[requestedType];
  for (const workerType of workerTypeOrder) {
    const selectedWorker = idleWorkers.find((worker) => worker.type === workerType);
    if (!selectedWorker) {
      continue;
    }

    return {
      worker: selectedWorker,
      selectedType: workerType,
    };
  }

  return undefined;
}

function detectExplicitWorkerId(prompt: string): string | undefined {
  return prompt.match(EXPLICIT_WORKER_ID_PATTERN)?.groups?.["workerId"]?.toLowerCase();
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
