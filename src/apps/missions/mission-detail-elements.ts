import { H } from "../../helpers/h";
import { describeMissionDetailEmptySummary, describeMissionDetailEmptyTitle } from "../../system/detail-card-empty-state-copy";
import type { MissionDetailState } from "./mission-detail-model";

export interface MissionDetailElements {
  root: HTMLElement;
  missionPromptInput: HTMLTextAreaElement;
  saveMissionPromptButton: HTMLButtonElement;
  missionPromptHintElement: HTMLParagraphElement;
  nextTaskMessageInput: HTMLTextAreaElement;
  saveNextTaskMessageButton: HTMLButtonElement;
  nextTaskMessageHintElement: HTMLParagraphElement;
  missionModelSelect: HTMLSelectElement;
  missionReasoningSelect: HTMLSelectElement;
  saveMissionModelButton: HTMLButtonElement;
  missionModelHintElement: HTMLParagraphElement;
  deleteMissionButton: HTMLButtonElement;
  deleteMissionHintElement: HTMLParagraphElement;
}

export function createEmptyMissionDetailElement(): HTMLElement {
  return H.create("article")
    .class("mission-detail-card")
    .append(
      H.strong().class("mission-detail__title").text(describeMissionDetailEmptyTitle()).el(),
      H.create("p")
        .class("mission-detail__summary")
        .text(describeMissionDetailEmptySummary())
        .el(),
    )
    .el();
}

export function createMissionDetailElement(
  state: MissionDetailState,
  actions: {
    onMissionPromptInput(nextText: string): void;
    onSaveMissionPrompt(): void;
    onNextTaskMessageInput(nextText: string): void;
    onSaveNextTaskMessage(): void;
    onMissionModelInput(nextModel: string): void;
    onMissionReasoningInput(nextReasoningEffort: "low" | "medium" | "high" | "xhigh"): void;
    onSaveMissionModel(): void;
    onToggleMessagesSection(): void;
    onOpenTask(taskId: string): void;
    onOpenSettings(): void;
    onDeleteMission(): void;
  },
): MissionDetailElements {
  const missionModelSelect = H.create("select")
    .class("mission-detail__model-select")
    .append(...state.missionModelOptions.map((option) => H.option(option.value, option.label)))
    .on("change", () => {
      actions.onMissionModelInput(missionModelSelect.value);
    })
    .el();
  missionModelSelect.value = state.missionModelValue;
  missionModelSelect.disabled = state.missionModelDisabled;

  const missionReasoningSelect = H.create("select")
    .class("mission-detail__model-select")
    .append(...state.missionReasoningOptions.map((option) => H.option(option.value, option.label)))
    .on("change", () => {
      actions.onMissionReasoningInput(missionReasoningSelect.value as "low" | "medium" | "high" | "xhigh");
    })
    .el();
  missionReasoningSelect.value = state.missionReasoningEffort;
  missionReasoningSelect.disabled = state.missionModelDisabled;

  const saveMissionModelButton = H.button()
    .class("mission-action", "mission-action--primary")
    .attr("type", "button")
    .text("Save Model")
    .on("click", () => {
      actions.onSaveMissionModel();
    })
    .el();
  saveMissionModelButton.disabled = state.saveMissionModelDisabled;

  const missionModelHintElement = createMissionDetailHintParagraph(state.missionModelHint, "model");
  const missionPromptInput = H.create("textarea")
    .class("mission-note__input")
    .attr("rows", String(state.missionPromptRows))
    .text(state.missionPromptText)
    .on("input", () => {
      actions.onMissionPromptInput(missionPromptInput.value);
    })
    .el();
  missionPromptInput.value = state.missionPromptText;

  const saveMissionPromptButton = H.button()
    .class("mission-action", "mission-action--primary")
    .attr("type", "button")
    .text("Save Prompt")
    .on("click", () => {
      actions.onSaveMissionPrompt();
    })
    .el();
  saveMissionPromptButton.disabled = state.saveMissionPromptDisabled;
  const missionPromptActions = H.div().class("mission-detail__model-actions").append(saveMissionPromptButton).el();
  const missionPromptHintElement = createMissionDetailHintParagraph(state.missionPromptHint, "model");
  const nextTaskMessageInput = H.create("textarea")
    .class("mission-note__input")
    .attr("rows", String(state.nextTaskMessageRows))
    .text(state.nextTaskMessageText)
    .on("input", () => {
      actions.onNextTaskMessageInput(nextTaskMessageInput.value);
    })
    .el();
  nextTaskMessageInput.value = state.nextTaskMessageText;
  const saveNextTaskMessageButton = H.button()
    .class("mission-action", "mission-action--primary")
    .attr("type", "button")
    .text("Save Message")
    .on("click", () => {
      actions.onSaveNextTaskMessage();
    })
    .el();
  saveNextTaskMessageButton.disabled = state.saveNextTaskMessageDisabled;
  const nextTaskMessageActions = H.div().class("mission-detail__model-actions").append(saveNextTaskMessageButton).el();
  const nextTaskMessageHintElement = createMissionDetailHintParagraph(state.nextTaskMessageHint, "model");
  const missionTodoInput = H.create("textarea")
    .class("mission-note__input", "mission-detail__todo-input")
    .attr("rows", String(state.todoRows))
    .attr("readonly", "true")
    .el();
  missionTodoInput.value = state.todoText;
  const missionTodoHintElement = createMissionDetailHintParagraph(state.todoHint, "model");

  const messageRows = state.messageRows.map((message) => {
    const openTaskButton = createMissionOpenTaskActionButton({
      classNames: ["mission-action", "mission-message__open-task"],
      taskId: message.taskId,
      hidden: !message.taskId,
      onOpenTask: actions.onOpenTask,
    });

    const messageBody = H.div()
      .class("mission-message__body")
      .append(
        H.create("p").class("mission-message__text").text(message.text).el(),
        openTaskButton,
      )
      .el();

    return H.create("article")
      .class("mission-message", `mission-message--${message.kind}`, `mission-message--${message.role}`)
      .append(
        H.create("p").class("mission-message__meta").text(message.meta).el(),
        messageBody,
      )
      .el();
  });

  const messagesToggleButton = H.button()
    .class("mission-action", "mission-detail__section-toggle")
    .attr("type", "button")
    .text(state.messagesToggleText)
    .on("click", () => {
      actions.onToggleMessagesSection();
    })
    .el();
  const messagesCollapsedNote = H.create("p").class("mission-detail__section-note").text(state.messagesCollapsedNote).el();
  messagesCollapsedNote.hidden = !state.messagesCollapsed;

  const messagesElement = H.div().class("mission-messages").append(...messageRows).el();
  messagesElement.hidden = state.messagesCollapsed;

  const deleteMissionButton = H.button()
    .class("mission-action")
    .attr("type", "button")
    .text("Delete Mission")
    .on("click", () => {
      actions.onDeleteMission();
    })
    .el();
  deleteMissionButton.disabled = state.deleteMissionDisabled;
  deleteMissionButton.hidden = !state.showDeleteMissionAction;
  const deleteMissionHintElement = createMissionDetailHintParagraph(state.deleteMissionHint, "note");
  deleteMissionHintElement.hidden = !state.showDeleteMissionAction;
  const deleteMissionActionsElement = H.div().class("mission-detail__note-actions").append(deleteMissionButton).el();
  deleteMissionActionsElement.hidden = !state.showDeleteMissionAction;

  const openSettingsButton = H.button()
    .class("mission-action")
    .attr("type", "button")
    .text("Open Settings")
    .on("click", () => {
      actions.onOpenSettings();
    })
    .el();
  openSettingsButton.hidden = !state.showOpenSettingsAction;
  const openTaskButton = createMissionOpenTaskActionButton({
    classNames: ["mission-action"],
    taskId: state.openTaskId,
    hidden: !state.showOpenTaskAction,
    onOpenTask: actions.onOpenTask,
  });

  const guardrailActions = H.div().class("mission-detail__guardrail-actions").append(openTaskButton, openSettingsButton).el();
  guardrailActions.hidden = !state.showOpenTaskAction && !state.showOpenSettingsAction;

  const root = H.create("article")
    .class("mission-detail-card")
    .append(
      H.div()
        .class("mission-detail__head")
        .append(
          H.strong().class("mission-detail__title").text(state.title).el(),
          H.span().class("mission-detail__status").text(state.statusBadge).el(),
        )
        .el(),
      H.create("p").class("mission-detail__meta").text(state.metaLine).el(),
      H.create("p").class("mission-detail__summary").text(state.summary).el(),
      H.create("p").class("mission-detail__badge").text(`Activity: ${state.activityText}`).el(),
      state.issueKindText
        ? H.create("p").class("mission-detail__badge").text(`Issue type: ${state.issueKindText}`).el()
        : H.create("p").class("mission-detail__badge").attr("hidden", "true").el(),
      state.nextStepText
        ? H.create("p").class("mission-detail__guardrail").text(`Next step: ${state.nextStepText}`).el()
        : H.create("p").class("mission-detail__guardrail").attr("hidden", "true").el(),
      state.pauseHintText
        ? H.create("p").class("mission-detail__guardrail").text(state.pauseHintText).el()
        : H.create("p").class("mission-detail__guardrail").attr("hidden", "true").el(),
      state.errorText
        ? H.create("p").class("mission-detail__error").text(state.errorText).el()
        : H.create("p").class("mission-detail__error").attr("hidden", "true").el(),
      state.guardrailHintText
        ? H.create("p").class("mission-detail__guardrail").text(state.guardrailHintText).el()
        : H.create("p").class("mission-detail__guardrail").attr("hidden", "true").el(),
      guardrailActions,
      H.create("p").class("mission-detail__badge").text("Auto approvals active · Managed by Overseer").el(),
      H.create("h3").class("mission-detail__section-title").text("Execution Model").el(),
      missionModelSelect,
      missionReasoningSelect,
      H.div().class("mission-detail__model-actions").append(saveMissionModelButton).el(),
      missionModelHintElement,
      H.create("h3").class("mission-detail__section-title").text("Mission Prompt").el(),
      missionPromptInput,
      missionPromptActions,
      missionPromptHintElement,
      H.create("h3").class("mission-detail__section-title").text("Message For Next Task").el(),
      nextTaskMessageInput,
      nextTaskMessageActions,
      nextTaskMessageHintElement,
      H.create("h3").class("mission-detail__section-title").text("Project Todo (Read-Only)").el(),
      createMissionDetailHintParagraph(state.todoFilePath, "note"),
      missionTodoInput,
      missionTodoHintElement,
      deleteMissionActionsElement,
      deleteMissionHintElement,
      H.div()
        .class("mission-detail__section-head")
        .append(
          H.create("h3").class("mission-detail__section-title").text("Recent Mission Messages").el(),
          messagesToggleButton,
        )
        .el(),
      messagesCollapsedNote,
      messagesElement,
    )
    .el();

  return {
    root,
    missionPromptInput,
    saveMissionPromptButton,
    missionPromptHintElement,
    nextTaskMessageInput,
    saveNextTaskMessageButton,
    nextTaskMessageHintElement,
    missionModelSelect,
    missionReasoningSelect,
    saveMissionModelButton,
    missionModelHintElement,
    deleteMissionButton,
    deleteMissionHintElement,
  };
}

function createMissionDetailHintParagraph(
  text: string,
  variant: "model" | "note",
): HTMLParagraphElement {
  const variantClassName =
    variant === "model"
      ? "mission-detail__model-hint"
      : "mission-detail__note-hint";
  return H.create("p")
    .class("mission-detail__memory-hint", variantClassName)
    .text(text)
    .el();
}

function createMissionOpenTaskActionButton(options: {
  classNames: readonly string[];
  taskId: string | undefined;
  hidden: boolean;
  onOpenTask(taskId: string): void;
}): HTMLButtonElement {
  const button = H.button()
    .class(...options.classNames)
    .attr("type", "button")
    .text("Open Task")
    .on("click", () => {
      if (options.taskId) {
        options.onOpenTask(options.taskId);
      }
    })
    .el();
  button.hidden = options.hidden;
  return button;
}
