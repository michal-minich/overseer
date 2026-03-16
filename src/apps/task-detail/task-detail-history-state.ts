import type { Task, TaskEvent } from "../../../shared/protocol";
import {
  ARTIFACT_HISTORY_PAGING_POLICY,
  TIMELINE_HISTORY_PAGING_POLICY,
  buildHistoryCollectionControlState,
  resolveHistoryVisibleCount,
  type TaskDetailCollectionControlState,
  type TaskDetailCollectionPagingPolicy,
} from "./task-detail-history-controls";
import { collectArtifacts, type ArtifactSummary } from "./task-detail-text";
import { buildTimelineEmptyText } from "./task-detail-timeline";

export interface TaskDetailTimelineState {
  events: TaskEvent[];
  emptyText: string;
  totalEventCount: number;
  loading: boolean;
  failed: boolean;
  control: TaskDetailCollectionControlState;
}

export interface TaskDetailArtifactState {
  items: ArtifactSummary[];
  totalArtifactCount: number;
  control: TaskDetailCollectionControlState;
}

export interface TaskDetailHistoryState {
  timeline: TaskDetailTimelineState;
  artifacts: TaskDetailArtifactState;
}

interface TaskDetailHistoryVisibleWindow<TItem> {
  items: TItem[];
  totalCount: number;
  control: TaskDetailCollectionControlState;
}

export function buildTaskDetailHistoryState(options: {
  task: Task;
  taskEvents: readonly TaskEvent[];
  loading: boolean;
  failed: boolean;
  visibleTimelineCount?: number;
  visibleArtifactCount?: number;
}): TaskDetailHistoryState {
  const timelineState = buildTaskDetailTimelineState(options);
  const artifactState = buildTaskDetailArtifactState(options);

  return {
    timeline: timelineState,
    artifacts: artifactState,
  };
}

function buildTaskDetailTimelineState(options: {
  taskEvents: readonly TaskEvent[];
  loading: boolean;
  failed: boolean;
  visibleTimelineCount?: number;
}): TaskDetailTimelineState {
  const timelineWindow = buildHistoryVisibleWindow(
    options.taskEvents,
    options.visibleTimelineCount,
    TIMELINE_HISTORY_PAGING_POLICY,
  );

  return {
    events: timelineWindow.items,
    emptyText: buildTimelineEmptyText({
      eventCount: timelineWindow.totalCount,
      loading: options.loading,
      failed: options.failed,
    }),
    totalEventCount: timelineWindow.totalCount,
    loading: options.loading,
    failed: options.failed,
    control: timelineWindow.control,
  };
}

function buildTaskDetailArtifactState(options: {
  task: Task;
  taskEvents: readonly TaskEvent[];
  visibleArtifactCount?: number;
}): TaskDetailArtifactState {
  const artifacts = collectArtifacts(options.taskEvents, options.task);
  const artifactWindow = buildHistoryVisibleWindow(
    artifacts,
    options.visibleArtifactCount,
    ARTIFACT_HISTORY_PAGING_POLICY,
  );

  return {
    items: artifactWindow.items,
    totalArtifactCount: artifactWindow.totalCount,
    control: artifactWindow.control,
  };
}

function buildHistoryVisibleWindow<TItem>(
  items: readonly TItem[],
  visibleCount: number | undefined,
  policy: TaskDetailCollectionPagingPolicy,
): TaskDetailHistoryVisibleWindow<TItem> {
  const allItems = [...items];
  const resolvedVisibleCount = resolveHistoryVisibleCount(visibleCount, policy);
  const visibleItems = allItems.length > resolvedVisibleCount ? allItems.slice(-resolvedVisibleCount) : allItems;

  return {
    items: visibleItems,
    totalCount: allItems.length,
    control: buildHistoryCollectionControlState({
      visibleCount: visibleItems.length,
      totalCount: allItems.length,
      policy,
    }),
  };
}
