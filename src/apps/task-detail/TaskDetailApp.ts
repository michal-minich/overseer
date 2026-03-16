import { normalizeProjectName } from "../../../shared/protocol";
import type { AvailableModelOption } from "../../../shared/protocol";
import { H } from "../../helpers/h";
import { resolvePreferredModelSelection, resolvePreferredReasoningEffort } from "../../system/model-reasoning-defaults";
import { OverseerClient } from "../../system/OverseerClient";
import type { AppPreferences } from "../../system/PreferencesStore";
import { PreferencesStore } from "../../system/PreferencesStore";
import { NEW_PROJECT_OPTION_VALUE } from "../../system/project-options";
import { resolveReasoningEffortOptions } from "../../system/reasoning-effort-options";
import type { OverseerState } from "../../system/OverseerStore";
import { OverseerStore } from "../../system/OverseerStore";
import type { AppView } from "../../system/common";
import { refreshSnapshot } from "../../system/snapshot-refresh";
import { executeRetryConnectionButtonAction, resolveRetryConnectionButtonHidden } from "../../system/retry-connection-button-state";
import { applyStartDialogVoiceRenderState } from "../../system/start-dialog-voice-render";
import { createSpeechRecognition, type SpeechRecognitionLike } from "../../system/speech-recognition";
import {
  buildStartDialogModelSelectRenderState,
  buildStartDialogProjectSelectRenderState,
} from "../../system/start-dialog-select-options";
import { describeTaskCreateResult } from "../../system/task-create-copy";
import { dispatchNavigateIntent, onContinueSessionIntent, onOpenTaskIntent, onOpenTaskStartIntent } from "../../system/ui-intents";
import { normalizeError } from "../../system/ui-format";
import {
  buildVoiceDictationRenderState,
} from "../../system/voice-dictation-model";
import { createTaskDetailElements } from "./task-detail-elements";
import { resolveTaskSelection, buildTaskPickerState, shiftTaskSelection } from "./task-detail-selection";
import { buildReadAloudText } from "./task-detail-summary";
import { buildTaskDetailPromptPreviewState } from "./task-detail-prompt-preview";
import { TaskDetailHistoryModel } from "./TaskDetailHistoryModel";
import {
  renderTaskDetailActionNote,
  renderTaskDetailActionRow,
  renderTaskDetailArtifacts,
  renderTaskDetailControls,
  renderTaskDetailOutput,
  renderTaskDetailReadAloudButton,
  renderTaskDetailSummary,
  renderTaskDetailTimeline,
} from "./task-detail-render";
import {
  buildTaskDetailHintState,
  createTaskDetailInteractionState,
  hasTaskDetailInteractionInFlight,
  patchTaskDetailInteractionState,
  shouldShowTaskDetailOpenSettingsAction,
  type TaskDetailInteractionPatch,
  type TaskDetailInteractionState,
} from "./task-detail-interaction-model";
import {
  describeTaskDetailSessionMissing,
  describeTaskDetailSessionSendFailure,
  describeTaskDetailSessionSendStart,
  describeTaskDetailSessionSendSuccess,
  resolveTaskDetailSessionTarget,
} from "./task-detail-session-flow";
import {
  executeTaskDetailCancelAction,
  executeTaskDetailRetryAction,
  executeTaskDetailSessionMessageAction,
} from "./task-detail-task-actions";
import { findTaskDetailTask, resolveTaskDetailHistoryContext } from "./task-detail-state";
import { TaskDetailReadAloud } from "./TaskDetailReadAloud";
import { buildTaskStartDialogState, resolveTaskStartDraft } from "./task-start-model";
import type { TaskStartDraftState } from "./task-start-draft-state";
import { TaskStartDraftController } from "./task-start-draft-controller";
import { buildTaskStartDialogViewState, type TaskStartDialogViewState } from "./task-start-dialog-view-state";
import { buildTaskStartDialogClassRenderState } from "./task-start-dialog-class-state";
import { buildTaskTimelineLeadRows } from "./task-detail-timeline-lead-rows";
import { TaskStartVoiceDictationController } from "./task-start-voice-dictation";
import { buildEmptyTaskDetailScreenState, buildTaskDetailScreenState } from "./task-detail-view-state";

const TASK_DURATION_REFRESH_MS = 1_000;

export class TaskDetailApp implements AppView {
  readonly id = "task-detail" as const;
  readonly title = "Tasks";
  readonly root: HTMLElement;

  private unsubscribeFromStore: (() => void) | undefined;
  private unsubscribeFromPreferences: (() => void) | undefined;
  private unsubscribeOpenTaskIntent: (() => void) | undefined;
  private unsubscribeContinueSessionIntent: (() => void) | undefined;
  private unsubscribeOpenTaskStartIntent: (() => void) | undefined;

  private readonly elements;
  private readonly historyModel;
  private readonly readAloud = new TaskDetailReadAloud();
  private readonly taskStartDraftController = new TaskStartDraftController();
  private readonly recognition: SpeechRecognitionLike | undefined;
  private readonly voiceDictation: TaskStartVoiceDictationController;
  private readonly projectNames = new Set<string>();
  private availableModels: AvailableModelOption[] = [];
  private preferences: AppPreferences;

  private activeTaskId: string | undefined;
  private selectedTaskId: string | undefined;
  private pendingSelectedTaskId: string | undefined;
  private readonly expandedPromptTaskIds = new Set<string>();
  private interactionState: TaskDetailInteractionState = createTaskDetailInteractionState();
  private selectedProjectName = "";
  private selectedModelId = "";
  private selectedReasoningEffort: "low" | "medium" | "high" | "xhigh" = "high";
  private loadingProjects = false;
  private loadingModels = false;
  private suppressProjectSelectChange = false;
  private suppressModelSelectChange = false;
  private taskStartDialogOpen = false;
  private taskStartPromptDraft = "";
  private taskStartError = "";
  private taskStartSubmitting = false;
  private taskStartContinueSessionId: string | undefined;
  private taskStartContinueSourceTaskId: string | undefined;
  private lastQueuedTaskId: string | undefined;
  private wasSessionComposeMode = false;
  private taskDurationRefreshTimerId: number | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
    private readonly preferencesStore: PreferencesStore,
  ) {
    this.preferences = this.preferencesStore.get();
    this.selectedReasoningEffort = this.preferences.defaultReasoningEffort;
    this.elements = createTaskDetailElements({
      onSelectTask: (taskId) => {
        this.selectedTaskId = taskId || undefined;
        this.pendingSelectedTaskId = undefined;
        this.renderCurrentState();
      },
      onShiftSelection: (delta) => {
        this.shiftSelection(delta);
      },
      onCancel: () => {
        void this.cancelActiveTask();
      },
      onRetry: () => {
        void this.retryActiveTask();
      },
      onToggleReadAloud: () => {
        this.toggleReadAloud();
      },
      onTogglePromptPreview: () => {
        this.togglePromptPreview();
      },
      onRetryConnection: () => {
        void this.retryConnection();
      },
      onOpenSettings: () => {
        dispatchNavigateIntent({ appId: "settings" });
      },
      onToggleOutputPreview: () => {
        this.toggleOutputPreview();
      },
      onToggleTimelineHistory: () => {
        this.toggleTimelineHistory();
      },
      onToggleArtifactHistory: () => {
        this.toggleArtifactHistory();
      },
      onOpenQueuedTask: () => {
        this.openLastQueuedTask();
      },
    });
    this.root = this.elements.root;
    this.historyModel = new TaskDetailHistoryModel(this.client, () => {
      this.renderCurrentState();
    });
    this.recognition = createSpeechRecognition();
    this.voiceDictation = this.createTaskStartVoiceDictationController(this.recognition);
    this.wireTaskStartDialogEvents();
    this.wireTaskDetailSubscriptions();
    this.wireTaskDetailIntents();
    this.initializeTaskDetailViewState();
  }

  private wireTaskStartDialogEvents(): void {
    this.elements.startTaskButton.addEventListener("click", () => {
      this.openTaskStartDialog();
    });
    this.elements.startTaskCancelButton.addEventListener("click", () => {
      this.closeTaskStartDialog();
    });
    this.elements.startTaskFormElement.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.createTaskFromDialog();
    });
    this.elements.startTaskPromptInput.addEventListener("input", () => {
      this.taskStartPromptDraft = this.elements.startTaskPromptInput.value;
      this.taskStartError = "";
      this.persistTaskStartDraft();
      this.renderTaskStartDialog();
    });
    this.elements.startTaskProjectSelect.addEventListener("change", () => {
      this.handleTaskStartProjectSelectChange();
    });
    this.elements.startTaskModelSelect.addEventListener("change", () => {
      this.handleTaskStartModelSelectChange();
    });
    this.elements.startTaskReasoningSelect.addEventListener("change", () => {
      this.selectedReasoningEffort =
        (this.elements.startTaskReasoningSelect.value as "low" | "medium" | "high" | "xhigh") || this.selectedReasoningEffort;
      this.taskStartError = "";
      this.persistTaskStartDraft();
      this.renderTaskStartDialog();
    });
    this.elements.startTaskVoiceButton.addEventListener("click", () => {
      this.toggleBottomComposerVoice();
    });
  }

  private createTaskStartVoiceDictationController(recognition: SpeechRecognitionLike | undefined): TaskStartVoiceDictationController {
    return new TaskStartVoiceDictationController(recognition, navigator.language || "en-US", {
      onTranscript: (transcript) => {
        this.taskStartPromptDraft = transcript;
        this.taskStartError = "";
        this.persistTaskStartDraft();
        this.renderTaskStartDialog();
      },
      onTaskStartStateChange: () => {
        this.renderTaskStartDialog();
      },
      onSessionStateChange: () => {
        this.renderCurrentState();
      },
    });
  }

  private wireTaskDetailSubscriptions(): void {
    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.render(state);
    });
    this.unsubscribeFromPreferences = this.preferencesStore.subscribe((preferences) => {
      this.preferences = preferences;
      if (!preferences.speechInputEnabled) {
        this.voiceDictation.stopListening();
      }
      if (!this.taskStartDialogOpen && !this.taskStartContinueSessionId) {
        this.selectedReasoningEffort = preferences.defaultReasoningEffort;
        if (this.availableModels.some((model) => model.id === preferences.defaultModelId)) {
          this.selectedModelId = preferences.defaultModelId;
        }
      }
      this.renderCurrentState();
    });
  }

  private wireTaskDetailIntents(): void {
    this.unsubscribeOpenTaskIntent = onOpenTaskIntent((intent) => {
      this.selectedTaskId = intent.taskId;
      this.pendingSelectedTaskId = intent.taskId;
      this.renderCurrentState();
    });
    this.unsubscribeContinueSessionIntent = onContinueSessionIntent((intent) => {
      const state = this.readStoreState();
      const sourceTask = findTaskDetailTask(state.tasks, intent.sourceTaskId);
      this.taskStartContinueSessionId = intent.sessionId;
      this.taskStartContinueSourceTaskId = intent.sourceTaskId;
      this.taskStartPromptDraft = intent.prompt ?? "";
      this.syncTaskStartSelectionFromTask(sourceTask);
      this.taskStartError = "";
      this.taskStartDialogOpen = true;
      this.persistTaskStartDraft();
      dispatchNavigateIntent({ appId: "task-detail" });
      this.render(state);
      this.elements.startTaskPromptInput.focus();
    });
    this.unsubscribeOpenTaskStartIntent = onOpenTaskStartIntent(() => {
      this.openTaskStartDialog();
    });
  }

  private initializeTaskDetailViewState(): void {
    this.renderTaskStartProjectOptions();
    this.renderTaskStartModelOptions();
    this.renderTaskStartReasoningOptions();
    this.hydrateTaskStartDraft();
    this.renderTaskStartDialog();
    void this.loadProjects();
    void this.loadAvailableModels();
    this.startTaskDurationRefresh();
  }

  dispose(): void {
    this.readAloud.stop();
    this.voiceDictation.stopListening();
    this.unsubscribeFromStore?.();
    this.unsubscribeFromPreferences?.();
    this.unsubscribeOpenTaskIntent?.();
    this.unsubscribeContinueSessionIntent?.();
    this.unsubscribeOpenTaskStartIntent?.();
    this.stopTaskDurationRefresh();
  }

  private readStoreState(): OverseerState {
    return this.store.getState();
  }

  private renderCurrentState(): void {
    this.render(this.readStoreState());
  }

  private render(state: OverseerState): void {
    const snapshot = this.buildTaskDetailRenderSnapshot(state);
    this.elements.startTaskButton.disabled = this.taskStartSubmitting;
    this.renderTaskStartDialog();

    this.renderTaskPicker(state, snapshot.activeTaskId);
    this.renderHint(state, snapshot.hasTask);
    this.historyModel.syncTask(snapshot.activeTaskId);

    if (!snapshot.task) {
      this.renderNoTaskState();
      return;
    }

    this.renderTaskSummary(snapshot.task);
    renderTaskDetailActionNote(this.elements, snapshot.noteText);
    this.elements.openSettingsButton.hidden = !snapshot.showOpenSettingsAction;
    this.renderTaskHistory(state, snapshot.task);
  }

  private renderTaskPicker(state: OverseerState, activeTaskId: string | undefined): void {
    const pickerState = buildTaskPickerState(state.tasks, activeTaskId);
    const options = pickerState.options.map((task) => H.option(task.value, task.label));

    H.clear(this.elements.pickerSelectElement, options);
    this.elements.pickerSelectElement.disabled = state.tasks.length === 0;

    if (pickerState.selectedTaskId) {
      this.elements.pickerSelectElement.value = pickerState.selectedTaskId;
    }

    this.elements.newerTaskButton.disabled = pickerState.newerDisabled;
    this.elements.olderTaskButton.disabled = pickerState.olderDisabled;
    this.elements.pickerMetaElement.textContent = pickerState.metaText;
    this.elements.pickerStatusElement.hidden = pickerState.statusText.length === 0;
    this.elements.pickerStatusElement.textContent = pickerState.statusText;
    this.elements.pickerStatusElement.className = pickerState.statusClassName;
  }

  private renderHint(state: OverseerState, hasTask: boolean): void {
    const hintState = buildTaskDetailHintState({
      hasTask,
      connected: state.connected,
      connectionPhase: state.connectionPhase,
      ...(state.connectionError ? { connectionError: state.connectionError } : {}),
    });
    this.elements.hintElement.hidden = hintState.hidden;
    this.elements.hintElement.textContent = hintState.text;
    this.elements.retryConnectionButton.hidden = resolveRetryConnectionButtonHidden(state);
  }

  private async loadProjects(): Promise<void> {
    if (this.loadingProjects) {
      return;
    }

    this.loadingProjects = true;
    this.renderTaskStartDialog();

    try {
      const { projects } = await this.client.listProjects();
      this.projectNames.clear();
      for (const project of projects) {
        const normalized = normalizeProjectName(project);
        if (normalized) {
          this.projectNames.add(normalized);
        }
      }
    } catch (error) {
      this.setTaskStartProjectLoadError(error);
    } finally {
      this.loadingProjects = false;
      this.renderTaskStartProjectOptions();
      this.renderTaskStartDialog();
    }
  }

  private async loadAvailableModels(): Promise<void> {
    if (this.loadingModels) {
      return;
    }

    this.loadingModels = true;
    this.renderTaskStartModelOptions();
    this.renderTaskStartDialog();

    try {
      const response = await this.client.listAvailableModels();
      this.availableModels = response.models;
      this.selectedModelId = resolvePreferredModelSelection({
        availableModels: response.models,
        currentModelId: this.selectedModelId,
        preferredModelId: this.preferences.defaultModelId,
        fallbackModelId: response.defaultModelId,
      });
      this.taskStartError = "";
    } catch (error) {
      this.setTaskStartModelLoadError(error);
    } finally {
      this.loadingModels = false;
      this.renderTaskStartModelOptions();
      this.renderTaskStartReasoningOptions();
      this.renderTaskStartDialog();
    }
  }

  private renderTaskStartProjectOptions(): void {
    const projectSelectState = buildStartDialogProjectSelectRenderState(this.projectNames, this.selectedProjectName);
    const options = projectSelectState.options.map((project) => H.option(project.value, project.label));
    this.suppressProjectSelectChange = true;
    H.clear(this.elements.startTaskProjectSelect, options);
    this.elements.startTaskProjectSelect.value = projectSelectState.value;
    this.suppressProjectSelectChange = false;
  }

  private renderTaskStartModelOptions(): void {
    const modelSelectState = buildStartDialogModelSelectRenderState({
      availableModels: this.availableModels,
      selectedModelId: this.selectedModelId,
      includeCurrentSelectionLabel: "(current task)",
    });
    const options = modelSelectState.options.map((model) => H.option(model.value, model.label));
    this.suppressModelSelectChange = true;
    H.clear(this.elements.startTaskModelSelect, options);
    this.elements.startTaskModelSelect.value = modelSelectState.value;
    this.suppressModelSelectChange = false;
  }

  private renderTaskStartReasoningOptions(): void {
    const reasoningOptions = resolveReasoningEffortOptions(this.availableModels, this.selectedModelId);
    const options = reasoningOptions.map((option) => H.option(option.value, option.label));
    H.clear(this.elements.startTaskReasoningSelect, options);
    this.selectedReasoningEffort = resolvePreferredReasoningEffort({
      availableModels: this.availableModels,
      selectedModelId: this.selectedModelId,
      currentReasoningEffort: this.selectedReasoningEffort,
    });
    this.elements.startTaskReasoningSelect.value = this.selectedReasoningEffort;
  }

  private handleTaskStartProjectSelectChange(): void {
    if (this.suppressProjectSelectChange) {
      return;
    }

    const selectedValue = this.elements.startTaskProjectSelect.value;
    if (selectedValue !== NEW_PROJECT_OPTION_VALUE) {
      this.selectedProjectName = selectedValue;
      this.taskStartError = "";
      this.persistTaskStartDraft();
      this.renderTaskStartDialog();
      return;
    }

    const rawName = window.prompt("New project name");
    const normalizedName = normalizeProjectName(rawName ?? "");
    if (!normalizedName) {
      this.renderTaskStartProjectOptions();
      return;
    }

    this.projectNames.add(normalizedName);
    this.selectedProjectName = normalizedName;
    this.taskStartError = "";
    this.renderTaskStartProjectOptions();
    this.persistTaskStartDraft();
    this.renderTaskStartDialog();
  }

  private handleTaskStartModelSelectChange(): void {
    if (this.suppressModelSelectChange) {
      return;
    }

    this.selectedModelId = this.elements.startTaskModelSelect.value;
    this.renderTaskStartReasoningOptions();
    this.taskStartError = "";
    this.persistTaskStartDraft();
    this.renderTaskStartDialog();
  }

  private openTaskStartDialog(): void {
    this.taskStartContinueSessionId = undefined;
    this.taskStartContinueSourceTaskId = undefined;
    if (!this.hasStoredTaskStartDraftContent()) {
      this.applyTaskStartDefaultsForNewTaskDialog();
      this.persistTaskStartDraft();
      this.renderTaskStartReasoningOptions();
    }
    this.taskStartDialogOpen = true;
    this.taskStartError = "";
    void this.loadProjects();
    void this.loadAvailableModels();
    this.renderTaskStartDialog();
    this.elements.startTaskPromptInput.focus();
  }

  private closeTaskStartDialog(): void {
    if (this.taskStartSubmitting) {
      return;
    }

    this.stopTaskStartVoiceListening();
    this.taskStartDialogOpen = false;
    this.taskStartError = "";
    this.taskStartContinueSessionId = undefined;
    this.taskStartContinueSourceTaskId = undefined;
    this.renderTaskStartDialog();
    this.elements.startTaskButton.focus();
  }

  private renderTaskStartDialog(): void {
    const snapshot = this.buildTaskStartDialogRenderSnapshot();
    if (snapshot.sessionComposeTask) {
      this.syncTaskStartSelectionFromTask(snapshot.sessionComposeTask);
    }
    this.applyTaskStartSessionComposerModeTransition(snapshot.sessionComposeMode);
    const dialogState = buildTaskStartDialogState({
      promptDraft: snapshot.promptDraft,
      selectedProjectName: snapshot.selectedProjectName,
      selectedModel: snapshot.selectedModelId,
      selectedReasoningEffort: snapshot.selectedReasoningEffort,
      loadingProjects: snapshot.loadingProjects,
      loadingModels: snapshot.loadingModels,
      submitting: snapshot.submitting,
      ...(snapshot.continueSessionId ? { continueSessionId: snapshot.continueSessionId } : {}),
    });
    const voiceState = buildVoiceDictationRenderState({
      recognitionAvailable: !!this.recognition,
      inputEnabled: this.preferences.speechInputEnabled,
      busy: snapshot.submitting,
      listening: this.voiceDictation.isTaskStartListening(),
      hidden: false,
      currentStatusText: this.voiceDictation.getTaskStartStatusText(),
      readyStatusText: "Voice ready.",
    });
    const sessionVoiceState = buildVoiceDictationRenderState({
      recognitionAvailable: !!this.recognition,
      inputEnabled: this.preferences.speechInputEnabled,
      busy: this.interactionState.sessionMessageInFlight,
      listening: this.voiceDictation.isSessionListening(),
      hidden: false,
      currentStatusText: this.voiceDictation.getSessionStatusText(),
      readyStatusText: "Voice ready.",
    });

    const viewState = buildTaskStartDialogViewState({
      promptDraft: snapshot.promptDraft,
      taskStartDialogOpen: snapshot.taskStartDialogOpen,
      ...(snapshot.taskStartContinueSessionId ? { taskStartContinueSessionId: snapshot.taskStartContinueSessionId } : {}),
      ...(snapshot.taskStartContinueSourceTaskId
        ? { taskStartContinueSourceTaskId: snapshot.taskStartContinueSourceTaskId }
        : {}),
      selectedProjectName: snapshot.selectedProjectName,
      selectedModelId: snapshot.selectedModelId,
      selectedReasoningEffort: snapshot.selectedReasoningEffort,
      loadingProjects: snapshot.loadingProjects,
      loadingModels: snapshot.loadingModels,
      submitting: snapshot.submitting,
      sessionComposeMode: snapshot.sessionComposeMode,
      continuationMode: !!snapshot.continueSessionId,
      ...(snapshot.lastQueuedTaskId ? { lastQueuedTaskId: snapshot.lastQueuedTaskId } : {}),
      taskStartError: snapshot.taskStartError,
      dialogState,
      voiceState,
      sessionVoiceState,
    });
    this.renderTaskStartModeUI(viewState);
  }

  private renderTaskStartModeUI(viewState: TaskStartDialogViewState): void {
    const classRenderState = buildTaskStartDialogClassRenderState({
      rootStartTaskMode: viewState.rootStartTaskMode,
      selectorsSessionMode: viewState.selectorsSessionMode,
    });
    this.renderTaskStartProjectOptions();
    this.root.classList.toggle(classRenderState.rootStartTaskMode.className, classRenderState.rootStartTaskMode.enabled);
    if (this.elements.startTaskPromptInput.value !== viewState.promptInputValue) {
      this.elements.startTaskPromptInput.value = viewState.promptInputValue;
    }
    this.elements.startTaskSessionNoteElement.hidden = viewState.sessionNoteHidden;
    this.elements.startTaskSessionNoteElement.textContent = viewState.sessionNoteText;
    this.elements.startTaskSelectorsElement.hidden = false;
    this.elements.startTaskSelectorsElement.classList.toggle(
      classRenderState.selectorsSessionMode.className,
      classRenderState.selectorsSessionMode.enabled,
    );
    this.elements.startTaskProjectSelectorElement.hidden = viewState.projectSelectorHidden;
    this.elements.startTaskModelSelectorElement.hidden = false;
    this.elements.startTaskReasoningSelectorElement.hidden = false;
    this.elements.startTaskProjectSelect.disabled = viewState.projectSelectDisabled;
    this.elements.startTaskModelSelect.disabled = viewState.modelSelectDisabled;
    this.elements.startTaskReasoningSelect.disabled = viewState.reasoningSelectDisabled;
    this.elements.startTaskProjectSelect.value = viewState.projectSelectValue;
    this.elements.startTaskModelSelect.value = viewState.modelSelectValue;
    this.elements.startTaskReasoningSelect.value = viewState.reasoningSelectValue;
    this.elements.startTaskPromptInput.disabled = viewState.promptInputDisabled;
    this.elements.startTaskErrorElement.hidden = viewState.errorHidden;
    this.elements.startTaskErrorElement.textContent = viewState.errorText;
    applyStartDialogVoiceRenderState({
      statusElement: this.elements.startTaskVoiceStatusElement,
      buttonElement: this.elements.startTaskVoiceButton,
      voiceStatusHidden: viewState.voiceStatusHidden,
      voiceStatusText: viewState.voiceStatusText,
      voiceButtonDisabled: viewState.voiceButtonDisabled,
      voiceButtonText: viewState.voiceButtonText,
    });
    this.elements.startTaskCancelButton.hidden = viewState.cancelButtonHidden;
    this.elements.startTaskCancelButton.disabled = viewState.cancelButtonDisabled;
    this.elements.startTaskCancelButton.textContent = viewState.cancelButtonText;
    this.elements.startTaskSubmitButton.textContent = viewState.submitButtonText;
    this.elements.startTaskSubmitButton.disabled = viewState.submitButtonDisabled;
    this.elements.startTaskOpenQueuedButton.hidden = viewState.openQueuedButtonHidden;
    this.elements.startTaskOpenQueuedButton.disabled = viewState.openQueuedButtonDisabled;
    this.elements.startTaskHelperElement.hidden = viewState.helperHidden;
    this.elements.startTaskHelperElement.textContent = viewState.helperText;
  }

  private applyTaskStartDefaultsForNewTaskDialog(): void {
    this.taskStartPromptDraft = this.buildDefaultTaskPromptDraft();
    this.selectedModelId = resolvePreferredModelSelection({
      availableModels: this.availableModels,
      currentModelId: this.selectedModelId,
      preferredModelId: this.preferences.defaultModelId,
      fallbackModelId: this.selectedModelId,
    });
    this.selectedReasoningEffort = this.preferences.defaultReasoningEffort;
  }

  private applyTaskStartSessionComposerModeTransition(sessionComposeMode: boolean): void {
    if (sessionComposeMode && !this.wasSessionComposeMode) {
      this.taskStartPromptDraft = "";
      this.taskStartError = "";
    }
    this.wasSessionComposeMode = sessionComposeMode;
  }

  private syncTaskStartSelectionFromTask(task: OverseerState["tasks"][number] | undefined): void {
    if (!task) {
      return;
    }

    const taskModel = task.model?.trim();
    if (taskModel && this.selectedModelId !== taskModel) {
      this.selectedModelId = taskModel;
      this.renderTaskStartModelOptions();
    }
    if (task.reasoningEffort && this.selectedReasoningEffort !== task.reasoningEffort) {
      this.selectedReasoningEffort = task.reasoningEffort;
    }
    this.renderTaskStartReasoningOptions();
  }

  private resolveBottomComposerSessionTask():
    OverseerState["tasks"][number] | undefined {
    if (this.taskStartDialogOpen || this.taskStartContinueSessionId) {
      return undefined;
    }

    const activeTask = this.getActiveTask();
    if (!activeTask?.externalSessionId) {
      return undefined;
    }

    return activeTask;
  }

  private toggleBottomComposerVoice(): void {
    if (this.resolveBottomComposerSessionTask()) {
      this.toggleSessionVoice();
      return;
    }

    this.toggleTaskStartVoice();
  }

  private async sendBottomComposerMessageToSession(task: OverseerState["tasks"][number]): Promise<void> {
    if (hasTaskDetailInteractionInFlight(this.interactionState)) {
      return;
    }

    const sessionTarget = resolveTaskDetailSessionTarget(task);
    if (!sessionTarget) {
      this.patchInteractionState({
        noteText: describeTaskDetailSessionMissing(),
      });
      return;
    }

    const draft = this.taskStartPromptDraft.trim();
    if (!draft) {
      this.elements.startTaskPromptInput.focus();
      return;
    }
    const resolution = resolveTaskStartDraft(
      draft,
      this.selectedProjectName,
      this.selectedModelId,
      this.selectedReasoningEffort,
      sessionTarget.sessionId,
    );
    if (!resolution.ok) {
      this.taskStartError = resolution.message;
      this.renderTaskStartDialog();
      if (resolution.focusTarget === "model") {
        this.elements.startTaskModelSelect.focus();
      } else if (resolution.focusTarget === "reasoningEffort") {
        this.elements.startTaskReasoningSelect.focus();
      } else {
        this.elements.startTaskPromptInput.focus();
      }
      return;
    }

    this.taskStartError = "";
    this.stopSessionVoiceListening();

    await executeTaskDetailSessionMessageAction({
      client: this.client,
      sessionId: sessionTarget.sessionId,
      continueSessionCwd: sessionTarget.task.externalSessionCwd,
      prompt: resolution.prompt,
      model: resolution.model,
      reasoningEffort: resolution.reasoningEffort,
      patchInteractionState: (patch) => {
        this.patchInteractionState(patch);
      },
      onMessageTaskCreated: (response) => {
        this.pendingSelectedTaskId = response.task.id;
        this.taskStartPromptDraft = "";
        this.persistTaskStartDraft();
        this.taskStartError = "";
      },
      describeStart: describeTaskDetailSessionSendStart,
      describeSuccess: describeTaskDetailSessionSendSuccess,
      describeFailure: describeTaskDetailSessionSendFailure,
    });
  }

  private async createTaskFromDialog(): Promise<void> {
    const sessionComposeTask = this.resolveBottomComposerSessionTask();
    if (sessionComposeTask) {
      await this.sendBottomComposerMessageToSession(sessionComposeTask);
      return;
    }

    if (this.taskStartSubmitting || hasTaskDetailInteractionInFlight(this.interactionState)) {
      return;
    }

    const resolution = resolveTaskStartDraft(
      this.taskStartPromptDraft,
      this.selectedProjectName,
      this.selectedModelId,
      this.selectedReasoningEffort,
      this.taskStartContinueSessionId,
    );
    if (!resolution.ok) {
      this.taskStartError = resolution.message;
      this.renderTaskStartDialog();
      if (resolution.focusTarget === "project") {
        this.elements.startTaskProjectSelect.focus();
      } else if (resolution.focusTarget === "model") {
        this.elements.startTaskModelSelect.focus();
      } else if (resolution.focusTarget === "reasoningEffort") {
        this.elements.startTaskReasoningSelect.focus();
      } else {
        this.elements.startTaskPromptInput.focus();
      }
      return;
    }

    this.stopTaskStartVoiceListening();
    this.taskStartSubmitting = true;
    this.taskStartError = "";
    this.renderTaskStartDialog();

    try {
      const response = await this.client.createTask({
        prompt: resolution.prompt,
        ...(resolution.projectName ? { projectName: resolution.projectName } : {}),
        ...(resolution.model ? { model: resolution.model } : {}),
        ...(resolution.reasoningEffort ? { reasoningEffort: resolution.reasoningEffort } : {}),
        ...(resolution.continueSessionId ? { continueSessionId: resolution.continueSessionId } : {}),
        ...(!this.preferences.taskApprovalsEnabled ? { autoApprove: true } : {}),
      });
      if (resolution.projectName) {
        this.projectNames.add(resolution.projectName);
        this.selectedProjectName = resolution.projectName;
      }
      this.taskStartPromptDraft = this.buildDefaultTaskPromptDraft();
      this.voiceDictation.clearTaskStartStatusText();
      this.clearPersistedTaskStartDraft();
      await refreshSnapshot({
        client: this.client,
        store: this.store,
      });
      this.pendingSelectedTaskId = response.task.id;
      this.lastQueuedTaskId = response.task.id;
      this.patchInteractionState({
        noteText: describeTaskCreateResult({
          taskId: response.task.id,
          blockedByApprovalId: response.task.blockedByApprovalId,
          continueSessionId: resolution.continueSessionId,
          projectName: resolution.projectName,
        }),
      });
      this.taskStartDialogOpen = false;
      this.taskStartContinueSessionId = undefined;
      this.taskStartContinueSourceTaskId = undefined;
    } catch (error) {
      this.setTaskStartSubmitError(error);
    } finally {
      this.taskStartSubmitting = false;
      this.renderCurrentState();
      if (this.taskStartDialogOpen) {
        this.elements.startTaskPromptInput.focus();
      }
    }
  }

  private setTaskStartProjectLoadError(error: unknown): void {
    this.taskStartError = `Failed to load project list: ${normalizeError(error)}`;
  }

  private setTaskStartModelLoadError(error: unknown): void {
    this.taskStartError = `Failed to load models: ${normalizeError(error)}`;
  }

  private setTaskStartSubmitError(error: unknown): void {
    this.taskStartError = normalizeError(error);
  }

  private buildTaskDetailRenderSnapshot(state: OverseerState): Readonly<{
    activeTaskId: string | undefined;
    hasTask: boolean;
    task: OverseerState["tasks"][number] | undefined;
    noteText: string;
    showOpenSettingsAction: boolean;
  }> {
    const selection = resolveTaskSelection(state.tasks, this.selectedTaskId, this.pendingSelectedTaskId);
    this.selectedTaskId = selection.selectedTaskId;
    this.pendingSelectedTaskId = selection.pendingSelectedTaskId;
    this.activeTaskId = selection.task?.id;
    const noteText = this.interactionState.noteText;
    return {
      activeTaskId: this.activeTaskId,
      hasTask: !!selection.task,
      task: selection.task,
      noteText,
      showOpenSettingsAction: shouldShowTaskDetailOpenSettingsAction(noteText),
    };
  }

  private buildTaskStartDialogRenderSnapshot(): Readonly<{
    promptDraft: string;
    taskStartDialogOpen: boolean;
    taskStartContinueSessionId: string | undefined;
    taskStartContinueSourceTaskId: string | undefined;
    selectedProjectName: string;
    selectedModelId: string;
    selectedReasoningEffort: "low" | "medium" | "high" | "xhigh";
    loadingProjects: boolean;
    loadingModels: boolean;
    submitting: boolean;
    sessionComposeMode: boolean;
    sessionComposeTask: OverseerState["tasks"][number] | undefined;
    continueSessionId: string | undefined;
    lastQueuedTaskId: string | undefined;
    taskStartError: string;
  }> {
    const sessionComposeTask = this.resolveBottomComposerSessionTask();
    const sessionComposeMode = !!sessionComposeTask;
    return {
      promptDraft: this.taskStartPromptDraft,
      taskStartDialogOpen: this.taskStartDialogOpen,
      taskStartContinueSessionId: this.taskStartContinueSessionId,
      taskStartContinueSourceTaskId: this.taskStartContinueSourceTaskId,
      selectedProjectName: this.selectedProjectName,
      selectedModelId: this.selectedModelId,
      selectedReasoningEffort: this.selectedReasoningEffort,
      loadingProjects: this.loadingProjects,
      loadingModels: this.loadingModels,
      submitting: sessionComposeMode ? this.interactionState.sessionMessageInFlight : this.taskStartSubmitting,
      sessionComposeMode,
      sessionComposeTask,
      continueSessionId: this.taskStartContinueSessionId ?? sessionComposeTask?.externalSessionId,
      lastQueuedTaskId: this.lastQueuedTaskId,
      taskStartError: this.taskStartError,
    };
  }

  private renderNoTaskState(): void {
    const screenState = buildEmptyTaskDetailScreenState({
      interactionState: this.interactionState,
      readAloudSupported: this.readAloud.isSupported(),
      readAloudActive: this.readAloud.isActive(),
    });

    this.readAloud.stop();
    this.stopSessionVoiceListening();
    this.interactionState = patchTaskDetailInteractionState(this.interactionState, { noteText: "" });
    renderTaskDetailSummary(this.elements, {
      statusText: screenState.summary.statusText,
      statusClassName: screenState.summary.statusClassName,
      metaText: screenState.summary.metaText,
      promptText: screenState.summary.promptText,
      promptClassName: "detail-summary__text",
      promptPreviewNoteHidden: true,
      promptPreviewNoteText: "",
      promptToggleHidden: true,
      promptToggleText: "Show Full Prompt",
      summaryText: screenState.summary.summaryText,
      summaryClassName: "detail-summary__summary",
      usageText: screenState.summary.usageText ?? "",
    });
    renderTaskDetailOutput(this.elements, screenState.summary.outputText, {
      expanded: screenState.outputExpanded,
    });
    this.elements.openSettingsButton.hidden = true;
    renderTaskDetailControls(
      this.elements,
      screenState.controls,
    );
    renderTaskDetailReadAloudButton(this.elements, screenState.readAloudButton);
    renderTaskDetailActionRow(this.elements);
    renderTaskDetailActionNote(this.elements, this.interactionState.noteText);

    renderTaskDetailTimeline(this.elements, [], {
      emptyText: "No timeline events yet.",
      totalEventCount: 0,
      loading: false,
      failed: false,
      controlText: "",
      controlNoteText: "",
      controlHidden: true,
      leadRows: [],
    });
    renderTaskDetailArtifacts(this.elements, [], {
      expandedArtifactIds: this.historyModel.getExpandedArtifactIds(),
      onToggleArtifactPreview: (artifactId) => {
        this.toggleArtifactPreview(artifactId);
      },
      totalArtifactCount: 0,
      controlText: "",
      controlNoteText: "",
      controlHidden: true,
    });
  }

  private renderTaskSummary(task: OverseerState["tasks"][number]): void {
    if (this.readAloud.isActive() && !this.readAloud.isActiveFor(task.id)) {
      this.readAloud.stop();
    }
    if (!task.externalSessionId) {
      this.stopSessionVoiceListening();
    }

    const screenState = buildTaskDetailScreenState({
      task,
      interactionState: this.interactionState,
      readAloudSupported: this.readAloud.isSupported(),
      readAloudActive: this.readAloud.isActive(),
      promptExpanded: this.expandedPromptTaskIds.has(task.id),
      outputExpanded: this.historyModel.isOutputExpanded(task.id),
    });
    const promptPreviewState = buildTaskDetailPromptPreviewState(screenState.summary.promptText, {
      expanded: screenState.promptExpanded,
    });

    renderTaskDetailSummary(this.elements, {
      statusText: screenState.summary.statusText,
      statusClassName: screenState.summary.statusClassName,
      metaText: screenState.summary.metaText,
      promptText: screenState.summary.promptText,
      promptClassName: promptPreviewState.promptClassName,
      promptPreviewNoteHidden: promptPreviewState.noteHidden,
      promptPreviewNoteText: promptPreviewState.noteText,
      promptToggleHidden: promptPreviewState.toggleHidden,
      promptToggleText: promptPreviewState.toggleText,
      summaryText: screenState.summary.summaryText,
      summaryClassName: screenState.summary.summaryClassName,
      usageText: screenState.summary.usageText ?? "",
    });
    renderTaskDetailOutput(this.elements, screenState.summary.outputText, {
      expanded: screenState.outputExpanded,
    });
    renderTaskDetailControls(
      this.elements,
      screenState.controls,
    );
    renderTaskDetailReadAloudButton(this.elements, screenState.readAloudButton);
    renderTaskDetailActionRow(this.elements);
  }

  private renderTaskHistory(state: OverseerState, task: OverseerState["tasks"][number]): void {
    const historyContext = resolveTaskDetailHistoryContext(state, task.id);
    if (!historyContext) {
      return;
    }

    const historyState = this.historyModel.buildState(historyContext.task, historyContext.liveTaskEvents);

    renderTaskDetailTimeline(this.elements, historyState.timeline.events, {
      emptyText: historyState.timeline.emptyText,
      totalEventCount: historyState.timeline.totalEventCount,
      loading: historyState.timeline.loading,
      failed: historyState.timeline.failed,
      controlText: historyState.timeline.control.text,
      controlNoteText: historyState.timeline.control.noteText,
      controlHidden: historyState.timeline.control.hidden,
      leadRows: buildTaskTimelineLeadRows(task),
    });
    renderTaskDetailArtifacts(this.elements, historyState.artifacts.items, {
      expandedArtifactIds: this.historyModel.getExpandedArtifactIds(),
      onToggleArtifactPreview: (artifactId) => {
        this.toggleArtifactPreview(artifactId);
      },
      totalArtifactCount: historyState.artifacts.totalArtifactCount,
      controlText: historyState.artifacts.control.text,
      controlNoteText: historyState.artifacts.control.noteText,
      controlHidden: historyState.artifacts.control.hidden,
    });
  }

  private toggleOutputPreview(): void {
    const taskId = this.activeTaskId;
    if (!taskId) {
      return;
    }

    this.historyModel.toggleOutput(taskId);
    this.renderCurrentState();
  }

  private togglePromptPreview(): void {
    const taskId = this.activeTaskId;
    if (!taskId) {
      return;
    }

    if (this.expandedPromptTaskIds.has(taskId)) {
      this.expandedPromptTaskIds.delete(taskId);
    } else {
      this.expandedPromptTaskIds.add(taskId);
    }

    this.renderCurrentState();
  }

  private toggleArtifactPreview(artifactId: string): void {
    this.historyModel.toggleArtifactPreview(artifactId);
    this.renderCurrentState();
  }

  private toggleTimelineHistory(): void {
    const state = this.readStoreState();
    const historyContext = resolveTaskDetailHistoryContext(state, this.activeTaskId);
    if (!historyContext) {
      return;
    }

    this.historyModel.toggleTimeline(historyContext.task, historyContext.liveTaskEvents);
    this.render(state);
  }

  private toggleArtifactHistory(): void {
    const state = this.readStoreState();
    const historyContext = resolveTaskDetailHistoryContext(state, this.activeTaskId);
    if (!historyContext) {
      return;
    }

    this.historyModel.toggleArtifacts(historyContext.task, historyContext.liveTaskEvents);
    this.render(state);
  }

  private shiftSelection(delta: number): void {
    const state = this.readStoreState();
    const nextTaskId = shiftTaskSelection(state.tasks, this.selectedTaskId, delta);
    if (!nextTaskId) {
      return;
    }

    this.pendingSelectedTaskId = undefined;
    this.selectedTaskId = nextTaskId;
    this.render(state);
  }

  private openLastQueuedTask(): void {
    if (!this.lastQueuedTaskId) {
      return;
    }

    this.selectedTaskId = this.lastQueuedTaskId;
    this.pendingSelectedTaskId = this.lastQueuedTaskId;
    this.taskStartDialogOpen = false;
    this.renderCurrentState();
  }

  private getTask(taskId: string | undefined) {
    return findTaskDetailTask(this.readStoreState().tasks, taskId);
  }

  private getActiveTask() {
    return this.getTask(this.activeTaskId);
  }

  private patchInteractionState(patch: TaskDetailInteractionPatch): void {
    this.interactionState = patchTaskDetailInteractionState(this.interactionState, patch);
    this.renderCurrentState();
  }

  private async cancelActiveTask(): Promise<void> {
    const taskId = this.activeTaskId;
    if (!taskId || hasTaskDetailInteractionInFlight(this.interactionState)) {
      return;
    }

    await executeTaskDetailCancelAction({
      client: this.client,
      taskId,
      patchInteractionState: (patch) => {
        this.patchInteractionState(patch);
      },
    });
  }

  private async retryActiveTask(): Promise<void> {
    const taskId = this.activeTaskId;
    if (!taskId || hasTaskDetailInteractionInFlight(this.interactionState)) {
      return;
    }

    await executeTaskDetailRetryAction({
      client: this.client,
      taskId,
      patchInteractionState: (patch) => {
        this.patchInteractionState(patch);
      },
      onRetryCreated: (response) => {
        this.pendingSelectedTaskId = response.task.id;
      },
    });
  }

  private toggleReadAloud(): void {
    if (this.readAloud.isActive()) {
      this.readAloud.stop();
      this.renderCurrentState();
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

    const result = this.readAloud.start(task.id, buildReadAloudText(task), {
      onEnded: () => {
        this.renderCurrentState();
      },
      onError: (message) => {
        this.patchInteractionState({
          noteText: message,
        });
      },
    });

    if (!result.ok) {
      this.patchInteractionState({
        noteText: result.message,
      });
      return;
    }

    this.renderCurrentState();
  }

  private async retryConnection(): Promise<void> {
    await executeRetryConnectionButtonAction({
      button: this.elements.retryConnectionButton,
      action: async () => {
        await refreshSnapshot({
          client: this.client,
          store: this.store,
        });
      },
      onFinally: () => {
        this.renderCurrentState();
      },
    });
  }

  private startTaskDurationRefresh(): void {
    this.stopTaskDurationRefresh();
    this.taskDurationRefreshTimerId = window.setInterval(() => {
      const state = this.readStoreState();
      if (!this.shouldRefreshTaskDurations(state)) {
        return;
      }

      this.render(state);
    }, TASK_DURATION_REFRESH_MS);
  }

  private stopTaskDurationRefresh(): void {
    if (typeof this.taskDurationRefreshTimerId === "number") {
      window.clearInterval(this.taskDurationRefreshTimerId);
      this.taskDurationRefreshTimerId = undefined;
    }
  }

  private shouldRefreshTaskDurations(state: OverseerState): boolean {
    return state.tasks.some((task) => task.status === "running" || task.status === "queued");
  }

  private buildDefaultTaskPromptDraft(): string {
    return this.preferences.defaultTaskMemoryPrompt;
  }

  private toggleSessionVoice(): void {
    const activeTask = this.getActiveTask();
    const sessionTarget = resolveTaskDetailSessionTarget(activeTask);
    this.voiceDictation.toggleSessionListening({
      inputEnabled: this.preferences.speechInputEnabled,
      busy: hasTaskDetailInteractionInFlight(this.interactionState),
      hidden: !sessionTarget,
    });
  }

  private stopSessionVoiceListening(): void {
    this.voiceDictation.stopSessionListening();
  }

  private toggleTaskStartVoice(): void {
    this.voiceDictation.toggleTaskStartListening({
      inputEnabled: this.preferences.speechInputEnabled,
      busy: this.taskStartSubmitting,
    });
  }

  private stopTaskStartVoiceListening(): void {
    this.voiceDictation.stopTaskStartListening();
  }

  private hydrateTaskStartDraft(): void {
    const hydrated = this.taskStartDraftController.hydrate(this.buildTaskStartDraftState());
    this.taskStartPromptDraft = hydrated.promptDraft;
    this.selectedProjectName = hydrated.selectedProjectName;
    this.selectedModelId = hydrated.selectedModelId;
    this.selectedReasoningEffort = hydrated.selectedReasoningEffort;
  }

  private hasStoredTaskStartDraftContent(): boolean {
    return this.taskStartDraftController.hasContent(this.buildTaskStartDraftState());
  }

  private persistTaskStartDraft(): void {
    this.taskStartDraftController.persist(this.buildTaskStartDraftState());
  }

  private clearPersistedTaskStartDraft(): void {
    this.taskStartPromptDraft = "";
    this.taskStartDraftController.clear();
  }

  private buildTaskStartDraftState(): TaskStartDraftState {
    return {
      promptDraft: this.taskStartPromptDraft,
      selectedProjectName: this.selectedProjectName,
      selectedModelId: this.selectedModelId,
      selectedReasoningEffort: this.selectedReasoningEffort,
    };
  }

}
