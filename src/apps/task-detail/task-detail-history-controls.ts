export interface TaskDetailCollectionControlState {
  hidden: boolean;
  text: string;
  noteText: string;
}

export interface TaskDetailCollectionPagingPolicy {
  collapsedVisibleCount: number;
  stepCount: number;
  itemLabelPlural: string;
  itemLabelSingular: string;
  olderItemLabelPlural: string;
  olderItemLabelSingular: string;
}

export const TIMELINE_HISTORY_PAGING_POLICY: TaskDetailCollectionPagingPolicy = {
  collapsedVisibleCount: 20,
  stepCount: 20,
  itemLabelPlural: "events",
  itemLabelSingular: "event",
  olderItemLabelPlural: "older events",
  olderItemLabelSingular: "older event",
};

export const ARTIFACT_HISTORY_PAGING_POLICY: TaskDetailCollectionPagingPolicy = {
  collapsedVisibleCount: 10,
  stepCount: 10,
  itemLabelPlural: "artifacts",
  itemLabelSingular: "artifact",
  olderItemLabelPlural: "older artifacts",
  olderItemLabelSingular: "older artifact",
};

export function resolveHistoryVisibleCount(
  visibleCount: number | undefined,
  policy: TaskDetailCollectionPagingPolicy,
): number {
  if (typeof visibleCount !== "number" || !Number.isFinite(visibleCount)) {
    return policy.collapsedVisibleCount;
  }

  return Math.max(1, Math.floor(visibleCount));
}

export function getNextHistoryVisibleCount(
  currentVisibleCount: number | undefined,
  policy: TaskDetailCollectionPagingPolicy,
): number {
  return resolveHistoryVisibleCount(currentVisibleCount, policy) + policy.stepCount;
}

export function toggleHistoryVisibleCount(options: {
  currentVisibleCount: number | undefined;
  totalCount: number;
  policy: TaskDetailCollectionPagingPolicy;
}): number | undefined {
  const resolvedVisibleCount = resolveHistoryVisibleCount(options.currentVisibleCount, options.policy);
  if (resolvedVisibleCount >= options.totalCount) {
    return undefined;
  }

  const nextVisibleCount = getNextHistoryVisibleCount(options.currentVisibleCount, options.policy);
  if (nextVisibleCount >= options.totalCount) {
    return options.totalCount > options.policy.collapsedVisibleCount ? options.totalCount : undefined;
  }

  return nextVisibleCount;
}

export function buildHistoryCollectionControlState(options: {
  visibleCount: number;
  totalCount: number;
  policy: TaskDetailCollectionPagingPolicy;
}): TaskDetailCollectionControlState {
  if (options.totalCount <= options.visibleCount) {
    if (options.totalCount <= options.policy.collapsedVisibleCount) {
      return {
        hidden: true,
        text: "",
        noteText: "",
      };
    }

    return {
      hidden: false,
      text: `Back to latest ${options.policy.collapsedVisibleCount} ${options.policy.itemLabelPlural}`,
      noteText: `All ${options.totalCount} ${resolveCountLabel(options.totalCount, options.policy)} visible`,
    };
  }

  const remainingCount = Math.max(0, options.totalCount - options.visibleCount);
  const nextStepCount = Math.min(options.policy.stepCount, remainingCount);
  return {
    hidden: false,
    text: `Show ${nextStepCount} more ${resolveOlderCountLabel(nextStepCount, options.policy)} (${remainingCount} left)`,
    noteText: `Showing latest ${options.visibleCount} of ${options.totalCount} ${options.policy.itemLabelPlural}`,
  };
}

function resolveCountLabel(count: number, policy: TaskDetailCollectionPagingPolicy): string {
  return count === 1 ? policy.itemLabelSingular : policy.itemLabelPlural;
}

function resolveOlderCountLabel(count: number, policy: TaskDetailCollectionPagingPolicy): string {
  return count === 1 ? policy.olderItemLabelSingular : policy.olderItemLabelPlural;
}
