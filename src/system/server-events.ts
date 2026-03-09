import type { ServerEventMessage } from "../../shared/protocol";
import { OverseerStore } from "./overseer-store";

export function applyServerEvent(store: OverseerStore, message: ServerEventMessage): void {
  switch (message.kind) {
    case "snapshot": {
      store.replaceSnapshot(message.snapshot);
      return;
    }

    case "task.updated": {
      store.upsertTask(message.task);
      return;
    }

    case "worker.updated": {
      store.upsertWorker(message.worker);
      return;
    }

    case "task.event": {
      store.appendEvent(message.event);
      return;
    }

    case "approval.updated": {
      store.upsertApproval(message.approval);
      return;
    }

    case "system.error": {
      store.setConnection(false, message.message);
      return;
    }

    default: {
      const unknownMessage: never = message;
      console.warn("Unhandled server event", unknownMessage);
    }
  }
}
