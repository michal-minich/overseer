import type { ExecutionRuntime, Mission, MissionReportStatus, MissionStatus } from "../../shared/protocol.js";
import { allocateEntityId, inferNextEntityId } from "./store.js";
import { normalizeNextId } from "./IdCounters.js";

export interface CreateMissionInput {
  title: string;
  goalPrompt: string;
  projectPath: string;
  todoFilePath: string;
  runtime?: ExecutionRuntime;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh";
  status?: MissionStatus;
  latestSummary?: string;
}

export interface UpdateMissionPatch {
  title?: string;
  goalPrompt?: string;
  status?: MissionStatus;
  runtime?: ExecutionRuntime | null;
  model?: string | null;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh" | null;
  currentSessionId?: string | null;
  currentTaskId?: string | null;
  lastTaskId?: string | null;
  pendingOperatorNote?: string | null;
  pauseRequestedAt?: string | null;
  latestSummary?: string | null;
  latestReportStatus?: MissionReportStatus | null;
  nextStepPrompt?: string | null;
  lastOperatorQuestion?: string | null;
  lastRunStartedAt?: string | null;
  lastRunFinishedAt?: string | null;
  lastProgressAt?: string | null;
  lastError?: string | null;
  runCount?: number;
}

export class MissionStore {
  private readonly missions = new Map<string, Mission>();
  private nextId: number;

  constructor(initialMissions: readonly Mission[] = [], initialNextId?: number) {
    for (const mission of initialMissions) {
      this.missions.set(mission.id, mission);
    }

    const inferredNextId = inferNextEntityId(initialMissions.map((mission) => mission.id), "mission");
    this.nextId = Math.max(inferredNextId, normalizeNextId(initialNextId, 1));
  }

  create(input: CreateMissionInput): Mission {
    const now = new Date().toISOString();
    const mission: Mission = {
      id: this.allocateMissionId(),
      title: input.title.trim() || "Untitled mission",
      goalPrompt: input.goalPrompt,
      projectPath: input.projectPath,
      todoFilePath: input.todoFilePath,
      status: input.status ?? "queued",
      autoApprove: true,
      runCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    if (input.runtime) {
      mission.runtime = input.runtime;
    }

    if (input.model) {
      mission.model = input.model;
    }

    if (input.reasoningEffort) {
      mission.reasoningEffort = input.reasoningEffort;
    }

    if (input.latestSummary?.trim()) {
      mission.latestSummary = input.latestSummary.trim();
    }

    this.missions.set(mission.id, mission);
    return mission;
  }

  get(missionId: string): Mission | undefined {
    return this.missions.get(missionId);
  }

  list(): Mission[] {
    return [...this.missions.values()].sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  update(missionId: string, patch: UpdateMissionPatch): Mission | undefined {
    const current = this.missions.get(missionId);
    if (!current) {
      return undefined;
    }

    const next: Mission = {
      ...current,
      updatedAt: new Date().toISOString(),
    };

    if (patch.title !== undefined) {
      next.title = patch.title;
    }

    if (patch.goalPrompt !== undefined) {
      next.goalPrompt = patch.goalPrompt;
    }

    if (patch.status !== undefined) {
      next.status = patch.status;
    }

    if (patch.runCount !== undefined) {
      next.runCount = patch.runCount;
    }

    for (const field of PATCHABLE_FIELDS) {
      applyPatchField(next, patch, field);
    }

    this.missions.set(missionId, next);
    return next;
  }

  delete(missionId: string): boolean {
    return this.missions.delete(missionId);
  }

  clear(): void {
    this.missions.clear();
  }

  getNextId(): number {
    return this.nextId;
  }

  private allocateMissionId(): string {
    const allocated = allocateEntityId("mission", this.nextId, (id) => this.missions.has(id));
    this.nextId = allocated.nextId;
    return allocated.id;
  }
}

const PATCHABLE_FIELDS = [
  "runtime",
  "model",
  "reasoningEffort",
  "currentSessionId",
  "currentTaskId",
  "lastTaskId",
  "pendingOperatorNote",
  "pauseRequestedAt",
  "latestSummary",
  "latestReportStatus",
  "nextStepPrompt",
  "lastOperatorQuestion",
  "lastRunStartedAt",
  "lastRunFinishedAt",
  "lastProgressAt",
  "lastError",
] as const satisfies ReadonlyArray<
  Exclude<
    keyof UpdateMissionPatch,
    "title" | "goalPrompt" | "status" | "runCount"
  >
>;

type PatchableField = (typeof PATCHABLE_FIELDS)[number];

function applyPatchField(mission: Mission, patch: UpdateMissionPatch, field: PatchableField): void {
  const value = patch[field];
  if (value === undefined) {
    return;
  }

  const record = mission as unknown as Record<string, unknown>;
  if (value === null) {
    delete record[field];
    return;
  }

  record[field] = value;
}
