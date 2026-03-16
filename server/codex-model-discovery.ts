import { spawn } from "node:child_process";
import type { AvailableModelOption, ReasoningEffort } from "../shared/protocol.js";

interface JsonRpcResponse<T> {
  id?: number;
  result?: T;
  error?: {
    message?: string;
  };
}

interface CodexModelListResult {
  data?: CodexModelRecord[];
  nextCursor?: string | null;
}

interface CodexModelRecord {
  id?: string;
  model?: string;
  displayName?: string;
  description?: string;
  hidden?: boolean;
  defaultReasoningEffort?: ReasoningEffort;
  supportedReasoningEfforts?: Array<{
    reasoningEffort?: ReasoningEffort;
  }>;
}

const MODEL_DISCOVERY_TIMEOUT_MS = 7_000;

export async function discoverCodexModels(): Promise<AvailableModelOption[]> {
  const result = await runCodexModelListRequest();
  return result
    .filter((model) => !model.hidden)
    .map((model) => {
      const id = normalizeModelId(model);
      const displayName = model.displayName?.trim() || id;
      const description = model.description?.trim() || `Codex model ${displayName}.`;
      const supportedReasoningEfforts = normalizeReasoningEffortList(model.supportedReasoningEfforts);
      const defaultReasoningEffort = normalizeReasoningEffort(model.defaultReasoningEffort);

      const option: AvailableModelOption = {
        id,
        label: displayName,
        runtime: "codex-subscription",
        description,
      };
      if (supportedReasoningEfforts.length > 0) {
        option.supportedReasoningEfforts = supportedReasoningEfforts;
      }
      if (defaultReasoningEffort) {
        option.defaultReasoningEffort = defaultReasoningEffort;
      }
      return option;
    });
}

async function runCodexModelListRequest(): Promise<CodexModelRecord[]> {
  return new Promise((resolve, reject) => {
    const process = spawn("codex", ["app-server"], {
      stdio: ["pipe", "pipe", "pipe"],
    });
    const outputLines: string[] = [];
    let stderr = "";
    let resolved = false;

    const settle = (result: { ok: true; models: CodexModelRecord[] } | { ok: false; error: Error }): void => {
      if (resolved) {
        return;
      }

      resolved = true;
      process.kill("SIGTERM");
      if (result.ok) {
        resolve(result.models);
      } else {
        reject(result.error);
      }
    };

    const timeout = setTimeout(() => {
      settle({
        ok: false,
        error: new Error("Timed out while querying Codex app-server model/list."),
      });
    }, MODEL_DISCOVERY_TIMEOUT_MS);

    process.stdout.on("data", (chunk) => {
      const text = chunk.toString();
      outputLines.push(...text.split(/\r?\n/).filter((line: string) => line.trim().length > 0));

      for (const line of outputLines) {
        const parsed = parseJsonRpcResponse<CodexModelListResult>(line);
        if (!parsed || parsed.id !== 2) {
          continue;
        }

        if (parsed.error) {
          clearTimeout(timeout);
          settle({
            ok: false,
            error: new Error(parsed.error.message ?? "Codex app-server returned an error for model/list."),
          });
          return;
        }

        clearTimeout(timeout);
        settle({
          ok: true,
          models: parsed.result?.data ?? [],
        });
        return;
      }
    });

    process.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
    });

    process.on("error", (error) => {
      clearTimeout(timeout);
      settle({
        ok: false,
        error,
      });
    });

    process.on("exit", () => {
      if (resolved) {
        return;
      }

      clearTimeout(timeout);
      settle({
        ok: false,
        error: new Error(stderr.trim() || "Codex app-server exited before model/list response."),
      });
    });

    writeRequest(process, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-03-26",
        clientInfo: {
          name: "overseer",
          version: "1.0",
        },
        capabilities: {},
      },
    });
    writeRequest(process, {
      jsonrpc: "2.0",
      method: "initialized",
    });
    writeRequest(process, {
      jsonrpc: "2.0",
      id: 2,
      method: "model/list",
      params: {
        includeHidden: false,
        limit: 200,
      },
    });
  });
}

function writeRequest(
  process: ReturnType<typeof spawn>,
  payload: Record<string, unknown>,
): void {
  process.stdin?.write(`${JSON.stringify(payload)}\n`);
}

function parseJsonRpcResponse<T>(line: string): JsonRpcResponse<T> | undefined {
  try {
    return JSON.parse(line) as JsonRpcResponse<T>;
  } catch {
    return undefined;
  }
}

function normalizeModelId(model: CodexModelRecord): string {
  return model.id?.trim() || model.model?.trim() || "unknown-model";
}

function normalizeReasoningEffortList(
  entries: CodexModelRecord["supportedReasoningEfforts"],
): ReasoningEffort[] {
  if (!entries || entries.length === 0) {
    return [];
  }

  const values: ReasoningEffort[] = [];
  for (const entry of entries) {
    const normalized = normalizeReasoningEffort(entry.reasoningEffort);
    if (normalized && !values.includes(normalized)) {
      values.push(normalized);
    }
  }
  return values;
}

function normalizeReasoningEffort(value: string | undefined): ReasoningEffort | undefined {
  return value === "low" || value === "medium" || value === "high" || value === "xhigh"
    ? value
    : undefined;
}
