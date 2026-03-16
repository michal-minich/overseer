export interface ShipSweepAuthStatusLike {
  authenticated: boolean;
  setupRequired: boolean;
}

export type ShipSweepGate = "setup" | "unlock" | "ready";

export function resolveShipSweepGate(status: ShipSweepAuthStatusLike): ShipSweepGate {
  if (status.setupRequired) {
    return "setup";
  }

  if (!status.authenticated) {
    return "unlock";
  }

  return "ready";
}

export function shouldSkipShipSweepForBind(options: {
  canListenOnLoopback: boolean;
  requireLocalhostBind: boolean;
}): boolean {
  if (options.canListenOnLoopback) {
    return false;
  }

  return !options.requireLocalhostBind;
}

