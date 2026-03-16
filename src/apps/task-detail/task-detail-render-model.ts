import type { TaskEvent } from "../../../shared/protocol";
import { describeTaskOutputEmptyText, describeTaskTimelineEmptyText } from "../../system/detail-card-empty-state-copy";
import {
  buildArtifactListMetaText,
  buildTaskTextBlockState,
  buildTaskTextPreviewState,
  type ArtifactSummary,
  type TaskTextBlockState,
  type TaskTextPreviewState,
} from "./task-detail-text";
import { buildTaskEventRowState, buildTimelineMetaText, type TaskEventRowState } from "./task-detail-timeline";

export interface TaskDetailOutputRenderState {
  outputState: TaskTextBlockState | undefined;
  previewState: TaskTextPreviewState | undefined;
  metaText: string;
  metaHidden: boolean;
  emptyHidden: boolean;
  bodyHidden: boolean;
  previewNoteHidden: boolean;
  previewNoteText: string;
  toggleHidden: boolean;
  toggleText: string;
}

export interface TaskDetailTimelineRenderState {
  metaText: string;
  metaHidden: boolean;
  listHidden: boolean;
  emptyHidden: boolean;
  emptyText: string;
  rows: TaskEventRowState[];
  controlHidden: boolean;
  controlText: string;
  controlNoteText: string;
}

export interface TaskDetailArtifactPreviewRenderState {
  previewState: TaskTextBlockState | undefined;
  previewDisplayState: TaskTextPreviewState | undefined;
  metaText: string;
}

export interface TaskDetailArtifactRenderItemState {
  id: string;
  name: string;
  kindLabel: string;
  metaText: string;
  preview: TaskDetailArtifactPreviewRenderState;
}

export interface TaskDetailArtifactListRenderState {
  metaText: string;
  metaHidden: boolean;
  listHidden: boolean;
  emptyHidden: boolean;
  items: TaskDetailArtifactRenderItemState[];
  controlHidden: boolean;
  controlText: string;
  controlNoteText: string;
}

export function buildTaskDetailOutputRenderState(
  outputText: string,
  options: {
    expanded: boolean;
  },
): TaskDetailOutputRenderState {
  const outputState = buildTaskTextBlockState(outputText);
  const previewState = buildTaskTextPreviewState(outputState, {
    expanded: options.expanded,
    collapsedLineLimit: 120,
  });

  return {
    outputState,
    previewState,
    metaText: outputState ? "Worker output" : describeTaskOutputEmptyText(),
    metaHidden: true,
    emptyHidden: !!outputState,
    bodyHidden: !outputState,
    previewNoteHidden: true,
    previewNoteText: "",
    toggleHidden: !previewState?.expandable,
    toggleText: previewState?.toggleText ?? "Show All",
  };
}

export function buildTaskDetailTimelineRenderState(
  timelineEvents: readonly TaskEvent[],
  options: {
    emptyText: string;
    totalEventCount: number;
    loading: boolean;
    failed: boolean;
    controlText: string;
    controlNoteText: string;
    controlHidden: boolean;
  },
): TaskDetailTimelineRenderState {
  return {
    metaText: buildTimelineMetaText({
      visibleCount: timelineEvents.length,
      totalCount: options.totalEventCount,
      loading: options.loading,
      failed: options.failed,
    }),
    metaHidden: timelineEvents.length === 0 && options.totalEventCount === 0 && !options.loading,
    listHidden: timelineEvents.length === 0,
    emptyHidden: timelineEvents.length > 0,
    emptyText: timelineEvents.length > 0 ? describeTaskTimelineEmptyText() : options.emptyText,
    rows: timelineEvents.map((event, index) => {
      const previousTimestamp = timelineEvents[index - 1]?.timestamp;
      return buildTaskEventRowState(event, previousTimestamp ? { previousTimestamp } : {});
    }),
    controlHidden: options.controlHidden,
    controlText: options.controlText,
    controlNoteText: options.controlNoteText,
  };
}

export function buildTaskDetailArtifactListRenderState(
  artifacts: readonly ArtifactSummary[],
  options: {
    expandedArtifactIds: ReadonlySet<string>;
    totalArtifactCount: number;
    controlText: string;
    controlNoteText: string;
    controlHidden: boolean;
    formatArtifactKindLabel(artifact: ArtifactSummary, previewState: TaskTextBlockState | undefined): string;
    formatArtifactMetaText(artifact: ArtifactSummary): string;
  },
): TaskDetailArtifactListRenderState {
  return {
    metaText: buildArtifactListMetaText(options.totalArtifactCount),
    metaHidden: artifacts.length === 0 && options.totalArtifactCount === 0,
    listHidden: artifacts.length === 0,
    emptyHidden: artifacts.length > 0,
    items: artifacts.map((artifact) => buildTaskDetailArtifactRenderItemState(artifact, options)),
    controlHidden: options.controlHidden,
    controlText: options.controlText,
    controlNoteText: options.controlNoteText,
  };
}

function buildTaskDetailArtifactRenderItemState(
  artifact: ArtifactSummary,
  options: {
    expandedArtifactIds: ReadonlySet<string>;
    formatArtifactKindLabel(artifact: ArtifactSummary, previewState: TaskTextBlockState | undefined): string;
    formatArtifactMetaText(artifact: ArtifactSummary): string;
  },
): TaskDetailArtifactRenderItemState {
  const previewState = buildTaskTextBlockState(artifact.preview ?? "", {
    name: artifact.name,
    kind: artifact.kind,
  });
  const previewDisplayState = buildTaskTextPreviewState(previewState, {
    expanded: options.expandedArtifactIds.has(artifact.id),
    collapsedLineLimit: 24,
  });

  return {
    id: artifact.id,
    name: artifact.name,
    kindLabel: options.formatArtifactKindLabel(artifact, previewState),
    metaText: options.formatArtifactMetaText(artifact),
    preview: {
      previewState,
      previewDisplayState,
      metaText: previewDisplayState?.noteText ?? "",
    },
  };
}
