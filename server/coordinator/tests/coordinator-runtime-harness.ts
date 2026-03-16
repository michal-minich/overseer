import type { Task, Worker } from "../../../shared/protocol.js";
import type { WorkerExecutionResult, WorkerRunOptions, WorkerRuntime } from "../../runtimes/WorkerRuntime.js";
import { waitForAbortSignal } from "./coordinator-test-harness.js";

export class BlockingRuntime implements WorkerRuntime {
  lastSignal: AbortSignal | undefined;

  async runTask(_task: Task, _worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    this.lastSignal = options?.signal;
    await waitForAbortSignal(options?.signal);
    return {
      summary: "aborted",
      output: "aborted",
    };
  }
}

export class SuccessRuntime implements WorkerRuntime {
  async runTask(task: Task, worker: Worker, _options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    return {
      summary: `Completed by ${worker.id}`,
      output: `Task ${task.id} completed with output.`,
    };
  }
}

export class ProgressRuntime implements WorkerRuntime {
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

export class ImmediateRuntime implements WorkerRuntime {
  async runTask(task: Task, worker: Worker, _options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    return {
      summary: `Completed by ${worker.id}`,
      output: `Task ${task.id} completed.`,
    };
  }
}
