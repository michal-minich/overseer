import type { Worker, WorkerStatus, WorkerType } from "../../shared/protocol.js";

export interface WorkerSeed {
  id: string;
  type: WorkerType;
  runtime: string;
  status?: WorkerStatus;
}

export class WorkerStore {
  private readonly workers = new Map<string, Worker>();
  private readonly seedsById: Map<string, WorkerSeed>;

  constructor(seeds: readonly WorkerSeed[], initialWorkers: readonly Worker[] = []) {
    this.seedsById = indexSeeds(seeds);
    seedWorkers(this.workers, seeds, new Date().toISOString());

    for (const worker of initialWorkers) {
      this.workers.set(worker.id, worker);
    }
  }

  list(): Worker[] {
    return [...this.workers.values()].sort((left, right) => left.id.localeCompare(right.id));
  }

  get(workerId: string): Worker | undefined {
    return this.workers.get(workerId);
  }

  updateStatus(workerId: string, status: WorkerStatus, currentTaskId?: string): Worker | undefined {
    const current = this.workers.get(workerId);
    if (!current) {
      return undefined;
    }

    const next: Worker = {
      ...current,
      status,
      updatedAt: new Date().toISOString(),
    };

    if (currentTaskId) {
      next.currentTaskId = currentTaskId;
    } else {
      delete next.currentTaskId;
    }

    this.workers.set(workerId, next);
    return next;
  }

  resetToSeedState(overrides: Partial<Record<string, WorkerStatus>> = {}): Worker[] {
    this.workers.clear();
    const now = new Date().toISOString();

    seedWorkers(this.workers, this.seedsById.values(), now, overrides);

    return this.list();
  }
}

function indexSeeds(seeds: readonly WorkerSeed[]): Map<string, WorkerSeed> {
  const indexedSeeds = new Map<string, WorkerSeed>();

  for (const seed of seeds) {
    indexedSeeds.set(seed.id, seed);
  }

  return indexedSeeds;
}

function seedWorkers(
  target: Map<string, Worker>,
  seeds: Iterable<WorkerSeed>,
  now: string,
  overrides: Partial<Record<string, WorkerStatus>> = {},
): void {
  for (const seed of seeds) {
    target.set(seed.id, buildWorkerFromSeed(seed, now, overrides[seed.id]));
  }
}

function buildWorkerFromSeed(
  seed: WorkerSeed,
  now: string,
  overrideStatus: WorkerStatus | undefined,
): Worker {
  return {
    id: seed.id,
    type: seed.type,
    runtime: seed.runtime,
    status: overrideStatus ?? seed.status ?? "idle",
    updatedAt: now,
  };
}
