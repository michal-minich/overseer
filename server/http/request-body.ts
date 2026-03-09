import type { IncomingMessage } from "node:http";

const MAX_BODY_BYTES = 1_000_000;

export async function readJsonBody<T>(request: IncomingMessage): Promise<T> {
  const raw = await readRawBody(request);
  if (!raw) {
    throw new Error("Request body is empty.");
  }

  return JSON.parse(raw) as T;
}

export async function readOptionalJsonBody<T>(request: IncomingMessage): Promise<T> {
  const raw = (await readRawBody(request)).trim();
  if (!raw) {
    return {} as T;
  }

  return JSON.parse(raw) as T;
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
