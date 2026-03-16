import type { Task } from "../../shared/protocol.js";
import type { WorkerExecutionResult, WorkerRuntimeProgressEvent } from "../runtimes/WorkerRuntime.js";
import {
  buildCancelledExecutionStoppedEvent,
  buildCancelledResultIgnoredEvent,
  type CoordinatorTaskEventInput,
} from "./coordinator-task-runner-events.js";
import {
  shouldIgnoreWorkerResult,
  shouldTreatWorkerErrorAsCancelled,
} from "./coordinator-task-runner-lifecycle.js";

export interface CoordinatorTaskRunnerQueueDrainState {
  startProcessing(): boolean;
  takeNextQueuedTask(): string | undefined;
  hasQueuedTasks(): boolean;
  finishProcessing(): void;
}

export interface CoordinatorTaskRunnerQueueDrainContext {
  queue: CoordinatorTaskRunnerQueueDrainState;
  taskById(taskId: string): Task | undefined;
  shouldRunTask(task: Task): boolean;
  runTask(task: Task): Promise<void>;
}

export async function drainCoordinatorTaskQueue(
  context: CoordinatorTaskRunnerQueueDrainContext,
): Promise<boolean> {
  if (!context.queue.startProcessing()) {
    return false;
  }

  let shouldContinue = false;
  try {
    while (true) {
      const taskId = context.queue.takeNextQueuedTask();
      if (!taskId) {
        break;
      }

      const task = context.taskById(taskId);
      if (!task || !context.shouldRunTask(task)) {
        continue;
      }

      await context.runTask(task);
    }
  } finally {
    shouldContinue = context.queue.hasQueuedTasks();
    context.queue.finishProcessing();
  }

  return shouldContinue;
}

export interface CoordinatorTaskRunnerExecutionEdgeState {
  task(taskId: string): Task | undefined;
  appendEvent(taskId: string, event: CoordinatorTaskEventInput | WorkerRuntimeProgressEvent): void;
  appendCancelledResultIgnoredEvent(taskId: string): void;
  appendCancelledExecutionStoppedEvent(taskId: string): void;
}

export function appendWorkerProgress(
  state: CoordinatorTaskRunnerExecutionEdgeState,
  taskId: string,
  event: WorkerRuntimeProgressEvent,
): void {
  state.appendEvent(taskId, event);
}

export function shouldCompleteTaskWithWorkerResult(
  state: CoordinatorTaskRunnerExecutionEdgeState,
  taskId: string,
  _result: WorkerExecutionResult,
): boolean {
  if (shouldIgnoreWorkerResult(state.task(taskId))) {
    state.appendCancelledResultIgnoredEvent(taskId);
    return false;
  }

  return true;
}

export function shouldFailTaskWithWorkerError(
  state: CoordinatorTaskRunnerExecutionEdgeState,
  taskId: string,
  error: unknown,
): boolean {
  if (shouldTreatWorkerErrorAsCancelled(state.task(taskId), error)) {
    state.appendCancelledExecutionStoppedEvent(taskId);
    return false;
  }

  return true;
}

export function buildCoordinatorTaskRunnerExecutionEdgeState(
  input: Pick<CoordinatorTaskRunnerExecutionEdgeState, "task" | "appendEvent">,
): CoordinatorTaskRunnerExecutionEdgeState {
  return {
    task: input.task,
    appendEvent: input.appendEvent,
    appendCancelledResultIgnoredEvent(taskId) {
      const event = buildCancelledResultIgnoredEvent();
      this.appendEvent(taskId, event);
    },
    appendCancelledExecutionStoppedEvent(taskId) {
      const event = buildCancelledExecutionStoppedEvent();
      this.appendEvent(taskId, event);
    },
  };
}
