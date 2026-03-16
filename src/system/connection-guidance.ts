import { describeUnauthorizedSessionLockedGuidance } from "./auth-session-copy";

export function describeConnectionGuidance(connectionError: string | undefined): string {
  if (!connectionError) {
    return "Start backend (`npm run dev:full`) and retry.";
  }

  const normalized = connectionError.toLowerCase();

  if (normalized.includes("401") || normalized.includes("403") || normalized.includes("unauthorized")) {
    return describeUnauthorizedSessionLockedGuidance();
  }

  if (normalized.includes("failed to fetch") || normalized.includes("networkerror") || normalized.includes("network request failed")) {
    return "Cannot reach backend. Check Backend API URL in Settings, then confirm backend is running.";
  }

  if (normalized.includes("cors")) {
    return "Backend blocked this origin. Check backend CORS/host setup and API URL.";
  }

  if (normalized.includes("event stream")) {
    return "Live updates disconnected. Keep this tab open while backend reconnects, or retry now.";
  }

  return "Check backend URL/auth in Settings, then retry.";
}
