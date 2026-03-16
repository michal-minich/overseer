import { existsSync } from "node:fs";
import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";

export interface LoadedEnvironmentFile {
  path: string;
  label: ".env.local" | ".env";
}

export function loadLocalEnvironment(workingDirectory = process.cwd()): readonly LoadedEnvironmentFile[] {
  const loadedFiles: LoadedEnvironmentFile[] = [];

  for (const label of [".env.local", ".env"] as const) {
    const path = resolve(workingDirectory, label);
    if (!existsSync(path)) {
      continue;
    }

    loadDotenv({ path, quiet: true });
    loadedFiles.push({ path, label });
  }

  return loadedFiles;
}
