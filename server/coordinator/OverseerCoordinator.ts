import type {
  ApprovalDecision,
  ApprovalRequest,
  StateSnapshot,
  Task,
  Worker,
} from "../../shared/protocol.js";
import { CoordinatorApprovalFlow } from "./CoordinatorApprovalFlow.js";
import type { CoordinatorResult } from "./CoordinatorResult.js";
import { CoordinatorRunState } from "./CoordinatorRunState.js";
import { CoordinatorState, type CoordinatorCallbacks } from "./CoordinatorState.js";
import { CoordinatorTaskCommands } from "./CoordinatorTaskCommands.js";
import { CoordinatorTaskRunner } from "./CoordinatorTaskRunner.js";
import type {
  CreateTaskInput,
  ImportCodexSessionInput,
  ResetCoordinatorStateOptions,
} from "./coordinator-command-types.js";
import type { WorkerRuntime } from "../runtimes/WorkerRuntime.js";
import type { ApprovalStore } from "../store/ApprovalStore.js";
import type { EventStore } from "../store/EventStore.js";
import type { IdCounters } from "../store/IdCounters.js";
import type { TaskStore } from "../store/TaskStore.js";
import type { WorkerStore } from "../store/WorkerStore.js";

export interface OverseerCoordinatorOptions {
  approvalMode?: "off" | "strict";
}

export class OverseerCoordinator {
  private readonly state: CoordinatorState;
  private readonly runState = new CoordinatorRunState();
  private readonly approvalFlow: CoordinatorApprovalFlow;
  private readonly taskRunner: CoordinatorTaskRunner;
  private readonly commands: CoordinatorTaskCommands;

  constructor(
    taskStore: TaskStore,
    workerStore: WorkerStore,
    eventStore: EventStore,
    approvalStore: ApprovalStore,
    private readonly runtime: WorkerRuntime,
    callbacks: CoordinatorCallbacks,
    options: OverseerCoordinatorOptions = {},
  ) {
    this.state = new CoordinatorState(
      taskStore,
      workerStore,
      eventStore,
      approvalStore,
      callbacks,
    );
    this.taskRunner = new CoordinatorTaskRunner(this.state, this.runState, this.runtime);
    this.approvalFlow = new CoordinatorApprovalFlow(
      this.state,
      options.approvalMode ?? "off",
      (taskId) => {
        this.taskRunner.enqueueTask(taskId);
      },
    );
    this.commands = new CoordinatorTaskCommands(this.state, this.approvalFlow, this.taskRunner);
  }

  createTask(input: CreateTaskInput): Task {
    return this.commands.createTask(input);
  }

  importCodexSession(input: ImportCodexSessionInput): CoordinatorResult<Task> {
    return this.commands.importCodexSession(input);
  }

  resolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    return this.approvalFlow.resolveApproval(approvalId, decision);
  }

  cancelTask(taskId: string): CoordinatorResult<Task> {
    return this.commands.cancelTask(taskId);
  }

  retryTask(taskId: string): CoordinatorResult<Task> {
    return this.commands.retryTask(taskId);
  }

  setWorkerStatus(workerId: string, status: Worker["status"]): CoordinatorResult<Worker> {
    return this.commands.setWorkerStatus(workerId, status);
  }

  resumeFromStore(): void {
    this.taskRunner.resumeFromStore();
  }

  listApprovals(): ApprovalRequest[] {
    return this.commands.listApprovals();
  }

  snapshot(): StateSnapshot {
    return this.commands.snapshot();
  }

  taskEvents(taskId: string) {
    return this.commands.taskEvents(taskId);
  }

  idCounters(): IdCounters {
    return this.state.idCounters();
  }

  resetState(options: ResetCoordinatorStateOptions = {}): StateSnapshot {
    return this.commands.resetState(options);
  }
}

export type {
  CreateTaskInput,
  ImportCodexSessionInput,
  ResetCoordinatorStateOptions,
} from "./coordinator-command-types.js";
