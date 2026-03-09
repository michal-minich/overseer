import { mkdir, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { normalizeProjectName } from "../shared/task-routing.js";

export async function ensureMonthlyProjectDirectory(projectName: string): Promise<string> {
  const { year, month } = currentYearMonth();
  const projectDirectory = join(homedir(), "Documents", year, month, projectName);
  await mkdir(projectDirectory, { recursive: true });
  return projectDirectory;
}

export async function listKnownProjects(): Promise<string[]> {
  const { year, month } = currentYearMonth();
  const projects = new Set<string>();

  await collectProjects(join(homedir(), "Documents", year), {
    skipName: isMonthDirectoryName,
    projects,
  });
  await collectProjects(join(homedir(), "Documents", year, month), { projects });

  return [...projects].sort((left, right) => left.localeCompare(right));
}

export async function findExistingProjectDirectory(projectName: string): Promise<string | undefined> {
  const { year, month } = currentYearMonth();
  const yearlyProjectDirectory = join(homedir(), "Documents", year, projectName);
  if (await isExistingDirectory(yearlyProjectDirectory)) {
    return yearlyProjectDirectory;
  }

  const monthlyProjectDirectory = join(homedir(), "Documents", year, month, projectName);
  if (await isExistingDirectory(monthlyProjectDirectory)) {
    return monthlyProjectDirectory;
  }

  return undefined;
}

async function collectProjects(
  directoryPath: string,
  options: {
    projects: Set<string>;
    skipName?: (name: string) => boolean;
  },
): Promise<void> {
  try {
    const entries = await readdir(directoryPath, {
      withFileTypes: true,
      encoding: "utf8",
    });

    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }

      const name = entry.name.trim();
      if (!name || name.startsWith(".") || options.skipName?.(name)) {
        continue;
      }

      const normalized = normalizeProjectName(name);
      if (normalized) {
        options.projects.add(normalized);
      }
    }
  } catch (error) {
    if (isMissingDirectoryError(error)) {
      return;
    }

    throw error;
  }
}

async function isExistingDirectory(path: string): Promise<boolean> {
  try {
    const entry = await stat(path);
    return entry.isDirectory();
  } catch (error) {
    if (isMissingDirectoryError(error)) {
      return false;
    }
    throw error;
  }
}

function currentYearMonth(): { year: string; month: string } {
  const now = new Date();
  return {
    year: String(now.getFullYear()),
    month: String(now.getMonth() + 1).padStart(2, "0"),
  };
}

function isMonthDirectoryName(name: string): boolean {
  return /^(0[1-9]|1[0-2])$/.test(name);
}

function isMissingDirectoryError(error: unknown): error is NodeJS.ErrnoException {
  return !!error && typeof error === "object" && "code" in error && error.code === "ENOENT";
}
