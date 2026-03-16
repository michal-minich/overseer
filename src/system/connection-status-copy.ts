const EVENT_STREAM_CONNECTION_FAILURE_STATUS = "Event stream connection failed.";
const EVENT_STREAM_PAYLOAD_PARSE_FAILURE_STATUS = "Event stream payload parse error.";

export function describeEventStreamConnectionFailureStatus(): string {
  return EVENT_STREAM_CONNECTION_FAILURE_STATUS;
}

export function describeEventStreamPayloadParseFailureStatus(): string {
  return EVENT_STREAM_PAYLOAD_PARSE_FAILURE_STATUS;
}

export function resolveOfflineConnectionStatus(status: string | undefined): string {
  const normalized = status?.trim();
  if (!normalized) {
    return EVENT_STREAM_CONNECTION_FAILURE_STATUS;
  }

  return normalized;
}
