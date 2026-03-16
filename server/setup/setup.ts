import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

interface SetupStateRecord {
  basicAuthPassword?: string;
}

export function readSetupStatePasswordSync(setupStatePath: string): string | undefined {
  if (!existsSync(setupStatePath)) {
    return undefined;
  }

  try {
    const text = readFileSync(setupStatePath, "utf8");
    const parsed = JSON.parse(text) as SetupStateRecord;
    const password = parsed.basicAuthPassword?.trim();
    return password ? password : undefined;
  } catch {
    return undefined;
  }
}

export async function writeSetupStatePassword(
  setupStatePath: string,
  password: string,
): Promise<void> {
  await mkdir(dirname(setupStatePath), { recursive: true });
  const payload: SetupStateRecord = {
    basicAuthPassword: password,
  };

  await writeFile(setupStatePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}
