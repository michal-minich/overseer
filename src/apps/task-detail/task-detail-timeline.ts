import type { TaskEvent } from "../../../shared/protocol";
import {
  describeTaskTimelineEmptyText,
  describeTaskTimelineLoadFailureText,
  describeTaskTimelineLoadingText,
  describeTaskTimelineMetaEmptyText,
} from "../../system/detail-card-empty-state-copy";
import {
  formatBytes,
  formatInteger,
  formatTaskDuration,
  readDurationMillisecondsFromIsoRange,
  readNumber,
  readString,
} from "../../system/ui-format";

export type TaskEventCategoryVariant =
  | "neutral"
  | "success"
  | "danger"
  | "tool"
  | "artifact"
  | "approval"
  | "worker";

export interface TaskEventRowState {
  categoryText: string;
  categoryVariant: TaskEventCategoryVariant;
  typeText: string;
  summaryText: string;
  detailText?: string;
}

export interface TaskEventRowDurationContext {
  previousTimestamp?: string;
}

export function buildTimelineEmptyText(options: {
  eventCount: number;
  loading: boolean;
  failed: boolean;
}): string {
  if (options.eventCount > 0) {
    return describeTaskTimelineEmptyText();
  }

  if (options.loading) {
    return describeTaskTimelineLoadingText();
  }

  if (options.failed) {
    return describeTaskTimelineLoadFailureText();
  }

  return describeTaskTimelineEmptyText();
}

export function buildTimelineMetaText(options: {
  visibleCount: number;
  totalCount: number;
  loading: boolean;
  failed: boolean;
}): string {
  if (options.totalCount <= 0) {
    if (options.loading) {
      return "Loading full history...";
    }

    if (options.failed) {
      return "Live events only.";
    }

    return describeTaskTimelineMetaEmptyText();
  }

  const countText = options.visibleCount < options.totalCount
    ? `Showing latest ${formatInteger(options.visibleCount)} of ${formatInteger(options.totalCount)} events`
    : `${formatInteger(options.totalCount)} events`;

  if (options.loading) {
    return `${countText} · syncing history`;
  }

  if (options.failed) {
    return `${countText} · live events only`;
  }

  return countText;
}

export function buildTaskEventRowState(
  event: TaskEvent,
  durationContext: TaskEventRowDurationContext = {},
): TaskEventRowState {
  const detailText = buildTaskEventDetailText(event, durationContext);

  switch (event.type) {
    case "task.completed":
      return createTaskEventRowState("Task", "success", event, detailText);
    case "task.failed":
      return createTaskEventRowState("Task", "danger", event, detailText);
    case "tool.started":
      return createTaskEventRowState("Tool", "tool", event, detailText);
    case "artifact.created":
      return createTaskEventRowState("Artifact", "artifact", event, detailText);
    case "approval.requested":
    case "approval.resolved":
      return createTaskEventRowState("Approval", "approval", event, detailText);
    case "worker.status_changed":
      return createTaskEventRowState("Worker", "worker", event, detailText);
    case "tool.completed":
      return createTaskEventRowState("Tool", "success", event, detailText);
    default:
      return createTaskEventRowState("Note", "neutral", event, detailText);
  }
}

export function mergeTaskEvents(primary: readonly TaskEvent[], secondary: readonly TaskEvent[]): TaskEvent[] {
  const merged = new Map<string, TaskEvent>();
  for (const event of secondary) {
    merged.set(event.id, event);
  }
  for (const event of primary) {
    merged.set(event.id, event);
  }
  return [...merged.values()].sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function createTaskEventRowState(
  categoryText: string,
  categoryVariant: TaskEventCategoryVariant,
  event: TaskEvent,
  detailText: string | undefined,
): TaskEventRowState {
  const rowState: TaskEventRowState = {
    categoryText,
    categoryVariant,
    typeText: formatTaskEventTypeText(event.type),
    summaryText: event.summary,
  };

  if (detailText) {
    rowState.detailText = detailText;
  }

  return rowState;
}

function formatTaskEventTypeText(type: TaskEvent["type"]): string {
  switch (type) {
    case "task.assigned":
      return "assigned";
    case "task.completed":
      return "completed";
    case "task.failed":
      return "failed";
    case "tool.started":
      return "started";
    case "tool.completed":
      return "completed";
    case "artifact.created":
      return "created";
    case "approval.requested":
      return "requested";
    case "approval.resolved":
      return "resolved";
    case "worker.status_changed":
      return "status";
    default:
      return type;
  }
}

function buildTaskEventDetailText(
  event: TaskEvent,
  durationContext: TaskEventRowDurationContext,
): string | undefined {
  const payload = event.payload;
  const parts: string[] = [];
  const stepDuration = formatStepDuration(durationContext.previousTimestamp, event.timestamp);
  if (stepDuration) {
    parts.push(`step ${stepDuration}`);
  }

  switch (event.type) {
    case "artifact.created": {
      const name = readString(payload?.["name"]) ?? readString(payload?.["path"]);
      const bytes = readNumber(payload?.["bytes"]);
      if (name) {
        parts.push(name);
      }
      if (typeof bytes === "number") {
        parts.push(formatBytes(bytes));
      }
      return parts.length > 0 ? parts.join(" · ") : undefined;
    }
    case "worker.status_changed": {
      const workerId = readString(payload?.["workerId"]);
      const status = readString(payload?.["status"]);
      if (workerId && status) {
        return `${workerId} -> ${status}`;
      }
      return workerId ?? status;
    }
    case "approval.requested":
    case "approval.resolved": {
      const approvalId = readString(payload?.["approvalId"]);
      const decision = readString(payload?.["decision"]);
      if (approvalId) {
        parts.push(approvalId);
      }
      if (decision) {
        parts.push(decision);
      }
      return parts.length > 0 ? parts.join(" · ") : undefined;
    }
    case "task.assigned": {
      const workerId = readString(payload?.["workerId"]);
      const reason = readString(payload?.["reason"]);
      if (workerId) {
        parts.push(workerId);
      }
      if (reason) {
        parts.push(reason);
      }
      return parts.length > 0 ? parts.join(" · ") : undefined;
    }
    case "task.completed": {
      const usageDetail = formatEventUsageDetail(payload);
      if (usageDetail) {
        parts.push(usageDetail);
      }
      return parts.length > 0 ? parts.join(" · ") : undefined;
    }
    default:
      return parts.length > 0 ? parts.join(" · ") : undefined;
  }
}

function formatEventUsageDetail(payload: TaskEvent["payload"]): string | undefined {
  const totalTokens = readNumber(payload?.["usageTotalTokens"]);
  if (typeof totalTokens !== "number" || totalTokens <= 0) {
    return undefined;
  }

  const maxContextTokens = readNumber(payload?.["usageMaxContextTokens"]);
  if (typeof maxContextTokens === "number" && maxContextTokens > 0) {
    const percent = Math.max(0, (totalTokens / maxContextTokens) * 100);
    return `Context ${formatInteger(totalTokens)}/${formatInteger(maxContextTokens)} (${percent.toFixed(1)}%)`;
  }

  return `Tokens ${formatInteger(totalTokens)}`;
}

function formatStepDuration(previousTimestamp: string | undefined, nextTimestamp: string): string | undefined {
  const durationMs = readDurationMillisecondsFromIsoRange(previousTimestamp, nextTimestamp);
  if (typeof durationMs !== "number") {
    return undefined;
  }

  return formatTaskDuration(durationMs);
}
