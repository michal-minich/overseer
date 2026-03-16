import type { OverseerState } from "../../system/OverseerStore";
import { formatDateTime, formatTaskDuration } from "../../system/ui-format";
import { readTaskDurationMilliseconds } from "./task-detail-summary";

export interface TaskDetailTimelineLeadRow {
  label: string;
  tone: "neutral" | "success" | "danger" | "tool" | "artifact" | "approval" | "worker";
  summaryText: string;
  detailText?: string;
  timestamp: string;
}

export function buildTaskTimelineLeadRows(task: OverseerState["tasks"][number]): TaskDetailTimelineLeadRow[] {
  const rows: TaskDetailTimelineLeadRow[] = [];
  const durationMs = readTaskDurationMilliseconds(task);
  const durationText = typeof durationMs === "number" ? `duration ${formatTaskDuration(durationMs)}` : undefined;

  if (task.prompt.trim().length > 0) {
    rows.push({
      label: "Prompt",
      tone: "tool",
      summaryText: task.prompt,
      detailText: [task.id, task.status, formatDateTime(task.updatedAt), durationText]
        .filter((part): part is string => typeof part === "string" && part.length > 0)
        .join(" · "),
      timestamp: task.createdAt,
    });
  }

  if (typeof task.output === "string" && task.output.trim().length > 0) {
    rows.push({
      label: "Output",
      tone: task.status === "completed" ? "success" : task.status === "failed" ? "danger" : "neutral",
      summaryText: task.output,
      detailText: [task.id, task.status, formatDateTime(task.updatedAt), durationText]
        .filter((part): part is string => typeof part === "string" && part.length > 0)
        .join(" · "),
      timestamp: task.updatedAt,
    });
  }

  return rows;
}
