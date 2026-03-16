import type {
  AvailableModelOption,
  ExecutionRuntime,
  ListAvailableModelsResponse,
} from "../shared/protocol.js";
import { discoverCodexModels } from "./codex-model-discovery.js";

const MODEL_REFRESH_TTL_MS = 60_000;
let cachedCodexModels: readonly AvailableModelOption[] = [];
let lastCodexRefreshAt = 0;
let refreshInFlight: Promise<void> | undefined;

export interface ResolvedModelSelection {
  model: string;
  runtime: ExecutionRuntime;
}

export type ModelSelectionResult =
  | {
      ok: true;
      value: ResolvedModelSelection;
    }
  | {
      ok: false;
      statusCode: number;
      message: string;
    };

export async function refreshModelCatalog(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCodexRefreshAt < MODEL_REFRESH_TTL_MS) {
    return;
  }

  if (refreshInFlight) {
    await refreshInFlight;
    return;
  }

  refreshInFlight = (async () => {
    try {
      const discovered = await discoverCodexModels();
      if (discovered.length > 0) {
        cachedCodexModels = discovered;
      }
    } catch {
      // Keep the last successful model cache (or fallback) when discovery fails.
    } finally {
      lastCodexRefreshAt = Date.now();
    }
  })();

  try {
    await refreshInFlight;
  } finally {
    refreshInFlight = undefined;
  }
}

export function listAvailableModels(hasAgentsApiRuntime: boolean): ListAvailableModelsResponse {
  const models = cachedCodexModels.filter((model) => hasRuntimeEnabled(model.runtime, hasAgentsApiRuntime));
  return {
    models,
    defaultModelId: models[0]?.id ?? "",
  };
}

export function resolveModelSelection(
  requestedModel: string | undefined,
  options: {
    hasAgentsApiRuntime: boolean;
    allowedRuntimes?: readonly ExecutionRuntime[];
  },
): ModelSelectionResult {
  const availableModels = listAvailableModels(options.hasAgentsApiRuntime).models;
  const allowedModels = options.allowedRuntimes
    ? availableModels.filter((model) => options.allowedRuntimes?.includes(model.runtime))
    : availableModels;

  if (allowedModels.length === 0) {
    return {
      ok: false,
      statusCode: 503,
      message: "No execution models are currently available.",
    };
  }

  const normalizedRequestedModel = requestedModel?.trim();
  if (!normalizedRequestedModel) {
    return {
      ok: true,
      value: {
        model: allowedModels[0]!.id,
        runtime: allowedModels[0]!.runtime,
      },
    };
  }

  const selectedModel = availableModels.find((model) => model.id === normalizedRequestedModel);
  if (!selectedModel) {
    return {
      ok: false,
      statusCode: 400,
      message: `Unknown model '${normalizedRequestedModel}'.`,
    };
  }

  if (options.allowedRuntimes && !options.allowedRuntimes.includes(selectedModel.runtime)) {
    return {
      ok: false,
      statusCode: 400,
      message: `Model '${normalizedRequestedModel}' is not available for this workflow.`,
    };
  }

  return {
    ok: true,
    value: {
      model: selectedModel.id,
      runtime: selectedModel.runtime,
    },
  };
}

function hasRuntimeEnabled(runtime: ExecutionRuntime, hasAgentsApiRuntime: boolean): boolean {
  return runtime === "codex-subscription" || hasAgentsApiRuntime;
}
