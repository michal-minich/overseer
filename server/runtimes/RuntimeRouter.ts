import type { Task, Worker } from "../../shared/protocol.js";
import type { WorkerExecutionResult, WorkerRunOptions, WorkerRuntime } from "./WorkerRuntime.js";

export class RuntimeRouter implements WorkerRuntime {
  constructor(private readonly runtimesByName: Record<string, WorkerRuntime>) {}

  async runTask(task: Task, worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    const runtime = this.runtimesByName[worker.runtime];
    if (!runtime) {
      throw new Error(`No runtime registered for '${worker.runtime}'.`);
    }

    return runtime.runTask(task, worker, options);
  }
}
