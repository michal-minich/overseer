import { existsSync, readFileSync } from "node:fs";
import { mkdir, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, posix as pathPosix, resolve } from "node:path";
import type { ProjectRootsSettings } from "../shared/protocol.js";
import { normalizeProjectName } from "../shared/protocol.js";

interface StoredProjectRoots {
  roots?: unknown;
  defaultTodoFilePath?: unknown;
}

const DEFAULT_PRIMARY_PROJECT_ROOT = resolve(join(homedir(), "Documents"));
export const DEFAULT_PROJECT_ROOTS = [DEFAULT_PRIMARY_PROJECT_ROOT];
export const DEFAULT_PROJECT_TODO_FILE_PATH = "docs/todo.md";

export class ProjectRootsStore {
  private settings: ProjectRootsSettings = {
    roots: [...DEFAULT_PROJECT_ROOTS],
    defaultTodoFilePath: DEFAULT_PROJECT_TODO_FILE_PATH,
  };

  constructor(private readonly filePath: string) {}

  loadSync(): void {
    if (!existsSync(this.filePath)) {
      return;
    }

    try {
      const raw = readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as StoredProjectRoots;
      this.settings = {
        roots: normalizeProjectRoots(readStringArray(parsed.roots)),
        defaultTodoFilePath:
          normalizeProjectTodoFilePath(readOptionalString(parsed.defaultTodoFilePath))
          ?? DEFAULT_PROJECT_TODO_FILE_PATH,
      };
    } catch {
      this.settings = {
        roots: [...DEFAULT_PROJECT_ROOTS],
        defaultTodoFilePath: DEFAULT_PROJECT_TODO_FILE_PATH,
      };
    }
  }

  get(): ProjectRootsSettings {
    return {
      roots: [...this.settings.roots],
      defaultTodoFilePath: this.settings.defaultTodoFilePath,
    };
  }

  async set(next: {
    roots: readonly string[];
    defaultTodoFilePath?: string;
  }): Promise<ProjectRootsSettings> {
    const normalizedTodoPath = normalizeProjectTodoFilePath(next.defaultTodoFilePath);
    this.settings = {
      roots: normalizeProjectRoots(next.roots),
      defaultTodoFilePath: normalizedTodoPath ?? this.settings.defaultTodoFilePath,
    };
    await mkdir(dirname(this.filePath), { recursive: true });
    await writeFile(this.filePath, `${JSON.stringify(this.settings, null, 2)}\n`, "utf8");
    return this.get();
  }
}

export class ProjectDirectoryService {
  constructor(private readonly rootsStore: ProjectRootsStore) {}

  getSettings(): ProjectRootsSettings {
    return this.rootsStore.get();
  }

  getRoots(): string[] {
    return this.rootsStore.get().roots;
  }

  getDefaultTodoFilePath(): string {
    return this.rootsStore.get().defaultTodoFilePath;
  }

  async setRoots(nextRoots: readonly string[]): Promise<string[]> {
    const settings = await this.rootsStore.set({
      roots: nextRoots,
    });
    return settings.roots;
  }

  async setSettings(next: {
    roots: readonly string[];
    defaultTodoFilePath?: string;
  }): Promise<ProjectRootsSettings> {
    return this.rootsStore.set(next);
  }

  async listKnownProjects(): Promise<string[]> {
    const { year, month } = currentYearMonth();
    const projects = new Set<string>();

    for (const root of this.getRoots()) {
      await collectProjects(join(root, year), {
        skipName: isMonthDirectoryName,
        projects,
      });
      await collectProjects(join(root, year, month), { projects });
    }

    return [...projects].sort((left, right) => left.localeCompare(right));
  }

  async findExistingProjectDirectory(projectName: string): Promise<string | undefined> {
    const { year, month } = currentYearMonth();

    for (const root of this.getRoots()) {
      const yearlyProjectDirectory = join(root, year, projectName);
      if (await isExistingDirectory(yearlyProjectDirectory)) {
        return yearlyProjectDirectory;
      }

      const monthlyProjectDirectory = join(root, year, month, projectName);
      if (await isExistingDirectory(monthlyProjectDirectory)) {
        return monthlyProjectDirectory;
      }
    }

    return undefined;
  }

  async ensureMonthlyProjectDirectory(projectName: string): Promise<string> {
    const { year, month } = currentYearMonth();
    const primaryRoot = this.getRoots()[0] ?? DEFAULT_PRIMARY_PROJECT_ROOT;
    const projectDirectory = join(primaryRoot, year, month, projectName);
    await mkdir(projectDirectory, { recursive: true });
    return projectDirectory;
  }
}

export function parseProjectRootsInput(
  input: unknown,
): { ok: true; roots: string[] } | { ok: false; message: string } {
  if (!Array.isArray(input)) {
    return {
      ok: false,
      message: "Project roots must be an array of absolute paths.",
    };
  }

  const trimmedRoots: string[] = [];
  for (const candidate of input) {
    if (typeof candidate !== "string") {
      return {
        ok: false,
        message: "Project roots must be an array of absolute paths.",
      };
    }

    const trimmed = candidate.trim();
    if (!trimmed) {
      continue;
    }

    if (!isAbsolute(trimmed)) {
      return {
        ok: false,
        message: "Project roots must use absolute paths.",
      };
    }

    trimmedRoots.push(trimmed);
  }

  return {
    ok: true,
    roots: normalizeProjectRoots(trimmedRoots),
  };
}

function normalizeProjectRoots(roots: readonly string[]): string[] {
  const normalizedRoots: string[] = [];
  for (const candidate of roots) {
    const trimmed = candidate.trim();
    if (!trimmed || !isAbsolute(trimmed)) {
      continue;
    }

    const normalized = resolve(trimmed);
    if (!normalizedRoots.includes(normalized)) {
      normalizedRoots.push(normalized);
    }
  }

  return normalizedRoots.length > 0 ? normalizedRoots : [...DEFAULT_PROJECT_ROOTS];
}

export function normalizeProjectTodoFilePath(
  candidate: string | undefined,
): string | undefined {
  const trimmed = candidate?.trim();
  if (!trimmed) {
    return undefined;
  }

  const slashNormalized = trimmed.replace(/\\/g, "/");
  if (!slashNormalized || slashNormalized.startsWith("/")) {
    return undefined;
  }
  if (/^[a-zA-Z]:\//.test(slashNormalized) || slashNormalized.startsWith("//")) {
    return undefined;
  }

  const normalized = pathPosix.normalize(slashNormalized).replace(/^\.\/+/, "");
  if (!normalized || normalized === "." || normalized.endsWith("/")) {
    return undefined;
  }
  if (normalized.startsWith("../") || normalized.includes("/../")) {
    return undefined;
  }

  return normalized;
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

function readStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}
