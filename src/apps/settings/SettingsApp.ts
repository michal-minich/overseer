import type { CodexSessionSummary } from "../../../shared/protocol";
import { H } from "../../helpers/h";
import { NotificationCenter } from "../../system/notification-center";
import { OverseerClient } from "../../system/overseer-client";
import type { AppPreferences } from "../../system/preferences";
import { PreferencesStore } from "../../system/preferences";
import type { AppView } from "../../system/common";
import { clearApiBaseUrl, normalizeApiBaseUrl, saveApiBaseUrl } from "../../system/api-base";
import { formatDateTime, normalizeError } from "../../system/ui-format";
import { dispatchContinueSessionIntent, dispatchNavigateIntent } from "../../system/ui-intents";

export class SettingsApp implements AppView {
  readonly id = "settings" as const;
  readonly title = "Settings";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly permissionStateElement: HTMLSpanElement;
  private readonly notificationsToggle: HTMLInputElement;
  private readonly speechPlaybackToggle: HTMLInputElement;
  private readonly speechInputToggle: HTMLInputElement;
  private readonly sessionSelectElement: HTMLSelectElement;
  private readonly sessionStatusElement: HTMLParagraphElement;
  private readonly refreshSessionsButton: HTMLButtonElement;
  private readonly importSessionButton: HTMLButtonElement;
  private readonly continueSessionButton: HTMLButtonElement;
  private readonly resetToRealButton: HTMLButtonElement;
  private readonly apiBaseInput: HTMLInputElement;
  private readonly apiBaseStatusElement: HTMLParagraphElement;
  private readonly applyApiBaseButton: HTMLButtonElement;
  private readonly resetApiBaseButton: HTMLButtonElement;

  private unsubscribeFromPreferences: (() => void) | undefined;

  private sessions: CodexSessionSummary[] = [];
  private loadingSessions = false;
  private importingSession = false;
  private resettingState = false;

  constructor(
    private readonly preferences: PreferencesStore,
    private readonly notificationCenter: NotificationCenter,
    private readonly client: OverseerClient,
  ) {
    const heading = H.create("h2").class("section-title").text("Settings").el();
    this.hintElement = H.create("p")
      .class("section-hint")
      .text("Primary path uses Codex subscription. Approvals are disabled by default.")
      .el();

    const runtimeSection = H.create("section")
      .class("settings-card")
      .append(
        H.strong().class("settings-card__title").text("Runtime mode").el(),
        this.makeReadOnlyLine("Primary", "Codex via ChatGPT subscription"),
        this.makeReadOnlyLine("Optional", "Agents API worker path (needs OPENAI_API_KEY)"),
        this.makeReadOnlyLine("Approvals", "Disabled by default (full autonomy)"),
      )
      .el();

    this.permissionStateElement = H.span().class("settings-meta").text(this.renderPermissionText()).el();

    const requestPermissionButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Request Browser Notifications")
      .on("click", () => {
        void this.requestNotificationPermission();
      })
      .el();

    this.notificationsToggle = this.makeToggleInput();
    this.speechPlaybackToggle = this.makeToggleInput();
    this.speechInputToggle = this.makeToggleInput();

    this.notificationsToggle.addEventListener("change", () => {
      this.preferences.update({ notificationsEnabled: this.notificationsToggle.checked });
    });

    this.speechPlaybackToggle.addEventListener("change", () => {
      this.preferences.update({ speechPlaybackEnabled: this.speechPlaybackToggle.checked });
    });

    this.speechInputToggle.addEventListener("change", () => {
      this.preferences.update({ speechInputEnabled: this.speechInputToggle.checked });
    });

    const uxSection = H.create("section")
      .class("settings-card")
      .append(
        H.strong().class("settings-card__title").text("Notifications and Voice").el(),
        this.makeChoiceRow(this.notificationsToggle, "Enable browser notifications for approvals and completions"),
        this.makeChoiceRow(this.speechPlaybackToggle, "Read overseer responses aloud"),
        this.makeChoiceRow(this.speechInputToggle, "Enable voice dictation in Inbox"),
        requestPermissionButton,
        this.permissionStateElement,
      )
      .el();

    this.sessionSelectElement = H.create("select").class("settings-select").el();

    this.refreshSessionsButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Refresh Codex Sessions")
      .on("click", () => {
        void this.loadSessions();
      })
      .el();

    this.importSessionButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Import Selected Session")
      .on("click", () => {
        void this.importSelectedSession();
      })
      .el();

    this.continueSessionButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Continue in Inbox")
      .on("click", () => {
        this.continueSelectedSession();
      })
      .el();

    this.resetToRealButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Reset to Real History")
      .on("click", () => {
        void this.resetToRealHistory();
      })
      .el();

    this.sessionStatusElement = H.create("p")
      .class("settings-meta")
      .text("Load sessions to import existing VS Code Codex history.")
      .el();

    const codexSessionSection = H.create("section")
      .class("settings-card")
      .append(
        H.strong().class("settings-card__title").text("Codex Session Import").el(),
        H.create("p")
          .class("settings-meta")
          .text("Import previous Codex sessions, then continue in Inbox with @session:<id> <prompt>.")
          .el(),
        this.sessionSelectElement,
        H.div()
          .class("settings-inline-actions")
          .append(this.refreshSessionsButton, this.importSessionButton, this.continueSessionButton, this.resetToRealButton)
          .el(),
        this.sessionStatusElement,
      )
      .el();

    this.apiBaseInput = H.create("input")
      .class("settings-input")
      .attr("type", "text")
      .attr("placeholder", "https://your-backend.example.com/api or /api")
      .el();

    this.applyApiBaseButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Apply API URL")
      .on("click", () => {
        this.applyApiBaseUrl();
      })
      .el();

    this.resetApiBaseButton = H.button()
      .class("settings-action")
      .attr("type", "button")
      .text("Reset API URL")
      .on("click", () => {
        this.resetApiBaseUrl();
      })
      .el();

    this.apiBaseStatusElement = H.create("p")
      .class("settings-meta")
      .text("Set backend API URL for mobile/Vercel access.")
      .el();

    const apiBaseSection = H.create("section")
      .class("settings-card")
      .append(
        H.strong().class("settings-card__title").text("Backend API").el(),
        H.create("p")
          .class("settings-meta")
          .text("Use full URL for remote backend, or keep /api for same-origin proxy.")
          .el(),
        this.apiBaseInput,
        H.div().class("settings-inline-actions").append(this.applyApiBaseButton, this.resetApiBaseButton).el(),
        this.apiBaseStatusElement,
      )
      .el();

    this.root = H.div()
      .class("app-view", "settings-view")
      .append(heading, this.hintElement, runtimeSection, uxSection, codexSessionSection, apiBaseSection)
      .el();

    this.unsubscribeFromPreferences = this.preferences.subscribe((nextPreferences) => {
      this.render(nextPreferences);
    });

    this.renderSessionControls();
    this.apiBaseInput.value = this.client.getBasePath();
    void this.loadSessions();
  }

  dispose(): void {
    this.unsubscribeFromPreferences?.();
  }

  private render(preferences: AppPreferences): void {
    this.notificationsToggle.checked = preferences.notificationsEnabled;
    this.speechPlaybackToggle.checked = preferences.speechPlaybackEnabled;
    this.speechInputToggle.checked = preferences.speechInputEnabled;
    this.permissionStateElement.textContent = this.renderPermissionText();
  }

  private async requestNotificationPermission(): Promise<void> {
    const result = await this.notificationCenter.requestPermission();
    if (result === "granted") {
      this.hintElement.textContent = "Notification permission granted.";
      return;
    }

    if (result === "denied") {
      this.hintElement.textContent = "Notification permission denied in browser settings.";
      return;
    }

    if (result === "unsupported") {
      this.hintElement.textContent = "Notifications are not supported in this browser.";
      return;
    }

    this.hintElement.textContent = "Notification permission was dismissed.";
  }

  private async loadSessions(): Promise<void> {
    if (this.loadingSessions) {
      return;
    }

    this.loadingSessions = true;
    this.sessionStatusElement.textContent = "Loading sessions...";
    this.renderSessionControls();

    try {
      this.sessions = await this.client.listCodexSessions(50);
      if (this.sessions.length === 0) {
        this.sessionStatusElement.textContent = "No local Codex sessions found.";
      } else {
        this.sessionStatusElement.textContent = `${this.sessions.length} sessions loaded.`;
      }
    } catch (error) {
      this.sessionStatusElement.textContent = `Failed to load sessions: ${normalizeError(error)}`;
      this.sessions = [];
    } finally {
      this.loadingSessions = false;
      this.renderSessionControls();
    }
  }

  private async importSelectedSession(): Promise<void> {
    if (this.importingSession) {
      return;
    }

    const sessionId = this.sessionSelectElement.value.trim();
    if (!sessionId) {
      this.sessionStatusElement.textContent = "Select a Codex session first.";
      return;
    }

    this.importingSession = true;
    this.sessionStatusElement.textContent = "Importing session...";
    this.renderSessionControls();

    try {
      const result = await this.client.importCodexSession(sessionId);
      this.sessionStatusElement.textContent = `Imported as task ${result.task.id}. You can continue with @session:${sessionId} <prompt>.`;
    } catch (error) {
      this.sessionStatusElement.textContent = `Import failed: ${normalizeError(error)}`;
    } finally {
      this.importingSession = false;
      this.renderSessionControls();
    }
  }

  private renderSessionControls(): void {
    const options = this.sessions.map((session) => {
      const option = document.createElement("option");
      option.value = session.id;
      const source = session.source ?? "unknown";
      option.textContent = `${session.title} · ${source} · ${formatDateTime(session.updatedAt)}`;
      return option;
    });

    this.sessionSelectElement.replaceChildren(...options);
    this.sessionSelectElement.disabled = this.loadingSessions || this.sessions.length === 0 || this.importingSession;

    this.refreshSessionsButton.disabled = this.loadingSessions || this.importingSession;
    this.importSessionButton.disabled = this.loadingSessions || this.importingSession || this.sessions.length === 0;
    this.continueSessionButton.disabled = this.loadingSessions || this.importingSession || this.sessions.length === 0;
    this.resetToRealButton.disabled = this.loadingSessions || this.importingSession || this.resettingState;
  }

  private continueSelectedSession(): void {
    const sessionId = this.sessionSelectElement.value.trim();
    if (!sessionId) {
      this.sessionStatusElement.textContent = "Select a Codex session first.";
      return;
    }

    dispatchContinueSessionIntent({ sessionId });
    dispatchNavigateIntent({ appId: "inbox" });
    this.sessionStatusElement.textContent = `Continuation prepared in Inbox for session ${sessionId}.`;
  }

  private async resetToRealHistory(): Promise<void> {
    if (this.resettingState) {
      return;
    }

    this.resettingState = true;
    this.sessionStatusElement.textContent = "Resetting runtime state and importing recent Codex sessions...";
    this.renderSessionControls();

    try {
      const response = await this.client.resetState(true, 50);
      const taskCount = response.snapshot.tasks.length;
      this.sessionStatusElement.textContent = `Reset complete: imported ${response.importedCount} sessions (${taskCount} tasks now in state).`;
      await this.loadSessions();
    } catch (error) {
      this.sessionStatusElement.textContent = `Reset failed: ${normalizeError(error)}`;
    } finally {
      this.resettingState = false;
      this.renderSessionControls();
    }
  }

  private applyApiBaseUrl(): void {
    const candidate = this.apiBaseInput.value;
    const normalized = normalizeApiBaseUrl(candidate);

    if (!normalized) {
      this.apiBaseStatusElement.textContent = "Invalid API URL. Use /api or absolute http(s) URL.";
      return;
    }

    saveApiBaseUrl(normalized);
    this.apiBaseStatusElement.textContent = `Saved API URL: ${normalized}. Reloading...`;
    window.location.reload();
  }

  private resetApiBaseUrl(): void {
    clearApiBaseUrl();
    this.apiBaseStatusElement.textContent = "API URL reset to default. Reloading...";
    window.location.reload();
  }

  private renderPermissionText(): string {
    const permission = this.notificationCenter.getPermission();
    if (permission === "unsupported") {
      return "Browser notification API is not available.";
    }

    if (permission === "granted") {
      return "Notification permission: granted";
    }

    if (permission === "denied") {
      return "Notification permission: denied";
    }

    return "Notification permission: default";
  }

  private makeReadOnlyLine(label: string, value: string): HTMLElement {
    const labelElement = H.span().class("settings-readonly__label").text(label).el();
    const valueElement = H.span().class("settings-readonly__value").text(value).el();
    return H.div().class("settings-readonly").append(labelElement, valueElement).el();
  }

  private makeToggleInput(): HTMLInputElement {
    return H.create("input").attr("type", "checkbox").el();
  }

  private makeChoiceRow(input: HTMLInputElement, label: string): HTMLLabelElement {
    input.classList.add("settings-choice__input");
    return H.create("label")
      .class("settings-choice")
      .append(input, H.span().text(label).el())
      .el();
  }
}
