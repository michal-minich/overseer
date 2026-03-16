import type { ConnectionStateLike } from "./connection-state";

export function resolveRetryConnectionButtonHidden(state: ConnectionStateLike): boolean {
  return state.connected || state.connectionPhase === "connecting";
}

export async function executeRetryConnectionButtonAction(options: {
  button: HTMLButtonElement;
  action: () => Promise<void>;
  onFinally: () => void;
}): Promise<void> {
  options.button.disabled = true;
  try {
    await options.action();
  } finally {
    options.button.disabled = false;
    options.onFinally();
  }
}
