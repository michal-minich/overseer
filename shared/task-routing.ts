export interface ComposerCommand {
  prompt: string;
  sessionId?: string;
  projectName?: string;
}

export function isSessionId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function normalizeProjectName(rawName: string): string | undefined {
  const trimmed = rawName.trim();
  if (!trimmed) {
    return undefined;
  }

  const normalized = trimmed
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9._-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 80);

  if (!normalized || normalized === "." || normalized === "..") {
    return undefined;
  }

  return normalized;
}

export function parseComposerCommand(draft: string, fallbackProjectName = ""): ComposerCommand {
  let remaining = draft.trim();
  let sessionId: string | undefined;
  let inlineProjectName: string | undefined;

  while (remaining.length > 0) {
    const sessionMatch = remaining.match(/^@session:(?<id>[0-9a-f-]{36})\s+/i);
    if (sessionMatch) {
      const candidate = sessionMatch.groups?.["id"]?.toLowerCase();
      if (candidate && isSessionId(candidate)) {
        sessionId = candidate;
        remaining = remaining.slice(sessionMatch[0].length).trimStart();
        continue;
      }
    }

    const projectMatch = remaining.match(/^@project:(?<name>[^\s]+)\s+/i);
    if (projectMatch) {
      inlineProjectName = projectMatch.groups?.["name"];
      remaining = remaining.slice(projectMatch[0].length).trimStart();
      continue;
    }

    break;
  }

  const command: ComposerCommand = {
    prompt: remaining.trim() || draft.trim(),
  };
  const projectName = normalizeProjectName(inlineProjectName || fallbackProjectName);

  if (sessionId) {
    command.sessionId = sessionId;
  }

  if (projectName) {
    command.projectName = projectName;
  }

  return command;
}
