export interface IdCounters {
  taskNextId: number;
  eventNextId: number;
  approvalNextId: number;
  missionNextId: number;
  missionMessageNextId: number;
}

export function normalizeNextId(value: number | undefined, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  const normalized = Math.trunc(value ?? fallback);
  if (normalized < 1) {
    return fallback;
  }

  return normalized;
}
