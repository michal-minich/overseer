import type { TaskEvent } from "../../shared/protocol.js";
import type { CoordinatorTaskEventInput } from "./coordinator-task-runner-events.js";

export interface CoordinatorTaskEventSink {
  appendEvent(
    taskId: string,
    type: TaskEvent["type"],
    summary: string,
    payload?: Record<string, unknown>,
  ): void;
}

export function appendCoordinatorTaskEvent(
  sink: CoordinatorTaskEventSink,
  taskId: string,
  event: CoordinatorTaskEventInput,
): void {
  sink.appendEvent(taskId, event.type, event.summary, event.payload);
}
