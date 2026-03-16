import type { Task } from "../../shared/protocol.js";
import { selectWorkerForTask } from "./task-routing.js";
import type { CoordinatorState } from "./CoordinatorState.js";
import type { CoordinatorRunState } from "./CoordinatorRunState.js";
import type { WorkerRuntime } from "../runtimes/WorkerRuntime.js";
import {
  getNoWorkerMessage,
  isRunnableQueuedTask,
  normalizeCoordinatorTaskRunnerError,
} from "./coordinator-task-runner-policy.js";
import { resumeCoordinatorTaskRunnerState } from "./coordinator-task-runner-resume.js";
import { CoordinatorTaskRunnerExecution } from "./coordinator-task-runner-execution.js";
import {
  appendWorkerProgress,
  buildCoordinatorTaskRunnerExecutionEdgeState,
  drainCoordinatorTaskQueue,
  shouldCompleteTaskWithWorkerResult,
  shouldFailTaskWithWorkerError,
  type CoordinatorTaskRunnerExecutionEdgeState,
} from "./coordinator-task-runner-drain.js";
import { appendCoordinatorTaskEvent } from "./coordinator-task-event-sink.js";

export class CoordinatorTaskRunner {
  private readonly execution: CoordinatorTaskRunnerExecution;
  private readonly executionEdges: CoordinatorTaskRunnerExecutionEdgeState;

  constructor(
    private readonly state: CoordinatorState,
    private readonly runState: CoordinatorRunState,
    private readonly runtime: WorkerRuntime,
  ) {
    this.execution = new CoordinatorTaskRunnerExecution(state);
    this.executionEdges = buildCoordinatorTaskRunnerExecutionEdgeState({
      task: (taskId) => this.state.task(taskId),
      appendEvent: (taskId, event) => {
        appendCoordinatorTaskEvent(this.state, taskId, event);
      },
    });
  }

  enqueueTask(taskId: string): void {
    this.runState.enqueue(taskId);
    this.scheduleDrain();
  }

  onWorkerAvailable(): void {
    this.scheduleDrain();
  }

  cancelTask(taskId: string): boolean {
    this.runState.removeQueuedTask(taskId);
    return this.runState.abortTask(taskId);
  }

  resumeFromStore(): void {
    const requeuedTaskIds = resumeCoordinatorTaskRunnerState(this.state);
    this.runState.enqueueMany(requeuedTaskIds);
    this.scheduleDrain();
  }

  reset(): void {
    this.runState.abortAll();
    this.runState.clearQueuedTasks();
  }

  private scheduleDrain(): void {
    if (!this.runState.hasQueuedTasks()) {
      return;
    }

    void this.drainQueue();
  }

  private async drainQueue(): Promise<void> {
    const shouldContinue = await drainCoordinatorTaskQueue({
      queue: this.runState,
      taskById: (taskId) => this.state.task(taskId),
      shouldRunTask: isRunnableQueuedTask,
      runTask: async (task) => {
        await this.runTask(task);
      },
    });

    if (shouldContinue) {
      this.scheduleDrain();
    }
  }

  private async runTask(task: Task): Promise<void> {
    const selection = selectWorkerForTask(task, this.state.workers());
    if (!selection) {
      this.execution.failTaskExecution(task.id, getNoWorkerMessage(task));
      return;
    }

    const worker = selection.worker;
    const executionController = this.runState.startExecution(task.id);
    this.execution.beginTaskExecution(task, worker, selection.reason);

    try {
      const result = await this.runtime.runTask(task, worker, {
        signal: executionController.signal,
        onProgress: (event) => {
          appendWorkerProgress(this.executionEdges, task.id, event);
        },
      });

      if (!shouldCompleteTaskWithWorkerResult(this.executionEdges, task.id, result)) {
        return;
      }

      this.execution.completeTaskExecution(task.id, worker, result);
    } catch (error) {
      if (!shouldFailTaskWithWorkerError(this.executionEdges, task.id, error)) {
        return;
      }

      this.execution.failTaskExecution(task.id, normalizeCoordinatorTaskRunnerError(error));
    } finally {
      this.runState.finishExecution(task.id);
      this.execution.finishWorkerExecution(task.id, worker.id);
    }
  }

}
