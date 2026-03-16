import assert from "node:assert/strict";
import type { Task, TaskEvent, Worker } from "../../../shared/protocol.js";
import { ApprovalStore } from "../../store/ApprovalStore.js";
import { EventStore } from "../../store/EventStore.js";
import { TaskStore } from "../../store/TaskStore.js";
import { WorkerStore, type WorkerSeed } from "../../store/WorkerStore.js";
import { OverseerCoordinator } from "../OverseerCoordinator.js";
import type { WorkerRuntime } from "../../runtimes/WorkerRuntime.js";

export function createCoordinatorHarness(
  runtime: WorkerRuntime,
  workerSeeds?: readonly WorkerSeed[],
  options: {
    approvalMode?: "off" | "strict";
  } = {},
): {
  coordinator: OverseerCoordinator;
  taskStore: TaskStore;
  workerStore: WorkerStore;
  eventStore: EventStore;
  approvalStore: ApprovalStore;
} {
  const taskStore = new TaskStore();
  const workerStore = new WorkerStore(
    workerSeeds ?? [
      {
        id: "coder-1",
        type: "coder",
        runtime: "codex-subscription",
        status: "idle",
      },
    ],
  );
  const eventStore = new EventStore();
  const approvalStore = new ApprovalStore();

  const taskUpdates: Task[] = [];
  const workerUpdates: Worker[] = [];
  const events: TaskEvent[] = [];

  const coordinator = new OverseerCoordinator(
    taskStore,
    workerStore,
    eventStore,
    approvalStore,
    runtime,
    {
      onTaskUpdated(task) {
        taskUpdates.push(task);
      },
      onWorkerUpdated(worker) {
        workerUpdates.push(worker);
      },
      onTaskEvent(event) {
        events.push(event);
      },
      onApprovalUpdated() {
        // not needed in this test module
      },
    },
    options,
  );

  assert.equal(taskUpdates.length, 0);
  assert.equal(workerUpdates.length, 0);
  assert.equal(events.length, 0);

  return {
    coordinator,
    taskStore,
    workerStore,
    eventStore,
    approvalStore,
  };
}

export async function waitForCondition(
  predicate: () => boolean,
  timeoutMs: number,
  message: string,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;

  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error(message);
    }

    await sleep(20);
  }
}

export async function waitForAbortSignal(
  signal: AbortSignal | undefined,
): Promise<void> {
  if (!signal) {
    throw new Error("AbortError: missing abort signal");
  }

  if (signal.aborted) {
    throw createAbortError();
  }

  await new Promise<void>((_resolve, reject) => {
    signal.addEventListener(
      "abort",
      () => {
        reject(createAbortError());
      },
      { once: true },
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function createAbortError(): Error {
  const error = new Error("AbortError: task was cancelled");
  error.name = "AbortError";
  return error;
}
