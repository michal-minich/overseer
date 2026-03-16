import type { Mission, Task, TaskEvent, Worker } from "../../shared/protocol.js";
import type { WorkerRunOptions, WorkerRuntime } from "../runtimes/WorkerRuntime.js";
import type { CreateTaskInput, UpdateTaskPatch } from "../store/TaskStore.js";
import { MissionPromptBuilder } from "./MissionPromptBuilder.js";
import { MissionReportParser } from "./MissionReportParser.js";
import { MissionFileSync } from "./MissionFileSync.js";
import {
  classifyMissionRuntimeFailure,
  type MissionRuntimeFailureClassification,
  type MissionReport,
} from "./missions.js";

export interface MissionCycleExecutorState {
  createTask(input: CreateTaskInput): Task;
  updateTask(taskId: string, patch: UpdateTaskPatch): Task | undefined;
  appendEvent(
    taskId: string,
    type: TaskEvent["type"],
    summary: string,
    payload?: Record<string, unknown>,
  ): void;
  task(taskId: string): Task | undefined;
}

export interface ExecuteMissionCycleOptions {
  repairOnly?: boolean;
  onProgress?: () => void;
  onTaskCreated?: (task: Task) => void;
  signal?: AbortSignal;
}

export type MissionCycleExecutionResult =
  | {
      ok: true;
      task: Task;
      report?: MissionReport;
      parseError?: string;
      externalSessionId?: string;
    }
  | {
      ok: false;
      task?: Task;
      error: string;
      aborted?: true;
      failure?: MissionRuntimeFailureClassification;
    };

export class MissionCycleExecutor {
  private readonly promptBuilder = new MissionPromptBuilder();
  private readonly reportParser = new MissionReportParser();

  constructor(
    private readonly state: MissionCycleExecutorState,
    private readonly runtime: WorkerRuntime,
    private readonly fileSync: MissionFileSync,
  ) {}

  async execute(
    mission: Mission,
    options: ExecuteMissionCycleOptions = {},
  ): Promise<MissionCycleExecutionResult> {
    await this.fileSync.ensureMissionFiles(mission);

    const prompt = this.promptBuilder.build({
      mission,
      ...(options.repairOnly ? { repairOnly: true } : {}),
    });
    const taskInput: CreateTaskInput = {
      prompt,
      title: `${mission.title} · cycle ${mission.runCount + 1}`,
      externalSessionCwd: mission.projectPath,
      missionId: mission.id,
      autoApprove: true,
      taskKind: "mission-cycle",
      ...(mission.runtime ? { runtime: mission.runtime } : {}),
      ...(mission.model ? { model: mission.model } : {}),
      ...(mission.reasoningEffort ? { reasoningEffort: mission.reasoningEffort } : {}),
    };
    if (mission.currentSessionId) {
      taskInput.externalSessionId = mission.currentSessionId;
    }

    const task = this.state.createTask(taskInput);
    options.onTaskCreated?.(task);

    this.state.appendEvent(task.id, "task.created", "Mission cycle task created.", {
      missionId: mission.id,
      autoApprove: true,
      taskKind: "mission-cycle",
      externalSessionId: mission.currentSessionId,
    });

    this.state.updateTask(task.id, {
      status: "running",
      summary: null,
      output: null,
      error: null,
      externalSessionCwd: mission.projectPath,
      externalSessionId: mission.currentSessionId ?? null,
      usageInputTokens: null,
      usageCachedInputTokens: null,
      usageOutputTokens: null,
      usageTotalTokens: null,
      usageMaxContextTokens: null,
    });
    this.state.appendEvent(task.id, "tool.started", `${task.runtime ?? "codex-subscription"} mission cycle started.`, {
      missionId: mission.id,
      mode: options.repairOnly ? "report-repair" : "normal",
    });

    try {
      const runOptions: WorkerRunOptions = {
        onProgress: (event) => {
          this.state.appendEvent(task.id, event.type, event.summary, event.payload);
          options.onProgress?.();
        },
      };
      if (options.signal) {
        runOptions.signal = options.signal;
      }

      const runtimeResult = await this.runtime.runTask(task, {
        ...this.buildMissionCycleWorker(task),
      }, runOptions);

      this.state.appendEvent(task.id, "tool.completed", `${task.runtime ?? "codex-subscription"} mission cycle finished.`, {
        missionId: mission.id,
      });

      const parseResult = this.reportParser.parse(runtimeResult.output);
      const visibleOutput = parseResult.output;
      const summary = parseResult.ok
        ? parseResult.report.summary
        : runtimeResult.summary || "Mission cycle completed.";

      const completedTask = this.state.updateTask(task.id, {
        status: "completed",
        externalSessionId: runtimeResult.externalSessionId ?? mission.currentSessionId ?? null,
        externalSessionCwd: runtimeResult.externalSessionCwd ?? mission.projectPath,
        summary,
        output: visibleOutput,
        error: null,
        usageInputTokens: runtimeResult.usage?.inputTokens ?? null,
        usageCachedInputTokens: runtimeResult.usage?.cachedInputTokens ?? null,
        usageOutputTokens: runtimeResult.usage?.outputTokens ?? null,
        usageTotalTokens: runtimeResult.usage?.totalTokens ?? null,
        usageMaxContextTokens: runtimeResult.usage?.maxContextTokens ?? null,
      });

      if (visibleOutput.trim().length > 0) {
        this.state.appendEvent(task.id, "artifact.created", `Artifact created: ${task.id}-worker-output.txt`, {
          name: `${task.id}-worker-output.txt`,
          kind: "text/plain",
          bytes: visibleOutput.length,
          preview: visibleOutput.slice(0, 240),
        });
      }

      this.state.appendEvent(task.id, "task.completed", summary, {
        usageInputTokens: runtimeResult.usage?.inputTokens,
        usageCachedInputTokens: runtimeResult.usage?.cachedInputTokens,
        usageOutputTokens: runtimeResult.usage?.outputTokens,
        usageTotalTokens: runtimeResult.usage?.totalTokens,
        usageMaxContextTokens: runtimeResult.usage?.maxContextTokens,
      });

      if (!completedTask) {
        return {
          ok: false,
          error: "Mission cycle task disappeared before completion update.",
        };
      }

      if (!parseResult.ok) {
        const parsedFailure: Extract<MissionCycleExecutionResult, { ok: true }> = {
          ok: true,
          task: completedTask,
          parseError: parseResult.error,
        };
        if (completedTask.externalSessionId) {
          parsedFailure.externalSessionId = completedTask.externalSessionId;
        }

        return {
          ...parsedFailure,
        };
      }

      const success: Extract<MissionCycleExecutionResult, { ok: true }> = {
        ok: true,
        task: completedTask,
        report: parseResult.report,
      };
      if (completedTask.externalSessionId) {
        success.externalSessionId = completedTask.externalSessionId;
      }

      return success;
    } catch (error) {
      const aborted = isMissionAbortError(error);
      if (aborted) {
        const cancelledSummary = "Mission cycle cancelled while pausing mission.";
        const cancelledTask = this.state.updateTask(task.id, {
          status: "cancelled",
          summary: cancelledSummary,
          error: null,
          usageInputTokens: null,
          usageCachedInputTokens: null,
          usageOutputTokens: null,
          usageTotalTokens: null,
          usageMaxContextTokens: null,
        });
        this.state.appendEvent(task.id, "message", cancelledSummary, {
          missionId: mission.id,
        });

        const cancelled: Extract<MissionCycleExecutionResult, { ok: false }> = {
          ok: false,
          error: cancelledSummary,
          aborted: true,
        };
        if (cancelledTask) {
          cancelled.task = cancelledTask;
        }

        return cancelled;
      }

      const failure = classifyMissionRuntimeFailure(error);
      const failedTask = this.state.updateTask(task.id, {
        status: "failed",
        error: failure.taskError,
        usageInputTokens: null,
        usageCachedInputTokens: null,
        usageOutputTokens: null,
        usageTotalTokens: null,
        usageMaxContextTokens: null,
      });
      this.state.appendEvent(task.id, "task.failed", failure.taskError, {
        missionId: mission.id,
        failureCategory: failure.category,
        ...(failure.code ? { failureCode: failure.code } : {}),
      });

      const executionFailure: Extract<MissionCycleExecutionResult, { ok: false }> = {
        ok: false,
        error: failure.taskError,
        failure,
      };
      if (failedTask) {
        executionFailure.task = failedTask;
      }

      return executionFailure;
    }
  }

  private buildMissionCycleWorker(task: Task): Worker {
    return {
      id: "mission-coder",
      type: "coder",
      runtime: task.runtime ?? "codex-subscription",
      status: "busy",
      updatedAt: new Date().toISOString(),
    };
  }
}

function isMissionAbortError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as { name?: unknown; message?: unknown };
  if (candidate.name === "AbortError") {
    return true;
  }

  if (typeof candidate.message === "string" && /\babort(ed)?\b/i.test(candidate.message)) {
    return true;
  }

  return false;
}
