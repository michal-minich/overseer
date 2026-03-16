import type { Task, TaskEvent, Worker } from "../../shared/protocol.js";
import type { WorkerExecutionResult } from "../runtimes/WorkerRuntime.js";
import type { UpdateTaskPatch } from "../store/TaskStore.js";
import { appendCoordinatorTaskEvent } from "./coordinator-task-event-sink.js";
import {
  buildExecutionFinishedEvent,
  buildExecutionStartedEvent,
  buildOutputArtifactEvent,
  buildTaskAssignedEvent,
  buildTaskCompletedEvent,
  buildTaskFailedEvent,
  buildWorkerBusyEvent,
  buildWorkerIdleEvent,
} from "./coordinator-task-runner-events.js";
import {
  buildCompletedTaskPatch,
  buildFailedTaskPatch,
  buildRunningTaskPatch,
} from "./coordinator-task-runner-patch.js";

export interface CoordinatorTaskRunnerExecutionState {
  updateTask(taskId: string, patch: UpdateTaskPatch): Task | undefined;
  updateWorker(workerId: string, status: Worker["status"], currentTaskId?: string): Worker | undefined;
  appendEvent(
    taskId: string,
    type: TaskEvent["type"],
    summary: string,
    payload?: Record<string, unknown>,
  ): void;
  task(taskId: string): Task | undefined;
}

export class CoordinatorTaskRunnerExecution {
  constructor(private readonly state: CoordinatorTaskRunnerExecutionState) {}

  beginTaskExecution(task: Task, worker: Worker, reason: string): void {
    this.state.updateTask(task.id, buildRunningTaskPatch(worker.id));

    const busyWorker = this.state.updateWorker(worker.id, "busy", task.id);
    if (busyWorker) {
      appendCoordinatorTaskEvent(this.state, task.id, buildWorkerBusyEvent(busyWorker));
    }

    appendCoordinatorTaskEvent(this.state, task.id, buildTaskAssignedEvent(worker, reason));
    appendCoordinatorTaskEvent(this.state, task.id, buildExecutionStartedEvent(worker));
  }

  completeTaskExecution(taskId: string, worker: Worker, result: WorkerExecutionResult): void {
    appendCoordinatorTaskEvent(this.state, taskId, buildExecutionFinishedEvent(worker));

    this.state.updateTask(taskId, buildCompletedTaskPatch(result, this.state.task(taskId)));

    const outputArtifact = buildOutputArtifactEvent(taskId, result.output);
    if (outputArtifact) {
      appendCoordinatorTaskEvent(this.state, taskId, outputArtifact);
    }

    appendCoordinatorTaskEvent(this.state, taskId, buildTaskCompletedEvent(result));
  }

  failTaskExecution(taskId: string, message: string): void {
    this.state.updateTask(taskId, buildFailedTaskPatch(message));
    appendCoordinatorTaskEvent(this.state, taskId, buildTaskFailedEvent(message));
  }

  finishWorkerExecution(taskId: string, workerId: string): void {
    const idleWorker = this.state.updateWorker(workerId, "idle");
    if (!idleWorker) {
      return;
    }

    appendCoordinatorTaskEvent(this.state, taskId, buildWorkerIdleEvent(idleWorker));
  }

}
