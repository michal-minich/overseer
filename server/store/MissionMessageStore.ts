import type { MissionMessage } from "../../shared/protocol.js";
import { allocateEntityId, inferNextEntityId } from "./store.js";
import { normalizeNextId } from "./IdCounters.js";

export interface AppendMissionMessageInput {
  missionId: string;
  role: MissionMessage["role"];
  kind: MissionMessage["kind"];
  text: string;
  taskId?: string;
}

export class MissionMessageStore {
  private readonly messages: MissionMessage[];
  private nextId: number;

  constructor(initialMessages: readonly MissionMessage[] = [], initialNextId?: number) {
    this.messages = [...initialMessages];
    const inferredNextId = inferNextEntityId(initialMessages.map((message) => message.id), "mission-message");
    this.nextId = Math.max(inferredNextId, normalizeNextId(initialNextId, 1));
  }

  append(input: AppendMissionMessageInput): MissionMessage {
    const id = this.allocateMessageId();
    const message: MissionMessage = {
      id,
      missionId: input.missionId,
      timestamp: new Date().toISOString(),
      role: input.role,
      kind: input.kind,
      text: input.text,
    };

    if (input.taskId) {
      message.taskId = input.taskId;
    }

    this.messages.push(message);
    return message;
  }

  list(limit = 800): MissionMessage[] {
    if (this.messages.length <= limit) {
      return [...this.messages];
    }

    return this.messages.slice(this.messages.length - limit);
  }

  listForMission(missionId: string, limit = 300): MissionMessage[] {
    const filtered = this.messages.filter((message) => message.missionId === missionId);
    if (filtered.length <= limit) {
      return filtered;
    }

    return filtered.slice(filtered.length - limit);
  }

  deleteForMission(missionId: string): number {
    const initialLength = this.messages.length;
    for (let index = this.messages.length - 1; index >= 0; index -= 1) {
      if (this.messages[index]?.missionId === missionId) {
        this.messages.splice(index, 1);
      }
    }

    return initialLength - this.messages.length;
  }

  clear(): void {
    this.messages.length = 0;
  }

  getNextId(): number {
    return this.nextId;
  }

  private allocateMessageId(): string {
    const allocated = allocateEntityId(
      "mission-message",
      this.nextId,
      (id) => this.messages.some((message) => message.id === id),
    );
    this.nextId = allocated.nextId;
    return allocated.id;
  }
}
