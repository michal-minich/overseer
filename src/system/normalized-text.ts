export function normalizeTrimmedText(value: string | undefined | null): string | undefined {
  const normalized = value?.trim();
  return normalized || undefined;
}

export function normalizeLowercaseTrimmedText(value: string | undefined | null): string | undefined {
  const normalized = normalizeTrimmedText(value);
  return normalized?.toLowerCase();
}
