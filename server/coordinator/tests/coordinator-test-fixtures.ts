import type { Task, Worker } from "../../../shared/protocol.js";

const defaultCreatedAt = "2026-03-10T10:00:00.000Z";
const defaultUpdatedAt = "2026-03-10T10:05:00.000Z";

export function createCoordinatorTestTask(overrides: Partial<Task> = {}): Task {
  return applyDefinedOverrides(
    {
      id: "task-1",
      title: "Task",
      prompt: "Prompt",
      status: "queued",
      createdAt: defaultCreatedAt,
      updatedAt: defaultUpdatedAt,
      source: "overseer",
    },
    overrides,
  );
}

export function createCoordinatorTestWorker(overrides: Partial<Worker> = {}): Worker {
  return applyDefinedOverrides(
    {
      id: "worker-1",
      type: "coder",
      runtime: "codex-subscription",
      status: "idle",
      updatedAt: defaultCreatedAt,
    },
    overrides,
  );
}

function applyDefinedOverrides<T extends object>(base: T, overrides: Partial<T>): T {
  const next = { ...base } as T;
  const writable = next as Record<string, unknown>;

  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      writable[key] = value;
    }
  }

  return next;
}
