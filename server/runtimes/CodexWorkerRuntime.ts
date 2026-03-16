import {
  Codex,
} from "@openai/codex-sdk";
import type {
  ThreadEvent,
  ThreadOptions,
} from "@openai/codex-sdk";
import type { Task, Worker } from "../../shared/protocol.js";
import type {
  WorkerExecutionResult,
  WorkerRunOptions,
  WorkerRuntime,
} from "./WorkerRuntime.js";
import type { CodexWorkerRuntimeOptions } from "./CodexRuntimeRequest.js";
import {
  CodexTurnTracker,
} from "./CodexTurnTracker.js";
import {
  buildCodexTaskRunPlan,
  resolveCodexResultSessionId,
} from "./runtimes.js";

export interface CodexStreamedTurn {
  readonly events: AsyncIterable<ThreadEvent>;
}

export interface CodexWorkerThread {
  readonly id: string | null;
  runStreamed(
    prompt: string,
    options?: {
      signal: AbortSignal;
    },
  ): Promise<CodexStreamedTurn>;
}

export interface CodexWorkerClient {
  startThread(options: ThreadOptions): CodexWorkerThread;
  resumeThread(sessionId: string, options: ThreadOptions): CodexWorkerThread;
}

export class CodexWorkerRuntime implements WorkerRuntime {
  private readonly codex: CodexWorkerClient;

  constructor(
    private readonly options: CodexWorkerRuntimeOptions,
    codex: CodexWorkerClient = new Codex(),
  ) {
    this.codex = codex;
  }

  async runTask(task: Task, _worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    const plan = buildCodexTaskRunPlan(task, this.options, options);
    const thread = plan.continueSessionId
      ? this.codex.resumeThread(plan.continueSessionId, plan.threadOptions)
      : this.codex.startThread(plan.threadOptions);
    const streamedTurn = await thread.runStreamed(plan.prompt, plan.turnOptions);
    const turnTracker = new CodexTurnTracker(plan.trackerOptions);

    for await (const event of streamedTurn.events) {
      turnTracker.consume(event);
    }

    const result = turnTracker.buildResult(plan.workingDirectory);
    const resolvedSessionId = resolveCodexResultSessionId(thread.id, result);
    if (resolvedSessionId) {
      result.externalSessionId = resolvedSessionId;
    }
    return result;
  }
}
