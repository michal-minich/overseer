import { open, unlink } from "node:fs/promises";
import { resolve } from "node:path";

const STRICT_GIT_WRITE_ENV_KEY = "OVERSEER_REQUIRE_GIT_INDEX_WRITE";
const PROBE_FILENAME = ".overseer-git-write-probe";

export async function canWriteGitIndexLock(repoRoot: string): Promise<boolean> {
  const probePath = resolve(repoRoot, ".git", PROBE_FILENAME);
  let handle: Awaited<ReturnType<typeof open>> | undefined;

  try {
    handle = await open(probePath, "wx");
    await handle.close();
    handle = undefined;
    await unlink(probePath);
    return true;
  } catch (error) {
    if (handle) {
      await handle.close().catch(() => undefined);
    }

    if (isWriteCapabilityError(error)) {
      return false;
    }

    throw error;
  }
}

export function shouldRequireGitIndexWrite(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return isStrictModeEnabled(env[STRICT_GIT_WRITE_ENV_KEY]);
}

function isWriteCapabilityError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const candidate = error as NodeJS.ErrnoException;
  return (
    candidate.code === "EACCES" ||
    candidate.code === "EPERM" ||
    candidate.code === "EROFS" ||
    candidate.code === "ENOENT" ||
    candidate.code === "EEXIST"
  );
}

function isStrictModeEnabled(rawValue: string | undefined): boolean {
  if (typeof rawValue !== "string") {
    return false;
  }

  const normalized = rawValue.trim().toLowerCase();
  return normalized === "1" || normalized === "true" || normalized === "yes";
}
