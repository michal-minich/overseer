import type { TaskEvent } from "../../../shared/protocol";
import { H } from "../../helpers/h";
import { formatBytes, formatClockTime } from "../../system/ui-format";
import type { TaskDetailElements } from "./task-detail-elements";
import type {
  TaskDetailActionControlState,
  TaskDetailReadAloudButtonState,
} from "./task-detail-interaction-model";
import { shouldHideTaskDetailActionRow } from "./task-detail-interaction-model";
import {
  type ArtifactSummary,
  type TaskTextPreviewState,
} from "./task-detail-text";
import { formatArtifactKindLabel, renderTaskTextBlock } from "./task-detail-text-render";
import {
  buildTaskDetailArtifactListRenderState,
  buildTaskDetailOutputRenderState,
  buildTaskDetailTimelineRenderState,
} from "./task-detail-render-model";

export interface TaskDetailSummaryRenderInput {
  statusText: string;
  statusClassName: string;
  metaText: string;
  promptText: string;
  promptClassName: string;
  promptPreviewNoteHidden: boolean;
  promptPreviewNoteText: string;
  promptToggleHidden: boolean;
  promptToggleText: string;
  summaryText: string;
  summaryClassName: string;
  usageText: string;
}

export interface TaskDetailOutputRenderInput {
  expanded: boolean;
}

export interface TaskDetailTimelineLeadRowRenderInput {
  label: string;
  tone: "neutral" | "success" | "danger" | "tool" | "artifact" | "approval" | "worker";
  summaryText: string;
  detailText?: string;
  timestamp: string;
}

export interface TaskDetailTimelineRenderInput {
  emptyText: string;
  totalEventCount: number;
  loading: boolean;
  failed: boolean;
  controlText: string;
  controlNoteText: string;
  controlHidden: boolean;
  leadRows?: ReadonlyArray<TaskDetailTimelineLeadRowRenderInput>;
}

export interface TaskDetailArtifactsRenderInput {
  expandedArtifactIds: ReadonlySet<string>;
  onToggleArtifactPreview(artifactId: string): void;
  totalArtifactCount: number;
  controlText: string;
  controlNoteText: string;
  controlHidden: boolean;
}

interface TaskDetailHistoryControlRowRenderState {
  hidden: boolean;
  noteText: string;
  toggleText: string;
}

interface TaskDetailPreviewToggleRenderState {
  hidden: boolean;
  text: string;
}

interface TaskDetailTimelineHeadRenderState {
  categoryText: string;
  categoryVariant: string;
  typeText: string;
  timestamp: string;
}

export function renderTaskDetailActionNote(elements: TaskDetailElements, noteText: string): void {
  const hasNote = noteText.trim().length > 0;
  elements.actionNoteElement.hidden = !hasNote;
  elements.actionNoteElement.textContent = hasNote ? noteText : "";
}

export function renderTaskDetailSummary(
  elements: TaskDetailElements,
  input: TaskDetailSummaryRenderInput,
): void {
  elements.statusElement.textContent = input.statusText;
  elements.statusElement.className = input.statusClassName;
  elements.metaElement.textContent = input.metaText;
  elements.promptElement.textContent = input.promptText;
  elements.promptElement.className = input.promptClassName;
  elements.promptPreviewNoteElement.hidden = input.promptPreviewNoteHidden;
  elements.promptPreviewNoteElement.textContent = input.promptPreviewNoteText;
  elements.promptToggleButton.hidden = input.promptToggleHidden;
  elements.promptToggleButton.textContent = input.promptToggleText;
  const hasSummary = input.summaryText.trim().length > 0;

  elements.summaryElement.hidden = !hasSummary;
  elements.summaryElement.textContent = hasSummary ? input.summaryText : "";
  elements.summaryElement.className = input.summaryClassName;
  elements.usageElement.textContent = input.usageText;
  elements.usageElement.hidden = !input.usageText;
}

export function renderTaskDetailOutput(
  elements: TaskDetailElements,
  outputText: string,
  options: TaskDetailOutputRenderInput,
): void {
  const renderState = buildTaskDetailOutputRenderState(outputText, options);

  elements.outputMetaElement.textContent = renderState.metaText;
  elements.outputMetaElement.hidden = renderState.metaHidden;
  elements.outputEmptyElement.hidden = renderState.emptyHidden;
  elements.outputElement.hidden = renderState.bodyHidden;
  elements.outputPreviewNoteElement.hidden = renderState.previewNoteHidden;
  elements.outputPreviewNoteElement.textContent = renderState.previewNoteText;
  applyTaskDetailPreviewToggleRenderState(
    elements.outputToggleButton,
    resolveTaskDetailPreviewToggleRenderState(renderState.previewState),
  );
  renderTaskTextBlock(elements.outputElement, "detail-output__body", renderState.outputState, renderState.previewState?.lines);
}

export function renderTaskDetailControls(
  elements: TaskDetailElements,
  controlState: TaskDetailActionControlState,
): void {
  elements.cancelButton.hidden = controlState.cancelHidden;
  elements.retryButton.hidden = controlState.retryHidden;
  elements.cancelButton.disabled = controlState.controlsDisabled;
  elements.retryButton.disabled = controlState.controlsDisabled;
}

export function renderTaskDetailReadAloudButton(
  elements: TaskDetailElements,
  buttonState: TaskDetailReadAloudButtonState,
): void {
  elements.readAloudButton.hidden = buttonState.hidden;
  elements.readAloudButton.disabled = buttonState.disabled;
  elements.readAloudButton.textContent = buttonState.text;
}

export function renderTaskDetailActionRow(elements: TaskDetailElements): void {
  elements.summaryActionsElement.hidden = shouldHideTaskDetailActionRow({
    readAloudHidden: elements.readAloudButton.hidden,
    openSettingsHidden: elements.openSettingsButton.hidden,
    cancelHidden: elements.cancelButton.hidden,
    retryHidden: elements.retryButton.hidden,
  });
}

export function renderTaskDetailTimeline(
  elements: TaskDetailElements,
  timelineEvents: readonly TaskEvent[],
  options: TaskDetailTimelineRenderInput,
): void {
  const leadRows = options.leadRows ?? [];
  const renderState = buildTaskDetailTimelineRenderState(timelineEvents, options);
  const hasRows = leadRows.length > 0 || renderState.rows.length > 0;

  elements.timelineMetaElement.textContent = renderState.metaText;
  elements.timelineMetaElement.hidden = renderState.metaHidden;
  elements.timelineElement.hidden = !hasRows;
  applyTaskDetailHistoryControlRowRenderState({
    rowElement: elements.timelineControlRowElement,
    noteElement: elements.timelineControlNoteElement,
    toggleButton: elements.timelineToggleButton,
    state: {
      hidden: renderState.controlHidden,
      noteText: renderState.controlNoteText,
      toggleText: renderState.controlText,
    },
  });

  if (!hasRows) {
    H.clear(elements.timelineElement);
    elements.timelineEmptyElement.hidden = false;
    elements.timelineEmptyElement.textContent = renderState.emptyText;
    return;
  }

  elements.timelineEmptyElement.hidden = true;
  elements.timelineEmptyElement.textContent = renderState.emptyText;
  const leadRowElements = leadRows.map((lead) => {
    return H.create("li")
      .class("timeline__item", "timeline__item--lead")
      .append(
        buildTaskDetailTimelineHeadElement({
          categoryText: lead.label,
          categoryVariant: lead.tone,
          typeText: "entry",
          timestamp: lead.timestamp,
        }),
        H.create("p").class("timeline__summary").text(lead.summaryText).el(),
        lead.detailText
          ? H.create("p").class("timeline__detail").text(lead.detailText).el()
          : undefined,
      )
      .el();
  });

  const eventRows = renderState.rows.map((rowState, index) => {
    const event = timelineEvents[index];
    if (!event) {
      throw new Error("Missing timeline event for row render state.");
    }

    return H.create("li")
      .class("timeline__item")
      .append(
        buildTaskDetailTimelineHeadElement({
          categoryText: rowState.categoryText,
          categoryVariant: rowState.categoryVariant,
          typeText: rowState.typeText,
          timestamp: event.timestamp,
        }),
        H.create("p").class("timeline__summary").text(rowState.summaryText).el(),
        rowState.detailText
          ? H.create("p").class("timeline__detail").text(rowState.detailText).el()
          : undefined,
      )
      .el();
  });
  H.clear(elements.timelineElement, [...leadRowElements, ...eventRows]);
}

export function renderTaskDetailArtifacts(
  elements: TaskDetailElements,
  artifacts: readonly ArtifactSummary[],
  options: TaskDetailArtifactsRenderInput,
): void {
  const renderState = buildTaskDetailArtifactListRenderState(artifacts, {
    expandedArtifactIds: options.expandedArtifactIds,
    totalArtifactCount: options.totalArtifactCount,
    controlText: options.controlText,
    controlNoteText: options.controlNoteText,
    controlHidden: options.controlHidden,
    formatArtifactKindLabel,
    formatArtifactMetaText: (artifact) => {
      const metaParts = [artifact.kind, formatClockTime(artifact.timestamp)];
      if (typeof artifact.bytes === "number") {
        metaParts.push(formatBytes(artifact.bytes));
      }
      return metaParts.join(" · ");
    },
  });

  elements.artifactMetaElement.textContent = renderState.metaText;
  elements.artifactMetaElement.hidden = renderState.metaHidden;
  elements.artifactListElement.hidden = renderState.listHidden;
  applyTaskDetailHistoryControlRowRenderState({
    rowElement: elements.artifactControlRowElement,
    noteElement: elements.artifactControlNoteElement,
    toggleButton: elements.artifactToggleButton,
    state: {
      hidden: renderState.controlHidden,
      noteText: renderState.controlNoteText,
      toggleText: renderState.controlText,
    },
  });

  if (renderState.items.length === 0) {
    H.clear(elements.artifactListElement);
    elements.artifactEmptyElement.hidden = false;
    return;
  }

  elements.artifactEmptyElement.hidden = renderState.emptyHidden;
  const rows = renderState.items.map((artifact) => {
    const preview = H.div().class("artifact__preview", "task-text-block").el();
    preview.hidden = !artifact.preview.previewState;
    renderTaskTextBlock(
      preview,
      "artifact__preview",
      artifact.preview.previewState,
      artifact.preview.previewDisplayState?.lines,
    );

    const previewNote = H.create("p")
      .class("artifact__preview-note")
      .text(artifact.preview.metaText)
      .el();

    const previewToggle = H.button()
      .class("artifact__preview-toggle")
      .attr("type", "button")
      .on("click", () => {
        options.onToggleArtifactPreview(artifact.id);
      })
      .el();
    applyTaskDetailArtifactPreviewControls({
      noteElement: previewNote,
      toggleButton: previewToggle,
      previewDisplayState: artifact.preview.previewDisplayState,
    });

    return H.create("li")
      .class("artifact")
      .append(
        H.div()
          .class("artifact__head")
          .append(
            H.strong().class("artifact__name").text(artifact.name).el(),
            H.span().class("artifact__kind").text(artifact.kindLabel).el(),
          )
          .el(),
        H.create("p").class("artifact__meta").text(artifact.metaText).el(),
        preview,
        previewNote,
        previewToggle,
      )
      .el();
  });
  H.clear(elements.artifactListElement, rows);
}

function applyTaskDetailHistoryControlRowRenderState(options: {
  rowElement: HTMLElement;
  noteElement: HTMLElement;
  toggleButton: HTMLButtonElement;
  state: TaskDetailHistoryControlRowRenderState;
}): void {
  options.rowElement.hidden = options.state.hidden;
  options.noteElement.textContent = options.state.noteText;
  options.toggleButton.hidden = options.state.hidden;
  options.toggleButton.textContent = options.state.toggleText;
}

function resolveTaskDetailPreviewToggleRenderState(
  previewState: TaskTextPreviewState | undefined,
): TaskDetailPreviewToggleRenderState {
  return {
    hidden: !previewState?.expandable,
    text: previewState?.toggleText ?? "Show All",
  };
}

function applyTaskDetailPreviewToggleRenderState(
  button: HTMLButtonElement,
  state: TaskDetailPreviewToggleRenderState,
): void {
  button.hidden = state.hidden;
  button.textContent = state.text;
}

function applyTaskDetailArtifactPreviewControls(options: {
  noteElement: HTMLElement;
  toggleButton: HTMLButtonElement;
  previewDisplayState: TaskTextPreviewState | undefined;
}): void {
  options.noteElement.hidden = !options.previewDisplayState;
  applyTaskDetailPreviewToggleRenderState(
    options.toggleButton,
    resolveTaskDetailPreviewToggleRenderState(options.previewDisplayState),
  );
}

function buildTaskDetailTimelineHeadElement(
  state: TaskDetailTimelineHeadRenderState,
): HTMLDivElement {
  return H.div()
    .class("timeline__head")
    .append(
      H.span()
        .class("timeline__category", `timeline__category--${state.categoryVariant}`)
        .text(state.categoryText)
        .el(),
      H.span().class("timeline__type").text(state.typeText).el(),
      H.span().class("timeline__time").text(formatClockTime(state.timestamp)).el(),
    )
    .el();
}
