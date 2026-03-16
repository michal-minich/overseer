import { H } from "../../helpers/h";
import {
  describeTaskArtifactEmptyText,
  describeTaskArtifactMetaEmptyText,
  describeTaskOutputEmptyText,
  describeTaskTimelineEmptyText,
  describeTaskTimelineMetaEmptyText,
} from "../../system/detail-card-empty-state-copy";

const TASK_DETAIL_TITLE = "Tasks";
const TASK_PICKER_TITLE = "Browse tasks";
const TASK_SUMMARY_TITLE = "Current Task";
const TASK_OUTPUT_TITLE = "Output";
const TASK_ARTIFACTS_TITLE = "Artifacts";
const TASK_TIMELINE_TITLE = "Timeline";

export interface TaskDetailElementHandlers {
  onSelectTask(taskId: string): void;
  onShiftSelection(delta: number): void;
  onCancel(): void;
  onRetry(): void;
  onToggleReadAloud(): void;
  onTogglePromptPreview(): void;
  onRetryConnection(): void;
  onOpenSettings(): void;
  onToggleOutputPreview(): void;
  onToggleTimelineHistory(): void;
  onToggleArtifactHistory(): void;
  onOpenQueuedTask(): void;
}

export interface TaskDetailElements {
  root: HTMLElement;
  hintElement: HTMLParagraphElement;
  startTaskButton: HTMLButtonElement;
  startTaskDialogElement: HTMLDivElement;
  startTaskFormElement: HTMLFormElement;
  startTaskPromptInput: HTMLTextAreaElement;
  startTaskSessionNoteElement: HTMLParagraphElement;
  startTaskSelectorsElement: HTMLDivElement;
  startTaskProjectSelectorElement: HTMLDivElement;
  startTaskModelSelectorElement: HTMLDivElement;
  startTaskReasoningSelectorElement: HTMLDivElement;
  startTaskProjectSelect: HTMLSelectElement;
  startTaskModelSelect: HTMLSelectElement;
  startTaskReasoningSelect: HTMLSelectElement;
  startTaskHelperElement: HTMLParagraphElement;
  startTaskErrorElement: HTMLParagraphElement;
  startTaskVoiceStatusElement: HTMLParagraphElement;
  startTaskVoiceButton: HTMLButtonElement;
  startTaskCancelButton: HTMLButtonElement;
  startTaskSubmitButton: HTMLButtonElement;
  startTaskOpenQueuedButton: HTMLButtonElement;
  retryConnectionButton: HTMLButtonElement;
  pickerMetaElement: HTMLParagraphElement;
  pickerStatusElement: HTMLSpanElement;
  pickerSelectElement: HTMLSelectElement;
  newerTaskButton: HTMLButtonElement;
  olderTaskButton: HTMLButtonElement;
  metaElement: HTMLParagraphElement;
  statusElement: HTMLSpanElement;
  promptElement: HTMLParagraphElement;
  promptPreviewNoteElement: HTMLParagraphElement;
  promptToggleButton: HTMLButtonElement;
  summaryElement: HTMLParagraphElement;
  usageElement: HTMLParagraphElement;
  actionNoteElement: HTMLParagraphElement;
  summaryActionsElement: HTMLDivElement;
  readAloudButton: HTMLButtonElement;
  openSettingsButton: HTMLButtonElement;
  cancelButton: HTMLButtonElement;
  retryButton: HTMLButtonElement;
  outputMetaElement: HTMLParagraphElement;
  outputEmptyElement: HTMLParagraphElement;
  outputElement: HTMLDivElement;
  outputPreviewNoteElement: HTMLParagraphElement;
  outputToggleButton: HTMLButtonElement;
  timelineElement: HTMLOListElement;
  timelineMetaElement: HTMLParagraphElement;
  timelineEmptyElement: HTMLParagraphElement;
  timelineToggleButton: HTMLButtonElement;
  timelineControlNoteElement: HTMLParagraphElement;
  timelineControlRowElement: HTMLDivElement;
  artifactMetaElement: HTMLParagraphElement;
  artifactListElement: HTMLUListElement;
  artifactEmptyElement: HTMLParagraphElement;
  artifactToggleButton: HTMLButtonElement;
  artifactControlNoteElement: HTMLParagraphElement;
  artifactControlRowElement: HTMLDivElement;
}

export function createTaskDetailElements(handlers: TaskDetailElementHandlers): TaskDetailElements {
  const heading = H.create("h2").class("section-title").text(TASK_DETAIL_TITLE).el();
  const startTaskButton = H.button()
    .class("detail-summary__action", "detail-summary__action--retry", "task-detail-header__start")
    .attr("type", "button")
    .text("New Task")
    .el();
  const headingRow = H.div()
    .class("task-detail-header")
    .append(heading, startTaskButton)
    .el();
  const hintElement = createTaskDetailParagraph("Waiting for first task...", "section-hint");
  const startTaskPromptInput = H.create("textarea")
    .class("task-start-dialog__prompt")
    .attr("rows", "4")
    .attr("aria-label", "Task prompt")
    .attr("placeholder", "Task request")
    .el();
  const startTaskSessionNoteElement = createTaskDetailParagraph("", "task-start-dialog__session-note");
  startTaskSessionNoteElement.hidden = true;
  const startTaskProjectSelect = H.create("select")
    .class("task-start-panel__select")
    .attr("aria-label", "Project")
    .el();
  const startTaskModelSelect = H.create("select")
    .class("task-start-panel__select")
    .attr("aria-label", "Model")
    .el();
  const startTaskReasoningSelect = H.create("select")
    .class("task-start-panel__select")
    .attr("aria-label", "Reasoning Effort")
    .el();
  const startTaskProjectSelectorElement = H.div()
    .class("task-start-panel__selector")
    .append(
      H.span().class("task-start-panel__selector-icon").attr("aria-hidden", "true").text("P").el(),
      startTaskProjectSelect,
    )
    .el();
  const startTaskModelSelectorElement = H.div()
    .class("task-start-panel__selector")
    .append(
      H.span().class("task-start-panel__selector-icon").attr("aria-hidden", "true").text("M").el(),
      startTaskModelSelect,
    )
    .el();
  const startTaskReasoningSelectorElement = H.div()
    .class("task-start-panel__selector")
    .append(
      H.span().class("task-start-panel__selector-icon").attr("aria-hidden", "true").text("R").el(),
      startTaskReasoningSelect,
    )
    .el();
  const startTaskSelectorsElement = H.div()
    .class("task-start-panel__selectors")
    .append(startTaskProjectSelectorElement, startTaskModelSelectorElement, startTaskReasoningSelectorElement)
    .el();
  const startTaskHelperElement = createTaskDetailParagraph("", "task-start-dialog__helper");
  const startTaskErrorElement = createTaskDetailParagraph("", "task-start-dialog__error");
  startTaskErrorElement.hidden = true;
  const startTaskVoiceStatusElement = createTaskDetailParagraph("", "task-start-dialog__voice-status");
  startTaskVoiceStatusElement.hidden = true;
  const startTaskVoiceButton = H.button()
    .class("detail-summary__action", "detail-summary__action--read")
    .attr("type", "button")
    .text("Voice")
    .el();
  const startTaskCancelButton = H.button()
    .class("detail-summary__action")
    .attr("type", "button")
    .text("Back")
    .el();
  const startTaskSubmitButton = H.button()
    .class("detail-summary__action", "detail-summary__action--retry")
    .attr("type", "submit")
    .text("Queue Task")
    .el();
  const startTaskOpenQueuedButton = H.button()
    .class("detail-summary__action", "detail-summary__action--continue")
    .attr("type", "button")
    .text("Open Queued Task")
    .on("click", () => {
      handlers.onOpenQueuedTask();
    })
    .el();
  startTaskOpenQueuedButton.hidden = true;
  const startTaskFormElement = H.create("form")
    .class("task-start-dialog__card")
    .append(
      startTaskPromptInput,
      startTaskSessionNoteElement,
      startTaskSelectorsElement,
      H.div()
        .class("task-start-panel__actions")
        .append(startTaskCancelButton, startTaskVoiceButton, startTaskOpenQueuedButton, startTaskSubmitButton)
        .el(),
      startTaskErrorElement,
      startTaskVoiceStatusElement,
      startTaskHelperElement,
    )
    .el();
  startTaskPromptInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") {
      return;
    }

    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) {
      return;
    }

    event.preventDefault();
    startTaskFormElement.requestSubmit();
  });
  const startTaskDialogElement = H.div()
    .class("task-start-panel")
    .append(startTaskFormElement)
    .el();
  const retryConnectionButton = H.button()
    .class("detail-summary__action", "detail-summary__action--retry")
    .attr("type", "button")
    .text("Retry Connection")
    .on("click", () => {
      handlers.onRetryConnection();
    })
    .el();

  const newerTaskButton = H.button()
    .class("task-picker__button")
    .attr("type", "button")
    .text("Newer")
    .on("click", () => {
      handlers.onShiftSelection(-1);
    })
    .el();

  const olderTaskButton = H.button()
    .class("task-picker__button")
    .attr("type", "button")
    .text("Older")
    .on("click", () => {
      handlers.onShiftSelection(1);
    })
    .el();

  const pickerSelectElement = H.create("select")
    .class("task-picker__select")
    .on("change", () => {
      handlers.onSelectTask(pickerSelectElement.value.trim());
    })
    .el();

  const pickerMetaElement = createTaskDetailParagraph("No task selected", "task-picker__meta");
  const pickerStatusElement = H.span().class("task-picker__status").text("").el();
  pickerStatusElement.hidden = true;

  const pickerCard = H.create("section")
    .class("task-picker")
    .append(
      H.div()
        .class("task-picker__head")
        .append(
          H.strong().class("task-picker__title").text(TASK_PICKER_TITLE).el(),
          H.div().class("task-picker__head-meta").append(pickerStatusElement, pickerMetaElement).el(),
        )
        .el(),
      H.div().class("task-picker__controls").append(newerTaskButton, olderTaskButton, pickerSelectElement).el(),
    )
    .el();

  const metaElement = createTaskDetailParagraph("No task selected", "detail-summary__meta");
  const statusElement = H.span().class("detail-summary__status").text("idle").el();
  const promptElement = createTaskDetailParagraph("Create a task from Tasks.", "detail-summary__text");
  const promptPreviewNoteElement = createTaskDetailParagraph("", "detail-summary__prompt-note");
  const promptToggleButton = H.button()
    .class("detail-summary__prompt-toggle")
    .attr("type", "button")
    .text("Show Full Prompt")
    .on("click", () => {
      handlers.onTogglePromptPreview();
    })
    .el();
  const summaryElement = createTaskDetailParagraph("", "detail-summary__summary");
  const usageElement = createTaskDetailParagraph("", "detail-summary__usage");
  const openSettingsButton = H.button()
    .class("detail-summary__action", "detail-summary__action--retry")
    .attr("type", "button")
    .text("Open Settings")
    .on("click", () => {
      handlers.onOpenSettings();
    })
    .el();
  openSettingsButton.hidden = true;

  const cancelButton = H.button()
    .class("detail-summary__action", "detail-summary__action--cancel")
    .attr("type", "button")
    .text("Cancel")
    .on("click", () => {
      handlers.onCancel();
    })
    .el();

  const retryButton = H.button()
    .class("detail-summary__action", "detail-summary__action--retry")
    .attr("type", "button")
    .text("Retry")
    .on("click", () => {
      handlers.onRetry();
    })
    .el();

  const readAloudButton = H.button()
    .class("detail-summary__action", "detail-summary__action--read")
    .attr("type", "button")
    .text("Read Aloud")
    .on("click", () => {
      handlers.onToggleReadAloud();
    })
    .el();

  const actionNoteElement = createTaskDetailParagraph("", "detail-summary__action-note");

  const summaryActionsElement = H.div().class("detail-summary__actions").append(
    readAloudButton,
    openSettingsButton,
    cancelButton,
    retryButton,
  ).el();

  const summaryCard = H.create("section")
    .class("detail-summary")
    .append(
      H.div()
        .class("detail-summary__head")
        .append(H.strong().class("detail-summary__title").text(TASK_SUMMARY_TITLE).el(), statusElement)
        .el(),
      metaElement,
      promptElement,
      promptPreviewNoteElement,
      promptToggleButton,
      summaryElement,
      usageElement,
      summaryActionsElement,
      actionNoteElement,
    )
    .el();

  const outputMetaElement = createTaskDetailParagraph(describeTaskOutputEmptyText(), "detail-card__meta");
  const outputEmptyElement = createTaskDetailParagraph(describeTaskOutputEmptyText(), "task-detail-empty");
  const outputElement = H.div().class("detail-output__body", "task-text-block").el();
  const outputPreviewNoteElement = createTaskDetailParagraph("", "detail-output__preview-note");
  const outputToggleButton = H.button()
    .class("detail-output__preview-toggle")
    .attr("type", "button")
    .text("Show All")
    .on("click", () => {
      handlers.onToggleOutputPreview();
    })
    .el();

  const outputCard = H.create("section")
    .class("detail-output")
    .append(
      createTaskDetailCardHead(TASK_OUTPUT_TITLE, outputMetaElement),
      outputEmptyElement,
      outputElement,
      outputPreviewNoteElement,
      outputToggleButton,
    )
    .el();

  const artifactMetaElement = createTaskDetailParagraph(describeTaskArtifactMetaEmptyText(), "detail-card__meta");
  const artifactListElement = H.create("ul").class("artifacts-list").el();
  const artifactEmptyElement = createTaskDetailParagraph(describeTaskArtifactEmptyText(), "task-detail-empty");
  const artifactToggleButton = H.button()
    .class("detail-history__toggle")
    .attr("type", "button")
    .text("Show More")
    .on("click", () => {
      handlers.onToggleArtifactHistory();
    })
    .el();
  const artifactControlNoteElement = createTaskDetailParagraph("", "detail-history__note");
  const artifactControlRowElement = H.div()
    .class("detail-history__controls")
    .append(artifactControlNoteElement, artifactToggleButton)
    .el();

  const artifactsCard = H.create("section")
    .class("artifacts-card")
    .append(
      createTaskDetailCardHead(TASK_ARTIFACTS_TITLE, artifactMetaElement),
      artifactEmptyElement,
      artifactListElement,
      artifactControlRowElement,
    )
    .el();

  const timelineMetaElement = createTaskDetailParagraph(describeTaskTimelineMetaEmptyText(), "detail-card__meta");
  const timelineElement = H.create("ol").class("timeline").el();
  const timelineEmptyElement = createTaskDetailParagraph(describeTaskTimelineEmptyText(), "task-detail-empty");
  const timelineToggleButton = H.button()
    .class("detail-history__toggle")
    .attr("type", "button")
    .text("Show More")
    .on("click", () => {
      handlers.onToggleTimelineHistory();
    })
    .el();
  const timelineControlNoteElement = createTaskDetailParagraph("", "detail-history__note");
  const timelineControlRowElement = H.div()
    .class("detail-history__controls")
    .append(timelineControlNoteElement, timelineToggleButton)
    .el();

  const timelineCard = H.create("section")
    .class("timeline-card")
    .append(
      createTaskDetailCardHead(TASK_TIMELINE_TITLE, timelineMetaElement),
      timelineEmptyElement,
      timelineElement,
      timelineControlRowElement,
    )
    .el();

  const root = H.div()
    .class("app-view", "task-detail-view")
    .append(
      headingRow,
      H.div()
        .class("task-detail-content")
        .append(
          hintElement,
          retryConnectionButton,
          pickerCard,
          summaryCard,
          outputCard,
          artifactsCard,
          timelineCard,
        )
        .el(),
      startTaskDialogElement,
    )
    .el();

  return {
    root,
    hintElement,
    startTaskButton,
    startTaskDialogElement,
    startTaskFormElement,
    startTaskPromptInput,
    startTaskSessionNoteElement,
    startTaskSelectorsElement,
    startTaskProjectSelectorElement,
    startTaskModelSelectorElement,
    startTaskReasoningSelectorElement,
    startTaskProjectSelect,
    startTaskModelSelect,
    startTaskReasoningSelect,
    startTaskHelperElement,
    startTaskErrorElement,
    startTaskVoiceStatusElement,
    startTaskVoiceButton,
    startTaskCancelButton,
    startTaskSubmitButton,
    startTaskOpenQueuedButton,
    retryConnectionButton,
    pickerMetaElement,
    pickerStatusElement,
    pickerSelectElement,
    newerTaskButton,
    olderTaskButton,
    metaElement,
    statusElement,
    promptElement,
    promptPreviewNoteElement,
    promptToggleButton,
    summaryElement,
    usageElement,
    actionNoteElement,
    summaryActionsElement,
    readAloudButton,
    openSettingsButton,
    cancelButton,
    retryButton,
    outputMetaElement,
    outputEmptyElement,
    outputElement,
    outputPreviewNoteElement,
    outputToggleButton,
    timelineElement,
    timelineMetaElement,
    timelineEmptyElement,
    timelineToggleButton,
    timelineControlNoteElement,
    timelineControlRowElement,
    artifactMetaElement,
    artifactListElement,
    artifactEmptyElement,
    artifactToggleButton,
    artifactControlNoteElement,
    artifactControlRowElement,
  };
}

function createTaskDetailParagraph(text: string, ...classNames: string[]): HTMLParagraphElement {
  return H.create("p")
    .class(...classNames)
    .text(text)
    .el();
}

function createTaskDetailCardHead(title: string, metaElement: HTMLElement): HTMLDivElement {
  return H.div()
    .class("detail-card__head")
    .append(
      H.strong()
        .class("detail-card__title")
        .text(title)
        .el(),
      metaElement,
    )
    .el();
}
