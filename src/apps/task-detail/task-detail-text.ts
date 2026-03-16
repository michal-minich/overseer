import type { Task, TaskEvent } from "../../../shared/protocol";
import { describeTaskArtifactMetaEmptyText } from "../../system/detail-card-empty-state-copy";
import { formatInteger, readNumber, readString } from "../../system/ui-format";

export interface ArtifactSummary {
  id: string;
  name: string;
  kind: string;
  timestamp: string;
  bytes?: number;
  preview?: string;
}

export type TaskTextBlockKind = "diff" | "json" | "log" | "text";

export interface TaskTextBlockState {
  kind: TaskTextBlockKind;
  lines: string[];
  metaText: string;
}

export interface TaskTextPreviewState {
  lines: string[];
  expandable: boolean;
  expanded: boolean;
  hiddenLineCount: number;
  noteText: string;
  toggleText: string;
}

export function buildArtifactListMetaText(artifactCount: number): string {
  if (artifactCount <= 0) {
    return describeTaskArtifactMetaEmptyText();
  }

  return artifactCount === 1
    ? "1 artifact"
    : `${formatInteger(artifactCount)} artifacts`;
}

export function collectArtifacts(events: readonly TaskEvent[], task: Task): ArtifactSummary[] {
  const artifacts: ArtifactSummary[] = [];

  for (const event of events) {
    if (event.type !== "artifact.created") {
      continue;
    }

    const payload = event.payload;
    const name =
      readString(payload?.["name"]) ??
      readString(payload?.["path"]) ??
      `artifact-${event.id}`;
    const kind = readString(payload?.["kind"]) ?? "unknown";
    const bytes = readNumber(payload?.["bytes"]);
    const preview = readString(payload?.["preview"]);

    const artifact: ArtifactSummary = {
      id: event.id,
      name,
      kind,
      timestamp: event.timestamp,
    };

    if (typeof bytes === "number") {
      artifact.bytes = bytes;
    }

    if (preview) {
      artifact.preview = preview;
    }

    artifacts.push(artifact);
  }

  if (artifacts.length === 0 && task.output) {
    artifacts.push({
      id: `${task.id}-output`,
      name: `${task.id}-worker-output.txt`,
      kind: "text/plain",
      timestamp: task.updatedAt,
      bytes: task.output.length,
      preview: task.output.slice(0, 240),
    });
  }

  return artifacts.reverse();
}

export function buildTaskTextBlockState(
  text: string,
  options: {
    name?: string;
    kind?: string;
  } = {},
): TaskTextBlockState | undefined {
  const normalized = text.replace(/\r\n?/g, "\n").replace(/\n+$/g, "");
  if (!normalized.trim()) {
    return undefined;
  }

  const lines = normalized.split("\n");
  return {
    kind: detectTaskTextBlockKind(normalized, options),
    lines,
    metaText: [
      `${formatInteger(lines.length)} ${lines.length === 1 ? "line" : "lines"}`,
      `${formatInteger(normalized.length)} chars`,
    ].join(" · "),
  };
}

export function buildTaskTextPreviewState(
  state: TaskTextBlockState | undefined,
  options: {
    expanded: boolean;
    collapsedLineLimit: number;
  },
): TaskTextPreviewState | undefined {
  if (!state) {
    return undefined;
  }

  const collapsedLineLimit = Math.max(1, Math.floor(options.collapsedLineLimit));
  const expandable = state.lines.length > collapsedLineLimit;
  const expanded = expandable && options.expanded;
  const lines = expanded ? state.lines : state.lines.slice(0, collapsedLineLimit);
  const hiddenLineCount = expanded ? 0 : Math.max(0, state.lines.length - lines.length);

  return {
    lines,
    expandable,
    expanded,
    hiddenLineCount,
    noteText: buildTaskTextPreviewNoteText(state.lines.length, hiddenLineCount),
    toggleText: expanded ? "Show Less" : `Show All ${formatInteger(state.lines.length)} Lines`,
  };
}

function buildTaskTextPreviewNoteText(totalLineCount: number, hiddenLineCount: number): string {
  if (hiddenLineCount <= 0) {
    return `${formatInteger(totalLineCount)} ${totalLineCount === 1 ? "line" : "lines"} visible`;
  }

  return [
    `Showing first ${formatInteger(totalLineCount - hiddenLineCount)} of ${formatInteger(totalLineCount)} lines`,
    `${formatInteger(hiddenLineCount)} more hidden`,
  ].join(" · ");
}

function detectTaskTextBlockKind(
  text: string,
  options: {
    name?: string;
    kind?: string;
  },
): TaskTextBlockKind {
  const lowerName = options.name?.toLowerCase() ?? "";
  const lowerKind = options.kind?.toLowerCase() ?? "";

  if (
    lowerName.endsWith(".diff") ||
    lowerName.endsWith(".patch") ||
    lowerKind.includes("diff") ||
    lowerKind.includes("patch") ||
    looksLikeDiff(text)
  ) {
    return "diff";
  }

  if (
    lowerName.endsWith(".json") ||
    lowerKind.includes("json") ||
    looksLikeJson(text)
  ) {
    return "json";
  }

  if (
    lowerName.endsWith(".log") ||
    lowerKind.includes("log") ||
    looksLikeLog(text)
  ) {
    return "log";
  }

  return "text";
}

function looksLikeDiff(text: string): boolean {
  if (/^(diff --git |@@ |--- |\+\+\+ |index )/m.test(text)) {
    return true;
  }

  const lines = text.split("\n").slice(0, 12);
  let changedLineCount = 0;
  for (const line of lines) {
    if (/^[+-][^+-]/.test(line)) {
      changedLineCount += 1;
    }
  }

  return changedLineCount >= 2;
}

function looksLikeJson(text: string): boolean {
  const trimmed = text.trim();
  return (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  );
}

function looksLikeLog(text: string): boolean {
  const lines = text.split("\n").slice(0, 8);
  let signalCount = 0;

  for (const line of lines) {
    if (
      /^\d{4}-\d{2}-\d{2}[ T]/.test(line) ||
      /\b(INFO|WARN|ERROR|DEBUG|TRACE|FAILED)\b/i.test(line)
    ) {
      signalCount += 1;
    }
  }

  return signalCount >= 2;
}
