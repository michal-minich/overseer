import type {
  ThreadEvent,
  ThreadOptions,
} from "@openai/codex-sdk";
import type {
  Task,
  Worker,
} from "../../../shared/protocol.js";
import type { WorkerRuntimeProgressEvent } from "../WorkerRuntime.js";
import type {
  CodexStreamedTurn,
  CodexWorkerClient,
  CodexWorkerThread,
} from "../CodexWorkerRuntime.js";

export interface CodexClientCall {
  kind: "start" | "resume";
  sessionId?: string;
  threadOptions: ThreadOptions;
  prompt?: string;
  turnOptions?: {
    signal: AbortSignal;
  };
}

export function createProgressCollector(): {
  events: WorkerRuntimeProgressEvent[];
  onProgress(event: WorkerRuntimeProgressEvent): void;
} {
  const events: WorkerRuntimeProgressEvent[] = [];
  return {
    events,
    onProgress(event) {
      events.push(event);
    },
  };
}

export function createCodexWorkerClient(config: {
  streamedEvents: ThreadEvent[];
  startThreadId?: string;
  resumeThreadId?: string;
}): CodexWorkerClient & { calls: CodexClientCall[] } {
  const calls: CodexClientCall[] = [];
  const startThread = createCodexWorkerThread(
    config.startThreadId ?? "22222222-2222-2222-2222-222222222222",
    config.streamedEvents,
    calls,
  );
  const resumeThread = createCodexWorkerThread(
    config.resumeThreadId ?? "33333333-3333-3333-3333-333333333333",
    config.streamedEvents,
    calls,
  );

  return {
    calls,
    startThread(threadOptions) {
      calls.push({
        kind: "start",
        threadOptions,
      });
      return startThread;
    },
    resumeThread(sessionId, threadOptions) {
      calls.push({
        kind: "resume",
        sessionId,
        threadOptions,
      });
      return resumeThread;
    },
  };
}

export function createTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Task",
    prompt: "Refactor the runtime module and keep behavior intact.",
    status: "queued",
    source: "overseer",
    createdAt: "2026-03-10T10:00:00.000Z",
    updatedAt: "2026-03-10T10:00:00.000Z",
    ...overrides,
  };
}

export function createWorker(overrides: Partial<Worker> = {}): Worker {
  return {
    id: "coder-1",
    type: "coder",
    runtime: "codex-subscription",
    status: "idle",
    updatedAt: "2026-03-10T10:00:00.000Z",
    ...overrides,
  };
}

function createCodexWorkerThread(
  id: string,
  events: ThreadEvent[],
  calls: CodexClientCall[],
): CodexWorkerThread {
  return {
    id,
    async runStreamed(prompt, turnOptions) {
      const currentCall = calls.at(-1);
      if (currentCall) {
        currentCall.prompt = prompt;
        if (turnOptions) {
          currentCall.turnOptions = turnOptions;
        }
      }

      return createStreamedTurn(events);
    },
  };
}

function createStreamedTurn(events: ThreadEvent[]): CodexStreamedTurn {
  return {
    events: createAsyncEventIterable(events),
  };
}

async function* createAsyncEventIterable(events: ThreadEvent[]): AsyncIterable<ThreadEvent> {
  for (const event of events) {
    yield event;
  }
}
