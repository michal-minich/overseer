import { Agent, run } from "@openai/agents";
import type { Task, Worker } from "../../shared/protocol.js";
import type { WorkerExecutionResult, WorkerRunOptions, WorkerRuntime } from "./WorkerRuntime.js";

export interface AgentsWorkerRuntimeOptions {
  model?: string;
}

export class AgentsWorkerRuntime implements WorkerRuntime {
  private readonly defaultModel: string;

  constructor(options: AgentsWorkerRuntimeOptions = {}) {
    this.defaultModel = options.model ?? "gpt-5.4";
  }

  async runTask(task: Task, worker: Worker, options?: WorkerRunOptions): Promise<WorkerExecutionResult> {
    if (!process.env["OPENAI_API_KEY"]) {
      throw new Error("OPENAI_API_KEY is required for agents-api runtime.");
    }

    const agent = new Agent({
      name: worker.id,
      model: task.model ?? this.defaultModel,
      instructions: [
        "You are an API-backed worker managed by Overseer.",
        "Respond with concise useful output and no hidden reasoning.",
      ].join("\n"),
    });

    const runOptions = options?.signal ? { signal: options.signal } : undefined;
    const result = await run(agent, task.prompt, runOptions);
    const output = String(result.finalOutput ?? "").trim();
    const summary = toSummary(output);

    return {
      summary,
      output: output || "Worker finished without text output.",
    };
  }
}

function toSummary(output: string): string {
  const trimmed = output.trim();
  if (!trimmed) {
    return "Worker finished without output.";
  }

  const firstLine = trimmed.split(/\r?\n/, 1)[0]?.trim() ?? "";
  if (!firstLine) {
    return "Worker produced output.";
  }

  if (firstLine.length <= 120) {
    return firstLine;
  }

  return `${firstLine.slice(0, 117)}...`;
}
