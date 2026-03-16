import type { ThreadEvent } from "@openai/codex-sdk";
import type {
  WorkerExecutionResult,
  WorkerRuntimeProgressEvent,
} from "./WorkerRuntime.js";
import {
  buildCodexTurnResult,
  createCodexTurnState,
  interpretCodexTurnStreamEvent,
  type CodexTurnState,
} from "./runtimes.js";

export interface CodexTurnTrackerOptions {
  initialSessionId?: string;
  maxContextTokens?: number;
  onProgress?: (event: WorkerRuntimeProgressEvent) => void;
}

export class CodexTurnTracker {
  private readonly state: CodexTurnState;

  constructor(private readonly options: CodexTurnTrackerOptions) {
    this.state = createCodexTurnState(options.initialSessionId);
  }

  consume(event: ThreadEvent): void {
    this.emitProgressEvents(
      interpretCodexTurnStreamEvent(event, this.state, this.options),
    );
  }

  buildResult(workingDirectory: string): WorkerExecutionResult {
    return buildCodexTurnResult(this.state, workingDirectory);
  }

  private emitProgressEvents(events: WorkerRuntimeProgressEvent[]): void {
    for (const event of events) {
      this.emitProgress(event);
    }
  }

  private emitProgress(event: WorkerRuntimeProgressEvent): void {
    if (!this.options.onProgress) {
      return;
    }

    try {
      this.options.onProgress(event);
    } catch {
      // Progress callbacks should never break execution.
    }
  }
}
