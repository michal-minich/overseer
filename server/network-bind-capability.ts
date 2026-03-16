import { createServer } from "node:net";

const LOOPBACK_HOST = "127.0.0.1";
const STRICT_BIND_ENV_KEY = "OVERSEER_REQUIRE_LOCALHOST_BIND";

export async function canListenOnLoopback(): Promise<boolean> {
  return await new Promise<boolean>((resolve, reject) => {
    const server = createServer();

    server.once("error", (error) => {
      if (isLoopbackListenDeniedError(error)) {
        resolve(false);
        return;
      }
      reject(error);
    });

    server.listen(0, LOOPBACK_HOST, () => {
      server.close((closeError) => {
        if (closeError) {
          reject(closeError);
          return;
        }
        resolve(true);
      });
    });
  });
}

export function isLoopbackListenDeniedError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as NodeJS.ErrnoException;
  return (
    (candidate.code === "EPERM" || candidate.code === "EACCES") &&
    candidate.syscall === "listen"
  );
}

export function shouldRequireLocalhostBind(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isStrictModeEnabled(env[STRICT_BIND_ENV_KEY]);
}

function isStrictModeEnabled(rawValue: string | undefined): boolean {
  if (typeof rawValue !== "string") {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
