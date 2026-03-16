import { parsePositiveInt } from "./network-reachability.js";

export async function canReachControlPlaneHealth(
  apiUrl: string,
  timeoutMs: number,
): Promise<boolean> {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(`${apiUrl}/api/health`, {
      method: "GET",
      signal: controller.signal,
    });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export function parseControlPlaneTimeout(rawValue: string | undefined): number {
  return parsePositiveInt(rawValue, 2_000);
}
