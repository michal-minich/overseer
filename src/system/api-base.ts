import { API_BASE_STORAGE_KEY } from "./storage-keys";

export function normalizeApiBaseUrl(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const normalized = trimmed.replace(/\/+$/, "");
  if (!normalized) {
    return undefined;
  }

  if (normalized.startsWith("/")) {
    return normalized;
  }

  if (normalized.startsWith("https://") || normalized.startsWith("http://")) {
    return normalized;
  }

  return undefined;
}

export function loadApiBaseUrl(fallback: string): string {
  const normalizedFallback = normalizeApiBaseUrl(fallback) ?? "/api";
  const stored = readStoredApiBaseUrl();
  return stored ?? normalizedFallback;
}

export function saveApiBaseUrl(value: string): void {
  const normalized = normalizeApiBaseUrl(value);
  if (!normalized) {
    return;
  }

  try {
    localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
  } catch {
    // Ignore localStorage failures (private mode, denied storage, etc.).
  }
}

export function clearApiBaseUrl(): void {
  try {
    localStorage.removeItem(API_BASE_STORAGE_KEY);
  } catch {
    // Ignore localStorage failures.
  }
}

function readStoredApiBaseUrl(): string | undefined {
  try {
    const raw = localStorage.getItem(API_BASE_STORAGE_KEY);
    if (!raw) {
      return undefined;
    }

    return normalizeApiBaseUrl(raw);
  } catch {
    return undefined;
  }
}
