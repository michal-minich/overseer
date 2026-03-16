import type { IncomingMessage, ServerResponse } from "node:http";
import type { ServerEventMessage } from "../../shared/protocol.js";
import {
  buildSseHeaders,
  serializeSseComment,
  serializeSseEvent,
  type SseClient,
} from "./api.js";

const SSE_HEARTBEAT_MS = 15_000;

export class SseHub {
  private readonly clients = new Map<number, SseClient>();
  private nextClientId = 1;

  connect(
    request: IncomingMessage,
    response: ServerResponse,
    initialMessage: ServerEventMessage,
  ): void {
    this.prepareResponse(response);

    const client = this.createClient(response);
    this.clients.set(client.id, client);
    this.writeComment(client.response, "connected");
    this.send(initialMessage, client.id);

    request.on("close", () => {
      this.removeClient(client.id);
    });
  }

  broadcast(message: ServerEventMessage): void {
    for (const clientId of this.clients.keys()) {
      this.send(message, clientId);
    }
  }

  size(): number {
    return this.clients.size;
  }

  private send(message: ServerEventMessage, clientId: number): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }

    if (client.response.writableEnded) {
      this.removeClient(client.id);
      return;
    }

    client.response.write(serializeSseEvent(message));
  }

  private removeClient(clientId: number): void {
    const client = this.clients.get(clientId);
    if (!client) {
      return;
    }

    clearInterval(client.heartbeat);
    this.clients.delete(clientId);

    if (!client.response.writableEnded) {
      client.response.end();
    }
  }

  private prepareResponse(response: ServerResponse): void {
    response.writeHead(200, buildSseHeaders());
  }

  private createClient(response: ServerResponse): SseClient {
    const id = this.nextClientId;
    this.nextClientId += 1;

    return {
      id,
      response,
      heartbeat: this.startHeartbeat(id, response),
    };
  }

  private startHeartbeat(clientId: number, response: ServerResponse): NodeJS.Timeout {
    return setInterval(() => {
      if (response.writableEnded) {
        this.removeClient(clientId);
        return;
      }

      this.writeComment(response, "heartbeat");
    }, SSE_HEARTBEAT_MS);
  }

  private writeComment(response: ServerResponse, value: string): void {
    response.write(serializeSseComment(value));
  }
}
