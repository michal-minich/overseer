import { normalizeProjectName } from "../../../shared/protocol";
import type { AvailableModelOption, Mission } from "../../../shared/protocol";
import { H } from "../../helpers/h";
import { buildModelOptions } from "../../system/model-options";
import { resolvePreferredModelSelection, resolvePreferredReasoningEffort } from "../../system/model-reasoning-defaults";
import type { AppView } from "../../system/common";
import { OverseerClient } from "../../system/OverseerClient";
import type { AppPreferences } from "../../system/PreferencesStore";
import { PreferencesStore } from "../../system/PreferencesStore";
import { NEW_PROJECT_OPTION_VALUE } from "../../system/project-options";
import { resolveReasoningEffortOptions } from "../../system/reasoning-effort-options";
import { configureSpeechRecognition, createSpeechRecognition, type SpeechRecognitionLike } from "../../system/speech-recognition";
import {
  buildStartDialogModelSelectRenderState,
  buildStartDialogProjectSelectRenderState,
} from "../../system/start-dialog-select-options";
import type { OverseerState } from "../../system/OverseerStore";
import { OverseerStore } from "../../system/OverseerStore";
import {
  dispatchNavigateIntent,
  dispatchOpenTaskIntent,
  onOpenMissionStartIntent,
  onOpenMissionIntent,
} from "../../system/ui-intents";
import { formatMissionDuration, normalizeError } from "../../system/ui-format";
import { refreshSnapshot } from "../../system/snapshot-refresh";
import { executeRetryConnectionButtonAction, resolveRetryConnectionButtonHidden } from "../../system/retry-connection-button-state";
import { applyStartDialogVoiceRenderState } from "../../system/start-dialog-voice-render";
import {
  buildVoiceDictationRenderState,
  describeVoiceDictationError,
  describeVoiceDictationListening,
  describeVoiceDictationStartFailure,
  resolveVoiceDictationToggleAction,
} from "../../system/voice-dictation-model";
import {
  createEmptyMissionDetailElement,
  createMissionDetailElement,
  type MissionDetailElements,
} from "./mission-detail-elements";
import {
  buildMissionDetailState,
  buildMissionNextTaskMessageEditorState,
  buildMissionPromptEditorState,
  buildMissionModelEditorState,
} from "./mission-detail-model";
import {
  applyMissionModelEditorState,
} from "./mission-detail-live-update";
import {
  captureMissionDetailRenderSnapshot,
  restoreMissionDetailRenderSnapshot,
} from "./mission-detail-render-state";
import { buildMissionStartDialogState, resolveMissionStartDraft } from "./mission-start-model";
import { buildMissionStartDialogViewState, type MissionStartDialogViewState } from "./mission-start-dialog-view-state";
import {
  createMissionDetailSectionState,
  toggleMissionDetailSection,
  type MissionDetailSectionState,
} from "./mission-detail-view-state";
import { createMissionsElements } from "./missions-elements";
import {
  buildMissionCardState,
  describeMissionFilterSummary,
  buildMissionMessagePreview,
  buildMissionSections,
  filterMissionsForList,
  hasActiveMissionListFilters,
  sumMissionTaskDurationMilliseconds,
  type MissionListFilterScope,
  resolveMissionListSelection,
  resolveMissionActionState,
} from "./missions-model";

const MISSION_DURATION_REFRESH_MS = 1_000;
const MISSION_TODO_REFRESH_INTERVAL_MS = 3_000;

interface MissionTodoViewState {
  todoFilePath: string;
  exists: boolean;
  content: string;
}

export class MissionsApp implements AppView {
  readonly id = "missions" as const;
  readonly title = "Missions";
  readonly root: HTMLElement;

  private readonly elements = createMissionsElements();
  private readonly recognition: SpeechRecognitionLike | undefined;
  private readonly missionModelDraftByMissionId = new Map<string, string>();
  private readonly missionReasoningEffortDraftByMissionId = new Map<string, "low" | "medium" | "high" | "xhigh">();
  private readonly missionPromptDraftByMissionId = new Map<string, string>();
  private readonly missionPromptErrorByMissionId = new Map<string, string>();
  private readonly missionPromptStatusByMissionId = new Map<string, string>();
  private readonly missionPromptLoading = new Set<string>();
  private readonly missionNextTaskMessageDraftByMissionId = new Map<string, string>();
  private readonly missionNextTaskMessageErrorByMissionId = new Map<string, string>();
  private readonly missionNextTaskMessageStatusByMissionId = new Map<string, string>();
  private readonly missionNextTaskMessageLoading = new Set<string>();
  private readonly missionModelErrorByMissionId = new Map<string, string>();
  private readonly missionModelStatusByMissionId = new Map<string, string>();
  private readonly missionModelLoading = new Set<string>();
  private readonly missionDeleteErrorByMissionId = new Map<string, string>();
  private readonly missionDeleteStatusByMissionId = new Map<string, string>();
  private readonly missionDeleteLoading = new Set<string>();
  private readonly missionActionLoading = new Set<string>();
  private readonly detailSectionStateByMissionId = new Map<string, MissionDetailSectionState>();
  private readonly missionTodoByMissionId = new Map<string, MissionTodoViewState>();
  private readonly missionTodoErrorByMissionId = new Map<string, string>();
  private readonly missionTodoLoading = new Set<string>();
  private readonly missionTodoLastLoadedAt = new Map<string, number>();
  private readonly projectNames = new Set<string>();
  private availableModels: AvailableModelOption[] = [];
  private selectedMissionId: string | undefined;
  private activeMissionId: string | undefined;
  private activeMissionDetailElements: MissionDetailElements | undefined;
  private filterScope: MissionListFilterScope = "all";
  private filterText = "";
  private selectedProjectName = "";
  private selectedModelId = "";
  private selectedReasoningEffort: "low" | "medium" | "high" | "xhigh" = "high";
  private loadingProjects = false;
  private loadingModels = false;
  private suppressProjectSelectChange = false;
  private suppressModelSelectChange = false;
  private missionStartDialogOpen = false;
  private missionStartPromptDraft = "";
  private missionStartTodoFilePath = "docs/todo.md";
  private defaultMissionTodoFilePath = "docs/todo.md";
  private missionStartError = "";
  private missionStartSubmitting = false;
  private missionStartVoiceStatus = "";
  private missionDurationRefreshTimerId: number | undefined;

  private unsubscribeFromStore: (() => void) | undefined;
  private unsubscribeFromPreferences: (() => void) | undefined;
  private unsubscribeOpenMissionIntent: (() => void) | undefined;
  private unsubscribeOpenMissionStartIntent: (() => void) | undefined;
  private preferences: AppPreferences;
  private listeningVoiceTarget: "mission-start" | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
    private readonly preferencesStore: PreferencesStore,
  ) {
    this.preferences = this.preferencesStore.get();
    this.selectedReasoningEffort = this.preferences.defaultReasoningEffort;
    this.root = this.elements.root;
    this.wireMissionStartDialogEvents();
    this.wireMissionListEvents();
    this.wireMissionSubscriptions();
    this.wireMissionIntents();
    this.recognition = createSpeechRecognition();
    this.setupRecognition(this.recognition);
    this.initializeMissionViewState();
  }

  private wireMissionStartDialogEvents(): void {
    this.elements.startMissionButton.addEventListener("click", () => {
      this.openMissionStartDialog();
    });
    this.elements.startMissionCancelButton.addEventListener("click", () => {
      this.closeMissionStartDialog();
    });
    this.elements.startMissionDialogElement.addEventListener("click", (event) => {
      if (event.target === this.elements.startMissionDialogElement) {
        this.closeMissionStartDialog();
      }
    });
    this.elements.startMissionFormElement.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.submitMissionStart();
    });
    this.elements.startMissionPromptInput.addEventListener("input", () => {
      this.missionStartPromptDraft = this.elements.startMissionPromptInput.value;
      this.missionStartError = "";
      this.renderMissionStartDialog();
    });
    this.elements.startMissionProjectSelect.addEventListener("change", () => {
      this.handleMissionStartProjectSelectChange();
    });
    this.elements.startMissionModelSelect.addEventListener("change", () => {
      this.handleMissionStartModelSelectChange();
    });
    this.elements.startMissionReasoningSelect.addEventListener("change", () => {
      this.selectedReasoningEffort =
        (this.elements.startMissionReasoningSelect.value as "low" | "medium" | "high" | "xhigh") || this.selectedReasoningEffort;
      this.missionStartError = "";
      this.renderMissionStartDialog();
    });
    this.elements.startMissionTodoPathInput.addEventListener("input", () => {
      this.missionStartTodoFilePath = this.elements.startMissionTodoPathInput.value;
      this.missionStartError = "";
      this.renderMissionStartDialog();
    });
    this.elements.startMissionVoiceButton.addEventListener("click", () => {
      this.toggleMissionStartVoice();
    });
    this.elements.startMissionDialogElement.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.missionStartDialogOpen && !this.missionStartSubmitting) {
        event.preventDefault();
        this.closeMissionStartDialog();
      }
    });
  }

  private wireMissionListEvents(): void {
    this.elements.retryButton.addEventListener("click", () => {
      void this.retryConnection();
    });
    this.elements.filterScopeSelectElement.addEventListener("change", () => {
      this.filterScope = normalizeMissionFilterScope(this.elements.filterScopeSelectElement.value);
      this.render(this.store.getState());
    });
    this.elements.filterInputElement.addEventListener("input", () => {
      this.filterText = this.elements.filterInputElement.value;
      this.render(this.store.getState());
    });
    this.elements.filterClearButtonElement.addEventListener("click", () => {
      this.clearFilters();
    });
  }

  private wireMissionSubscriptions(): void {
    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.render(state);
    });
    this.unsubscribeFromPreferences = this.preferencesStore.subscribe((preferences) => {
      this.preferences = preferences;
      if (!preferences.speechInputEnabled) {
        this.stopVoiceListening();
      }
      if (!this.missionStartDialogOpen) {
        this.selectedReasoningEffort = preferences.defaultReasoningEffort;
        if (this.availableModels.some((model) => model.id === preferences.defaultModelId)) {
          this.selectedModelId = preferences.defaultModelId;
        }
      }
      this.render(this.store.getState());
    });
  }

  private wireMissionIntents(): void {
    this.unsubscribeOpenMissionIntent = onOpenMissionIntent((intent) => {
      this.selectMission(intent.missionId);
    });
    this.unsubscribeOpenMissionStartIntent = onOpenMissionStartIntent(() => {
      this.openMissionStartDialog();
    });
  }

  private initializeMissionViewState(): void {
    this.renderMissionStartProjectOptions();
    this.renderMissionStartModelOptions();
    this.renderMissionStartReasoningOptions();
    this.renderMissionStartDialog();
    void this.loadProjects();
    void this.loadAvailableModels();
    this.startMissionDurationRefresh();
  }

  dispose(): void {
    this.stopVoiceListening();
    this.unsubscribeFromStore?.();
    this.unsubscribeFromPreferences?.();
    this.unsubscribeOpenMissionIntent?.();
    this.unsubscribeOpenMissionStartIntent?.();
    this.stopMissionDurationRefresh();
  }

  onActivate(): void {
    const activeMission = this.activeMissionId ? this.findMission(this.activeMissionId) : undefined;
    if (activeMission) {
      this.missionTodoLastLoadedAt.set(activeMission.id, 0);
      void this.refreshMissionTodoIfNeeded(activeMission);
    }

    this.render(this.store.getState());
  }

  private render(state: OverseerState): void {
    const filteredMissions = filterMissionsForList(state.missions, this.filterText, this.filterScope);
    const hasAnyMissions = state.missions.length > 0;
    const hasVisibleMissions = filteredMissions.length > 0;
    const hasActiveFilters = hasActiveMissionListFilters(this.filterText, this.filterScope);
    const filterSummaryText = describeMissionFilterSummary({
      totalCount: state.missions.length,
      visibleCount: filteredMissions.length,
      hasActiveFilters,
    });
    this.elements.retryButton.hidden = resolveRetryConnectionButtonHidden(state);
    this.elements.filterClearButtonElement.hidden = !hasActiveFilters;
    this.elements.filterStatusElement.hidden = !filterSummaryText;
    this.elements.filterStatusElement.textContent = filterSummaryText ?? "";
    this.elements.hintElement.textContent = hasAnyMissions
      ? "Auto approvals are active for mission cycles. Start a new mission here when you need another thread."
      : "Start a mission here with a project name and initial prompt.";
    this.elements.startMissionButton.disabled = this.missionStartSubmitting;
    this.renderMissionStartDialog();

    const sections = buildMissionSections(filteredMissions);
    if (!hasAnyMissions) {
      this.activeMissionId = undefined;
      this.elements.filterClearButtonElement.hidden = true;
      this.elements.filterStatusElement.hidden = true;
      this.elements.filterStatusElement.textContent = "";
      this.elements.listElement.replaceChildren(
        H.create("article")
          .class("mission-card")
          .append(
            H.strong().class("mission-card__title").text("No missions yet").el(),
            H.create("p")
              .class("mission-card__summary")
              .text("Use Start Mission to launch the first project mission from this screen.")
              .el(),
          )
          .el(),
      );
      this.activeMissionDetailElements = undefined;
      this.elements.detailElement.replaceChildren(createEmptyMissionDetailElement());
      return;
    }

    if (!hasVisibleMissions) {
      this.activeMissionId = undefined;
      this.elements.listElement.replaceChildren(
        H.create("article")
          .class("mission-card")
          .append(
            H.strong().class("mission-card__title").text("No missions match current filter").el(),
            H.create("p")
              .class("mission-card__summary")
              .text("Adjust scope/search or use Clear to show mission cards.")
              .el(),
          )
          .el(),
      );
      this.activeMissionDetailElements = undefined;
      this.elements.detailElement.replaceChildren(createEmptyMissionDetailElement());
      return;
    }

    const selectionState = resolveMissionListSelection({
      missions: state.missions,
      filteredMissions,
      selectedMissionId: this.selectedMissionId,
    });
    this.selectedMissionId = selectionState.selectedMissionId;
    this.activeMissionId = selectionState.activeMissionId;

    const sectionElements = sections.map((section) => {
      const cards = section.missions.map((mission) => this.createMissionCardElement(mission, this.activeMissionId, state.tasks));
      return H.create("section")
        .class("mission-section", `mission-section--${section.key}`)
        .append(
          H.strong().class("mission-section__title").text(section.title).el(),
          H.div().class("mission-section__cards").append(...cards).el(),
        )
        .el();
    });
    const listScrollTop = this.elements.listElement.scrollTop;
    this.elements.listElement.replaceChildren(...sectionElements);
    this.elements.listElement.scrollTop = listScrollTop;

    const selectedMission = this.activeMissionId
      ? filteredMissions.find((mission) => mission.id === this.activeMissionId)
      : undefined;
    if (!selectedMission) {
      this.activeMissionDetailElements = undefined;
      this.elements.detailElement.replaceChildren(createEmptyMissionDetailElement());
      return;
    }

    const missionMessages = buildMissionMessagePreview(
      state.missionMessages.filter((message) => message.missionId === selectedMission.id),
    );
    const persistedModel = selectedMission.model ?? "";
    const persistedReasoningEffort = selectedMission.reasoningEffort ?? this.preferences.defaultReasoningEffort;
    const missionModel = this.missionModelDraftByMissionId.get(selectedMission.id) ?? persistedModel;
    const missionReasoningEffort =
      this.missionReasoningEffortDraftByMissionId.get(selectedMission.id) ?? persistedReasoningEffort;
    const missionModelError = this.missionModelErrorByMissionId.get(selectedMission.id);
    const missionModelStatus = this.missionModelStatusByMissionId.get(selectedMission.id);
    const missionPromptText = this.missionPromptDraftByMissionId.get(selectedMission.id) ?? selectedMission.goalPrompt;
    const missionPromptError = this.missionPromptErrorByMissionId.get(selectedMission.id);
    const missionPromptStatus = this.missionPromptStatusByMissionId.get(selectedMission.id);
    const pendingNextTaskMessage = selectedMission.pendingOperatorNote ?? "";
    const nextTaskMessageText =
      this.missionNextTaskMessageDraftByMissionId.get(selectedMission.id) ?? pendingNextTaskMessage;
    const nextTaskMessageError = this.missionNextTaskMessageErrorByMissionId.get(selectedMission.id);
    const nextTaskMessageStatus = this.missionNextTaskMessageStatusByMissionId.get(selectedMission.id);
    const missionDeleteError = this.missionDeleteErrorByMissionId.get(selectedMission.id);
    const missionDeleteStatus = this.missionDeleteStatusByMissionId.get(selectedMission.id);
    const missionDurationText = this.readMissionDurationText(selectedMission, state.tasks);
    void this.refreshMissionTodoIfNeeded(selectedMission);
    const missionTodoState = this.buildMissionTodoDetailState(selectedMission);
    const detailState = buildMissionDetailState({
      mission: selectedMission,
      ...(missionDurationText ? { missionDurationText } : {}),
      missionModelOptions: buildModelOptions(this.availableModels),
      missionModelValue: missionModel,
      missionReasoningOptions: resolveReasoningEffortOptions(this.availableModels, missionModel),
      missionReasoningEffort,
      missionPromptText,
      missionPromptDirty: missionPromptText !== selectedMission.goalPrompt,
      missionPromptSaving: this.missionPromptLoading.has(selectedMission.id),
      nextTaskMessageText,
      nextTaskMessageDirty:
        normalizeMissionNextTaskMessageDraft(nextTaskMessageText) !== normalizeMissionNextTaskMessageDraft(pendingNextTaskMessage),
      nextTaskMessageSaving: this.missionNextTaskMessageLoading.has(selectedMission.id),
      todoFilePath: missionTodoState.todoFilePath,
      todoText: missionTodoState.todoText,
      todoHint: missionTodoState.todoHint,
      modelDirty:
        missionModel !== persistedModel || missionReasoningEffort !== persistedReasoningEffort,
      modelSaving: this.missionModelLoading.has(selectedMission.id),
      loadingModels: this.loadingModels,
      messages: missionMessages,
      sectionState: this.getMissionDetailSectionState(selectedMission.id),
      ...(missionModelError ? { modelError: missionModelError } : {}),
      ...(missionModelStatus ? { modelStatus: missionModelStatus } : {}),
      ...(missionPromptError ? { missionPromptError } : {}),
      ...(missionPromptStatus ? { missionPromptStatus } : {}),
      ...(nextTaskMessageError ? { nextTaskMessageError } : {}),
      ...(nextTaskMessageStatus ? { nextTaskMessageStatus } : {}),
      ...(missionDeleteError ? { deleteMissionError: missionDeleteError } : {}),
      ...(missionDeleteStatus ? { deleteMissionStatus: missionDeleteStatus } : {}),
      deletingMission: this.missionDeleteLoading.has(selectedMission.id),
    });
    const preserveDetailRenderState =
      this.activeMissionId === selectedMission.id && !!this.activeMissionDetailElements;
    const detailSnapshot = preserveDetailRenderState && this.activeMissionDetailElements
      ? captureMissionDetailRenderSnapshot({
          detailScrollTop: this.elements.detailElement.scrollTop,
          activeElement: document.activeElement,
          missionPromptInput: this.activeMissionDetailElements.missionPromptInput,
          nextTaskMessageInput: this.activeMissionDetailElements.nextTaskMessageInput,
        })
      : undefined;

    const detailElements = createMissionDetailElement(detailState, {
      onMissionPromptInput: (nextText) => {
        this.missionPromptDraftByMissionId.set(selectedMission.id, nextText);
        this.missionPromptErrorByMissionId.delete(selectedMission.id);
        this.missionPromptStatusByMissionId.delete(selectedMission.id);
        this.refreshVisibleMissionPromptEditorState(selectedMission);
      },
      onSaveMissionPrompt: () => {
        void this.saveMissionPrompt(selectedMission);
      },
      onNextTaskMessageInput: (nextText) => {
        this.missionNextTaskMessageDraftByMissionId.set(selectedMission.id, nextText);
        this.missionNextTaskMessageErrorByMissionId.delete(selectedMission.id);
        this.missionNextTaskMessageStatusByMissionId.delete(selectedMission.id);
        this.refreshVisibleMissionNextTaskMessageEditorState(selectedMission);
      },
      onSaveNextTaskMessage: () => {
        void this.saveMissionNextTaskMessage(selectedMission);
      },
      onMissionModelInput: (nextModel) => {
        this.missionModelDraftByMissionId.set(selectedMission.id, nextModel);
        const currentReasoning =
          this.missionReasoningEffortDraftByMissionId.get(selectedMission.id) ?? this.preferences.defaultReasoningEffort;
        this.missionReasoningEffortDraftByMissionId.set(
          selectedMission.id,
          resolvePreferredReasoningEffort({
            availableModels: this.availableModels,
            selectedModelId: nextModel,
            currentReasoningEffort: currentReasoning,
          }),
        );
        this.missionModelErrorByMissionId.delete(selectedMission.id);
        this.missionModelStatusByMissionId.delete(selectedMission.id);
        this.refreshVisibleMissionModelEditorState(selectedMission);
      },
      onMissionReasoningInput: (nextReasoningEffort) => {
        this.missionReasoningEffortDraftByMissionId.set(selectedMission.id, nextReasoningEffort);
        this.missionModelErrorByMissionId.delete(selectedMission.id);
        this.missionModelStatusByMissionId.delete(selectedMission.id);
        this.refreshVisibleMissionModelEditorState(selectedMission);
      },
      onSaveMissionModel: () => {
        void this.saveMissionModel(selectedMission);
      },
      onToggleMessagesSection: () => {
        this.toggleDetailSection(selectedMission.id);
      },
      onOpenTask: (taskId) => {
        this.openTask(taskId);
      },
      onOpenSettings: () => {
        this.openSettings();
      },
      onDeleteMission: () => {
        void this.deleteMission(selectedMission);
      },
    });
    this.activeMissionDetailElements = detailElements;
    this.elements.detailElement.replaceChildren(detailElements.root);
    if (detailSnapshot) {
      restoreMissionDetailRenderSnapshot(detailSnapshot, {
        detailElement: this.elements.detailElement,
        missionPromptInput: detailElements.missionPromptInput,
        nextTaskMessageInput: detailElements.nextTaskMessageInput,
      });
    }
  }

  private createMissionCardElement(
    mission: Mission,
    activeMissionId: string | undefined,
    tasks: OverseerState["tasks"],
  ): HTMLElement {
    const missionTasks = tasks.filter((task) => task.missionId === mission.id);
    const cardState = buildMissionCardState(mission, {
      missionTasks,
    });
    const actionState = resolveMissionActionState(mission);
    const pauseButton = H.button()
      .class("mission-action")
      .attr("type", "button")
      .text(actionState.pauseLabel)
      .on("click", () => {
        void this.pauseMission(mission.id);
      })
      .el();
    pauseButton.hidden = !actionState.canPause;
    pauseButton.disabled = this.missionActionLoading.has(mission.id);

    const resumeButton = H.button()
      .class("mission-action")
      .attr("type", "button")
      .text("Resume")
      .on("click", () => {
        void this.resumeMission(mission.id);
      })
      .el();
    resumeButton.hidden = !actionState.canResume;
    resumeButton.disabled = this.missionActionLoading.has(mission.id);

    const openTaskButton = H.button()
      .class("mission-action")
      .attr("type", "button")
      .text("Open Task")
      .on("click", () => {
        if (actionState.openTaskId) {
          this.openTask(actionState.openTaskId);
        }
      })
      .el();
    openTaskButton.hidden = !actionState.openTaskId;

    const openSettingsButton = H.button()
      .class("mission-action")
      .attr("type", "button")
      .text("Open Settings")
      .on("click", () => {
        this.openSettings();
      })
      .el();
    openSettingsButton.hidden = !actionState.openSettingsForGuardrail;

    const deleteMissionButton = H.button()
      .class("mission-action")
      .attr("type", "button")
      .text("Delete")
      .on("click", () => {
        void this.deleteMission(mission);
      })
      .el();
    deleteMissionButton.hidden = mission.status === "running";
    deleteMissionButton.disabled = this.missionDeleteLoading.has(mission.id);

    const actionButtons = [pauseButton, resumeButton, openTaskButton, openSettingsButton, deleteMissionButton]
      .filter((button) => !button.hidden);
    const actionsElement = H.div()
      .class("mission-card__actions")
      .append(actionButtons)
      .el();
    actionsElement.hidden = actionButtons.length === 0;

    return H.create("article")
      .class("mission-card", activeMissionId === mission.id ? "mission-card--active" : "")
      .attr("tabindex", "0")
      .attr("aria-selected", activeMissionId === mission.id ? "true" : "false")
      .on("click", (event) => {
        if (shouldIgnoreMissionCardActivation(event.target)) {
          return;
        }

        this.selectMission(mission.id);
      })
      .on("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") {
          return;
        }
        if (shouldIgnoreMissionCardActivation(event.target)) {
          return;
        }

        event.preventDefault();
        this.selectMission(mission.id);
      })
      .append(
        H.div()
          .class("mission-card__head")
          .append(
            H.strong().class("mission-card__title").text(cardState.title).el(),
            H.span()
              .class("mission-card__status", `mission-card__status--${cardState.statusTone}`)
              .text(cardState.statusText)
              .el(),
          )
          .el(),
        H.create("p").class("mission-card__summary").text(cardState.summaryText).el(),
        H.create("p")
          .class("mission-card__meta", "mission-card__path")
          .attr("title", cardState.projectPath)
          .text(cardState.projectPath)
          .el(),
        H.create("p").class("mission-card__meta").text(cardState.runtimeText).el(),
        H.create("p")
          .class("mission-card__meta")
          .text(
            [cardState.runCountText, cardState.durationText, cardState.updatedText]
              .filter((part): part is string => typeof part === "string" && part.length > 0)
              .join(" · "),
          )
          .el(),
        H.create("p").class("mission-card__meta").text(cardState.progressText).el(),
        cardState.pendingNoteText
          ? H.create("p").class("mission-card__pending-note").text(cardState.pendingNoteText).el()
          : H.create("p").class("mission-card__pending-note").attr("hidden", "true").el(),
        cardState.healthHintText
          ? H.create("p")
              .class("mission-card__health", cardState.healthTone ? `mission-card__health--${cardState.healthTone}` : "")
              .text(cardState.healthHintText)
              .el()
          : H.create("p").class("mission-card__health").attr("hidden", "true").el(),
        actionsElement,
      )
      .el();
  }

  private readMissionDurationText(mission: Mission, tasks: OverseerState["tasks"]): string | undefined {
    const missionTasks = tasks.filter((task) => task.missionId === mission.id);
    if (missionTasks.length === 0) {
      return undefined;
    }

    return formatMissionDuration(sumMissionTaskDurationMilliseconds(missionTasks));
  }

  private selectMission(missionId: string): void {
    this.selectedMissionId = missionId;
    this.activeMissionId = missionId;
    this.render(this.store.getState());
  }

  private clearFilters(): void {
    if (!hasActiveMissionListFilters(this.filterText, this.filterScope)) {
      return;
    }

    this.filterScope = "all";
    this.filterText = "";
    this.elements.filterScopeSelectElement.value = "all";
    this.elements.filterInputElement.value = "";
    this.render(this.store.getState());
  }

  private async loadProjects(): Promise<void> {
    if (this.loadingProjects) {
      return;
    }

    this.loadingProjects = true;
    this.renderMissionStartDialog();

    try {
      const { projects, defaultTodoFilePath } = await this.client.listProjects();
      this.projectNames.clear();
      for (const project of projects) {
        const normalized = normalizeProjectName(project);
        if (normalized) {
          this.projectNames.add(normalized);
        }
      }
      this.defaultMissionTodoFilePath = defaultTodoFilePath;
      if (!this.missionStartDialogOpen) {
        this.missionStartTodoFilePath = defaultTodoFilePath;
      }
    } catch (error) {
      this.setMissionStartProjectLoadError(error);
    } finally {
      this.loadingProjects = false;
      this.renderMissionStartProjectOptions();
      this.renderMissionStartDialog();
    }
  }

  private async loadAvailableModels(): Promise<void> {
    if (this.loadingModels) {
      return;
    }

    this.loadingModels = true;
    this.renderMissionStartModelOptions();
    this.renderMissionStartDialog();

    try {
      const response = await this.client.listAvailableModels();
      this.availableModels = response.models;
      this.selectedModelId = resolvePreferredModelSelection({
        availableModels: response.models,
        currentModelId: this.selectedModelId,
        preferredModelId: this.preferences.defaultModelId,
        fallbackModelId: response.defaultModelId,
      });
      this.missionStartError = "";
    } catch (error) {
      this.setMissionStartModelLoadError(error);
    } finally {
      this.loadingModels = false;
      this.renderMissionStartModelOptions();
      this.renderMissionStartReasoningOptions();
      this.renderMissionStartDialog();
      this.render(this.store.getState());
    }
  }

  private renderMissionStartProjectOptions(): void {
    const projectSelectState = buildStartDialogProjectSelectRenderState(this.projectNames, this.selectedProjectName);
    const options = projectSelectState.options.map((project) => H.option(project.value, project.label));
    this.suppressProjectSelectChange = true;
    H.clear(this.elements.startMissionProjectSelect, options);
    this.elements.startMissionProjectSelect.value = projectSelectState.value;
    this.suppressProjectSelectChange = false;
  }

  private renderMissionStartModelOptions(): void {
    const modelSelectState = buildStartDialogModelSelectRenderState({
      availableModels: this.availableModels,
      selectedModelId: this.selectedModelId,
    });
    const options = modelSelectState.options.map((model) => H.option(model.value, model.label));
    this.suppressModelSelectChange = true;
    H.clear(this.elements.startMissionModelSelect, options);
    this.elements.startMissionModelSelect.value = modelSelectState.value;
    this.suppressModelSelectChange = false;
  }

  private renderMissionStartReasoningOptions(): void {
    const reasoningOptions = resolveReasoningEffortOptions(this.availableModels, this.selectedModelId);
    const options = reasoningOptions.map((option) => H.option(option.value, option.label));
    H.clear(this.elements.startMissionReasoningSelect, options);
    this.selectedReasoningEffort = resolvePreferredReasoningEffort({
      availableModels: this.availableModels,
      selectedModelId: this.selectedModelId,
      currentReasoningEffort: this.selectedReasoningEffort,
    });
    this.elements.startMissionReasoningSelect.value = this.selectedReasoningEffort;
  }

  private handleMissionStartProjectSelectChange(): void {
    if (this.suppressProjectSelectChange) {
      return;
    }

    const selectedValue = this.elements.startMissionProjectSelect.value;
    if (selectedValue !== NEW_PROJECT_OPTION_VALUE) {
      this.selectedProjectName = selectedValue;
      this.missionStartError = "";
      this.renderMissionStartDialog();
      return;
    }

    const rawName = window.prompt("New project name");
    const normalizedName = normalizeProjectName(rawName ?? "");
    if (!normalizedName) {
      this.renderMissionStartProjectOptions();
      return;
    }

    this.projectNames.add(normalizedName);
    this.selectedProjectName = normalizedName;
    this.missionStartError = "";
    this.renderMissionStartProjectOptions();
    this.renderMissionStartDialog();
  }

  private handleMissionStartModelSelectChange(): void {
    if (this.suppressModelSelectChange) {
      return;
    }

    this.selectedModelId = this.elements.startMissionModelSelect.value;
    this.renderMissionStartReasoningOptions();
    this.missionStartError = "";
    this.renderMissionStartDialog();
  }

  private openMissionStartDialog(): void {
    this.missionStartPromptDraft = this.buildDefaultMissionPromptDraft();
    this.missionStartTodoFilePath = this.defaultMissionTodoFilePath;
    if (this.availableModels.some((model) => model.id === this.preferences.defaultModelId)) {
      this.selectedModelId = this.preferences.defaultModelId;
    }
    this.selectedReasoningEffort = this.preferences.defaultReasoningEffort;
    this.renderMissionStartReasoningOptions();
    this.missionStartDialogOpen = true;
    this.missionStartError = "";
    void this.loadProjects();
    void this.loadAvailableModels();
    this.renderMissionStartDialog();
    this.elements.startMissionProjectSelect.focus();
  }

  private closeMissionStartDialog(): void {
    if (this.missionStartSubmitting) {
      return;
    }

    this.stopMissionStartVoiceListening();
    this.missionStartDialogOpen = false;
    this.missionStartError = "";
    this.renderMissionStartDialog();
    this.elements.startMissionButton.focus();
  }

  private renderMissionStartDialog(): void {
    const dialogState = buildMissionStartDialogState({
      promptDraft: this.missionStartPromptDraft,
      selectedProjectName: this.selectedProjectName,
      todoFilePath: this.missionStartTodoFilePath,
      selectedModel: this.selectedModelId,
      selectedReasoningEffort: this.selectedReasoningEffort,
      loadingProjects: this.loadingProjects,
      loadingModels: this.loadingModels,
      submitting: this.missionStartSubmitting,
    });
    const voiceState = buildVoiceDictationRenderState({
      recognitionAvailable: !!this.recognition,
      inputEnabled: this.preferences.speechInputEnabled,
      busy: this.missionStartSubmitting,
      listening: this.isMissionStartVoiceListening(),
      hidden: false,
      currentStatusText: this.missionStartVoiceStatus,
      readyStatusText: "Voice ready.",
    });

    const viewState = buildMissionStartDialogViewState({
      dialogOpen: this.missionStartDialogOpen,
      promptDraft: this.missionStartPromptDraft,
      todoFilePath: this.missionStartTodoFilePath,
      selectedProjectName: this.selectedProjectName,
      selectedModelId: this.selectedModelId,
      selectedReasoningEffort: this.selectedReasoningEffort,
      loadingProjects: this.loadingProjects,
      loadingModels: this.loadingModels,
      submitting: this.missionStartSubmitting,
      missionStartError: this.missionStartError,
      voiceState,
      dialogState,
    });
    this.applyMissionStartDialogViewState(viewState);
  }

  private applyMissionStartDialogViewState(viewState: MissionStartDialogViewState): void {
    this.renderMissionStartProjectOptions();
    this.elements.startMissionDialogElement.hidden = viewState.dialogHidden;
    if (this.elements.startMissionPromptInput.value !== viewState.promptValue) {
      this.elements.startMissionPromptInput.value = viewState.promptValue;
    }
    if (this.elements.startMissionTodoPathInput.value !== viewState.todoPathValue) {
      this.elements.startMissionTodoPathInput.value = viewState.todoPathValue;
    }
    this.elements.startMissionProjectSelect.disabled = viewState.projectSelectDisabled;
    this.elements.startMissionProjectSelect.value = viewState.projectValue;
    this.elements.startMissionTodoPathInput.disabled = viewState.todoPathDisabled;
    this.elements.startMissionModelSelect.disabled = viewState.modelSelectDisabled;
    this.elements.startMissionModelSelect.value = viewState.modelValue;
    this.elements.startMissionReasoningSelect.disabled = viewState.reasoningSelectDisabled;
    this.elements.startMissionReasoningSelect.value = viewState.reasoningValue;
    this.elements.startMissionPromptInput.disabled = viewState.promptDisabled;
    this.elements.startMissionHelperElement.textContent = viewState.helperText;
    this.elements.startMissionErrorElement.hidden = viewState.errorHidden;
    this.elements.startMissionErrorElement.textContent = viewState.errorText;
    applyStartDialogVoiceRenderState({
      statusElement: this.elements.startMissionVoiceStatusElement,
      buttonElement: this.elements.startMissionVoiceButton,
      voiceStatusHidden: viewState.voiceStatusHidden,
      voiceStatusText: viewState.voiceStatusText,
      voiceButtonDisabled: viewState.voiceButtonDisabled,
      voiceButtonText: viewState.voiceButtonText,
      voiceButtonHidden: viewState.voiceButtonHidden,
    });
    this.elements.startMissionCancelButton.textContent = viewState.cancelButtonText;
    this.elements.startMissionSubmitButton.textContent = viewState.submitButtonText;
    this.elements.startMissionCancelButton.disabled = viewState.cancelButtonDisabled;
    this.elements.startMissionSubmitButton.disabled = viewState.submitButtonDisabled;
  }

  private async submitMissionStart(): Promise<void> {
    if (this.missionStartSubmitting) {
      return;
    }

    const resolution = resolveMissionStartDraft(
      this.missionStartPromptDraft,
      this.selectedProjectName,
      this.missionStartTodoFilePath,
      this.selectedModelId,
      this.selectedReasoningEffort,
    );
    if (!resolution.ok) {
      this.missionStartError = resolution.message;
      this.renderMissionStartDialog();
      if (resolution.focusTarget === "project") {
        this.elements.startMissionProjectSelect.focus();
      } else if (resolution.focusTarget === "todoFilePath") {
        this.elements.startMissionTodoPathInput.focus();
      } else if (resolution.focusTarget === "model") {
        this.elements.startMissionModelSelect.focus();
      } else if (resolution.focusTarget === "reasoningEffort") {
        this.elements.startMissionReasoningSelect.focus();
      } else {
        this.elements.startMissionPromptInput.focus();
      }
      return;
    }

    this.stopMissionStartVoiceListening();
    this.missionStartSubmitting = true;
    this.missionStartError = "";
    this.renderMissionStartDialog();

    try {
      const created = await this.client.createMission({
        prompt: resolution.prompt,
        projectName: resolution.projectName,
        todoFilePath: resolution.todoFilePath,
        model: resolution.model,
        reasoningEffort: resolution.reasoningEffort,
      });
      this.projectNames.add(resolution.projectName);
      this.selectedProjectName = resolution.projectName;
      this.missionStartTodoFilePath = this.defaultMissionTodoFilePath;
      this.missionStartPromptDraft = this.buildDefaultMissionPromptDraft();
      this.missionStartVoiceStatus = "";
      await refreshSnapshot({
        client: this.client,
        store: this.store,
      });
      this.selectedMissionId = created.mission.id;
      this.activeMissionId = created.mission.id;
      this.missionStartDialogOpen = false;
    } catch (error) {
      this.setMissionStartSubmitError(error);
    } finally {
      this.missionStartSubmitting = false;
      this.render(this.store.getState());
      if (this.missionStartDialogOpen) {
        this.elements.startMissionProjectSelect.focus();
      }
    }
  }

  private async saveMissionModel(mission: Mission): Promise<void> {
    const draft = this.missionModelDraftByMissionId.get(mission.id) ?? mission.model ?? "";
    const reasoningEffort =
      this.missionReasoningEffortDraftByMissionId.get(mission.id) ?? mission.reasoningEffort ?? this.preferences.defaultReasoningEffort;
    if (!draft.trim() || this.missionModelLoading.has(mission.id)) {
      return;
    }

    this.missionModelLoading.add(mission.id);
    this.missionModelErrorByMissionId.delete(mission.id);
    this.missionModelStatusByMissionId.delete(mission.id);
    this.refreshVisibleMissionModelEditorState(mission);

    try {
      const updated = await this.client.updateMissionModel(mission.id, draft, reasoningEffort);
      this.missionModelDraftByMissionId.set(mission.id, updated.mission.model ?? "");
      this.missionReasoningEffortDraftByMissionId.set(
        mission.id,
        updated.mission.reasoningEffort ?? reasoningEffort,
      );
      this.missionModelStatusByMissionId.set(
        mission.id,
        `Saved. Future mission-cycle tasks will use ${updated.mission.model ?? "the selected model"} at ${updated.mission.reasoningEffort ?? reasoningEffort} reasoning.`,
      );
      this.store.upsertMission(updated.mission);
    } catch (error) {
      this.setMissionModelSaveError(mission.id, error);
    } finally {
      this.missionModelLoading.delete(mission.id);
      this.render(this.store.getState());
    }
  }

  private async saveMissionPrompt(mission: Mission): Promise<void> {
    const draft = this.missionPromptDraftByMissionId.get(mission.id) ?? mission.goalPrompt;
    if (!draft.trim() || this.missionPromptLoading.has(mission.id)) {
      return;
    }

    this.missionPromptLoading.add(mission.id);
    this.missionPromptErrorByMissionId.delete(mission.id);
    this.missionPromptStatusByMissionId.delete(mission.id);
    this.refreshVisibleMissionPromptEditorState(mission);
    try {
      const updated = await this.client.updateMissionPrompt(mission.id, draft);
      this.missionPromptDraftByMissionId.set(mission.id, updated.mission.goalPrompt);
      this.missionPromptStatusByMissionId.set(mission.id, "Saved. Next mission-cycle task will use this prompt.");
      this.store.upsertMission(updated.mission);
    } catch (error) {
      this.setMissionPromptSaveError(mission.id, error);
    } finally {
      this.missionPromptLoading.delete(mission.id);
      this.render(this.store.getState());
    }
  }

  private async saveMissionNextTaskMessage(mission: Mission): Promise<void> {
    if (this.missionNextTaskMessageLoading.has(mission.id)) {
      return;
    }

    const draft = this.missionNextTaskMessageDraftByMissionId.get(mission.id) ?? mission.pendingOperatorNote ?? "";
    this.missionNextTaskMessageLoading.add(mission.id);
    this.missionNextTaskMessageErrorByMissionId.delete(mission.id);
    this.missionNextTaskMessageStatusByMissionId.delete(mission.id);
    this.refreshVisibleMissionNextTaskMessageEditorState(mission);

    try {
      const updated = await this.client.updateMissionNextTaskMessage(mission.id, draft);
      const nextMessage = updated.mission.pendingOperatorNote ?? "";
      this.missionNextTaskMessageDraftByMissionId.delete(mission.id);
      this.missionNextTaskMessageStatusByMissionId.set(
        mission.id,
        nextMessage
          ? "Saved. Appended after the mission prompt when the next mission-cycle task starts."
          : "Saved. No message queued for the next mission-cycle task.",
      );
      this.store.upsertMission(updated.mission);
    } catch (error) {
      this.setMissionNextTaskMessageSaveError(mission.id, error);
    } finally {
      this.missionNextTaskMessageLoading.delete(mission.id);
      this.render(this.store.getState());
    }
  }

  private async pauseMission(missionId: string): Promise<void> {
    if (this.missionActionLoading.has(missionId)) {
      return;
    }

    this.missionActionLoading.add(missionId);
    this.render(this.store.getState());
    try {
      await this.client.pauseMission(missionId);
    } finally {
      this.missionActionLoading.delete(missionId);
      this.render(this.store.getState());
    }
  }

  private async resumeMission(missionId: string): Promise<void> {
    if (this.missionActionLoading.has(missionId)) {
      return;
    }

    this.missionActionLoading.add(missionId);
    this.render(this.store.getState());
    try {
      await this.client.resumeMission(missionId);
    } finally {
      this.missionActionLoading.delete(missionId);
      this.render(this.store.getState());
    }
  }

  private async deleteMission(mission: Mission): Promise<void> {
    if (this.missionDeleteLoading.has(mission.id)) {
      return;
    }

    const confirmed = window.confirm(
      `Delete mission ${mission.id}?\n\nThis removes the mission and mission-message history from Overseer state.`,
    );
    if (!confirmed) {
      return;
    }

    this.missionDeleteLoading.add(mission.id);
    this.missionDeleteErrorByMissionId.delete(mission.id);
    this.missionDeleteStatusByMissionId.delete(mission.id);
    this.render(this.store.getState());
    try {
      const deleted = await this.client.deleteMission(mission.id);
      this.missionModelDraftByMissionId.delete(mission.id);
      this.missionReasoningEffortDraftByMissionId.delete(mission.id);
      this.missionPromptDraftByMissionId.delete(mission.id);
      this.missionPromptErrorByMissionId.delete(mission.id);
      this.missionPromptStatusByMissionId.delete(mission.id);
      this.missionNextTaskMessageDraftByMissionId.delete(mission.id);
      this.missionNextTaskMessageErrorByMissionId.delete(mission.id);
      this.missionNextTaskMessageStatusByMissionId.delete(mission.id);
      this.missionNextTaskMessageLoading.delete(mission.id);
      this.missionModelErrorByMissionId.delete(mission.id);
      this.missionModelStatusByMissionId.delete(mission.id);
      this.detailSectionStateByMissionId.delete(mission.id);
      this.missionTodoByMissionId.delete(mission.id);
      this.missionTodoErrorByMissionId.delete(mission.id);
      this.missionTodoLoading.delete(mission.id);
      this.missionTodoLastLoadedAt.delete(mission.id);
      this.missionDeleteStatusByMissionId.set(mission.id, `Deleted ${deleted.missionId}.`);
      if (this.activeMissionId === mission.id) {
        this.activeMissionId = undefined;
        this.selectedMissionId = undefined;
      }
      await refreshSnapshot({
        client: this.client,
        store: this.store,
      });
    } catch (error) {
      this.setMissionDeleteError(mission.id, error);
    } finally {
      this.missionDeleteLoading.delete(mission.id);
      this.render(this.store.getState());
    }
  }

  private openTask(taskId: string): void {
    dispatchOpenTaskIntent({ taskId });
    dispatchNavigateIntent({ appId: "task-detail" });
  }

  private buildMissionTodoDetailState(mission: Mission): {
    todoFilePath: string;
    todoText: string;
    todoHint: string;
  } {
    const cached = this.missionTodoByMissionId.get(mission.id);
    const loading = this.missionTodoLoading.has(mission.id);
    const loadError = this.missionTodoErrorByMissionId.get(mission.id);
    const todoFilePath = cached?.todoFilePath ?? mission.todoFilePath;

    if (loadError) {
      return {
        todoFilePath,
        todoText: cached?.content ?? "",
        todoHint: `Failed to load todo file: ${loadError}`,
      };
    }

    if (!cached) {
      return {
        todoFilePath,
        todoText: "",
        todoHint: loading
          ? "Loading todo file..."
          : "Todo preview has not been loaded yet.",
      };
    }

    if (!cached.exists) {
      return {
        todoFilePath,
        todoText: "",
        todoHint: "Todo file is currently missing at this path.",
      };
    }

    return {
      todoFilePath,
      todoText: cached.content,
      todoHint: loading
        ? "Refreshing todo file..."
        : "Read-only todo preview. Refreshes while mission is active.",
    };
  }

  private async refreshMissionTodoIfNeeded(mission: Mission): Promise<void> {
    if (this.missionTodoLoading.has(mission.id)) {
      return;
    }

    const cached = this.missionTodoByMissionId.get(mission.id);
    const now = Date.now();
    if (!this.shouldRefreshMissionTodo(mission, cached, now)) {
      return;
    }

    this.missionTodoLoading.add(mission.id);
    try {
      const response = await this.client.fetchMissionTodo(mission.id);
      this.missionTodoByMissionId.set(mission.id, {
        todoFilePath: response.todoFilePath,
        exists: response.exists,
        content: response.content,
      });
      this.missionTodoErrorByMissionId.delete(mission.id);
    } catch (error) {
      this.setMissionTodoLoadError(mission.id, error);
    } finally {
      this.missionTodoLoading.delete(mission.id);
      this.missionTodoLastLoadedAt.set(mission.id, Date.now());
      if (this.activeMissionId === mission.id) {
        this.render(this.store.getState());
      }
    }
  }

  private shouldRefreshMissionTodo(
    mission: Mission,
    cached: MissionTodoViewState | undefined,
    now: number,
  ): boolean {
    if (this.hasMissionTodoPathChanged(mission, cached)) {
      return true;
    }

    return this.hasMissionTodoRefreshCadenceElapsed(mission, now);
  }

  private hasMissionTodoPathChanged(mission: Mission, cached: MissionTodoViewState | undefined): boolean {
    return cached?.todoFilePath !== mission.todoFilePath;
  }

  private hasMissionTodoRefreshCadenceElapsed(mission: Mission, now: number): boolean {
    const lastLoadedAt = this.missionTodoLastLoadedAt.get(mission.id) ?? 0;
    const refreshInterval = this.resolveMissionTodoRefreshIntervalMs(mission);
    return now - lastLoadedAt >= refreshInterval;
  }

  private resolveMissionTodoRefreshIntervalMs(mission: Mission): number {
    return mission.status === "running" || mission.status === "queued"
      ? MISSION_TODO_REFRESH_INTERVAL_MS
      : MISSION_TODO_REFRESH_INTERVAL_MS * 4;
  }

  private setMissionStartProjectLoadError(error: unknown): void {
    this.missionStartError = `Failed to load project list: ${normalizeError(error)}`;
  }

  private setMissionStartModelLoadError(error: unknown): void {
    this.missionStartError = `Failed to load models: ${normalizeError(error)}`;
  }

  private setMissionStartSubmitError(error: unknown): void {
    this.missionStartError = normalizeError(error);
  }

  private setMissionModelSaveError(missionId: string, error: unknown): void {
    this.missionModelErrorByMissionId.set(missionId, normalizeError(error));
  }

  private setMissionPromptSaveError(missionId: string, error: unknown): void {
    this.missionPromptErrorByMissionId.set(missionId, normalizeError(error));
  }

  private setMissionNextTaskMessageSaveError(missionId: string, error: unknown): void {
    this.missionNextTaskMessageErrorByMissionId.set(missionId, normalizeError(error));
  }

  private setMissionDeleteError(missionId: string, error: unknown): void {
    this.missionDeleteErrorByMissionId.set(missionId, normalizeError(error));
  }

  private setMissionTodoLoadError(missionId: string, error: unknown): void {
    this.missionTodoErrorByMissionId.set(missionId, normalizeError(error));
  }

  private refreshVisibleMissionModelEditorState(mission: Mission): void {
    const detailElements = this.resolveActiveMissionEditorElements(mission.id);
    if (!detailElements) {
      return;
    }

    const persistedModel = mission.model ?? "";
    const persistedReasoningEffort = mission.reasoningEffort ?? this.preferences.defaultReasoningEffort;
    const draftModel = this.readMissionEditorDraft(this.missionModelDraftByMissionId, mission.id, persistedModel);
    const draftReasoningEffort = this.readMissionEditorDraft(
      this.missionReasoningEffortDraftByMissionId,
      mission.id,
      persistedReasoningEffort,
    );
    const modelFeedback = this.readMissionEditorFeedback(
      mission.id,
      this.missionModelErrorByMissionId,
      this.missionModelStatusByMissionId,
    );
    const missionModelState = buildMissionModelEditorState({
      mission,
      missionModelOptions: buildModelOptions(this.availableModels),
      missionModelValue: draftModel,
      missionReasoningOptions: resolveReasoningEffortOptions(this.availableModels, draftModel),
      missionReasoningEffort: draftReasoningEffort,
      modelDirty: draftModel !== persistedModel || draftReasoningEffort !== persistedReasoningEffort,
      modelSaving: this.missionModelLoading.has(mission.id),
      loadingModels: this.loadingModels,
      ...(modelFeedback.error ? { modelError: modelFeedback.error } : {}),
      ...(modelFeedback.status ? { modelStatus: modelFeedback.status } : {}),
    });

    applyMissionModelEditorState(detailElements, missionModelState);
  }

  private refreshVisibleMissionPromptEditorState(mission: Mission): void {
    const detailElements = this.resolveActiveMissionEditorElements(mission.id);
    if (!detailElements) {
      return;
    }

    const draftPrompt = this.readMissionEditorDraft(this.missionPromptDraftByMissionId, mission.id, mission.goalPrompt);
    const promptFeedback = this.readMissionEditorFeedback(
      mission.id,
      this.missionPromptErrorByMissionId,
      this.missionPromptStatusByMissionId,
    );
    const promptEditorState = buildMissionPromptEditorState({
      mission,
      missionPromptText: draftPrompt,
      missionPromptDirty: draftPrompt !== mission.goalPrompt,
      missionPromptSaving: this.missionPromptLoading.has(mission.id),
      ...(promptFeedback.error ? { missionPromptError: promptFeedback.error } : {}),
      ...(promptFeedback.status ? { missionPromptStatus: promptFeedback.status } : {}),
    });

    detailElements.saveMissionPromptButton.disabled = promptEditorState.saveMissionPromptDisabled;
    detailElements.missionPromptHintElement.textContent = promptEditorState.missionPromptHint;
  }

  private refreshVisibleMissionNextTaskMessageEditorState(mission: Mission): void {
    const detailElements = this.resolveActiveMissionEditorElements(mission.id);
    if (!detailElements) {
      return;
    }

    const draftMessage = this.readMissionEditorDraft(
      this.missionNextTaskMessageDraftByMissionId,
      mission.id,
      mission.pendingOperatorNote ?? "",
    );
    const persistedMessage = mission.pendingOperatorNote ?? "";
    const nextTaskMessageFeedback = this.readMissionEditorFeedback(
      mission.id,
      this.missionNextTaskMessageErrorByMissionId,
      this.missionNextTaskMessageStatusByMissionId,
    );
    const nextTaskMessageEditorState = buildMissionNextTaskMessageEditorState({
      mission,
      nextTaskMessageText: draftMessage,
      nextTaskMessageDirty:
        normalizeMissionNextTaskMessageDraft(draftMessage) !== normalizeMissionNextTaskMessageDraft(persistedMessage),
      nextTaskMessageSaving: this.missionNextTaskMessageLoading.has(mission.id),
      ...(nextTaskMessageFeedback.error ? { nextTaskMessageError: nextTaskMessageFeedback.error } : {}),
      ...(nextTaskMessageFeedback.status ? { nextTaskMessageStatus: nextTaskMessageFeedback.status } : {}),
    });

    detailElements.saveNextTaskMessageButton.disabled =
      nextTaskMessageEditorState.saveNextTaskMessageDisabled;
    detailElements.nextTaskMessageHintElement.textContent =
      nextTaskMessageEditorState.nextTaskMessageHint;
  }

  private resolveActiveMissionEditorElements(missionId: string): MissionDetailElements | undefined {
    if (this.activeMissionId !== missionId) {
      return undefined;
    }
    return this.activeMissionDetailElements;
  }

  private readMissionEditorDraft<T>(
    draftByMissionId: ReadonlyMap<string, T>,
    missionId: string,
    fallbackValue: T,
  ): T {
    return draftByMissionId.get(missionId) ?? fallbackValue;
  }

  private readMissionEditorFeedback(
    missionId: string,
    errorByMissionId: ReadonlyMap<string, string>,
    statusByMissionId: ReadonlyMap<string, string>,
  ): { error?: string; status?: string } {
    const error = errorByMissionId.get(missionId);
    const status = statusByMissionId.get(missionId);
    return {
      ...(error ? { error } : {}),
      ...(status ? { status } : {}),
    };
  }

  private openSettings(): void {
    dispatchNavigateIntent({ appId: "settings" });
  }

  private setupRecognition(recognition: SpeechRecognitionLike | undefined): void {
    configureSpeechRecognition(recognition, {
      language: navigator.language || "en-US",
      onTranscript: (transcript) => {
        if (this.listeningVoiceTarget !== "mission-start") {
          return;
        }

        this.missionStartPromptDraft = transcript;
        this.missionStartError = "";
        this.renderMissionStartDialog();
      },
      onError: (error) => {
        const voiceTarget = this.listeningVoiceTarget;
        this.listeningVoiceTarget = undefined;
        if (voiceTarget !== "mission-start") {
          return;
        }

        this.missionStartVoiceStatus = describeVoiceDictationError(error);
        this.renderMissionStartDialog();
      },
      onEnd: () => {
        this.listeningVoiceTarget = undefined;
        this.renderMissionStartDialog();
      },
    });
  }

  private toggleMissionStartVoice(): void {
    const action = resolveVoiceDictationToggleAction({
      recognitionAvailable: !!this.recognition,
      inputEnabled: this.preferences.speechInputEnabled,
      busy: this.missionStartSubmitting,
      listening: this.isMissionStartVoiceListening(),
      hidden: false,
    });
    if (action === "noop") {
      return;
    }

    if (action === "stop") {
      this.stopMissionStartVoiceListening();
      this.renderMissionStartDialog();
      return;
    }

    try {
      this.recognition?.start();
      this.listeningVoiceTarget = "mission-start";
      this.missionStartVoiceStatus = describeVoiceDictationListening();
      this.renderMissionStartDialog();
    } catch {
      this.listeningVoiceTarget = undefined;
      this.missionStartVoiceStatus = describeVoiceDictationStartFailure();
      this.renderMissionStartDialog();
    }
  }

  private stopMissionStartVoiceListening(): void {
    if (this.listeningVoiceTarget === "mission-start") {
      this.stopVoiceListening();
    }
  }

  private stopVoiceListening(): void {
    if (this.recognition && this.listeningVoiceTarget) {
      this.recognition.stop();
    }

    this.listeningVoiceTarget = undefined;
  }

  private isMissionStartVoiceListening(): boolean {
    return this.listeningVoiceTarget === "mission-start";
  }

  private findMission(missionId: string): Mission | undefined {
    return this.store.getState().missions.find((mission) => mission.id === missionId);
  }

  private getMissionDetailSectionState(missionId: string): MissionDetailSectionState {
    const existingState = this.detailSectionStateByMissionId.get(missionId);
    if (existingState) {
      return existingState;
    }

    const initialState = createMissionDetailSectionState({
      viewportWidth: this.readViewportWidth(),
    });
    this.detailSectionStateByMissionId.set(missionId, initialState);
    return initialState;
  }

  private toggleDetailSection(missionId: string): void {
    const currentState = this.getMissionDetailSectionState(missionId);
    this.detailSectionStateByMissionId.set(
      missionId,
      toggleMissionDetailSection(currentState),
    );
    this.render(this.store.getState());
  }

  private readViewportWidth(): number {
    if (typeof window === "undefined") {
      return 1280;
    }

    return Number.isFinite(window.innerWidth) && window.innerWidth > 0
      ? window.innerWidth
      : 1280;
  }

  private async retryConnection(): Promise<void> {
    await executeRetryConnectionButtonAction({
      button: this.elements.retryButton,
      action: async () => {
        await refreshSnapshot({
          client: this.client,
          store: this.store,
        });
      },
      onFinally: () => {
        this.render(this.store.getState());
      },
    });
  }

  private buildDefaultMissionPromptDraft(): string {
    return this.preferences.defaultMissionMemoryPrompt;
  }

  private startMissionDurationRefresh(): void {
    this.stopMissionDurationRefresh();
    this.missionDurationRefreshTimerId = window.setInterval(() => {
      const state = this.store.getState();
      if (!this.shouldRefreshMissionDurations(state)) {
        return;
      }

      this.render(state);
    }, MISSION_DURATION_REFRESH_MS);
  }

  private stopMissionDurationRefresh(): void {
    if (typeof this.missionDurationRefreshTimerId === "number") {
      window.clearInterval(this.missionDurationRefreshTimerId);
      this.missionDurationRefreshTimerId = undefined;
    }
  }

  private shouldRefreshMissionDurations(state: OverseerState): boolean {
    if (state.missions.some((mission) => mission.status === "running" || mission.status === "queued")) {
      return true;
    }

    return state.tasks.some(
      (task) => !!task.missionId && (task.status === "running" || task.status === "queued"),
    );
  }
}

function shouldIgnoreMissionCardActivation(target: EventTarget | null): boolean {
  return target instanceof Element
    && !!target.closest("button, a, input, select, textarea, label");
}

function normalizeMissionFilterScope(value: string): MissionListFilterScope {
  switch (value) {
    case "active":
    case "waiting":
    case "paused":
    case "failed":
    case "completed":
      return value;
    default:
      return "all";
  }
}

function normalizeMissionNextTaskMessageDraft(value: string): string {
  return value.trim();
}
