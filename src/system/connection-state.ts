import type { OverseerConnectionPhase } from "./OverseerStore";
import { describeConnectionGuidance } from "./connection-guidance";

export interface ConnectionStateLike {
  connected: boolean;
  connectionPhase: OverseerConnectionPhase;
  connectionError?: string;
}

export function hasActiveConnection(state: ConnectionStateLike): boolean {
  return state.connected || state.connectionPhase === "connected";
}

export function isConnecting(state: ConnectionStateLike): boolean {
  return state.connectionPhase === "connecting";
}

export function isReconnecting(state: ConnectionStateLike): boolean {
  return state.connectionPhase === "reconnecting";
}

export function describeReconnectHint(subject: string, connectionError?: string): string {
  return `Showing last known ${subject} while backend reconnects. ${describeConnectionGuidance(connectionError)}`;
}

export function describeLiveReconnectHint(subject: string, connectionError?: string): string {
  return `Live connection lost. Reconnecting with last known ${subject}. ${describeConnectionGuidance(connectionError)}`;
}

export function describeUnavailableHint(subject: string, connectionError?: string): string {
  return `Backend unavailable. ${subject} ${describeConnectionGuidance(connectionError)}`;
}

export function describeUnavailableStatus(options: {
  label: string;
  connectionError: string | undefined;
  includeErrorDetails?: boolean;
}): string {
  if (options.includeErrorDetails && options.connectionError) {
    return `Backend unavailable: ${options.connectionError}. ${describeConnectionGuidance(options.connectionError)}`;
  }

  return describeUnavailableHint(options.label, options.connectionError);
}
