import type { AuthStatusResponse, SetupStatusResponse } from "../../shared/protocol";

export type BootstrapGate = "app" | "setup" | "unlock";

export function resolveBootstrapGate(
  setupStatus: SetupStatusResponse | undefined,
  authStatus: AuthStatusResponse | undefined,
): BootstrapGate {
  if (setupStatus?.setupRequired || authStatus?.setupRequired) {
    return "setup";
  }

  if (!authStatus || authStatus.authenticated) {
    return "app";
  }

  return "unlock";
}
