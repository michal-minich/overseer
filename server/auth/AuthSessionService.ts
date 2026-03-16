import { randomBytes, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7;

interface SessionRecord {
  token: string;
  createdAt: number;
  expiresAt: number;
}

export class AuthSessionService {
  private readonly sessions = new Map<string, SessionRecord>();

  createSessionToken(): string {
    this.pruneExpiredSessions();
    const token = randomBytes(32).toString("base64url");
    const now = Date.now();

    this.sessions.set(token, {
      token,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    });

    return token;
  }

  isValid(token: string | undefined): boolean {
    if (!token) {
      return false;
    }

    this.pruneExpiredSessions();

    for (const [storedToken, record] of this.sessions) {
      if (record.expiresAt <= Date.now()) {
        this.sessions.delete(storedToken);
        continue;
      }

      if (timingSafeEqualStrings(storedToken, token)) {
        return true;
      }
    }

    return false;
  }

  private pruneExpiredSessions(): void {
    const now = Date.now();
    for (const [token, record] of this.sessions) {
      if (record.expiresAt <= now) {
        this.sessions.delete(token);
      }
    }
  }
}

function timingSafeEqualStrings(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}
