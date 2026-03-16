export interface OverseerRequestInput {
  basePath: string;
  method: string;
  path: string;
  body?: unknown;
  authToken?: string;
  fetchImpl?: typeof fetch;
}

export async function requestOverseerJson<T>(input: OverseerRequestInput): Promise<T> {
  const fetchImpl = input.fetchImpl ?? fetch;
  const response = await fetchImpl(
    `${input.basePath}${input.path}`,
    buildRequestInit(input.method, input.body, input.authToken),
  );
  const payload = await readJsonPayload(response);

  if (!response.ok) {
    throw new Error(extractErrorMessage(response.status, payload));
  }

  return payload as T;
}

function buildRequestInit(method: string, body?: unknown, authToken?: string): RequestInit {
  const headers: Record<string, string> = {};
  if (authToken) {
    headers["Authorization"] = `Bearer ${authToken}`;
  }

  const init: RequestInit = {
    method,
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  if (Object.keys(headers).length > 0) {
    init.headers = headers;
  }

  return init;
}

async function readJsonPayload(response: Pick<Response, "text">): Promise<Record<string, unknown>> {
  const text = await response.text();
  if (!text.trim()) {
    return {};
  }

  try {
    return parseJsonObject(text);
  } catch {
    return {
      error: text.trim(),
    };
  }
}

function extractErrorMessage(statusCode: number, payload: Record<string, unknown>): string {
  if (typeof payload["error"] === "string") {
    return payload["error"];
  }

  return `Request failed with status ${statusCode}.`;
}

function parseJsonObject(text: string): Record<string, unknown> {
  const parsed = JSON.parse(text) as unknown;
  if (parsed && typeof parsed === "object") {
    return parsed as Record<string, unknown>;
  }

  return {};
}
