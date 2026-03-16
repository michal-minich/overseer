import type { ServerEventMessage } from "../../shared/protocol";
import type { OverseerStore } from "./OverseerStore";
import { resolveOfflineConnectionStatus } from "./connection-status-copy";

export interface ServerEventStoreTarget {
  replaceSnapshot: OverseerStore["replaceSnapshot"];
  upsertTask: OverseerStore["upsertTask"];
  upsertWorker: OverseerStore["upsertWorker"];
  appendEvent: OverseerStore["appendEvent"];
  upsertApproval: OverseerStore["upsertApproval"];
  upsertMission: OverseerStore["upsertMission"];
  appendMissionMessage: OverseerStore["appendMissionMessage"];
  setConnectionPhase: OverseerStore["setConnectionPhase"];
}

type ServerEventHandler<TKind extends ServerEventMessage["kind"]> = (
  store: ServerEventStoreTarget,
  message: Extract<ServerEventMessage, { kind: TKind }>,
) => void;

type ServerEventHandlerByKind = {
  [TKind in ServerEventMessage["kind"]]: ServerEventHandler<TKind>;
};

const SERVER_EVENT_HANDLERS: ServerEventHandlerByKind = {
  snapshot: (store, message) => {
    store.replaceSnapshot(message.snapshot);
  },
  "task.updated": (store, message) => {
    store.upsertTask(message.task);
  },
  "worker.updated": (store, message) => {
    store.upsertWorker(message.worker);
  },
  "task.event": (store, message) => {
    store.appendEvent(message.event);
  },
  "approval.updated": (store, message) => {
    store.upsertApproval(message.approval);
  },
  "mission.updated": (store, message) => {
    store.upsertMission(message.mission);
  },
  "mission.message": (store, message) => {
    store.appendMissionMessage(message.message);
  },
  "system.error": (store, message) => {
    store.setConnectionPhase("offline", resolveOfflineConnectionStatus(message.message));
  },
};

export function applyServerEvent(
  store: ServerEventStoreTarget,
  message: ServerEventMessage,
): void {
  applyServerEventByKind(store, message);
}

function applyServerEventByKind<TKind extends ServerEventMessage["kind"]>(
  store: ServerEventStoreTarget,
  message: Extract<ServerEventMessage, { kind: TKind }>,
): void {
  SERVER_EVENT_HANDLERS[message.kind](store, message);
}
