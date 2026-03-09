import assert from "node:assert/strict";
import type { Task, TaskEvent, Worker } from "../../shared/protocol.js";
import { OverseerCoordinator } from "../coordinator/OverseerCoordinator.js";
import { ApprovalStore } from "../store/ApprovalStore.js";
import { EventStore } from "../store/EventStore.js";
import { TaskStore } from "../store/TaskStore.js";
import { WorkerStore, type WorkerSeed } from "../store/WorkerStore.js";
import type { WorkerExecutionResult, WorkerRunOptions, WorkerRuntime } from "../runtimes/WorkerRuntime.js";

class BlockingRuntime implements WorkerRuntime {
  lastSignal: AbortSignal | undefined;

  async runTask(_task: Task, _worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    this.lastSignal = options?.signal;
    await waitForAbort(options?.signal);
    return {
      summary: "aborted",
      output: "aborted",
    };
  }
}

class SuccessRuntime implements WorkerRuntime {
  async runTask(task: Task, worker: Worker, _options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    return {
      summary: `Completed by ${worker.id}`,
      output: `Task ${task.id} completed with output.`,
    };
  }
}

class ProgressRuntime implements WorkerRuntime {
  async runTask(task: Task, worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    options?.onProgress?.({
      type: "tool.started",
      summary: "mock tool started",
    });
    options?.onProgress?.({
      type: "message",
      summary: "Worker is thinking...",
    });
    options?.onProgress?.({
      type: "tool.completed",
      summary: "mock tool finished",
    });

    return {
      summary: `Completed by ${worker.id}`,
      output: `Task ${task.id} completed with output.`,
      externalSessionId: "22222222-2222-2222-2222-222222222222",
      externalSessionCwd: "/tmp/mock-project",
      usage: {
        inputTokens: 10,
        cachedInputTokens: 2,
        outputTokens: 5,
        totalTokens: 15,
        maxContextTokens: 100,
      },
    };
  }
}

async function main(): Promise<void> {
  await testRunningTaskCancelAbortsRuntime();
  await testCompletedTaskEmitsArtifactEvent();
  await testRuntimeProgressEventsAndSessionMetadata();
  await testWorkerStatusControl();
  await testImportCodexSessionCreatesDedupedTask();
  await testContinuationDoesNotFallbackToNonCodexWorker();
  await testResetStateClearsRuntimeData();
  console.log("SERVER_TESTS_OK");
}

async function testRunningTaskCancelAbortsRuntime(): Promise<void> {
  const runtime = new BlockingRuntime();
  const { coordinator, taskStore, workerStore, eventStore } = createHarness(runtime);

  const task = coordinator.createTask({
    prompt: "Inspect logs and summarize findings.",
  });

  await waitFor(
    () => taskStore.get(task.id)?.status === "running",
    1200,
    "task should reach running state before cancellation",
  );

  const cancelResult = coordinator.cancelTask(task.id);
  assert.equal(cancelResult.ok, true, "cancel result should be ok");
  assert.equal(taskStore.get(task.id)?.status, "cancelled", "task should be marked cancelled");

  await waitFor(
    () => workerStore.get("coder-1")?.status === "idle",
    1200,
    "worker should return to idle after abort",
  );

  const events = eventStore.listForTask(task.id, 100);
  const summaries = events.map((event) => event.summary);

  assert.ok(
    summaries.some((summary) => summary.includes("Cancellation signal sent to running worker")),
    "expected cancellation signal event",
  );
  assert.ok(
    summaries.some((summary) => summary.includes("Worker execution stopped after cancellation")),
    "expected worker abort event",
  );
  assert.ok(
    !events.some((event) => event.type === "task.failed"),
    "cancelled task should not emit task.failed",
  );
  assert.ok(runtime.lastSignal?.aborted, "runtime signal should be aborted");
}

async function testCompletedTaskEmitsArtifactEvent(): Promise<void> {
  const runtime = new SuccessRuntime();
  const { coordinator, taskStore, eventStore } = createHarness(runtime);

  const task = coordinator.createTask({
    prompt: "Summarize current runtime health.",
  });

  await waitFor(
    () => taskStore.get(task.id)?.status === "completed",
    1200,
    "task should complete",
  );

  const events = eventStore.listForTask(task.id, 100);
  const artifactEvent = events.find((event) => event.type === "artifact.created");

  assert.ok(artifactEvent, "artifact.created event should exist");
  assert.ok(
    typeof artifactEvent?.payload?.["name"] === "string",
    "artifact.created should include artifact name",
  );
  assert.ok(
    typeof artifactEvent?.payload?.["preview"] === "string",
    "artifact.created should include preview",
  );
}

async function testRuntimeProgressEventsAndSessionMetadata(): Promise<void> {
  const runtime = new ProgressRuntime();
  const { coordinator, taskStore, eventStore } = createHarness(runtime);

  const task = coordinator.createTask({
    prompt: "Run progress test.",
  });

  await waitFor(
    () => taskStore.get(task.id)?.status === "completed",
    1200,
    "task should complete",
  );

  const completedTask = taskStore.get(task.id);
  assert.equal(completedTask?.externalSessionId, "22222222-2222-2222-2222-222222222222");
  assert.equal(completedTask?.externalSessionCwd, "/tmp/mock-project");
  assert.equal(completedTask?.usageInputTokens, 10);
  assert.equal(completedTask?.usageCachedInputTokens, 2);
  assert.equal(completedTask?.usageOutputTokens, 5);
  assert.equal(completedTask?.usageTotalTokens, 15);
  assert.equal(completedTask?.usageMaxContextTokens, 100);

  const events = eventStore.listForTask(task.id, 200);
  assert.ok(
    events.some((event) => event.type === "tool.started" && event.summary === "mock tool started"),
    "expected progress tool.started event",
  );
  assert.ok(
    events.some((event) => event.type === "message" && event.summary === "Worker is thinking..."),
    "expected progress message event",
  );
  assert.ok(
    events.some((event) => event.type === "tool.completed" && event.summary === "mock tool finished"),
    "expected progress tool.completed event",
  );
}

async function testWorkerStatusControl(): Promise<void> {
  const runtime = new SuccessRuntime();
  const { coordinator, workerStore } = createHarness(runtime);

  const offlineResult = coordinator.setWorkerStatus("coder-1", "offline");
  assert.equal(offlineResult.ok, true, "setting worker offline should succeed");
  assert.equal(workerStore.get("coder-1")?.status, "offline");

  const idleResult = coordinator.setWorkerStatus("coder-1", "idle");
  assert.equal(idleResult.ok, true, "setting worker idle should succeed");
  assert.equal(workerStore.get("coder-1")?.status, "idle");

  const invalidResult = coordinator.setWorkerStatus("coder-1", "busy");
  assert.equal(invalidResult.ok, false, "setting worker busy manually should fail");
  if (!invalidResult.ok) {
    assert.equal(invalidResult.statusCode, 400);
  }
}

async function testImportCodexSessionCreatesDedupedTask(): Promise<void> {
  const runtime = new SuccessRuntime();
  const { coordinator, taskStore } = createHarness(runtime);

  const firstImport = coordinator.importCodexSession({
    sessionId: "11111111-1111-1111-1111-111111111111",
    title: "Imported thread",
    prompt: "Original imported prompt",
    output: "Imported output",
    summary: "Imported summary",
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-01T10:10:00.000Z",
    cwd: "/tmp/repo",
  });
  assert.equal(firstImport.ok, true);

  const duplicateImport = coordinator.importCodexSession({
    sessionId: "11111111-1111-1111-1111-111111111111",
    title: "Imported thread again",
    prompt: "Different prompt",
    output: "Different output",
    summary: "Different summary",
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-01T10:10:00.000Z",
  });
  assert.equal(duplicateImport.ok, true);
  assert.equal(firstImport.ok && duplicateImport.ok ? firstImport.value.id : "", duplicateImport.ok ? duplicateImport.value.id : "");

  const importedTask = firstImport.ok ? firstImport.value : undefined;
  assert.ok(importedTask, "import should create task");
  assert.equal(importedTask?.source, "codex-session");
  assert.equal(importedTask?.externalSessionId, "11111111-1111-1111-1111-111111111111");
  assert.equal(importedTask?.status, "completed");
  assert.equal(importedTask?.externalSessionCwd, "/tmp/repo");

  const retry = coordinator.retryTask(importedTask?.id ?? "");
  assert.equal(retry.ok, true, "retrying imported task should work");

  const retriedTask = retry.ok ? taskStore.get(retry.value.id) : undefined;
  assert.equal(retriedTask?.externalSessionId, importedTask?.externalSessionId);
  assert.equal(retriedTask?.externalSessionCwd, importedTask?.externalSessionCwd);
}

async function testContinuationDoesNotFallbackToNonCodexWorker(): Promise<void> {
  const runtime = new SuccessRuntime();
  const { coordinator, taskStore, eventStore } = createHarness(runtime, [
    {
      id: "general-1",
      type: "general",
      runtime: "agents-api",
      status: "idle",
    },
  ]);

  const task = coordinator.createTask({
    prompt: "Continue imported thread",
    externalSessionId: "11111111-1111-1111-1111-111111111111",
  });

  await waitFor(
    () => taskStore.get(task.id)?.status === "failed",
    1200,
    "continuation task should fail without idle codex worker",
  );

  const failedTask = taskStore.get(task.id);
  assert.equal(
    failedTask?.error,
    "No idle Codex worker is available to continue this session.",
  );

  const events = eventStore.listForTask(task.id, 100);
  assert.ok(
    events.some((event) =>
      event.type === "task.failed" &&
      event.summary === "No idle Codex worker is available to continue this session."),
    "expected explicit continuation failure event",
  );
}

async function testResetStateClearsRuntimeData(): Promise<void> {
  const runtime = new SuccessRuntime();
  const { coordinator, taskStore, eventStore, workerStore } = createHarness(runtime);

  const task = coordinator.createTask({
    prompt: "Generate one runtime summary line.",
  });

  await waitFor(
    () => taskStore.get(task.id)?.status === "completed",
    1200,
    "task should complete before reset",
  );
  assert.ok(eventStore.listRecent(10).length > 0, "events should exist before reset");

  const snapshot = coordinator.resetState({
    workerStatusOverrides: {
      "coder-1": "idle",
    },
  });

  assert.equal(snapshot.tasks.length, 0, "tasks should be cleared");
  assert.equal(snapshot.events.length, 0, "events should be cleared");
  assert.equal(snapshot.approvals.length, 0, "approvals should be cleared");
  assert.equal(snapshot.workers.length, 1, "seed worker should remain");
  assert.equal(workerStore.get("coder-1")?.status, "idle");
}

function createHarness(runtime: WorkerRuntime, workerSeeds?: readonly WorkerSeed[]): {
  coordinator: OverseerCoordinator;
  taskStore: TaskStore;
  workerStore: WorkerStore;
  eventStore: EventStore;
} {
  const taskStore = new TaskStore();
  const workerStore = new WorkerStore(workerSeeds ?? [
    {
      id: "coder-1",
      type: "coder",
      runtime: "codex-subscription",
      status: "idle",
    },
  ]);
  const eventStore = new EventStore();
  const approvalStore = new ApprovalStore();

  const taskUpdates: Task[] = [];
  const workerUpdates: Worker[] = [];
  const events: TaskEvent[] = [];

  const coordinator = new OverseerCoordinator(taskStore, workerStore, eventStore, approvalStore, runtime, {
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
  });

  assert.equal(taskUpdates.length, 0);
  assert.equal(workerUpdates.length, 0);
  assert.equal(events.length, 0);

  return {
    coordinator,
    taskStore,
    workerStore,
    eventStore,
  };
}

async function waitFor(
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

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function waitForAbort(signal: AbortSignal | undefined): Promise<void> {
  if (!signal) {
    throw new Error("AbortError: missing abort signal");
  }

  if (signal.aborted) {
    throw toAbortError();
  }

  await new Promise<void>((_resolve, reject) => {
    signal.addEventListener(
      "abort",
      () => {
        reject(toAbortError());
      },
      { once: true },
    );
  });
}

function toAbortError(): Error {
  const error = new Error("AbortError: task was cancelled");
  error.name = "AbortError";
  return error;
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
