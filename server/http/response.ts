import type { ServerResponse } from "node:http";

export function writeCors(response: ServerResponse): void {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
}

export function writeJson(response: ServerResponse, statusCode: number, payload: unknown): void {
  if (response.writableEnded) {
    return;
  }

  writeCors(response);
  response.statusCode = statusCode;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(payload));
}

export function writeBasicAuthChallenge(response: ServerResponse, realm: string): void {
  if (response.writableEnded) {
    return;
  }

  writeCors(response);
  response.statusCode = 401;
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("WWW-Authenticate", `Basic realm="${realm}", charset="UTF-8"`);
  response.end(JSON.stringify({
    error: "Authentication required.",
  }));
}
