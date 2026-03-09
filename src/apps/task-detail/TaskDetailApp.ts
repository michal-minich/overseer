import { H } from "../../helpers/h";
import type { Task, TaskEvent } from "../../../shared/protocol";
import { OverseerClient } from "../../system/overseer-client";
import type { OverseerState } from "../../system/overseer-store";
import { OverseerStore } from "../../system/overseer-store";
import type { AppView } from "../../system/common";
import {
  clamp,
  formatBytes,
  formatClockTime,
  formatInteger,
  normalizeError,
  readNumber,
  readString,
} from "../../system/ui-format";
import {
  dispatchContinueSessionIntent,
  dispatchNavigateIntent,
  onOpenTaskIntent,
} from "../../system/ui-intents";

interface ArtifactSummary {
  id: string;
  name: string;
  kind: string;
  timestamp: string;
  bytes?: number;
  preview?: string;
}

interface ActiveSessionTarget {
  task: Task;
  sessionId: string;
}

export class TaskDetailApp implements AppView {
  readonly id = "task-detail" as const;
  readonly title = "Task Detail";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly pickerMetaElement: HTMLParagraphElement;
  private readonly pickerSelectElement: HTMLSelectElement;
  private readonly newerTaskButton: HTMLButtonElement;
  private readonly olderTaskButton: HTMLButtonElement;
  private readonly metaElement: HTMLParagraphElement;
  private readonly statusElement: HTMLSpanElement;
  private readonly promptElement: HTMLParagraphElement;
  private readonly summaryElement: HTMLParagraphElement;
  private readonly usageElement: HTMLParagraphElement;
  private readonly actionNoteElement: HTMLParagraphElement;
  private readonly readAloudButton: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly continueButton: HTMLButtonElement;
  private readonly sessionComposerElement: HTMLFormElement;
  private readonly sessionDraftInput: HTMLTextAreaElement;
  private readonly sessionSendButton: HTMLButtonElement;
  private readonly outputElement: HTMLPreElement;
  private readonly timelineElement: HTMLOListElement;
  private readonly timelineEmptyElement: HTMLParagraphElement;
  private readonly artifactListElement: HTMLUListElement;
  private readonly artifactEmptyElement: HTMLParagraphElement;

  private unsubscribeFromStore: (() => void) | undefined;
  private unsubscribeOpenTaskIntent: (() => void) | undefined;

  private readonly taskEventsCache = new Map<string, TaskEvent[]>();
  private readonly loadingTaskEventIds = new Set<string>();
  private readonly failedTaskEventIds = new Set<string>();

  private activeTaskId: string | undefined;
  private selectedTaskId: string | undefined;
  private pendingSelectedTaskId: string | undefined;
  private actionInFlight = false;
  private sessionMessageInFlight = false;
  private readAloudActive = false;
  private readAloudTaskId: string | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
  ) {
    const heading = H.create("h2").class("section-title").text("Task Detail").el();
    this.hintElement = H.create("p").class("section-hint").text("Waiting for first task...").el();

    this.newerTaskButton = H.button()
      .class("task-picker__button")
      .attr("type", "button")
      .text("Newer")
      .on("click", () => {
        this.shiftSelection(-1);
      })
      .el();

    this.olderTaskButton = H.button()
      .class("task-picker__button")
      .attr("type", "button")
      .text("Older")
      .on("click", () => {
        this.shiftSelection(1);
      })
      .el();

    this.pickerSelectElement = H.create("select")
      .class("task-picker__select")
      .on("change", () => {
        const taskId = this.pickerSelectElement.value.trim();
        this.selectedTaskId = taskId || undefined;
        this.pendingSelectedTaskId = undefined;
        this.render(this.store.getState());
      })
      .el();

    this.pickerMetaElement = H.create("p").class("task-picker__meta").text("No task selected").el();

    const pickerCard = H.create("section")
      .class("task-picker")
      .append(
        H.div()
          .class("task-picker__head")
          .append(H.strong().class("task-picker__title").text("Browse tasks").el(), this.pickerMetaElement)
          .el(),
        H.div().class("task-picker__controls").append(this.newerTaskButton, this.olderTaskButton, this.pickerSelectElement).el(),
      )
      .el();

    this.metaElement = H.create("p").class("detail-summary__meta").text("No task selected").el();
    this.statusElement = H.span().class("detail-summary__status").text("idle").el();
    this.promptElement = H.create("p").class("detail-summary__text").text("Submit a request in Inbox.").el();
    this.summaryElement = H.create("p").class("detail-summary__summary").text("").el();
    this.usageElement = H.create("p").class("detail-summary__usage").text("").el();

    this.cancelButton = H.button()
      .class("detail-summary__action", "detail-summary__action--cancel")
      .attr("type", "button")
      .text("Cancel")
      .el();

    this.retryButton = H.button()
      .class("detail-summary__action", "detail-summary__action--retry")
      .attr("type", "button")
      .text("Retry")
      .el();

    this.continueButton = H.button()
      .class("detail-summary__action", "detail-summary__action--continue")
      .attr("type", "button")
      .text("Continue in Inbox")
      .el();

    this.readAloudButton = H.button()
      .class("detail-summary__action", "detail-summary__action--read")
      .attr("type", "button")
      .text("Read Aloud")
      .el();

    this.sessionDraftInput = H.create("textarea")
      .class("detail-session__input")
      .attr("name", "session-message")
      .attr("rows", "3")
      .attr("placeholder", "Message this session...")
      .el();

    this.sessionDraftInput.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") {
        return;
      }

      if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.shiftKey || event.isComposing) {
        return;
      }

      event.preventDefault();
      void this.sendMessageToSession();
    });

    this.sessionSendButton = H.button()
      .class("detail-session__send")
      .attr("type", "submit")
      .text("Send to Session")
      .el();

    this.sessionComposerElement = H.create("form")
      .class("detail-session")
      .append(
        this.sessionDraftInput,
        H.div().class("detail-session__actions").append(this.sessionSendButton).el(),
      )
      .on("submit", (event) => {
        event.preventDefault();
        void this.sendMessageToSession();
      })
      .el();

    this.actionNoteElement = H.create("p").class("detail-summary__action-note").text("").el();

    this.cancelButton.addEventListener("click", () => {
      void this.cancelActiveTask();
    });

    this.retryButton.addEventListener("click", () => {
      void this.retryActiveTask();
    });

    this.continueButton.addEventListener("click", () => {
      this.continueInInbox();
    });

    this.readAloudButton.addEventListener("click", () => {
      this.toggleReadAloud();
    });

    this.outputElement = H.create("pre").class("detail-summary__output").text("").el();

    const summaryCard = H.create("section")
      .class("detail-summary")
      .append(
        H.div().class("detail-summary__head").append(H.strong().class("detail-summary__title").text("Current Task").el(), this.statusElement).el(),
        this.metaElement,
        this.promptElement,
        this.summaryElement,
        this.usageElement,
        H.div().class("detail-summary__actions").append(
          this.readAloudButton,
          this.cancelButton,
          this.retryButton,
          this.continueButton,
        ).el(),
        this.sessionComposerElement,
        this.actionNoteElement,
        this.outputElement,
      )
      .el();

    this.artifactListElement = H.create("ul").class("artifacts-list").el();
    this.artifactEmptyElement = H.create("p").class("task-detail-empty").text("No artifacts for this task yet.").el();

    const artifactsCard = H.create("section")
      .class("artifacts-card")
      .append(
        H.strong().class("artifacts-card__title").text("Artifacts").el(),
        this.artifactEmptyElement,
        this.artifactListElement,
      )
      .el();

    this.timelineElement = H.create("ol").class("timeline").el();
    this.timelineEmptyElement = H.create("p").class("task-detail-empty").text("No timeline events yet.").el();

    this.root = H.div()
      .class("app-view", "task-detail-view")
      .append(heading, this.hintElement, pickerCard, summaryCard, artifactsCard, this.timelineEmptyElement, this.timelineElement)
      .el();

    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.render(state);
    });

    this.unsubscribeOpenTaskIntent = onOpenTaskIntent((intent) => {
      this.selectedTaskId = intent.taskId;
      this.pendingSelectedTaskId = intent.taskId;
      this.render(this.store.getState());
    });
  }

  dispose(): void {
    this.stopReadAloud();
    this.unsubscribeFromStore?.();
    this.unsubscribeOpenTaskIntent?.();
  }

  private render(state: OverseerState): void {
    const tasks = state.tasks;
    const activeTask = this.resolveSelectedTask(tasks);
    this.activeTaskId = activeTask?.id;

    this.renderTaskPicker(tasks, activeTask?.id);

    if (!activeTask) {
      this.hintElement.hidden = false;
      this.hintElement.textContent = state.connected
        ? "No tasks yet. Create one from Inbox."
        : "Backend disconnected. Task detail will appear after reconnect.";
      this.statusElement.textContent = "idle";
      this.statusElement.className = "detail-summary__status";
      this.metaElement.textContent = "No task selected";
      this.promptElement.textContent = "Submit a request in Inbox.";
      this.summaryElement.textContent = "";
      this.usageElement.textContent = "";
      this.usageElement.hidden = true;
      this.outputElement.textContent = "";
      this.outputElement.hidden = true;
      this.readAloudButton.hidden = true;
      this.readAloudButton.disabled = true;
      this.stopReadAloud();
      this.cancelButton.hidden = true;
      this.retryButton.hidden = true;
      this.continueButton.hidden = true;
      this.sessionComposerElement.hidden = true;
      this.sessionDraftInput.value = "";
      this.sessionDraftInput.disabled = true;
      this.sessionSendButton.disabled = true;
      this.actionNoteElement.textContent = "";
      this.timelineElement.replaceChildren();
      this.timelineEmptyElement.hidden = false;
      this.artifactListElement.replaceChildren();
      this.artifactEmptyElement.hidden = false;
      return;
    }

    if (state.connected) {
      this.hintElement.textContent = "";
      this.hintElement.hidden = true;
    } else {
      this.hintElement.textContent = "Showing last known task state while backend reconnects.";
      this.hintElement.hidden = false;
    }

    this.renderTask(activeTask);
    this.ensureTaskEventsLoaded(activeTask.id);

    const liveTaskEvents = state.events.filter((event) => event.taskId === activeTask.id);
    const cachedTaskEvents = this.taskEventsCache.get(activeTask.id) ?? [];
    const taskEvents = mergeTaskEvents(liveTaskEvents, cachedTaskEvents);
    const timelineEvents = taskEvents.slice(-20).reverse();

    if (timelineEvents.length === 0) {
      this.timelineElement.replaceChildren();
      if (this.loadingTaskEventIds.has(activeTask.id)) {
        this.timelineEmptyElement.textContent = "Loading task timeline...";
      } else if (this.failedTaskEventIds.has(activeTask.id)) {
        this.timelineEmptyElement.textContent = "Failed to load full timeline. Live events continue.";
      } else {
        this.timelineEmptyElement.textContent = "No timeline events yet.";
      }
      this.timelineEmptyElement.hidden = false;
    } else {
      this.timelineEmptyElement.textContent = "No timeline events yet.";
      this.timelineEmptyElement.hidden = true;
      const rows = timelineEvents.map((event) => this.createTimelineRow(event).el());
      this.timelineElement.replaceChildren(...rows);
    }

    this.renderArtifacts(taskEvents, activeTask);
  }

  private resolveSelectedTask(tasks: Task[]): Task | undefined {
    if (tasks.length === 0) {
      this.selectedTaskId = undefined;
      this.pendingSelectedTaskId = undefined;
      return undefined;
    }

    if (this.pendingSelectedTaskId) {
      const pendingSelected = tasks.find((task) => task.id === this.pendingSelectedTaskId);
      if (pendingSelected) {
        this.selectedTaskId = pendingSelected.id;
        this.pendingSelectedTaskId = undefined;
        return pendingSelected;
      }

      if (this.selectedTaskId) {
        const selected = tasks.find((task) => task.id === this.selectedTaskId);
        if (selected) {
          return selected;
        }
      }

      return tasks[0];
    }

    if (this.selectedTaskId) {
      const selected = tasks.find((task) => task.id === this.selectedTaskId);
      if (selected) {
        return selected;
      }
    }

    const newestTask = tasks[0];
    this.selectedTaskId = newestTask?.id;
    return newestTask;
  }

  private renderTaskPicker(tasks: Task[], activeTaskId: string | undefined): void {
    const options = tasks.map((task) => {
      const option = document.createElement("option");
      option.value = task.id;
      option.textContent = `${task.id} · ${task.status} · ${task.title}`;
      return option;
    });

    this.pickerSelectElement.replaceChildren(...options);
    this.pickerSelectElement.disabled = tasks.length === 0;

    if (activeTaskId) {
      this.pickerSelectElement.value = activeTaskId;
    }

    const activeIndex = activeTaskId
      ? tasks.findIndex((task) => task.id === activeTaskId)
      : -1;

    this.newerTaskButton.disabled = activeIndex <= 0;
    this.olderTaskButton.disabled = activeIndex < 0 || activeIndex >= tasks.length - 1;

    this.pickerMetaElement.textContent = activeIndex < 0 ? "No task selected" : `Task ${activeIndex + 1} of ${tasks.length}`;
  }

  private shiftSelection(delta: number): void {
    const tasks = this.store.getState().tasks;
    if (tasks.length === 0) {
      return;
    }

    const currentIndex = this.selectedTaskId
      ? tasks.findIndex((task) => task.id === this.selectedTaskId)
      : 0;

    const safeCurrentIndex = currentIndex < 0 ? 0 : currentIndex;
    const nextIndex = clamp(safeCurrentIndex + delta, 0, tasks.length - 1);
    const nextTask = tasks[nextIndex];
    if (!nextTask) {
      return;
    }

    this.pendingSelectedTaskId = undefined;
    this.selectedTaskId = nextTask.id;
    this.render(this.store.getState());
  }

  private ensureTaskEventsLoaded(taskId: string): void {
    if (this.taskEventsCache.has(taskId) || this.loadingTaskEventIds.has(taskId)) {
      return;
    }

    this.loadingTaskEventIds.add(taskId);
    this.render(this.store.getState());

    void this.client.fetchTaskEvents(taskId)
      .then((events) => {
        this.taskEventsCache.set(taskId, events);
        this.failedTaskEventIds.delete(taskId);
      })
      .catch((error) => {
        this.failedTaskEventIds.add(taskId);
        console.warn(`[task-detail] failed to load task events for ${taskId}`, normalizeError(error));
      })
      .finally(() => {
        this.loadingTaskEventIds.delete(taskId);
        this.render(this.store.getState());
      });
  }

  private getTask(taskId: string | undefined): Task | undefined {
    if (!taskId) {
      return undefined;
    }

    return this.store.getState().tasks.find((candidate) => candidate.id === taskId);
  }

  private getActiveTask(): Task | undefined {
    return this.getTask(this.activeTaskId);
  }

  private getActiveSessionTarget(): ActiveSessionTarget | undefined {
    const task = this.getActiveTask();
    const sessionId = task?.externalSessionId?.trim().toLowerCase();
    if (!task || !sessionId) {
      return undefined;
    }

    return {
      task,
      sessionId,
    };
  }

  private setInteractionState(options: {
    actionInFlight?: boolean;
    sessionMessageInFlight?: boolean;
    note?: string;
  }): void {
    if (typeof options.actionInFlight === "boolean") {
      this.actionInFlight = options.actionInFlight;
    }

    if (typeof options.sessionMessageInFlight === "boolean") {
      this.sessionMessageInFlight = options.sessionMessageInFlight;
    }

    if (typeof options.note === "string") {
      this.actionNoteElement.textContent = options.note;
    }

    this.render(this.store.getState());
  }

  private renderTask(task: Task): void {
    this.statusElement.textContent = task.status;
    this.statusElement.className = `detail-summary__status detail-summary__status--${task.status}`;
    const metaParts = [`${task.id}`, `updated ${formatClockTime(task.updatedAt)}`];
    if (task.source === "codex-session") {
      metaParts.push("imported from Codex");
    }
    if (task.externalSessionId) {
      metaParts.push(`session ${task.externalSessionId}`);
    }
    this.metaElement.textContent = metaParts.join(" · ");
    this.promptElement.textContent = task.prompt;

    if (task.error) {
      this.summaryElement.textContent = `Error: ${task.error}`;
      this.summaryElement.className = "detail-summary__summary detail-summary__summary--error";
    } else if (task.blockedByApprovalId) {
      this.summaryElement.textContent = `Waiting for approval: ${task.blockedByApprovalId}`;
      this.summaryElement.className = "detail-summary__summary detail-summary__summary--pending";
    } else {
      this.summaryElement.textContent = task.summary ? `Summary: ${task.summary}` : "";
      this.summaryElement.className = "detail-summary__summary";
    }

    this.outputElement.textContent = task.output ?? "";
    this.outputElement.hidden = !task.output;
    if (this.readAloudActive && this.readAloudTaskId !== task.id) {
      this.stopReadAloud();
    }
    this.readAloudButton.hidden = false;
    this.readAloudButton.disabled = !canUseSpeechSynthesis();
    this.readAloudButton.textContent = this.readAloudActive ? "Stop Reading" : "Read Aloud";

    const usageSummary = formatTaskUsage(task);
    this.usageElement.textContent = usageSummary ?? "";
    this.usageElement.hidden = !usageSummary;

    const canCancel = task.status === "queued" || task.status === "running";
    const canRetry = task.status === "completed" || task.status === "failed" || task.status === "cancelled";
    const hasSession = !!task.externalSessionId;
    const controlsDisabled = this.actionInFlight || this.sessionMessageInFlight;

    this.cancelButton.hidden = !canCancel;
    this.retryButton.hidden = !canRetry;
    this.continueButton.hidden = !hasSession;
    this.sessionComposerElement.hidden = !hasSession;

    this.cancelButton.disabled = controlsDisabled;
    this.retryButton.disabled = controlsDisabled;
    this.continueButton.disabled = controlsDisabled;
    this.sessionDraftInput.disabled = controlsDisabled || !hasSession;
    this.sessionSendButton.disabled = controlsDisabled || !hasSession;

    if (!hasSession) {
      this.sessionDraftInput.value = "";
    }
  }

  private renderArtifacts(taskEvents: TaskEvent[], task: Task): void {
    const artifacts = collectArtifacts(taskEvents, task);
    if (artifacts.length === 0) {
      this.artifactListElement.replaceChildren();
      this.artifactEmptyElement.hidden = false;
      return;
    }

    this.artifactEmptyElement.hidden = true;
    const rows = artifacts.slice(0, 20).map((artifact) => this.createArtifactRow(artifact).el());
    this.artifactListElement.replaceChildren(...rows);
  }

  private createTimelineRow(event: TaskEvent) {
    return H.create("li")
      .class("timeline__item")
      .append(
        H.span().class("timeline__type").text(event.type).el(),
        H.create("p").class("timeline__summary").text(event.summary).el(),
        H.span().class("timeline__time").text(formatClockTime(event.timestamp)).el(),
      );
  }

  private createArtifactRow(artifact: ArtifactSummary) {
    const metaParts = [artifact.kind, formatClockTime(artifact.timestamp)];
    if (typeof artifact.bytes === "number") {
      metaParts.push(formatBytes(artifact.bytes));
    }

    const preview = H.create("pre").class("artifact__preview").text(artifact.preview ?? "").el();
    preview.hidden = !artifact.preview;

    return H.create("li")
      .class("artifact")
      .append(
        H.strong().class("artifact__name").text(artifact.name).el(),
        H.create("p").class("artifact__meta").text(metaParts.join(" · ")).el(),
        preview,
      );
  }

  private async cancelActiveTask(): Promise<void> {
    const taskId = this.activeTaskId;
    if (!taskId || this.actionInFlight || this.sessionMessageInFlight) {
      return;
    }

    this.setInteractionState({
      actionInFlight: true,
      note: "Cancelling task...",
    });

    try {
      await this.client.cancelTask(taskId);
      this.actionNoteElement.textContent = "Cancellation request sent.";
    } catch (error) {
      this.actionNoteElement.textContent = `Cancel failed: ${normalizeError(error)}`;
    } finally {
      this.setInteractionState({
        actionInFlight: false,
      });
    }
  }

  private async retryActiveTask(): Promise<void> {
    const taskId = this.activeTaskId;
    if (!taskId || this.actionInFlight || this.sessionMessageInFlight) {
      return;
    }

    this.setInteractionState({
      actionInFlight: true,
      note: "Creating retry task...",
    });

    try {
      const response = await this.client.retryTask(taskId);
      this.pendingSelectedTaskId = response.task.id;
      this.actionNoteElement.textContent = `Retry task created: ${response.task.id}`;
    } catch (error) {
      this.actionNoteElement.textContent = `Retry failed: ${normalizeError(error)}`;
    } finally {
      this.setInteractionState({
        actionInFlight: false,
      });
    }
  }

  private continueInInbox(): void {
    if (this.actionInFlight || this.sessionMessageInFlight) {
      return;
    }

    const activeTask = this.getActiveTask();
    if (!activeTask) {
      this.actionNoteElement.textContent = "Selected task is no longer available.";
      return;
    }

    const sessionTarget = this.getActiveSessionTarget();
    if (!sessionTarget) {
      this.actionNoteElement.textContent = "Selected task has no linked session.";
      return;
    }

    dispatchContinueSessionIntent({
      sessionId: sessionTarget.sessionId,
      sourceTaskId: sessionTarget.task.id,
    });
    dispatchNavigateIntent({ appId: "inbox" });

    this.actionNoteElement.textContent =
      `Continuation prepared in Inbox for session ${sessionTarget.sessionId}.`;
  }

  private async sendMessageToSession(): Promise<void> {
    if (this.actionInFlight || this.sessionMessageInFlight) {
      return;
    }

    if (!this.getActiveTask()) {
      return;
    }

    const sessionTarget = this.getActiveSessionTarget();
    if (!sessionTarget) {
      this.actionNoteElement.textContent = "Selected task has no linked session.";
      return;
    }

    const draft = this.sessionDraftInput.value.trim();
    if (!draft) {
      this.sessionDraftInput.focus();
      return;
    }

    this.setInteractionState({
      sessionMessageInFlight: true,
      note: `Sending message to session ${sessionTarget.sessionId}...`,
    });

    try {
      const response = await this.client.createTask({
        prompt: draft,
        continueSessionId: sessionTarget.sessionId,
        continueSessionCwd: sessionTarget.task.externalSessionCwd,
      });
      this.pendingSelectedTaskId = response.task.id;
      this.sessionDraftInput.value = "";
      this.actionNoteElement.textContent = response.task.blockedByApprovalId
        ? `Message sent as ${response.task.id}, waiting for approval (${response.task.blockedByApprovalId}).`
        : `Message sent as ${response.task.id}.`;
    } catch (error) {
      this.actionNoteElement.textContent = `Send failed: ${normalizeError(error)}`;
    } finally {
      this.setInteractionState({
        sessionMessageInFlight: false,
      });
    }
  }

  private toggleReadAloud(): void {
    if (this.readAloudActive) {
      this.stopReadAloud();
      return;
    }

    if (!canUseSpeechSynthesis()) {
      this.actionNoteElement.textContent = "Read aloud is not available in this browser.";
      return;
    }

    const taskId = this.activeTaskId;
    if (!taskId) {
      return;
    }

    const task = this.getTask(taskId);
    if (!task) {
      return;
    }

    const text = buildReadAloudText(task);
    if (!text) {
      this.actionNoteElement.textContent = "No task text available to read aloud.";
      return;
    }

    this.stopReadAloud();

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.onend = () => {
      this.stopReadAloud(false);
    };
    utterance.onerror = () => {
      this.stopReadAloud(false);
      this.actionNoteElement.textContent = "Read aloud failed.";
    };

    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utterance);
    this.readAloudActive = true;
    this.readAloudTaskId = task.id;
    this.readAloudButton.textContent = "Stop Reading";
  }

  private stopReadAloud(cancelPlayback = true): void {
    if (cancelPlayback && canUseSpeechSynthesis()) {
      window.speechSynthesis.cancel();
    }
    this.readAloudActive = false;
    this.readAloudTaskId = undefined;
    this.readAloudButton.textContent = "Read Aloud";
  }
}

function collectArtifacts(events: TaskEvent[], task: Task): ArtifactSummary[] {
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

function mergeTaskEvents(primary: TaskEvent[], secondary: TaskEvent[]): TaskEvent[] {
  const merged = new Map<string, TaskEvent>();
  for (const event of secondary) {
    merged.set(event.id, event);
  }
  for (const event of primary) {
    merged.set(event.id, event);
  }
  return [...merged.values()].sort((left, right) => left.timestamp.localeCompare(right.timestamp));
}

function formatTaskUsage(task: Task): string | undefined {
  const totalTokens = readNumber(task.usageTotalTokens);
  if (typeof totalTokens !== "number" || totalTokens <= 0) {
    return undefined;
  }

  const inputTokens = readNumber(task.usageInputTokens) ?? 0;
  const cachedInputTokens = readNumber(task.usageCachedInputTokens) ?? 0;
  const outputTokens = readNumber(task.usageOutputTokens) ?? 0;
  const maxContextTokens = readNumber(task.usageMaxContextTokens);

  const parts = [
    `Tokens ${formatInteger(totalTokens)}`,
    `input ${formatInteger(inputTokens)}`,
    `output ${formatInteger(outputTokens)}`,
  ];

  if (cachedInputTokens > 0) {
    parts.push(`cached ${formatInteger(cachedInputTokens)}`);
  }

  if (typeof maxContextTokens === "number" && maxContextTokens > 0) {
    const percent = (totalTokens / maxContextTokens) * 100;
    const safePercent = Number.isFinite(percent) ? Math.max(0, percent) : 0;
    parts.unshift(
      `Context ${formatInteger(totalTokens)}/${formatInteger(maxContextTokens)} (${safePercent.toFixed(1)}%)`,
    );
  }

  return parts.join(" · ");
}

function buildReadAloudText(task: Task): string {
  const parts: string[] = [];
  const prompt = task.prompt.trim();
  if (prompt) {
    parts.push(prompt);
  }

  const summary = task.summary?.trim();
  if (summary) {
    parts.push(`Summary: ${summary}`);
  }

  return parts.join(". ");
}

function canUseSpeechSynthesis(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}
