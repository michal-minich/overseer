import { deriveTaskTitle } from "../../shared/protocol.js";
import type { ExecutionRuntime, Task, TaskStatus } from "../../shared/protocol.js";
import { allocateEntityId, inferNextEntityId } from "./store.js";
import { normalizeNextId } from "./IdCounters.js";

export interface CreateTaskInput {
  prompt: string;
  title?: string;
  runtime?: ExecutionRuntime;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh";
  externalSessionId?: string;
  externalSessionCwd?: string;
  missionId?: string;
  autoApprove?: boolean;
  taskKind?: "one-off" | "mission-cycle";
}

export interface ImportTaskInput {
  prompt: string;
  title: string;
  summary?: string;
  output?: string;
  externalSessionId: string;
  externalSessionCwd?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface UpdateTaskPatch {
  status?: TaskStatus;
  blockedByApprovalId?: string | null;
  assignedWorkerId?: string | null;
  externalSessionId?: string | null;
  externalSessionCwd?: string | null;
  summary?: string | null;
  output?: string | null;
  error?: string | null;
  usageInputTokens?: number | null;
  usageCachedInputTokens?: number | null;
  usageOutputTokens?: number | null;
  usageTotalTokens?: number | null;
  usageMaxContextTokens?: number | null;
}

export class TaskStore {
  private readonly tasks = new Map<string, Task>();
  private nextId: number;

  constructor(initialTasks: readonly Task[] = [], initialNextId?: number) {
    for (const task of initialTasks) {
      this.tasks.set(task.id, task);
    }

    const inferredNextId = inferNextEntityId(initialTasks.map((task) => task.id), "task");
    this.nextId = Math.max(inferredNextId, normalizeNextId(initialNextId, 1));
  }

  create(input: CreateTaskInput): Task {
    const now = new Date().toISOString();
    const id = this.allocateTaskId();

    const task: Task = {
      id,
      title: input.title?.trim() || deriveTaskTitle(input.prompt),
      prompt: input.prompt,
      status: "queued",
      taskKind: input.taskKind ?? "one-off",
      source: "overseer",
      createdAt: now,
      updatedAt: now,
    };

    if (input.runtime) {
      task.runtime = input.runtime;
    }

    if (input.model) {
      task.model = input.model;
    }

    if (input.reasoningEffort) {
      task.reasoningEffort = input.reasoningEffort;
    }

    if (input.externalSessionId) {
      task.externalSessionId = input.externalSessionId;
    }

    if (input.externalSessionCwd) {
      task.externalSessionCwd = input.externalSessionCwd;
    }

    if (input.missionId) {
      task.missionId = input.missionId;
    }

    if (input.autoApprove) {
      task.autoApprove = true;
    }

    this.tasks.set(task.id, task);
    return task;
  }

  createImported(input: ImportTaskInput): Task {
    const id = this.allocateTaskId();

    const task: Task = {
      id,
      title: input.title.trim() || "Imported Codex Session",
      prompt: input.prompt.trim() || "Imported from Codex session.",
      status: "completed",
      taskKind: "one-off",
      source: "codex-session",
      externalSessionId: input.externalSessionId,
      createdAt: input.createdAt,
      updatedAt: input.updatedAt ?? input.createdAt,
    };

    if (input.externalSessionCwd) {
      task.externalSessionCwd = input.externalSessionCwd;
    }

    if (input.summary) {
      task.summary = input.summary;
    }

    if (input.output) {
      task.output = input.output;
    }

    this.tasks.set(task.id, task);
    return task;
  }

  get(taskId: string): Task | undefined {
    return this.tasks.get(taskId);
  }

  list(): Task[] {
    return [...this.tasks.values()].sort(compareTaskListOrder);
  }

  findByExternalSessionId(sessionId: string): Task | undefined {
    for (const task of this.tasks.values()) {
      if (task.externalSessionId === sessionId) {
        return task;
      }
    }
    return undefined;
  }

  clear(): void {
    this.tasks.clear();
  }

  getNextId(): number {
    return this.nextId;
  }

  update(taskId: string, patch: UpdateTaskPatch): Task | undefined {
    const current = this.tasks.get(taskId);
    if (!current) {
      return undefined;
    }

    const next: Task = {
      ...current,
      updatedAt: new Date().toISOString(),
    };

    if (patch.status) {
      next.status = patch.status;
    }

    for (const field of PATCHABLE_TASK_FIELDS) {
      applyTaskPatchField(next, patch, field);
    }

    this.tasks.set(next.id, next);
    return next;
  }

  private allocateTaskId(): string {
    const allocated = allocateEntityId("task", this.nextId, (id) => this.tasks.has(id));
    this.nextId = allocated.nextId;
    return allocated.id;
  }
}

function compareTaskListOrder(left: Task, right: Task): number {
  const updatedAtComparison = right.updatedAt.localeCompare(left.updatedAt);
  if (updatedAtComparison !== 0) {
    return updatedAtComparison;
  }

  return compareEntityIds(right.id, left.id);
}

function compareEntityIds(left: string, right: string): number {
  const leftNumber = parseEntityIdNumber(left);
  const rightNumber = parseEntityIdNumber(right);
  if (leftNumber !== undefined && rightNumber !== undefined && leftNumber !== rightNumber) {
    return leftNumber - rightNumber;
  }

  if (leftNumber !== undefined && rightNumber === undefined) {
    return 1;
  }

  if (leftNumber === undefined && rightNumber !== undefined) {
    return -1;
  }

  return left.localeCompare(right);
}

function parseEntityIdNumber(id: string): number | undefined {
  const separatorIndex = id.lastIndexOf("-");
  if (separatorIndex < 0 || separatorIndex === id.length - 1) {
    return undefined;
  }

  const parsed = Number.parseInt(id.slice(separatorIndex + 1), 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

const PATCHABLE_TASK_FIELDS = [
  "blockedByApprovalId",
  "assignedWorkerId",
  "externalSessionId",
  "externalSessionCwd",
  "summary",
  "output",
  "error",
  "usageInputTokens",
  "usageCachedInputTokens",
  "usageOutputTokens",
  "usageTotalTokens",
  "usageMaxContextTokens",
] as const satisfies ReadonlyArray<Exclude<keyof UpdateTaskPatch, "status">>;

type PatchableTaskField = (typeof PATCHABLE_TASK_FIELDS)[number];

function applyTaskPatchField(task: Task, patch: UpdateTaskPatch, field: PatchableTaskField): void {
  const value = patch[field];
  if (value === undefined) {
    return;
  }

  const record = task as unknown as Record<string, unknown>;
  if (value === null) {
    delete record[field];
    return;
  }

  record[field] = value;
}
