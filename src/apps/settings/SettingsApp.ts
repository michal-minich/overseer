import type { AvailableModelOption, CodexSessionSummary } from "../../../shared/protocol";
import { H } from "../../helpers/h";
import { NotificationCenter } from "../../system/NotificationCenter";
import { OverseerClient } from "../../system/OverseerClient";
import { OverseerStore } from "../../system/OverseerStore";
import type { AppPreferences } from "../../system/PreferencesStore";
import { PreferencesStore } from "../../system/PreferencesStore";
import type { AppView } from "../../system/common";
import { clearApiBaseUrl, saveApiBaseUrl } from "../../system/api-base";
import { refreshSnapshot } from "../../system/snapshot-refresh";
import { normalizeError } from "../../system/ui-format";
import { dispatchContinueSessionIntent, dispatchNavigateIntent } from "../../system/ui-intents";
import { createSettingsElements } from "./settings";
import {
  buildSettingsApiControlsState,
  buildSettingsMemoryPromptControlsState,
  buildSettingsExecutionDefaultsRenderState,
  buildSettingsPasswordControlsState,
  buildSettingsProjectRootsControlsState,
  buildSettingsRateLimitControlsState,
  buildSettingsSessionControlsState,
  shouldSubmitSettingsPasswordFormWithKey,
  describeNotificationPermission,
  describeNotificationPermissionRequestResult,
  describeSettingsAuthStatus,
  describeSettingsAuthStatusLoadFailure,
  describeSettingsAuthStatusLoadStart,
  describeSettingsPasswordChangeFailure,
  describeSettingsPasswordChangeStart,
  describeSettingsPasswordChangeSuccess,
  describeSettingsPasswordValidationError,
  describeSettingsProjectRootsLoadFailure,
  describeSettingsProjectRootsLoadResult,
  describeSettingsProjectRootsLoadStart,
  describeSettingsProjectRootsSaveFailure,
  describeSettingsProjectRootsSaveStart,
  describeSettingsProjectRootsSaveSuccess,
  describeSettingsSessionContinuationPrepared,
  describeSettingsSessionImportFailure,
  describeSettingsSessionImportStart,
  describeSettingsSessionImportSuccess,
  describeSettingsSessionLoadFailure,
  describeSettingsSessionLoadResult,
  describeSettingsSessionLoadStart,
  describeSettingsSessionResetFailure,
  describeSettingsSessionResetStart,
  describeSettingsSessionResetSuccess,
  describeSettingsSessionSelectionRequired,
  describeSettingsRateLimitLoadFailure,
  describeSettingsRateLimitLoadStart,
  describeSettingsRateLimitSaveFailure,
  describeSettingsRateLimitSaveStart,
  describeSettingsRateLimitStatus,
  describeSettingsMemoryPromptSaveFailure,
  describeSettingsMemoryPromptSaveStart,
  describeSettingsMemoryPromptSaveSuccess,
  describeSettingsStateReloadFailure,
  describeSettingsStateReloadStart,
  describeSettingsStateReloadSuccess,
  describeSettingsVoiceInputAvailability,
  parseProjectRootsInput,
  parseProjectTodoFilePathInput,
  parseRateLimitThresholdInput,
  resolveApiBaseApply,
  resolveSettingsSessionSelection,
  SETTINGS_API_BASE_HINT_TEXT,
  SETTINGS_AUTH_STATUS_INITIAL_TEXT,
  SETTINGS_HINT_TEXT,
  SETTINGS_MEMORY_PROMPT_INITIAL_TEXT,
  SETTINGS_PASSWORD_INITIAL_TEXT,
  SETTINGS_PROJECT_ROOTS_INITIAL_TEXT,
  SETTINGS_RATE_LIMIT_INITIAL_TEXT,
  SETTINGS_SESSION_INITIAL_TEXT,
} from "./settings";

const RATE_LIMIT_STATUS_REFRESH_INTERVAL_MS = 60 * 1000;

export class SettingsApp implements AppView {
  readonly id = "settings" as const;
  readonly title = "Settings";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly runtimeAuthStatusElement: HTMLSpanElement;
  private readonly permissionStateElement: HTMLSpanElement;
  private readonly notificationsToggle: HTMLInputElement;
  private readonly speechPlaybackToggle: HTMLInputElement;
  private readonly speechInputToggle: HTMLInputElement;
  private readonly taskApprovalsToggle: HTMLInputElement;
  private readonly voiceInputStatusElement: HTMLParagraphElement;
  private readonly defaultModelSelect: HTMLSelectElement;
  private readonly defaultReasoningEffortSelect: HTMLSelectElement;
  private readonly executionDefaultsStatusElement: HTMLParagraphElement;
  private readonly missionMemoryPromptTextarea: HTMLTextAreaElement;
  private readonly taskMemoryPromptTextarea: HTMLTextAreaElement;
  private readonly saveMemoryPromptsButton: HTMLButtonElement;
  private readonly memoryPromptsStatusElement: HTMLParagraphElement;
  private readonly currentPasswordInput: HTMLInputElement;
  private readonly newPasswordInput: HTMLInputElement;
  private readonly changePasswordButton: HTMLButtonElement;
  private readonly passwordStatusElement: HTMLParagraphElement;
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
  private readonly reloadStateButton: HTMLButtonElement;
  private readonly projectRootsTextarea: HTMLTextAreaElement;
  private readonly projectTodoFilePathInput: HTMLInputElement;
  private readonly projectRootsStatusElement: HTMLParagraphElement;
  private readonly saveProjectRootsButton: HTMLButtonElement;
  private readonly requestPermissionButton: HTMLButtonElement;
  private readonly fiveHourRateLimitInput: HTMLInputElement;
  private readonly weeklyRateLimitInput: HTMLInputElement;
  private readonly saveRateLimitGuardrailsButton: HTMLButtonElement;
  private readonly rateLimitStatusElement: HTMLParagraphElement;

  private unsubscribeFromPreferences: (() => void) | undefined;
  private rateLimitRefreshIntervalId: number | undefined;
  private preferenceSnapshot: AppPreferences;

  private sessions: CodexSessionSummary[] = [];
  private availableModels: AvailableModelOption[] = [];
  private selectedSessionId = "";
  private changingPassword = false;
  private loadingSessions = false;
  private importingSession = false;
  private resettingState = false;
  private reloadingState = false;
  private loadingProjectRoots = false;
  private savingProjectRoots = false;
  private loadingAvailableModels = false;
  private loadingRateLimits = false;
  private savingRateLimits = false;
  private loadingAuthStatus = false;
  private memoryPromptsDirty = false;
  private savingMemoryPrompt = false;

  constructor(
    private readonly preferences: PreferencesStore,
    private readonly notificationCenter: NotificationCenter,
    private readonly client: OverseerClient,
    private readonly store: OverseerStore,
  ) {
    this.preferenceSnapshot = this.preferences.get();
    const elements = createSettingsElements({
      hintText: SETTINGS_HINT_TEXT,
      authStatusText: SETTINGS_AUTH_STATUS_INITIAL_TEXT,
      permissionText: describeNotificationPermission(this.notificationCenter.getPermission()),
      passwordStatusText: SETTINGS_PASSWORD_INITIAL_TEXT,
      sessionStatusText: SETTINGS_SESSION_INITIAL_TEXT,
      apiBaseStatusText: SETTINGS_API_BASE_HINT_TEXT,
      projectRootsStatusText: SETTINGS_PROJECT_ROOTS_INITIAL_TEXT,
      rateLimitStatusText: SETTINGS_RATE_LIMIT_INITIAL_TEXT,
      memoryPromptsStatusText: SETTINGS_MEMORY_PROMPT_INITIAL_TEXT,
      voiceInputStatusText: describeSettingsVoiceInputAvailability(hasSpeechRecognitionSupport()),
      executionDefaultsStatusText: "Loading execution defaults...",
    });

    this.root = elements.root;
    this.hintElement = elements.hintElement;
    this.runtimeAuthStatusElement = elements.runtimeAuthStatusElement;
    this.permissionStateElement = elements.permissionStateElement;
    this.notificationsToggle = elements.notificationsToggle;
    this.speechPlaybackToggle = elements.speechPlaybackToggle;
    this.speechInputToggle = elements.speechInputToggle;
    this.taskApprovalsToggle = elements.taskApprovalsToggle;
    this.voiceInputStatusElement = elements.voiceInputStatusElement;
    this.defaultModelSelect = elements.defaultModelSelect;
    this.defaultReasoningEffortSelect = elements.defaultReasoningEffortSelect;
    this.executionDefaultsStatusElement = elements.executionDefaultsStatusElement;
    this.missionMemoryPromptTextarea = elements.missionMemoryPromptTextarea;
    this.taskMemoryPromptTextarea = elements.taskMemoryPromptTextarea;
    this.saveMemoryPromptsButton = elements.saveMemoryPromptsButton;
    this.memoryPromptsStatusElement = elements.memoryPromptsStatusElement;
    this.currentPasswordInput = elements.currentPasswordInput;
    this.newPasswordInput = elements.newPasswordInput;
    this.changePasswordButton = elements.changePasswordButton;
    this.passwordStatusElement = elements.passwordStatusElement;
    this.sessionSelectElement = elements.sessionSelectElement;
    this.sessionStatusElement = elements.sessionStatusElement;
    this.refreshSessionsButton = elements.refreshSessionsButton;
    this.importSessionButton = elements.importSessionButton;
    this.continueSessionButton = elements.continueSessionButton;
    this.resetToRealButton = elements.resetToRealButton;
    this.apiBaseInput = elements.apiBaseInput;
    this.apiBaseStatusElement = elements.apiBaseStatusElement;
    this.applyApiBaseButton = elements.applyApiBaseButton;
    this.resetApiBaseButton = elements.resetApiBaseButton;
    this.reloadStateButton = elements.reloadStateButton;
    this.projectRootsTextarea = elements.projectRootsTextarea;
    this.projectTodoFilePathInput = elements.projectTodoFilePathInput;
    this.projectRootsStatusElement = elements.projectRootsStatusElement;
    this.saveProjectRootsButton = elements.saveProjectRootsButton;
    this.requestPermissionButton = elements.requestPermissionButton;
    this.fiveHourRateLimitInput = elements.fiveHourRateLimitInput;
    this.weeklyRateLimitInput = elements.weeklyRateLimitInput;
    this.saveRateLimitGuardrailsButton = elements.saveRateLimitGuardrailsButton;
    this.rateLimitStatusElement = elements.rateLimitStatusElement;

    this.wireInteractions();
    this.unsubscribeFromPreferences = this.preferences.subscribe((nextPreferences) => {
      this.renderPreferences(nextPreferences);
    });

    this.renderPasswordControls();
    this.renderSessionControls();
    this.renderApiControls();
    this.renderProjectRootsControls();
    this.renderExecutionDefaultsControls();
    this.renderRateLimitControls();
    this.apiBaseInput.value = this.client.getBasePath();
    void this.loadSessions();
    void this.loadProjectRoots();
    void this.loadAvailableModels();
    void this.loadRateLimits();
    void this.loadAuthStatus();
    this.rateLimitRefreshIntervalId = window.setInterval(() => {
      void this.loadRateLimits({ hydrateInputs: false });
    }, RATE_LIMIT_STATUS_REFRESH_INTERVAL_MS);
  }

  onActivate(): void {
    void this.loadRateLimits({ hydrateInputs: false });
    void this.loadAuthStatus();
  }

  dispose(): void {
    if (this.rateLimitRefreshIntervalId !== undefined) {
      window.clearInterval(this.rateLimitRefreshIntervalId);
      this.rateLimitRefreshIntervalId = undefined;
    }

    this.unsubscribeFromPreferences?.();
  }

  private wireInteractions(): void {
    this.notificationsToggle.addEventListener("change", () => {
      this.preferences.update({ notificationsEnabled: this.notificationsToggle.checked });
    });

    this.speechPlaybackToggle.addEventListener("change", () => {
      this.preferences.update({ speechPlaybackEnabled: this.speechPlaybackToggle.checked });
    });

    this.speechInputToggle.addEventListener("change", () => {
      this.preferences.update({ speechInputEnabled: this.speechInputToggle.checked });
    });

    this.taskApprovalsToggle.addEventListener("change", () => {
      this.preferences.update({ taskApprovalsEnabled: this.taskApprovalsToggle.checked });
    });

    this.defaultModelSelect.addEventListener("change", () => {
      const nextModelId = this.defaultModelSelect.value.trim();
      if (!nextModelId) {
        return;
      }

      this.preferences.update({ defaultModelId: nextModelId });
      this.setExecutionDefaultsStatus(`Default model saved: ${nextModelId}.`);
    });

    this.defaultReasoningEffortSelect.addEventListener("change", () => {
      const nextReasoningEffort =
        (this.defaultReasoningEffortSelect.value as "low" | "medium" | "high" | "xhigh") || this.preferenceSnapshot.defaultReasoningEffort;
      this.preferences.update({ defaultReasoningEffort: nextReasoningEffort });
      this.setExecutionDefaultsStatus(`Default reasoning effort saved: ${nextReasoningEffort}.`);
    });

    this.requestPermissionButton.addEventListener("click", () => {
      void this.requestNotificationPermission();
    });

    this.changePasswordButton.addEventListener("click", () => {
      void this.changePassword();
    });

    const onPasswordSubmitKeydown = (event: KeyboardEvent) => {
      if (!shouldSubmitSettingsPasswordFormWithKey(event)) {
        return;
      }
      event.preventDefault();
      void this.changePassword();
    };
    this.currentPasswordInput.addEventListener("keydown", onPasswordSubmitKeydown);
    this.newPasswordInput.addEventListener("keydown", onPasswordSubmitKeydown);

    this.sessionSelectElement.addEventListener("change", () => {
      this.selectedSessionId = this.sessionSelectElement.value.trim();
      this.renderSessionControls();
    });

    this.refreshSessionsButton.addEventListener("click", () => {
      void this.loadSessions();
    });

    this.importSessionButton.addEventListener("click", () => {
      void this.importSelectedSession();
    });

    this.continueSessionButton.addEventListener("click", () => {
      this.continueSelectedSession();
    });

    this.resetToRealButton.addEventListener("click", () => {
      void this.resetToRealHistory();
    });

    this.applyApiBaseButton.addEventListener("click", () => {
      this.applyApiBaseUrl();
    });

    this.resetApiBaseButton.addEventListener("click", () => {
      this.resetApiBaseUrl();
    });

    this.reloadStateButton.addEventListener("click", () => {
      void this.reloadState();
    });

    this.saveProjectRootsButton.addEventListener("click", () => {
      void this.saveProjectRoots();
    });

    this.saveRateLimitGuardrailsButton.addEventListener("click", () => {
      void this.saveRateLimitGuardrails();
    });

    this.missionMemoryPromptTextarea.addEventListener("input", () => {
      this.memoryPromptsDirty = this.areMemoryPromptsDirty();
      this.renderMemoryPromptControls();
    });

    this.taskMemoryPromptTextarea.addEventListener("input", () => {
      this.memoryPromptsDirty = this.areMemoryPromptsDirty();
      this.renderMemoryPromptControls();
    });

    this.saveMemoryPromptsButton.addEventListener("click", () => {
      void this.saveMemoryPrompt();
    });
  }

  private renderPreferences(preferences: AppPreferences): void {
    this.preferenceSnapshot = preferences;
    this.notificationsToggle.checked = preferences.notificationsEnabled;
    this.speechPlaybackToggle.checked = preferences.speechPlaybackEnabled;
    this.speechInputToggle.checked = preferences.speechInputEnabled;
    this.taskApprovalsToggle.checked = preferences.taskApprovalsEnabled;
    this.permissionStateElement.textContent = describeNotificationPermission(
      this.notificationCenter.getPermission(),
    );
    this.voiceInputStatusElement.textContent = describeSettingsVoiceInputAvailability(hasSpeechRecognitionSupport());
    this.renderExecutionDefaultsControls();
    if (!this.memoryPromptsDirty && !this.savingMemoryPrompt) {
      this.missionMemoryPromptTextarea.value = preferences.defaultMissionMemoryPrompt;
      this.taskMemoryPromptTextarea.value = preferences.defaultTaskMemoryPrompt;
    }
    this.renderMemoryPromptControls();
  }

  private async requestNotificationPermission(): Promise<void> {
    const result = await this.notificationCenter.requestPermission();
    this.hintElement.textContent = describeNotificationPermissionRequestResult(result);
  }

  private async changePassword(): Promise<void> {
    if (this.changingPassword) {
      return;
    }

    const currentPassword = this.currentPasswordInput.value.trim();
    const newPassword = this.newPasswordInput.value.trim();
    if (!currentPassword || !newPassword) {
      this.setPasswordStatus(describeSettingsPasswordValidationError());
      return;
    }

    this.changingPassword = true;
    this.setPasswordStatus(describeSettingsPasswordChangeStart());
    this.renderPasswordControls();

    try {
      await this.client.changePassword(currentPassword, newPassword);
      this.currentPasswordInput.value = "";
      this.newPasswordInput.value = "";
      this.setPasswordStatus(describeSettingsPasswordChangeSuccess());
      void this.loadAuthStatus();
    } catch (error) {
      this.setPasswordStatus(this.describeSettingsFailureFromError(error, describeSettingsPasswordChangeFailure));
    } finally {
      this.changingPassword = false;
      this.renderPasswordControls();
    }
  }

  private async loadSessions(): Promise<void> {
    if (this.loadingSessions) {
      return;
    }

    this.loadingSessions = true;
    this.setSessionStatus(describeSettingsSessionLoadStart());
    this.renderSessionControls();

    try {
      this.sessions = await this.client.listCodexSessions(50);
      this.selectedSessionId = resolveSettingsSessionSelection({
        sessions: this.sessions,
        selectedSessionId: this.selectedSessionId,
      }).selectedSessionId;
      this.setSessionStatus(describeSettingsSessionLoadResult(this.sessions.length));
    } catch (error) {
      this.sessions = [];
      this.selectedSessionId = "";
      this.setSessionStatus(this.describeSettingsFailureFromError(error, describeSettingsSessionLoadFailure));
    } finally {
      this.loadingSessions = false;
      this.renderSessionControls();
    }
  }

  private async importSelectedSession(): Promise<void> {
    if (this.importingSession) {
      return;
    }

    const sessionId = this.requireSelectedSessionId();
    if (!sessionId) {
      return;
    }

    this.importingSession = true;
    this.setSessionStatus(describeSettingsSessionImportStart());
    this.renderSessionControls();

    try {
      const result = await this.client.importCodexSession(sessionId);
      await this.refreshStateAfterMutation(describeSettingsSessionImportSuccess(result.task.id, sessionId));
    } catch (error) {
      this.setSessionStatus(this.describeSettingsFailureFromError(error, describeSettingsSessionImportFailure));
    } finally {
      this.importingSession = false;
      this.renderSessionControls();
    }
  }

  private renderPasswordControls(): void {
    const controlsState = buildSettingsPasswordControlsState({
      changingPassword: this.changingPassword,
    });

    this.currentPasswordInput.disabled = controlsState.currentPasswordDisabled;
    this.newPasswordInput.disabled = controlsState.newPasswordDisabled;
    applySettingsButtonDisabledStates([
      { button: this.changePasswordButton, disabled: controlsState.submitDisabled },
    ]);
  }

  private renderSessionControls(): void {
    const selectState = resolveSettingsSessionSelection({
      sessions: this.sessions,
      selectedSessionId: this.selectedSessionId,
    });
    const options = selectState.options.map((session) => {
      return H.option(session.value, session.label);
    });

    const controlsState = buildSettingsSessionControlsState({
      loadingSessions: this.loadingSessions,
      importingSession: this.importingSession,
      resettingState: this.resettingState,
      sessionCount: this.sessions.length,
      selectedSessionId: selectState.selectedSessionId,
    });

    this.selectedSessionId = selectState.selectedSessionId;
    H.clear(this.sessionSelectElement, ...options);
    this.sessionSelectElement.value = this.selectedSessionId;
    this.sessionSelectElement.disabled = controlsState.selectDisabled;
    applySettingsButtonDisabledStates([
      { button: this.refreshSessionsButton, disabled: controlsState.refreshDisabled },
      { button: this.importSessionButton, disabled: controlsState.importDisabled },
      { button: this.continueSessionButton, disabled: controlsState.continueDisabled },
      { button: this.resetToRealButton, disabled: controlsState.resetDisabled },
    ]);
  }

  private continueSelectedSession(): void {
    const sessionId = this.requireSelectedSessionId();
    if (!sessionId) {
      return;
    }

    dispatchContinueSessionIntent({ sessionId });
    dispatchNavigateIntent({ appId: "task-detail" });
    this.setSessionStatus(describeSettingsSessionContinuationPrepared(sessionId));
  }

  private renderApiControls(): void {
    const controlsState = buildSettingsApiControlsState({
      reloadingState: this.reloadingState,
    });

    this.apiBaseInput.disabled = controlsState.applyDisabled;
    applySettingsButtonDisabledStates([
      { button: this.applyApiBaseButton, disabled: controlsState.applyDisabled },
      { button: this.resetApiBaseButton, disabled: controlsState.resetDisabled },
      { button: this.reloadStateButton, disabled: controlsState.reloadDisabled },
    ]);
  }

  private renderProjectRootsControls(): void {
    const controlsState = buildSettingsProjectRootsControlsState({
      loadingProjectRoots: this.loadingProjectRoots,
      savingProjectRoots: this.savingProjectRoots,
    });

    this.projectRootsTextarea.disabled = controlsState.inputDisabled;
    this.projectTodoFilePathInput.disabled = controlsState.inputDisabled;
    applySettingsButtonDisabledStates([
      { button: this.saveProjectRootsButton, disabled: controlsState.saveDisabled },
    ]);
  }

  private renderExecutionDefaultsControls(): void {
    const renderState = buildSettingsExecutionDefaultsRenderState({
      availableModels: this.availableModels,
      defaultModelId: this.preferenceSnapshot.defaultModelId,
      defaultReasoningEffort: this.preferenceSnapshot.defaultReasoningEffort,
      loadingAvailableModels: this.loadingAvailableModels,
    });
    H.clear(this.defaultModelSelect, ...renderState.modelOptions.map((option) => H.option(option.value, option.label)));
    this.defaultModelSelect.value = renderState.modelValue;
    this.defaultModelSelect.disabled = renderState.modelDisabled;

    H.clear(
      this.defaultReasoningEffortSelect,
      ...renderState.reasoningOptions.map((option) => H.option(option.value, option.label)),
    );
    if (renderState.reasoningValue !== this.preferenceSnapshot.defaultReasoningEffort) {
      this.preferences.update({
        defaultReasoningEffort: renderState.reasoningValue,
      });
    }
    this.defaultReasoningEffortSelect.value = renderState.reasoningValue;
    this.defaultReasoningEffortSelect.disabled = renderState.reasoningDisabled;
  }

  private renderRateLimitControls(): void {
    const controlsState = buildSettingsRateLimitControlsState({
      loadingRateLimits: this.loadingRateLimits,
      savingRateLimits: this.savingRateLimits,
    });

    this.fiveHourRateLimitInput.disabled = controlsState.fiveHourDisabled;
    this.weeklyRateLimitInput.disabled = controlsState.weeklyDisabled;
    applySettingsButtonDisabledStates([
      { button: this.saveRateLimitGuardrailsButton, disabled: controlsState.applyDisabled },
    ]);
  }

  private renderMemoryPromptControls(): void {
    const controlsState = buildSettingsMemoryPromptControlsState({
      savingMemoryPrompt: this.savingMemoryPrompt,
      dirty: this.memoryPromptsDirty,
    });
    this.missionMemoryPromptTextarea.disabled = controlsState.inputDisabled;
    this.taskMemoryPromptTextarea.disabled = controlsState.inputDisabled;
    applySettingsButtonDisabledStates([
      { button: this.saveMemoryPromptsButton, disabled: controlsState.saveDisabled },
    ]);
  }

  private async loadProjectRoots(): Promise<void> {
    if (this.loadingProjectRoots) {
      return;
    }

    this.loadingProjectRoots = true;
    this.setProjectRootsStatus(describeSettingsProjectRootsLoadStart());
    this.renderProjectRootsControls();

    try {
      const response = await this.client.listProjects();
      this.projectRootsTextarea.value = response.roots.join("\n");
      this.projectTodoFilePathInput.value = response.defaultTodoFilePath;
      this.setProjectRootsStatus(
        describeSettingsProjectRootsLoadResult(
          response.roots.length,
          response.projects.length,
          response.defaultTodoFilePath,
        ),
      );
    } catch (error) {
      this.setProjectRootsStatus(this.describeSettingsFailureFromError(error, describeSettingsProjectRootsLoadFailure));
    } finally {
      this.loadingProjectRoots = false;
      this.renderProjectRootsControls();
    }
  }

  private async loadAvailableModels(): Promise<void> {
    if (this.loadingAvailableModels) {
      return;
    }

    this.loadingAvailableModels = true;
    this.setExecutionDefaultsStatus("Loading execution defaults...");
    this.renderExecutionDefaultsControls();

    try {
      const response = await this.client.listAvailableModels();
      this.availableModels = response.models;
      this.setExecutionDefaultsStatus(
        `Execution defaults apply to new Tasks and Missions. ${response.models.length} models available.`,
      );
    } catch (error) {
      this.setExecutionDefaultsStatus(this.describeSettingsFailureFromError(error, (message) => {
        return `Failed to load models: ${message}`;
      }));
    } finally {
      this.loadingAvailableModels = false;
      this.renderExecutionDefaultsControls();
    }
  }

  private async saveProjectRoots(): Promise<void> {
    if (this.loadingProjectRoots || this.savingProjectRoots) {
      return;
    }

    const parsed = parseProjectRootsInput(this.projectRootsTextarea.value);
    if (!parsed.ok) {
      this.setProjectRootsStatus(parsed.message);
      return;
    }
    const parsedTodoFilePath = parseProjectTodoFilePathInput(this.projectTodoFilePathInput.value);
    if (!parsedTodoFilePath.ok) {
      this.setProjectRootsStatus(parsedTodoFilePath.message);
      return;
    }

    this.savingProjectRoots = true;
    this.setProjectRootsStatus(describeSettingsProjectRootsSaveStart());
    this.renderProjectRootsControls();

    try {
      const response = await this.client.updateProjectRoots(parsed.roots, parsedTodoFilePath.value);
      this.projectRootsTextarea.value = response.roots.join("\n");
      this.projectTodoFilePathInput.value = response.defaultTodoFilePath;
      this.setProjectRootsStatus(
        describeSettingsProjectRootsSaveSuccess(response.roots.length, response.defaultTodoFilePath),
      );
    } catch (error) {
      this.setProjectRootsStatus(this.describeSettingsFailureFromError(error, describeSettingsProjectRootsSaveFailure));
    } finally {
      this.savingProjectRoots = false;
      this.renderProjectRootsControls();
    }
  }

  private async resetToRealHistory(): Promise<void> {
    if (this.resettingState) {
      return;
    }

    this.resettingState = true;
    this.setSessionStatus(describeSettingsSessionResetStart());
    this.renderSessionControls();

    try {
      const response = await this.client.resetState(true, 50);
      await this.refreshStateAfterMutation(
        describeSettingsSessionResetSuccess(response.importedCount, response.snapshot.tasks.length),
      );
      await this.loadSessions();
    } catch (error) {
      this.setSessionStatus(this.describeSettingsFailureFromError(error, describeSettingsSessionResetFailure));
    } finally {
      this.resettingState = false;
      this.renderSessionControls();
    }
  }

  private async reloadState(): Promise<void> {
    if (this.reloadingState) {
      return;
    }

    this.reloadingState = true;
    this.apiBaseStatusElement.textContent = describeSettingsStateReloadStart();
    this.renderApiControls();

    try {
      const result = await refreshSnapshot(
        {
          client: this.client,
          store: this.store,
        },
        {
          success: describeSettingsStateReloadSuccess(),
          failurePrefix: "State reload failed: ",
        },
      );
      this.apiBaseStatusElement.textContent = result.ok
        ? result.message ?? describeSettingsStateReloadSuccess()
        : describeSettingsStateReloadFailure(this.store.getState().connectionError ?? result.message ?? "unknown error");
    } finally {
      this.reloadingState = false;
      this.renderApiControls();
    }
  }

  private async loadRateLimits(options: { hydrateInputs?: boolean } = {}): Promise<void> {
    if (this.loadingRateLimits) {
      return;
    }

    this.loadingRateLimits = true;
    this.setRateLimitStatus(describeSettingsRateLimitLoadStart());
    this.renderRateLimitControls();

    try {
      const response = await this.client.fetchSubscriptionRateLimits();
      if (options.hydrateInputs !== false) {
        this.fiveHourRateLimitInput.value = String(response.settings.fiveHourStopPercent);
        this.weeklyRateLimitInput.value = String(response.settings.weeklyStopPercent);
      }
      this.setRateLimitStatus(describeSettingsRateLimitStatus(response));
    } catch (error) {
      this.setRateLimitStatus(this.describeSettingsFailureFromError(error, describeSettingsRateLimitLoadFailure));
    } finally {
      this.loadingRateLimits = false;
      this.renderRateLimitControls();
    }
  }

  private async loadAuthStatus(): Promise<void> {
    if (this.loadingAuthStatus) {
      return;
    }

    this.loadingAuthStatus = true;
    this.runtimeAuthStatusElement.textContent = describeSettingsAuthStatusLoadStart();

    try {
      const response = await this.client.fetchAuthStatus();
      this.runtimeAuthStatusElement.textContent = describeSettingsAuthStatus(response);
    } catch (error) {
      this.runtimeAuthStatusElement.textContent = this.describeSettingsFailureFromError(
        error,
        describeSettingsAuthStatusLoadFailure,
      );
    } finally {
      this.loadingAuthStatus = false;
    }
  }

  private async saveRateLimitGuardrails(): Promise<void> {
    if (this.savingRateLimits || this.loadingRateLimits) {
      return;
    }

    const parsedFiveHour = parseRateLimitThresholdInput(this.fiveHourRateLimitInput.value, "5h");
    if (!parsedFiveHour.ok) {
      this.setRateLimitStatus(parsedFiveHour.message);
      return;
    }

    const parsedWeekly = parseRateLimitThresholdInput(this.weeklyRateLimitInput.value, "weekly");
    if (!parsedWeekly.ok) {
      this.setRateLimitStatus(parsedWeekly.message);
      return;
    }

    this.savingRateLimits = true;
    this.setRateLimitStatus(describeSettingsRateLimitSaveStart());
    this.renderRateLimitControls();

    try {
      const response = await this.client.updateSubscriptionRateLimitGuardrails({
        fiveHourStopPercent: parsedFiveHour.value,
        weeklyStopPercent: parsedWeekly.value,
      });
      this.fiveHourRateLimitInput.value = String(response.settings.fiveHourStopPercent);
      this.weeklyRateLimitInput.value = String(response.settings.weeklyStopPercent);
      this.setRateLimitStatus(describeSettingsRateLimitStatus(response));
      window.dispatchEvent(new CustomEvent("overseer:subscription-rate-limits-refresh"));
    } catch (error) {
      this.setRateLimitStatus(this.describeSettingsFailureFromError(error, describeSettingsRateLimitSaveFailure));
    } finally {
      this.savingRateLimits = false;
      this.renderRateLimitControls();
    }
  }

  private async saveMemoryPrompt(): Promise<void> {
    if (this.savingMemoryPrompt || !this.memoryPromptsDirty) {
      return;
    }

    this.savingMemoryPrompt = true;
    this.memoryPromptsStatusElement.textContent = describeSettingsMemoryPromptSaveStart();
    this.renderMemoryPromptControls();

    try {
      const nextMissionMemoryPrompt = this.missionMemoryPromptTextarea.value.trim();
      const nextTaskMemoryPrompt = this.taskMemoryPromptTextarea.value.trim();
      this.preferences.update({
        defaultMissionMemoryPrompt: nextMissionMemoryPrompt,
        defaultTaskMemoryPrompt: nextTaskMemoryPrompt,
      });
      this.memoryPromptsDirty = false;
      this.memoryPromptsStatusElement.textContent = describeSettingsMemoryPromptSaveSuccess({
        missionEnabled: nextMissionMemoryPrompt.length > 0,
        taskEnabled: nextTaskMemoryPrompt.length > 0,
      });
    } catch (error) {
      this.memoryPromptsStatusElement.textContent = this.describeSettingsFailureFromError(
        error,
        describeSettingsMemoryPromptSaveFailure,
      );
    } finally {
      this.savingMemoryPrompt = false;
      this.renderMemoryPromptControls();
    }
  }

  private areMemoryPromptsDirty(): boolean {
    return this.missionMemoryPromptTextarea.value !== this.preferenceSnapshot.defaultMissionMemoryPrompt
      || this.taskMemoryPromptTextarea.value !== this.preferenceSnapshot.defaultTaskMemoryPrompt;
  }

  private async refreshStateAfterMutation(successMessage: string): Promise<void> {
    const result = await refreshSnapshot(
      {
        client: this.client,
        store: this.store,
      },
      {
        failurePrefix: "State refresh failed after mutation: ",
      },
    );

    this.setSessionStatus(result.ok ? successMessage : `${successMessage} ${result.message ?? ""}`.trim());
  }

  private applyApiBaseUrl(): void {
    const result = resolveApiBaseApply(this.apiBaseInput.value);
    if (!result.ok) {
      this.apiBaseStatusElement.textContent = result.message;
      return;
    }

    saveApiBaseUrl(result.normalized);
    this.apiBaseStatusElement.textContent = result.message;
    window.location.reload();
  }

  private resetApiBaseUrl(): void {
    clearApiBaseUrl();
    this.apiBaseStatusElement.textContent = "API URL reset to default. Reloading...";
    window.location.reload();
  }

  private requireSelectedSessionId(): string | undefined {
    const sessionId = this.selectedSessionId.trim();
    if (sessionId) {
      return sessionId;
    }

    this.setSessionStatus(describeSettingsSessionSelectionRequired());
    return undefined;
  }

  private setPasswordStatus(statusText: string): void {
    this.passwordStatusElement.textContent = statusText;
  }

  private setSessionStatus(statusText: string): void {
    this.sessionStatusElement.textContent = statusText;
  }

  private setProjectRootsStatus(statusText: string): void {
    this.projectRootsStatusElement.textContent = statusText;
  }

  private setExecutionDefaultsStatus(statusText: string): void {
    this.executionDefaultsStatusElement.textContent = statusText;
  }

  private setRateLimitStatus(statusText: string): void {
    this.rateLimitStatusElement.textContent = statusText;
  }

  private describeSettingsFailureFromError(
    error: unknown,
    describeFailure: (errorMessage: string) => string,
  ): string {
    return describeFailure(normalizeError(error));
  }
}

function applySettingsButtonDisabledStates(states: ReadonlyArray<{
  button: HTMLButtonElement;
  disabled: boolean;
}>): void {
  for (const state of states) {
    state.button.disabled = state.disabled;
  }
}

function hasSpeechRecognitionSupport(): boolean {
  if (typeof window === "undefined") {
    return false;
  }

  const candidate = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return typeof candidate.SpeechRecognition === "function"
    || typeof candidate.webkitSpeechRecognition === "function";
}
