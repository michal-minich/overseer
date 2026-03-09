export function inferNextEntityId(ids: readonly string[], prefix: string): number {
  let maxId = 0;
  const regex = new RegExp(`^${prefix}-(\\d+)$`);

  for (const id of ids) {
    const match = id.match(regex);
    if (!match) {
      continue;
    }

    const parsed = Number.parseInt(match[1] ?? "", 10);
    if (Number.isFinite(parsed) && parsed > maxId) {
      maxId = parsed;
    }
  }

  return maxId + 1;
}

export function allocateEntityId(
  prefix: string,
  nextId: number,
  hasId: (id: string) => boolean,
): { id: string; nextId: number } {
  let candidate = nextId;

  while (true) {
    const id = `${prefix}-${candidate}`;
    candidate += 1;
    if (!hasId(id)) {
      return { id, nextId: candidate };
    }
  }
}
