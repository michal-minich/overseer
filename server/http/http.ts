import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

const MAX_BODY_BYTES = 1_000_000;

export function readSessionToken(request: IncomingMessage, requestUrl: string | undefined): string | undefined {
  const bearer = readBearerToken(request.headers.authorization);
  if (bearer) {
    return bearer;
  }

  return readQuerySessionToken(requestUrl);
}

export function isAuthorizedByBasicAuth(request: IncomingMessage, expectedPassword: string): boolean {
  const authorization = request.headers.authorization;
  if (!authorization || !authorization.startsWith("Basic ")) {
    return false;
  }

  const encoded = authorization.slice("Basic ".length).trim();
  if (!encoded) {
    return false;
  }

  let decoded: string;
  try {
    decoded = Buffer.from(encoded, "base64").toString("utf8");
  } catch {
    return false;
  }

  const separator = decoded.indexOf(":");
  if (separator < 0) {
    return false;
  }

  const password = decoded.slice(separator + 1);
  return isAuthorizedByBasicAuthPassword(password, expectedPassword);
}

export function isAuthorizedByBasicAuthPassword(receivedPassword: string, expectedPassword: string): boolean {
  const receivedBuffer = Buffer.from(receivedPassword, "utf8");
  const expectedBuffer = Buffer.from(expectedPassword, "utf8");

  if (receivedBuffer.length !== expectedBuffer.length) {
    return false;
  }

  return timingSafeEqual(receivedBuffer, expectedBuffer);
}

export async function readJsonBody<T>(request: IncomingMessage): Promise<T> {
  const raw = await readRawBody(request);
  if (!raw) {
    throw new Error("Request body is empty.");
  }

  return JSON.parse(raw) as T;
}

export async function readOptionalJsonBody<T>(request: IncomingMessage): Promise<T | undefined> {
  const raw = (await readRawBody(request)).trim();
  if (!raw) {
    return undefined;
  }

  return JSON.parse(raw) as T;
}

function readBearerToken(authorization: string | undefined): string | undefined {
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return undefined;
  }

  const token = authorization.slice("Bearer ".length).trim();
  return token ? token : undefined;
}

function readQuerySessionToken(requestUrl: string | undefined): string | undefined {
  if (!requestUrl) {
    return undefined;
  }

  try {
    const url = new URL(requestUrl, "http://localhost");
    const token = url.searchParams.get("sessionToken")?.trim();
    return token ? token : undefined;
  } catch {
    return undefined;
  }
}

async function readRawBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let currentSize = 0;

  for await (const chunk of request) {
    if (typeof chunk === "string") {
      const bufferChunk = Buffer.from(chunk);
      chunks.push(bufferChunk);
      currentSize += bufferChunk.length;
    } else {
      chunks.push(chunk);
      currentSize += chunk.length;
    }

    if (currentSize > MAX_BODY_BYTES) {
      throw new Error("Request payload too large.");
    }
  }

  return Buffer.concat(chunks).toString("utf8");
}
