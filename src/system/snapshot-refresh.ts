import type { StateSnapshot } from "../../shared/protocol";
import { OverseerClient } from "./OverseerClient";
import { OverseerStore } from "./OverseerStore";
import { normalizeError } from "./ui-format";

export interface SnapshotRefreshResult {
  ok: boolean;
  message?: string;
}

export interface SnapshotRefreshDependencies {
  client: Pick<OverseerClient, "fetchSnapshot">;
  store: Pick<OverseerStore, "replaceSnapshot" | "setConnectionPhase">;
}

export interface SnapshotRefreshMessages {
  success?: string;
  failurePrefix?: string;
}

export interface SnapshotApplyResult {
  ok: boolean;
  snapshot?: StateSnapshot;
  error?: string;
}

export async function fetchAndApplySnapshot(
  dependencies: SnapshotRefreshDependencies,
): Promise<SnapshotApplyResult> {
  try {
    const snapshot = await dependencies.client.fetchSnapshot();
    applySnapshotRefreshSuccess(dependencies.store, snapshot);
    return {
      ok: true,
      snapshot,
    };
  } catch (error) {
    const message = normalizeError(error);
    dependencies.store.setConnectionPhase("offline", message);
    return {
      ok: false,
      error: message,
    };
  }
}

export async function refreshSnapshot(
  dependencies: SnapshotRefreshDependencies,
  messages?: SnapshotRefreshMessages,
): Promise<SnapshotRefreshResult> {
  const result = await fetchAndApplySnapshot(dependencies);
  if (result.ok) {
    return {
      ok: true,
      ...(messages?.success ? { message: messages.success } : {}),
    };
  }

  const failureMessage = messages?.failurePrefix ? `${messages.failurePrefix}${result.error}` : result.error;
  return {
    ok: false,
    ...(failureMessage ? { message: failureMessage } : {}),
  };
}

function applySnapshotRefreshSuccess(
  store: Pick<OverseerStore, "replaceSnapshot" | "setConnectionPhase">,
  snapshot: StateSnapshot,
): void {
  store.replaceSnapshot(snapshot);
  store.setConnectionPhase("connected");
}
