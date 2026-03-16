import type { ExecutionRuntime } from "../../shared/protocol";

export function describeExecutionTarget(options: {
  model?: string;
  runtime?: ExecutionRuntime;
}): string | undefined {
  const model = options.model?.trim() ?? "";
  const runtime = options.runtime?.trim() ?? "";

  if (model && runtime) {
    return `model ${model} (${runtime})`;
  }

  if (model) {
    return `model ${model}`;
  }

  if (runtime) {
    return `runtime ${runtime}`;
  }

  return undefined;
}
