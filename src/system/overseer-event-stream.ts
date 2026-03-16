import type { ServerEventMessage } from "../../shared/protocol";
import {
  describeEventStreamConnectionFailureStatus,
  describeEventStreamPayloadParseFailureStatus,
} from "./connection-status-copy";

export interface OverseerEventStreamHandlers {
  onOpen?: () => void;
  onError?: (message: string) => void;
  onMessage: (message: ServerEventMessage) => void;
}

export interface OverseerEventSource {
  onopen: ((event: Event) => void) | null;
  onerror: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent<string>) => void) | null;
  close(): void;
}

export type OverseerEventSourceFactory = (url: string) => OverseerEventSource;

export function connectOverseerEventStream(
  basePath: string,
  handlers: OverseerEventStreamHandlers,
  createEventSource: OverseerEventSourceFactory = createBrowserEventSource,
  authToken?: string,
): () => void {
  const eventUrl = buildEventUrl(basePath, authToken);
  const eventSource = createEventSource(eventUrl);

  eventSource.onopen = () => {
    handlers.onOpen?.();
  };

  eventSource.onerror = () => {
    handlers.onError?.(describeEventStreamConnectionFailureStatus());
  };

  eventSource.onmessage = (event) => {
    const parsedMessage = parseEventStreamMessage(event.data);
    if (!parsedMessage) {
      handlers.onError?.(describeEventStreamPayloadParseFailureStatus());
      return;
    }

    handlers.onMessage(parsedMessage);
  };

  return () => {
    eventSource.close();
  };
}

function parseEventStreamMessage(data: string): ServerEventMessage | undefined {
  try {
    return JSON.parse(data) as ServerEventMessage;
  } catch {
    return undefined;
  }
}

function createBrowserEventSource(url: string): OverseerEventSource {
  return new EventSource(url) as unknown as OverseerEventSource;
}

function buildEventUrl(basePath: string, authToken: string | undefined): string {
  const baseUrl = `${basePath}/events`;
  if (!authToken) {
    return baseUrl;
  }

  const separator = baseUrl.includes("?") ? "&" : "?";
  return `${baseUrl}${separator}sessionToken=${encodeURIComponent(authToken)}`;
}
