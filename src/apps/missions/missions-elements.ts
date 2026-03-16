import { H } from "../../helpers/h";

export interface MissionsElements {
  root: HTMLElement;
  hintElement: HTMLParagraphElement;
  startMissionButton: HTMLButtonElement;
  startMissionDialogElement: HTMLDivElement;
  startMissionFormElement: HTMLFormElement;
  startMissionPromptInput: HTMLTextAreaElement;
  startMissionProjectSelect: HTMLSelectElement;
  startMissionTodoPathInput: HTMLInputElement;
  startMissionModelSelect: HTMLSelectElement;
  startMissionReasoningSelect: HTMLSelectElement;
  startMissionHelperElement: HTMLParagraphElement;
  startMissionErrorElement: HTMLParagraphElement;
  startMissionVoiceStatusElement: HTMLParagraphElement;
  startMissionVoiceButton: HTMLButtonElement;
  startMissionCancelButton: HTMLButtonElement;
  startMissionSubmitButton: HTMLButtonElement;
  filterScopeSelectElement: HTMLSelectElement;
  filterInputElement: HTMLInputElement;
  filterClearButtonElement: HTMLButtonElement;
  filterStatusElement: HTMLParagraphElement;
  retryButton: HTMLButtonElement;
  listElement: HTMLDivElement;
  detailElement: HTMLDivElement;
}

export function createMissionsElements(): MissionsElements {
  const heading = H.create("h2").class("section-title").text("Missions").el();
  const startMissionButton = H.button()
    .class("mission-action", "mission-action--primary", "missions-header__start")
    .attr("type", "button")
    .text("Start Mission")
    .el();
  const headingRow = H.div()
    .class("missions-header")
    .append(heading, startMissionButton)
    .el();
  const hintElement = H.create("p").class("section-hint").text("Mission orchestration status and controls.").el();

  const startMissionPromptInput = H.create("textarea")
    .class("mission-start-dialog__prompt")
    .attr("rows", "5")
    .attr("placeholder", "Initial mission prompt")
    .el();
  const startMissionProjectSelect = H.create("select")
    .class("mission-start-dialog__project")
    .el();
  const startMissionTodoPathInput = H.create("input")
    .class("mission-start-dialog__project")
    .attr("type", "text")
    .attr("placeholder", "docs/todo.md")
    .el();
  const startMissionModelSelect = H.create("select")
    .class("mission-start-dialog__project")
    .el();
  const startMissionReasoningSelect = H.create("select")
    .class("mission-start-dialog__project")
    .el();
  const startMissionHelperElement = H.create("p").class("mission-start-dialog__helper").text("").el();
  const startMissionErrorElement = H.create("p").class("mission-start-dialog__error").text("").el();
  startMissionErrorElement.hidden = true;
  const startMissionVoiceStatusElement = H.create("p").class("mission-start-dialog__voice-status").text("").el();
  startMissionVoiceStatusElement.hidden = true;
  const startMissionVoiceButton = H.button()
    .class("mission-action")
    .attr("type", "button")
    .text("Voice")
    .el();
  const startMissionCancelButton = H.button()
    .class("mission-action")
    .attr("type", "button")
    .text("Cancel")
    .el();
  const startMissionSubmitButton = H.button()
    .class("mission-action", "mission-action--primary")
    .attr("type", "submit")
    .text("Start Mission")
    .el();
  const startMissionFormElement = H.create("form")
    .class("mission-start-dialog__card")
    .append(
      H.div()
        .class("mission-start-dialog__head")
        .append(
          H.strong().class("mission-start-dialog__title").text("Start Mission").el(),
          startMissionCancelButton,
        )
        .el(),
      H.create("label").class("mission-start-dialog__label").text("Project Name").el(),
      startMissionProjectSelect,
      H.create("label").class("mission-start-dialog__label").text("Project Todo File (relative path)").el(),
      startMissionTodoPathInput,
      H.create("label").class("mission-start-dialog__label").text("Model").el(),
      startMissionModelSelect,
      H.create("label").class("mission-start-dialog__label").text("Reasoning Effort").el(),
      startMissionReasoningSelect,
      H.create("label").class("mission-start-dialog__label").text("Initial Prompt").el(),
      startMissionPromptInput,
      H.div()
        .class("mission-start-dialog__actions")
        .append(startMissionVoiceButton, startMissionSubmitButton)
        .el(),
      startMissionErrorElement,
      startMissionVoiceStatusElement,
      startMissionHelperElement,
    )
    .el();
  const startMissionDialogElement = H.div()
    .class("mission-start-dialog")
    .attr("role", "dialog")
    .attr("aria-modal", "true")
    .append(startMissionFormElement)
    .el();
  startMissionDialogElement.hidden = true;

  const filterScopeSelectElement = H.create("select")
    .class("missions-filter__scope")
    .append(
      H.option("all", "All"),
      H.option("active", "Active"),
      H.option("waiting", "Waiting"),
      H.option("paused", "Paused"),
      H.option("failed", "Failed"),
      H.option("completed", "Completed"),
    )
    .el();
  const filterInputElement = H.create("input")
    .class("missions-filter__input")
    .attr("type", "search")
    .attr("placeholder", "Filter by id, title, path, or summary")
    .el();
  const filterClearButtonElement = H.button()
    .class("mission-action", "missions-filter__clear")
    .attr("type", "button")
    .text("Clear")
    .el();
  filterClearButtonElement.hidden = true;
  const filterRow = H.div()
    .class("missions-filter")
    .append(filterScopeSelectElement, filterInputElement, filterClearButtonElement)
    .el();
  const filterStatusElement = H.create("p").class("missions-filter__status").el();
  filterStatusElement.hidden = true;
  const retryButton = H.button().class("mission-action").attr("type", "button").text("Retry Connection").el();
  const listElement = H.div().class("missions-list").el();
  const detailElement = H.div().class("mission-detail").el();

  const content = H.div().class("missions-layout").append(listElement, detailElement).el();
  const root = H.div()
    .class("app-view", "missions-view")
    .append(headingRow, hintElement, filterRow, filterStatusElement, retryButton, content, startMissionDialogElement)
    .el();

  return {
    root,
    hintElement,
    startMissionButton,
    startMissionDialogElement,
    startMissionFormElement,
    startMissionPromptInput,
    startMissionProjectSelect,
    startMissionTodoPathInput,
    startMissionModelSelect,
    startMissionReasoningSelect,
    startMissionHelperElement,
    startMissionErrorElement,
    startMissionVoiceStatusElement,
    startMissionVoiceButton,
    startMissionCancelButton,
    startMissionSubmitButton,
    filterScopeSelectElement,
    filterInputElement,
    filterClearButtonElement,
    filterStatusElement,
    retryButton,
    listElement,
    detailElement,
  };
}
