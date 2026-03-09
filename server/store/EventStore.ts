import type { TaskEvent, TaskEventType } from "../../shared/protocol.js";
import { allocateEntityId, inferNextEntityId } from "./entity-id.js";
import { normalizeNextId } from "./IdCounters.js";

export interface EventInput {
  taskId: string;
  type: TaskEventType;
  summary: string;
  payload?: Record<string, unknown>;
}

export class EventStore {
  private readonly events: TaskEvent[];
  private nextId: number;

  constructor(initialEvents: readonly TaskEvent[] = [], initialNextId?: number) {
    this.events = [...initialEvents];

    const inferredNextId = inferNextEntityId(initialEvents.map((event) => event.id), "event");
    this.nextId = Math.max(inferredNextId, normalizeNextId(initialNextId, 1));
  }

  append(input: EventInput): TaskEvent {
    const id = this.allocateEventId();

    const event: TaskEvent = {
      id,
      taskId: input.taskId,
      timestamp: new Date().toISOString(),
      type: input.type,
      summary: input.summary,
    };

    if (input.payload) {
      event.payload = input.payload;
    }

    this.events.push(event);
    return event;
  }

  listRecent(limit = 200): TaskEvent[] {
    if (this.events.length <= limit) {
      return [...this.events];
    }
    return this.events.slice(this.events.length - limit);
  }

  listForTask(taskId: string, limit = 200): TaskEvent[] {
    const filtered = this.events.filter((event) => event.taskId === taskId);
    if (filtered.length <= limit) {
      return filtered;
    }
    return filtered.slice(filtered.length - limit);
  }

  clear(): void {
    this.events.length = 0;
  }

  getNextId(): number {
    return this.nextId;
  }

  private allocateEventId(): string {
    const allocated = allocateEntityId("event", this.nextId, (id) => this.events.some((event) => event.id === id));
    this.nextId = allocated.nextId;
    return allocated.id;
  }
}
