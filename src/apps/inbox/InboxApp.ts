import type { ComposerCommand } from "../../../shared/task-routing";
import { normalizeProjectName, parseComposerCommand } from "../../../shared/task-routing";
import { H } from "../../helpers/h";
import { OverseerClient } from "../../system/overseer-client";
import type { AppPreferences } from "../../system/preferences";
import { PreferencesStore } from "../../system/preferences";
import type { OverseerState } from "../../system/overseer-store";
import { OverseerStore } from "../../system/overseer-store";
import type { AppView } from "../../system/common";
import { normalizeError, readString } from "../../system/ui-format";
import {
  dispatchContinueSessionIntent,
  dispatchNavigateIntent,
  dispatchOpenTaskIntent,
  onContinueSessionIntent,
} from "../../system/ui-intents";

interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: {
    transcript: string;
  };
}

interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

interface InboxEntryAction {
  label: string;
  onClick(): void;
}

interface InboxEventSummary {
  text: string;
  taskId: string;
  taskLabel?: string;
  sessionId?: string;
}

const NEW_PROJECT_OPTION_VALUE = "__new_project__";
const ENTRY_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

export class InboxApp implements AppView {
  readonly id = "inbox" as const;
  readonly title = "Inbox";
  readonly root: HTMLElement;

  private readonly streamElement: HTMLDivElement;
  private readonly draftInput: HTMLTextAreaElement;
  private readonly projectSelect: HTMLSelectElement;
  private readonly submitButton: HTMLButtonElement;
  private readonly voiceButton: HTMLButtonElement;
  private readonly voiceStatusElement: HTMLParagraphElement;
  private readonly connectionStatusElement: HTMLParagraphElement;
  private readonly abortController = new AbortController();

  private readonly recognition: SpeechRecognitionLike | undefined;

  private unsubscribeFromStore: (() => void) | undefined;
  private unsubscribeFromPreferences: (() => void) | undefined;
  private unsubscribeContinueIntent: (() => void) | undefined;

  private readonly knownEventIds = new Set<string>();
  private eventsPrimed = false;

  private readonly projectNames = new Set<string>();
  private selectedProjectName = "";
  private loadingProjects = false;
  private suppressProjectSelectChange = false;

  private preferences: AppPreferences;
  private submitting = false;
  private listening = false;

  constructor(
    private readonly client: OverseerClient,
    private readonly store: OverseerStore,
    private readonly preferencesStore: PreferencesStore,
  ) {
    this.preferences = this.preferencesStore.get();

    this.connectionStatusElement = H.create("p").class("inbox-status").text("Connecting to backend...").el();
    this.voiceStatusElement = H.create("p").class("inbox-voice-status").text("").el();

    this.streamElement = H.div().class("inbox-stream").el();
    this.appendEntry("overseer", "Ready. Submit a request to create a runtime task.");

    this.projectSelect = H.create("select")
      .class("inbox-composer__project")
      .on("change", () => {
        this.handleProjectSelectChange();
      })
      .el();
    this.renderProjectOptions();

    this.draftInput = H.create("textarea")
      .class("inbox-composer__input")
      .attr("name", "prompt")
      .attr("rows", "3")
      .attr("placeholder", "Describe task. Optional directive: @session:<id> ...")
      .el();

    this.voiceButton = H.button()
      .class("inbox-composer__voice")
      .attr("type", "button")
      .text("Voice")
      .on("click", () => {
        this.toggleListening();
      })
      .el();

    this.submitButton = H.button()
      .class("inbox-composer__send")
      .attr("type", "submit")
      .text("Create Task")
      .el();

    const actions = H.div().class("inbox-composer__actions").append(this.voiceButton, this.submitButton).el();
    const footer = H.div().class("inbox-composer__footer").append(this.projectSelect, actions).el();

    const composer = H.create("form")
      .class("inbox-composer")
      .append(this.draftInput, footer)
      .on(
        "submit",
        (event) => {
          event.preventDefault();
          void this.submitDraft();
        },
        { signal: this.abortController.signal },
      )
      .el();

    this.root = H.div()
      .class("app-view", "inbox-view")
      .append(this.connectionStatusElement, this.voiceStatusElement, this.streamElement, composer)
      .el();

    this.recognition = createSpeechRecognition();
    this.setupRecognition(this.recognition);
    this.renderVoiceState();

    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.renderConnection(state);
      this.renderRuntimeEvents(state);
    });

    this.unsubscribeFromPreferences = this.preferencesStore.subscribe((preferences) => {
      this.preferences = preferences;
      if (!preferences.speechInputEnabled) {
        this.stopListening();
      }
      this.renderVoiceState();
    });

    this.unsubscribeContinueIntent = onContinueSessionIntent((intent) => {
      this.prefillContinuation(intent.sessionId, intent.prompt, intent.sourceTaskId);
    });

    void this.loadProjects();
  }

  onActivate(): void {
    this.draftInput.focus();
  }

  dispose(): void {
    this.abortController.abort();
    this.unsubscribeFromStore?.();
    this.unsubscribeFromPreferences?.();
    this.unsubscribeContinueIntent?.();

    if (this.recognition && this.listening) {
      this.recognition.stop();
    }
  }

  private async submitDraft(): Promise<void> {
    if (this.submitting) {
      return;
    }

    const draft = this.draftInput.value.trim();
    if (!draft) {
      this.draftInput.focus();
      return;
    }

    const command = parseComposerCommand(draft, this.selectedProjectName);
    const prompt = command.prompt;
    const effectiveProjectName = command.sessionId ? undefined : command.projectName;

    if (!command.sessionId && !effectiveProjectName) {
      this.appendEntry(
        "overseer",
        "Set `Project name` or use `@session:<id>` continuation.",
      );
      this.projectSelect.focus();
      return;
    }

    this.stopListening();
    this.setComposerBusyState(true);

    this.appendEntry("operator", draft);

    try {
      const result = await this.client.createTask({
        prompt,
        continueSessionId: command.sessionId,
        projectName: effectiveProjectName,
      });

      if (result.task.blockedByApprovalId) {
        this.appendEntry(
          "overseer",
          `Task ${result.task.id} is waiting for approval (${result.task.blockedByApprovalId}). Open Approvals tab.`,
        );
      } else {
        const sessionText = command.sessionId ? ` continuing session ${command.sessionId}` : "";
        const projectText = effectiveProjectName ? ` in project ${effectiveProjectName}` : "";
        this.appendEntry("overseer", `Task ${result.task.id} created${sessionText}${projectText}.`);
      }

      if (effectiveProjectName) {
        this.projectNames.add(effectiveProjectName);
        this.selectedProjectName = effectiveProjectName;
      }

      this.draftInput.value = "";
      this.renderProjectOptions();
    } catch (error) {
      const message = normalizeError(error);
      this.appendEntry("overseer", `Failed to create task: ${message}`);
    } finally {
      this.setComposerBusyState(false);
      this.draftInput.focus();
    }
  }

  private renderConnection(state: OverseerState): void {
    const connectionStatus = getInboxConnectionStatus(state);
    this.connectionStatusElement.textContent = connectionStatus.text;
    this.connectionStatusElement.className = connectionStatus.className;
  }

  private async loadProjects(): Promise<void> {
    if (this.loadingProjects) {
      return;
    }

    this.loadingProjects = true;
    this.projectSelect.disabled = true;

    try {
      const projects = await this.client.listProjects();
      this.projectNames.clear();
      for (const project of projects) {
        const normalized = normalizeProjectName(project);
        if (!normalized) {
          continue;
        }
        this.projectNames.add(normalized);
      }
    } catch (error) {
      this.appendEntry("overseer", `Failed to load project list: ${normalizeError(error)}`);
    } finally {
      this.loadingProjects = false;
      this.renderProjectOptions();
    }
  }

  private renderProjectOptions(): void {
    const options: HTMLOptionElement[] = [];

    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = "Project name";
    options.push(emptyOption);

    const sortedProjects = [...this.projectNames].sort((left, right) => left.localeCompare(right));
    for (const project of sortedProjects) {
      const option = document.createElement("option");
      option.value = project;
      option.textContent = project;
      options.push(option);
    }

    const createOption = document.createElement("option");
    createOption.value = NEW_PROJECT_OPTION_VALUE;
    createOption.textContent = "New project...";
    options.push(createOption);

    this.suppressProjectSelectChange = true;
    this.projectSelect.replaceChildren(...options);
    this.projectSelect.value = this.selectedProjectName || "";
    this.suppressProjectSelectChange = false;
    this.projectSelect.disabled = this.submitting || this.loadingProjects;
  }

  private handleProjectSelectChange(): void {
    if (this.suppressProjectSelectChange) {
      return;
    }

    const selectedValue = this.projectSelect.value;
    if (selectedValue !== NEW_PROJECT_OPTION_VALUE) {
      this.selectedProjectName = selectedValue;
      return;
    }

    const rawName = window.prompt("New project name");
    const normalizedName = normalizeProjectName(rawName ?? "");
    if (!normalizedName) {
      this.renderProjectOptions();
      return;
    }

    this.projectNames.add(normalizedName);
    this.selectedProjectName = normalizedName;
    this.renderProjectOptions();
  }

  private prefillContinuation(sessionId: string, _prompt: string | undefined, sourceTaskId: string | undefined): void {
    this.draftInput.value = `@session:${sessionId} `;
    this.selectedProjectName = "";
    this.renderProjectOptions();

    const fromTask = sourceTaskId ? ` from ${sourceTaskId}` : "";
    this.appendEntry("overseer", `Prepared continuation${fromTask} for session ${sessionId}.`);

    if (!this.submitting) {
      this.draftInput.focus();
      this.draftInput.setSelectionRange(this.draftInput.value.length, this.draftInput.value.length);
    }
  }

  private appendEntry(
    source: "operator" | "overseer",
    text: string,
    options: { actions?: InboxEntryAction[]; timestamp?: string; prefix?: string } = {},
  ): void {
    const candidateTimestamp = options.timestamp
      ? new Date(options.timestamp)
      : undefined;
    const timestampValue = candidateTimestamp && !Number.isNaN(candidateTimestamp.getTime())
      ? candidateTimestamp
      : new Date();
    const timestamp = ENTRY_TIME_FORMATTER.format(timestampValue);

    const displayText = options.prefix ? `${options.prefix}: ${text}` : text;
    const message = H.create("p").class("inbox-entry__message").text(displayText).attr("title", displayText).el();
    const actions = options.actions && options.actions.length > 0
      ? H.div()
          .class("inbox-entry__actions")
          .append(...options.actions.map((action) =>
            H.button()
              .class("inbox-entry__action")
              .attr("type", "button")
              .text(action.label)
              .on("click", () => {
                action.onClick();
              })
              .el()))
          .el()
      : undefined;
    const meta = H.span().class("inbox-entry__meta").text(timestamp).el();

    const entry = H.create("article")
      .class("inbox-entry", source === "operator" ? "inbox-entry--operator" : "inbox-entry--overseer")
      .append(meta, message, actions)
      .el();

    this.streamElement.prepend(entry);

    if (source === "overseer" && this.preferences.speechPlaybackEnabled) {
      speakText(displayText);
    }
  }

  private renderRuntimeEvents(state: OverseerState): void {
    if (!this.eventsPrimed) {
      for (const event of state.events) {
        this.knownEventIds.add(event.id);
      }
      this.eventsPrimed = true;
      return;
    }

    const taskOrder = new Map<string, number>();
    for (const [index, task] of state.tasks.entries()) {
      taskOrder.set(task.id, index);
    }

    const unseenEvents = state.events
      .filter((event) => !this.knownEventIds.has(event.id))
      .sort((left, right) => compareEventsForRender(left, right, taskOrder));

    for (const event of unseenEvents) {
      this.knownEventIds.add(event.id);

      const summary = toInboxSummary(event, state.tasks);
      if (!summary) {
        continue;
      }

      const actions: InboxEntryAction[] = [
        {
          label: "Open",
          onClick: () => {
            this.openTask(summary.taskId);
          },
        },
      ];

      if (summary.sessionId) {
        actions.push({
          label: "Message",
          onClick: () => {
            this.messageTask(summary.taskId, summary.sessionId ?? "");
          },
        });
      }

      const entryOptions: { actions?: InboxEntryAction[]; timestamp?: string; prefix?: string } = {
        actions,
        timestamp: event.timestamp,
      };
      if (summary.taskLabel) {
        entryOptions.prefix = summary.taskLabel;
      }
      this.appendEntry("overseer", summary.text, entryOptions);
    }
  }

  private setupRecognition(recognition: SpeechRecognitionLike | undefined): void {
    if (!recognition) {
      return;
    }

    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = navigator.language || "en-US";

    recognition.onresult = (event) => {
      const transcript = readTranscript(event).trim();
      if (!transcript) {
        return;
      }

      this.draftInput.value = transcript;
    };

    recognition.onerror = (event) => {
      this.listening = false;
      this.voiceStatusElement.textContent = `Voice input error: ${event.error ?? "unknown"}`;
      this.renderVoiceState();
    };

    recognition.onend = () => {
      this.listening = false;
      this.renderVoiceState();
    };
  }

  private toggleListening(): void {
    if (!this.recognition || !this.preferences.speechInputEnabled || this.submitting) {
      return;
    }

    if (this.listening) {
      this.stopListening();
      this.renderVoiceState();
      return;
    }

    try {
      this.recognition.start();
      this.listening = true;
      this.voiceStatusElement.textContent = "Listening... Tap Voice again to stop.";
      this.renderVoiceState();
    } catch {
      this.listening = false;
      this.voiceStatusElement.textContent = "Voice input could not start in this browser tab.";
      this.renderVoiceState();
    }
  }

  private stopListening(): void {
    if (this.recognition && this.listening) {
      this.recognition.stop();
    }

    this.listening = false;
  }

  private setComposerBusyState(isBusy: boolean): void {
    this.submitting = isBusy;
    this.draftInput.disabled = isBusy;
    this.projectSelect.disabled = isBusy || this.loadingProjects;
    this.submitButton.disabled = isBusy;
    this.renderVoiceState();
  }

  private renderVoiceState(): void {
    const inputEnabled = this.preferences.speechInputEnabled;
    const recognitionAvailable = !!this.recognition;

    this.voiceButton.disabled = !recognitionAvailable || !inputEnabled || this.submitting;

    if (!recognitionAvailable) {
      this.voiceStatusElement.textContent = "Voice dictation is not available in this browser.";
      this.voiceButton.textContent = "Voice";
      return;
    }

    if (!inputEnabled) {
      this.voiceStatusElement.textContent = "Voice dictation is disabled in Settings.";
      this.voiceButton.textContent = "Voice";
      return;
    }

    this.voiceButton.textContent = this.listening ? "Stop Voice" : "Voice";

    if (!this.listening && this.voiceStatusElement.textContent?.startsWith("Listening")) {
      this.voiceStatusElement.textContent = "Voice dictation ready.";
    }

    if (!this.voiceStatusElement.textContent) {
      this.voiceStatusElement.textContent = "Voice dictation ready.";
    }
  }

  private openTask(taskId: string): void {
    dispatchOpenTaskIntent({ taskId });
    dispatchNavigateIntent({ appId: "task-detail" });
  }

  private messageTask(taskId: string, sessionId: string): void {
    dispatchContinueSessionIntent({
      sessionId,
      sourceTaskId: taskId,
    });
  }
}

function createSpeechRecognition(): SpeechRecognitionLike | undefined {
  const speechWindow = window as typeof window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };

  const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  if (!Recognition) {
    return undefined;
  }

  return new Recognition();
}

function readTranscript(event: SpeechRecognitionEventLike): string {
  let transcript = "";

  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const result = event.results[index];
    if (!result) {
      continue;
    }

    const alternative = result[0];
    if (!alternative) {
      continue;
    }

    transcript += alternative.transcript;
  }

  return transcript;
}

function toInboxSummary(
  event: OverseerState["events"][number],
  tasks: readonly OverseerState["tasks"][number][],
): InboxEventSummary | undefined {
  const text = summarizeInboxEvent(event);
  if (!text) {
    return undefined;
  }

  const linkedTask = tasks.find((task) => task.id === event.taskId);
  const sessionId = linkedTask?.externalSessionId ?? readString(event.payload?.["externalSessionId"]);
  const summary: InboxEventSummary = {
    text,
    taskId: event.taskId,
  };

  const taskLabel = buildTaskLabel(linkedTask);
  if (taskLabel) {
    summary.taskLabel = taskLabel;
  }

  if (sessionId) {
    summary.sessionId = sessionId;
  }

  if (!summary.taskLabel) {
    summary.text = `${event.taskId}: ${summary.text}`;
  }

  return summary;
}

function speakText(text: string): void {
  if (!("speechSynthesis" in window)) {
    return;
  }

  if (!text.trim()) {
    return;
  }

  const utterance = new SpeechSynthesisUtterance(text.slice(0, 220));
  utterance.rate = 1;
  utterance.pitch = 1;

  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function getInboxConnectionStatus(state: OverseerState): {
  text: string;
  className: string;
} {
  if (state.connected) {
    return {
      text: "Backend connected. Live task updates enabled.",
      className: "inbox-status inbox-status--connected",
    };
  }

  if (state.connectionError) {
    return {
      text: `Backend disconnected: ${state.connectionError}`,
      className: "inbox-status inbox-status--error",
    };
  }

  return {
    text: "Connecting to backend...",
    className: "inbox-status",
  };
}

function summarizeInboxEvent(event: OverseerState["events"][number]): string | undefined {
  switch (event.type) {
    case "approval.requested":
      return "Needs approval. Review it in the Approvals tab.";
    case "approval.resolved":
      return "Approval resolved.";
    case "task.created":
      return "Queued.";
    case "task.assigned":
      return `Assigned: ${event.summary}`;
    case "tool.started":
      return `Running: ${event.summary}`;
    case "tool.completed":
    case "message":
    case "task.completed":
      return event.summary;
    case "worker.status_changed":
      return readString(event.payload?.["status"]) === "busy" ? "Worker is busy." : undefined;
    case "task.failed":
      return `Failed: ${event.summary}`;
    case "artifact.created":
      return "Produced an artifact. Open Task Detail to inspect it.";
    default:
      return undefined;
  }
}

function buildTaskLabel(task: OverseerState["tasks"][number] | undefined): string | undefined {
  if (!task) {
    return undefined;
  }

  return `${task.id} · ${task.status} · ${task.title}`;
}

function compareEventsForRender(
  left: OverseerState["events"][number],
  right: OverseerState["events"][number],
  taskOrder: ReadonlyMap<string, number>,
): number {
  const leftRank = taskOrder.get(left.taskId) ?? Number.MAX_SAFE_INTEGER;
  const rightRank = taskOrder.get(right.taskId) ?? Number.MAX_SAFE_INTEGER;
  if (leftRank !== rightRank) {
    return rightRank - leftRank;
  }

  const byTime = left.timestamp.localeCompare(right.timestamp);
  if (byTime !== 0) {
    return byTime;
  }

  return parseEventOrder(left.id) - parseEventOrder(right.id);
}

function parseEventOrder(eventId: string): number {
  const match = eventId.match(/^event-(\d+)$/);
  if (!match) {
    return Number.MAX_SAFE_INTEGER;
  }

  const parsed = Number.parseInt(match[1] ?? "", 10);
  if (!Number.isFinite(parsed)) {
    return Number.MAX_SAFE_INTEGER;
  }

  return parsed;
}
