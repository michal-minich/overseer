import { stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import type {
  ExecutionRuntime,
  Mission,
  MissionMessage,
  MissionStatus,
  Task,
  TaskEvent,
} from "../../shared/protocol.js";
import { fail, ok, type CoordinatorResult } from "../coordinator/CoordinatorResult.js";
import type { WorkerRuntime } from "../runtimes/WorkerRuntime.js";
import type { EventStore } from "../store/EventStore.js";
import { MissionMessageStore } from "../store/MissionMessageStore.js";
import { MissionStore } from "../store/MissionStore.js";
import type { TaskStore } from "../store/TaskStore.js";
import type { StartAllowanceResult } from "../rate-limits/SubscriptionRateLimitService.js";
import {
  RATE_LIMIT_GUARDRAIL_RETRY_DELAY_MS,
  isRateLimitGuardrailBlockReason,
} from "../rate-limits/rate-limits.js";
import { MissionCycleExecutor } from "./MissionCycleExecutor.js";
import { MissionFileSync } from "./MissionFileSync.js";
import { DEFAULT_PROJECT_TODO_FILE_PATH, normalizeProjectTodoFilePath } from "../project-directories.js";
import {
  buildMissionBlockedCycleStartCopy,
  describeMissionCycleReportMessage,
  describeMissionStatusLine,
  deriveMissionTitle,
  classifyMissionRuntimeFailure,
  resolveMissionStatusFromReport,
  shouldAutoResumeMission,
  type MissionReport,
} from "./missions.js";
import { MissionLoopScheduler, type MissionLoopCycleResult } from "./MissionLoopScheduler.js";

export interface MissionCoordinatorCallbacks {
  onMissionUpdated(mission: Mission): void;
  onMissionMessage(message: MissionMessage): void;
  onTaskUpdated(task: Task): void;
  onTaskEvent(event: TaskEvent): void;
}

export interface CreateMissionInput {
  prompt: string;
  projectPath: string;
  todoFilePath?: string;
  title?: string;
  runtime?: ExecutionRuntime;
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh";
}

export interface MissionCoordinatorOptions {
  resolveCycleStartAllowance?: () => Promise<StartAllowanceResult>;
  blockedCycleRetryDelayMs?: number;
}

export class MissionCoordinator {
  private readonly fileSync: MissionFileSync;
  private readonly cycleExecutor: MissionCycleExecutor;
  private readonly scheduler: MissionLoopScheduler;

  constructor(
    private readonly missionStore: MissionStore,
    private readonly missionMessageStore: MissionMessageStore,
    private readonly taskStore: TaskStore,
    private readonly eventStore: EventStore,
    runtime: WorkerRuntime,
    private readonly callbacks: MissionCoordinatorCallbacks,
    private readonly options: MissionCoordinatorOptions = {},
  ) {
    this.fileSync = new MissionFileSync();
    this.cycleExecutor = new MissionCycleExecutor(
      {
        createTask: (input) => this.emitTaskUpdated(this.taskStore.create(input)),
        updateTask: (taskId, patch) => {
          const task = this.taskStore.update(taskId, patch);
          return task ? this.emitTaskUpdated(task) : undefined;
        },
        appendEvent: (taskId, type, summary, payload) => {
          const eventInput: {
            taskId: string;
            type: TaskEvent["type"];
            summary: string;
            payload?: Record<string, unknown>;
          } = {
            taskId,
            type,
            summary,
          };
          if (payload) {
            eventInput.payload = payload;
          }

          const event = this.eventStore.append(eventInput);
          this.callbacks.onTaskEvent(event);
        },
        task: (taskId) => this.taskStore.get(taskId),
      },
      runtime,
      this.fileSync,
    );
    this.scheduler = new MissionLoopScheduler((missionId, options) => {
      return this.runMissionCycle(missionId, options.repairOnly);
    });
  }

  async createMission(input: CreateMissionInput): Promise<CoordinatorResult<Mission>> {
    const prompt = input.prompt.trim();
    const projectPath = input.projectPath.trim();
    if (!prompt) {
      return fail(400, "Mission prompt is required.");
    }

    const projectPathValidation = await validateProjectPath(projectPath);
    if (!projectPathValidation.ok) {
      return fail(400, projectPathValidation.error);
    }

    const todoFilePathRelative = normalizeProjectTodoFilePath(input.todoFilePath) ?? DEFAULT_PROJECT_TODO_FILE_PATH;
    const todoFilePath = join(projectPath, ...todoFilePathRelative.split("/"));
    const mission = this.emitMissionUpdated(
      this.missionStore.create({
        title: deriveMissionTitle(prompt, input.title),
        goalPrompt: prompt,
        projectPath,
        todoFilePath,
        ...(input.runtime ? { runtime: input.runtime } : {}),
        ...(input.model ? { model: input.model } : {}),
        status: "queued",
        latestSummary: "Mission created. First analysis cycle has not completed yet.",
      }),
    );

    await this.fileSync.initializeForMissionStart(mission);
    this.appendMissionMessage(mission.id, {
      role: "overseer",
      kind: "status",
      text: `Mission created with auto approvals. ${describeMissionStatusLine(mission)}`,
    });
    this.scheduler.schedule(mission.id);

    return ok(mission);
  }

  listMissions(): Mission[] {
    return this.missionStore.list();
  }

  mission(missionId: string): Mission | undefined {
    return this.missionStore.get(missionId);
  }

  listMissionMessages(missionId: string): MissionMessage[] {
    return this.missionMessageStore.listForMission(missionId);
  }

  updateMissionModel(
    missionId: string,
    runtime: ExecutionRuntime,
    model: string,
    reasoningEffort?: "low" | "medium" | "high" | "xhigh",
  ): CoordinatorResult<{ mission: Mission }> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    const nextModel = model.trim();
    if (!nextModel) {
      return fail(400, "Mission model is required.");
    }

    const updatedMission = this.emitMissionUpdated(
      this.missionStore.update(mission.id, {
        runtime,
        model: nextModel,
        ...(reasoningEffort ? { reasoningEffort } : {}),
        lastProgressAt: new Date().toISOString(),
      }) ?? mission,
    );
    this.appendMissionMessage(mission.id, {
      role: "operator",
      kind: "status",
      text: reasoningEffort
        ? `Future mission-cycle tasks will use ${nextModel} (${runtime}) at ${reasoningEffort} reasoning.`
        : `Future mission-cycle tasks will use ${nextModel} (${runtime}).`,
    });

    return ok({
      mission: updatedMission,
    });
  }

  updateMissionPrompt(
    missionId: string,
    prompt: string,
  ): CoordinatorResult<{ mission: Mission }> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    const nextPrompt = prompt.trim();
    if (!nextPrompt) {
      return fail(400, "Mission prompt is required.");
    }

    const updatedMission = this.emitMissionUpdated(
      this.missionStore.update(mission.id, {
        goalPrompt: nextPrompt,
        lastProgressAt: new Date().toISOString(),
      }) ?? mission,
    );
    this.appendMissionMessage(mission.id, {
      role: "operator",
      kind: "status",
      text: "Mission prompt updated for future mission-cycle tasks.",
    });

    return ok({
      mission: updatedMission,
    });
  }

  updateMissionNextTaskMessage(
    missionId: string,
    text: string,
  ): CoordinatorResult<{ mission: Mission }> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    if (mission.status === "completed") {
      return fail(409, `Mission cannot update next-task message from status '${mission.status}'.`);
    }

    const normalizedText = text.trim();
    const updatedMission = this.emitMissionUpdated(
      this.missionStore.update(mission.id, {
        pendingOperatorNote: normalizedText.length > 0 ? normalizedText : null,
        lastProgressAt: new Date().toISOString(),
      }) ?? mission,
    );

    return ok({
      mission: updatedMission,
    });
  }

  postMissionMessage(
    missionId: string,
    text: string,
  ): CoordinatorResult<{ mission: Mission; message: MissionMessage }> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    const note = text.trim();
    if (!note) {
      return fail(400, "Mission note text is required.");
    }

    if (mission.status === "completed" || mission.status === "failed") {
      return fail(409, `Mission cannot accept notes from status '${mission.status}'.`);
    }

    const message = this.appendMissionMessage(mission.id, {
      role: "operator",
      kind: "note",
      text: note,
    });

    const pendingOperatorNote = mergePendingNote(mission.pendingOperatorNote, note);
    let nextStatus = mission.status;
    if (mission.status === "waiting_input") {
      nextStatus = "queued";
    }

    const updatedMission = this.emitMissionUpdated(
      this.missionStore.update(mission.id, {
        pendingOperatorNote,
        status: nextStatus,
        ...(mission.status === "waiting_input"
          ? {
              lastError: null,
              lastOperatorQuestion: null,
            }
          : {}),
      }) ?? mission,
    );

    if (nextStatus === "queued") {
      this.scheduler.schedule(mission.id);
    }

    return ok({
      mission: updatedMission,
      message,
    });
  }

  pauseMission(missionId: string): CoordinatorResult<Mission> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    if (mission.status === "completed" || mission.status === "failed") {
      return fail(409, `Mission cannot be paused from status '${mission.status}'.`);
    }

    if (mission.status === "running") {
      if (mission.pauseRequestedAt) {
        return ok(mission);
      }

      const pauseRequestedAt = new Date().toISOString();
      const pausePending = this.missionStore.update(mission.id, {
        pauseRequestedAt,
        lastProgressAt: pauseRequestedAt,
      });
      if (!pausePending) {
        return fail(404, "Mission disappeared during pause request.");
      }

      this.emitMissionUpdated(pausePending);
      this.appendMissionMessage(mission.id, {
        role: "overseer",
        kind: "status",
        text: `Pause after next task requested. Current cycle task ${mission.currentTaskId ?? "(current task pending)"} will finish normally; no new cycle will start until Resume.`,
        ...(mission.currentTaskId ? { taskId: mission.currentTaskId } : {}),
      });
      return ok(pausePending);
    }

    const paused = this.missionStore.update(mission.id, {
      status: "paused",
      pauseRequestedAt: null,
    });
    if (!paused) {
      return fail(404, "Mission disappeared during pause.");
    }

    this.emitMissionUpdated(paused);
    this.appendMissionMessage(mission.id, {
      role: "overseer",
      kind: "status",
      text: "Mission paused.",
    });
    return ok(paused);
  }

  resumeMission(missionId: string): CoordinatorResult<Mission> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    if (mission.status === "completed") {
      return fail(409, `Mission cannot resume from status '${mission.status}'.`);
    }

    const resumed = this.missionStore.update(mission.id, {
      status: "queued",
      lastError: null,
      pauseRequestedAt: null,
      ...(mission.status === "waiting_input"
        ? {
            lastOperatorQuestion: null,
          }
        : {}),
    });
    if (!resumed) {
      return fail(404, "Mission disappeared during resume.");
    }

    this.emitMissionUpdated(resumed);
    this.appendMissionMessage(mission.id, {
      role: "overseer",
      kind: "status",
      text: "Mission resumed and queued for the next cycle.",
    });
    this.scheduler.schedule(mission.id);
    return ok(resumed);
  }

  deleteMission(missionId: string): CoordinatorResult<{ missionId: string }> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return fail(404, "Mission not found.");
    }

    if (this.scheduler.isActive(missionId)) {
      return fail(409, "Mission is active. Pause it and wait for the current cycle to stop before deleting.");
    }

    this.missionMessageStore.deleteForMission(missionId);
    this.missionStore.delete(missionId);
    return ok({ missionId });
  }

  async resumeFromStore(): Promise<void> {
    for (const mission of this.missionStore.list()) {
      await this.fileSync.ensureMissionFiles(mission);

      if (!shouldAutoResumeMission(mission.status)) {
        continue;
      }

      if (mission.status === "running" && mission.pauseRequestedAt) {
        const pausedMission = this.emitMissionUpdated(
          this.missionStore.update(mission.id, {
            status: "paused",
            currentTaskId: null,
            lastTaskId: mission.currentTaskId ?? mission.lastTaskId ?? null,
            pauseRequestedAt: null,
            lastRunFinishedAt: new Date().toISOString(),
            latestSummary: "Pause after next task was pending when Overseer restarted. Mission is paused until Resume.",
          }) ?? mission,
        );
        continue;
      }

      const queuedMission = mission.status === "running"
        ? this.emitMissionUpdated(
            this.missionStore.update(mission.id, {
              status: "queued",
              currentTaskId: null,
              pauseRequestedAt: null,
            }) ?? mission,
          )
        : mission;

      this.scheduler.schedule(queuedMission.id);
    }
  }

  resetState(): void {
    this.missionStore.clear();
    this.missionMessageStore.clear();
  }

  snapshotPart(): Pick<
    {
      missions: Mission[];
      missionMessages: MissionMessage[];
    },
    "missions" | "missionMessages"
  > {
    return {
      missions: this.missionStore.list(),
      missionMessages: this.missionMessageStore.list(),
    };
  }

  idCounters() {
    return {
      missionNextId: this.missionStore.getNextId(),
      missionMessageNextId: this.missionMessageStore.getNextId(),
    };
  }

  private async runMissionCycle(missionId: string, repairOnly: boolean): Promise<MissionLoopCycleResult> {
    const mission = this.missionStore.get(missionId);
    if (!mission) {
      return {
        continueLoop: false,
      };
    }

    if (mission.status !== "queued" && mission.status !== "running") {
      return {
        continueLoop: false,
      };
    }

    const startAllowance = await this.resolveCycleStartAllowance();
    if (!startAllowance.allowed) {
      return this.handleBlockedCycleStart(mission, startAllowance.reason);
    }

    if (isRateLimitGuardrailBlockReason(mission.lastError)) {
      this.appendMissionMessage(mission.id, {
        role: "overseer",
        kind: "status",
        text: "Rate-limit guardrail cleared. Mission cycle execution resumed.",
      });
    }

    const runningMission = this.emitMissionUpdated(
      this.missionStore.update(mission.id, {
        status: "running",
        runCount: mission.runCount + 1,
        lastRunStartedAt: new Date().toISOString(),
        lastError: null,
        pauseRequestedAt: null,
      }) ?? mission,
    );
    this.appendMissionMessage(runningMission.id, {
      role: "overseer",
      kind: "status",
      text: `Mission cycle ${runningMission.runCount} started.`,
    });

    const execution = await this.cycleExecutor.execute(runningMission, {
      repairOnly,
      onTaskCreated: (task) => {
        const latestMissionState = this.missionStore.get(runningMission.id);
        const consumedPendingOperatorNote = consumePendingNoteAfterTaskStart(
          runningMission.pendingOperatorNote,
          latestMissionState?.pendingOperatorNote,
        );
        const normalizedLatestPending = normalizePendingNoteValue(latestMissionState?.pendingOperatorNote);
        const normalizedConsumedPending = normalizePendingNoteValue(consumedPendingOperatorNote);
        const missionPatch: {
          currentTaskId: string;
          lastTaskId: string;
          lastProgressAt: string;
          pendingOperatorNote?: string | null;
        } = {
          currentTaskId: task.id,
          lastTaskId: task.id,
          lastProgressAt: new Date().toISOString(),
        };
        if (normalizedLatestPending !== normalizedConsumedPending) {
          missionPatch.pendingOperatorNote = normalizedConsumedPending || null;
        }

        this.emitMissionUpdated(
          this.missionStore.update(runningMission.id, missionPatch) ?? runningMission,
        );
      },
      onProgress: () => {
        this.emitMissionUpdated(
          this.missionStore.update(runningMission.id, {
            lastProgressAt: new Date().toISOString(),
          }) ?? runningMission,
        );
      },
    });

    const latestMission = this.missionStore.get(missionId);
    if (!latestMission) {
      return {
        continueLoop: false,
      };
    }

    const finishedAt = new Date().toISOString();
    const pauseAfterCurrentCycle = !!latestMission.pauseRequestedAt;
    if (!execution.ok) {
      if (execution.aborted) {
        const cancellationMessage = "Mission cycle cancelled by operator.";
        this.emitMissionUpdated(
          this.missionStore.update(missionId, {
            status: "queued",
            currentTaskId: null,
            lastTaskId: execution.task?.id ?? latestMission.lastTaskId ?? null,
            lastRunFinishedAt: finishedAt,
            pauseRequestedAt: null,
            lastError: execution.error ?? cancellationMessage,
            latestSummary: cancellationMessage,
            latestReportStatus: null,
            nextStepPrompt: null,
            lastOperatorQuestion: null,
          }) ?? latestMission,
        );
        this.appendMissionMessage(missionId, {
          role: "overseer",
          kind: "status",
          text: `${cancellationMessage} Restarting the next cycle.`,
        });
        return {
          continueLoop: true,
        };
      }

      const runtimeFailure = execution.failure ?? classifyMissionRuntimeFailure(execution.error);
      const nextStatus: MissionStatus = runtimeFailure.category === "environment"
        ? "waiting_input"
        : "failed";
      const failedMission = this.emitMissionUpdated(
        this.missionStore.update(missionId, {
          status: nextStatus,
          currentTaskId: null,
          lastTaskId: execution.task?.id ?? latestMission.lastTaskId ?? null,
          lastRunFinishedAt: finishedAt,
          pauseRequestedAt: null,
          lastError: runtimeFailure.taskError,
          latestSummary: runtimeFailure.missionSummary,
          latestReportStatus: null,
          nextStepPrompt: null,
          lastOperatorQuestion: runtimeFailure.operatorHint ?? null,
        }) ?? latestMission,
      );

      this.appendMissionMessage(missionId, {
        role: "overseer",
        kind: "error",
        text: runtimeFailure.missionMessage,
        ...(execution.task?.id ? { taskId: execution.task.id } : {}),
      });
      return {
        continueLoop: false,
      };
    }

    if (execution.parseError) {
      if (repairOnly && latestMission.status !== "paused") {
        const failedMission = this.emitMissionUpdated(
          this.missionStore.update(missionId, {
            status: "failed",
            currentTaskId: null,
            lastTaskId: execution.task.id,
            currentSessionId: execution.externalSessionId ?? latestMission.currentSessionId ?? null,
            lastRunFinishedAt: finishedAt,
            pauseRequestedAt: null,
            lastError: execution.parseError,
            latestSummary: "Mission failed after invalid report repair cycle.",
            latestReportStatus: null,
            nextStepPrompt: null,
            lastOperatorQuestion: execution.parseError,
          }) ?? latestMission,
        );
        this.appendMissionMessage(missionId, {
          role: "overseer",
          kind: "error",
          text: `Mission failed: ${execution.parseError}`,
          taskId: execution.task.id,
        });
        return {
          continueLoop: false,
        };
      }

      const parseRepairStatus = pauseAfterCurrentCycle ? "paused" : "queued";
      const parseRepairSummary = pauseAfterCurrentCycle
        ? "Pause after next task completed. Report parsing failed, so the repair cycle will wait for Resume."
        : "Mission report parsing failed. Running one report-repair cycle.";
      const parseRepairMission = this.emitMissionUpdated(
        this.missionStore.update(missionId, {
          status: parseRepairStatus,
          currentTaskId: null,
          lastTaskId: execution.task.id,
          currentSessionId: execution.externalSessionId ?? latestMission.currentSessionId ?? null,
          lastRunFinishedAt: finishedAt,
          pauseRequestedAt: null,
          lastError: execution.parseError,
          latestSummary: parseRepairSummary,
          latestReportStatus: null,
          nextStepPrompt: null,
          lastOperatorQuestion: execution.parseError,
        }) ?? latestMission,
      );
      this.appendMissionMessage(missionId, {
        role: "overseer",
        kind: "error",
        text: `Mission report parse failed. ${execution.parseError}`,
        taskId: execution.task.id,
      });
      if (parseRepairStatus === "paused") {
        return {
          continueLoop: false,
        };
      }

      return {
        continueLoop: true,
        nextRepairOnly: true,
      };
    }

    const report = execution.report;
    if (!report) {
      return {
        continueLoop: false,
      };
    }

    const resolution = resolveMissionStatusFromReport(report, pauseAfterCurrentCycle);
    const finalizedMission = this.emitMissionUpdated(
      this.missionStore.update(missionId, {
        status: resolution.status,
        currentTaskId: null,
        lastTaskId: execution.task.id,
        currentSessionId: execution.externalSessionId ?? latestMission.currentSessionId ?? null,
        lastRunFinishedAt: finishedAt,
        pauseRequestedAt: null,
        lastError: null,
        latestSummary: report.summary,
        latestReportStatus: report.status,
        nextStepPrompt: report.nextStepPrompt || null,
        lastOperatorQuestion: report.operatorQuestion || null,
      }) ?? latestMission,
    );

    this.appendMissionMessage(missionId, {
      role: "agent",
      kind: "report",
      text: describeMissionCycleReportMessage(finalizedMission.runCount, report),
      taskId: execution.task.id,
    });
    if (resolution.status === "completed") {
      this.appendMissionMessage(missionId, {
        role: "overseer",
        kind: "status",
        text: "Mission completed.",
      });
    } else if (resolution.status === "waiting_input") {
      this.appendMissionMessage(missionId, {
        role: "overseer",
        kind: "status",
        text: "Mission is waiting for operator input.",
      });
    } else if (resolution.status === "paused") {
      this.appendMissionMessage(missionId, {
        role: "overseer",
        kind: "status",
        text: "Pause after next task complete. Mission is paused before another cycle starts.",
      });
    }

    return {
      continueLoop: resolution.continueLoop,
      nextRepairOnly: false,
    };
  }

  private async resolveCycleStartAllowance(): Promise<StartAllowanceResult> {
    if (!this.options.resolveCycleStartAllowance) {
      return {
        allowed: true,
        rateLimits: {
          settings: {
            fiveHourStopPercent: 0,
            weeklyStopPercent: 0,
          },
          status: {
            blocked: false,
            blockedWindows: [],
          },
          available: false,
          message: "Rate-limit guardrails are disabled.",
        },
      };
    }

    try {
      return await this.options.resolveCycleStartAllowance();
    } catch (error) {
      console.warn("[mission] rate-limit start check failed; mission cycles remain allowed", error);
      return {
        allowed: true,
        rateLimits: {
          settings: {
            fiveHourStopPercent: 0,
            weeklyStopPercent: 0,
          },
          status: {
            blocked: false,
            blockedWindows: [],
          },
          available: false,
          message: "Rate-limit start check failed; continuing mission execution.",
        },
      };
    }
  }

  private handleBlockedCycleStart(
    mission: Mission,
    reason: string | undefined,
  ): MissionLoopCycleResult {
    const blockedStartCopy = buildMissionBlockedCycleStartCopy(reason);
    const updatedMission = this.emitMissionUpdated(
      this.missionStore.update(mission.id, {
        status: "queued",
        currentTaskId: null,
        lastError: blockedStartCopy.startBlockMessage,
        latestSummary: blockedStartCopy.summary,
        lastRunFinishedAt: new Date().toISOString(),
      }) ?? mission,
    );

    if (updatedMission.lastError !== mission.lastError) {
      this.appendMissionMessage(mission.id, {
        role: "overseer",
        kind: "status",
        text: blockedStartCopy.statusMessage,
      });
    }

    return {
      continueLoop: true,
      retryAfterMs: this.options.blockedCycleRetryDelayMs ?? RATE_LIMIT_GUARDRAIL_RETRY_DELAY_MS,
    };
  }

  private emitMissionUpdated(mission: Mission): Mission {
    this.callbacks.onMissionUpdated(mission);
    return mission;
  }

  private emitTaskUpdated(task: Task): Task {
    this.callbacks.onTaskUpdated(task);
    return task;
  }

  private appendMissionMessage(
    missionId: string,
    input: {
      role: MissionMessage["role"];
      kind: MissionMessage["kind"];
      text: string;
      taskId?: string;
    },
  ): MissionMessage {
    const messageInput: {
      missionId: string;
      role: MissionMessage["role"];
      kind: MissionMessage["kind"];
      text: string;
      taskId?: string;
    } = {
      missionId,
      role: input.role,
      kind: input.kind,
      text: input.text,
    };
    if (input.taskId) {
      messageInput.taskId = input.taskId;
    }

    const message = this.missionMessageStore.append(messageInput);
    this.callbacks.onMissionMessage(message);
    return message;
  }
}

function mergePendingNote(current: string | undefined, incoming: string): string {
  const normalizedIncoming = normalizePendingNoteBlock(incoming);
  if (!normalizedIncoming) {
    return normalizePendingNoteValue(current);
  }

  const noteBlocks = splitPendingNoteBlocks(current);
  if (noteBlocks.includes(normalizedIncoming)) {
    return noteBlocks.join("\n\n");
  }

  noteBlocks.push(normalizedIncoming);
  return noteBlocks.join("\n\n");
}

function consumePendingNoteAfterTaskStart(
  noteUsedForStartedTask: string | undefined,
  currentPendingNote: string | undefined,
): string | undefined {
  const currentBlocks = splitPendingNoteBlocks(currentPendingNote);
  if (currentBlocks.length === 0) {
    return undefined;
  }

  const normalizedUsedNote = normalizePendingNoteBlock(noteUsedForStartedTask ?? "");
  if (!normalizedUsedNote) {
    return currentBlocks.join("\n\n");
  }

  const usedIndex = currentBlocks.indexOf(normalizedUsedNote);
  if (usedIndex < 0) {
    return currentBlocks.join("\n\n");
  }

  const remainingBlocks = [...currentBlocks.slice(0, usedIndex), ...currentBlocks.slice(usedIndex + 1)];
  return remainingBlocks.length > 0 ? remainingBlocks.join("\n\n") : undefined;
}

function splitPendingNoteBlocks(value: string | undefined): string[] {
  const normalizedValue = normalizePendingNoteValue(value);
  if (!normalizedValue) {
    return [];
  }

  return normalizedValue
    .split(/\n{2,}/)
    .map((part) => normalizePendingNoteBlock(part))
    .filter((part): part is string => part.length > 0);
}

function normalizePendingNoteValue(value: string | undefined): string {
  return value?.replace(/\r\n/g, "\n").trim() ?? "";
}

function normalizePendingNoteBlock(value: string): string {
  return value.replace(/\r\n/g, "\n").trim();
}

async function validateProjectPath(
  projectPath: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!projectPath) {
    return {
      ok: false,
      error: "Mission projectPath is required.",
    };
  }

  if (!isAbsolute(projectPath)) {
    return {
      ok: false,
      error: "Mission projectPath must be an absolute path.",
    };
  }

  try {
    const target = await stat(projectPath);
    if (!target.isDirectory()) {
      return {
        ok: false,
        error: "Mission projectPath must point to an existing directory.",
      };
    }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error
        ? `Mission projectPath validation failed: ${error.message}`
        : "Mission projectPath validation failed.",
    };
  }

  return {
    ok: true,
  };
}
