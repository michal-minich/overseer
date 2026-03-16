import type { Worker } from "../../../shared/protocol";
import type { AppView } from "../../system/common";
import { OverseerClient } from "../../system/OverseerClient";
import type { OverseerState } from "../../system/OverseerStore";
import { OverseerStore } from "../../system/OverseerStore";
import { normalizeError } from "../../system/ui-format";
import { refreshSnapshot } from "../../system/snapshot-refresh";
import { executeRetryConnectionButtonAction, resolveRetryConnectionButtonHidden } from "../../system/retry-connection-button-state";
import { dispatchNavigateIntent, dispatchOpenTaskIntent } from "../../system/ui-intents";
import {
    type WorkerOrderMode,
    type WorkerScope,
    applyWorkerScope,
    buildWorkerCardState,
    buildWorkerScopeEmptyCardState,
    buildWorkerSectionStates,
    buildWorkersListState,
    buildWorkersOverviewState,
    createWorkerCardElement,
    createWorkersElements,
    createWorkersEmptyCardElement,
    createWorkersScopeEmptyCardElement,
    createWorkersSectionElement,
    describeWorkerAttentionHint,
    orderWorkerSections,
    readWorkerControlPreferences,
    renderWorkersOverviewElement,
    resolveWorkerOrderMode,
    resolveWorkerScope,
    resolveWorkerStatusAction,
    writeWorkerControlPreferences,
} from "./workers";

export class WorkersApp implements AppView {
  readonly id = "workers" as const;
  readonly title = "Workers";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly scopeSelectElement: HTMLSelectElement;
  private readonly orderSelectElement: HTMLSelectElement;
  private readonly summaryElement: HTMLDivElement;
  private readonly listElement: HTMLDivElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly inFlight = new Set<string>();
  private readonly actionNoteByWorkerId = new Map<string, string>();
  private scope: WorkerScope = "all";
  private orderMode: WorkerOrderMode = "default";
  private unsubscribeFromStore: (() => void) | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
  ) {
    const persistedPreferences = readWorkerControlPreferences(window.localStorage);
    this.scope = persistedPreferences.scope;
    this.orderMode = persistedPreferences.orderMode;

    const elements = createWorkersElements();
    this.root = elements.root;
    this.hintElement = elements.hintElement;
    this.scopeSelectElement = elements.scopeSelectElement;
    this.orderSelectElement = elements.orderSelectElement;
    this.summaryElement = elements.summaryElement;
    this.listElement = elements.listElement;
    this.retryButton = elements.retryButton;

    this.retryButton.addEventListener("click", () => {
      void this.retryConnection();
    });
    this.scopeSelectElement.addEventListener("change", () => {
      this.scope = resolveWorkerScope(this.scopeSelectElement.value);
      writeWorkerControlPreferences(window.localStorage, {
        scope: this.scope,
        orderMode: this.orderMode,
      });
      this.render(this.store.getState());
    });
    this.orderSelectElement.addEventListener("change", () => {
      this.orderMode = resolveWorkerOrderMode(this.orderSelectElement.value);
      writeWorkerControlPreferences(window.localStorage, {
        scope: this.scope,
        orderMode: this.orderMode,
      });
      this.render(this.store.getState());
    });

    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.render(state);
    });
  }

  dispose(): void {
    this.unsubscribeFromStore?.();
  }

  private render(state: OverseerState): void {
    this.scopeSelectElement.value = this.scope;
    this.orderSelectElement.value = this.orderMode;

    const listState = buildWorkersListState({
      workerCount: state.workers.length,
      connected: state.connected,
      connectionPhase: state.connectionPhase,
      ...(state.connectionError ? { connectionError: state.connectionError } : {}),
    });

    this.hintElement.hidden = listState.hintHidden;
    this.hintElement.textContent = listState.hintText;
    this.retryButton.hidden = resolveRetryConnectionButtonHidden(state);
    this.scopeSelectElement.disabled = listState.showEmptyCard;
    this.orderSelectElement.disabled = listState.showEmptyCard;

    const overviewState = buildWorkersOverviewState({
      workers: state.workers,
      tasks: state.tasks,
      approvals: state.approvals,
    });
    renderWorkersOverviewElement(this.summaryElement, overviewState);

    if (listState.showEmptyCard) {
      this.listElement.replaceChildren(createWorkersEmptyCardElement({
        onOpenSettings: () => {
          dispatchNavigateIntent({ appId: "settings" });
        },
      }));
      return;
    }

    const tasksById = new Map(state.tasks.map((task) => [task.id, task]));
    const sections = orderWorkerSections(
      applyWorkerScope(buildWorkerSectionStates(state.workers), this.scope),
      this.orderMode,
    );
    if (sections.length === 0) {
      const scopeEmptyCardState = buildWorkerScopeEmptyCardState(this.scope);
      this.listElement.replaceChildren(createWorkersScopeEmptyCardElement({
        detailText: scopeEmptyCardState.detailText,
        onShowAll: () => {
          this.scope = "all";
          this.render(this.store.getState());
        },
      }));
      return;
    }

    const sectionElements = sections.map((section) => {
      const cards = section.workers.map((worker) => {
        const attentionHint = describeWorkerAttentionHint(worker, {
          orderMode: this.orderMode,
        });
        const actionNote = this.actionNoteByWorkerId.get(worker.id);
        const cardState = buildWorkerCardState({
          worker,
          tasksById,
          inFlight: this.inFlight.has(worker.id),
          ...(attentionHint ? { attentionHint } : {}),
          ...(actionNote ? { actionNote } : {}),
        });

        return createWorkerCardElement(cardState, {
          onToggle: () => {
            void this.toggleWorkerStatus(worker);
          },
          onOpenTask: () => {
            this.openWorkerTask(cardState.currentTaskId);
          },
        });
      });

      return createWorkersSectionElement(section, cards);
    });

    this.listElement.replaceChildren(...sectionElements);
  }

  private openWorkerTask(taskId: string | undefined): void {
    if (!taskId) {
      return;
    }

    dispatchOpenTaskIntent({ taskId });
    dispatchNavigateIntent({ appId: "task-detail" });
  }

  private async toggleWorkerStatus(worker: Worker): Promise<void> {
    if (this.inFlight.has(worker.id)) {
      return;
    }

    const actionState = resolveWorkerStatusAction(worker);
    if (!actionState.canToggle || !actionState.nextStatus) {
      return;
    }

    this.inFlight.add(worker.id);
    this.actionNoteByWorkerId.set(worker.id, `Setting ${actionState.nextStatus}...`);
    this.render(this.store.getState());

    try {
      await this.client.updateWorkerStatus(worker.id, actionState.nextStatus);
      this.actionNoteByWorkerId.set(worker.id, `Worker set to ${actionState.nextStatus}.`);
    } catch (error) {
      this.actionNoteByWorkerId.set(worker.id, `Update failed: ${normalizeError(error)}`);
    } finally {
      this.inFlight.delete(worker.id);
      this.render(this.store.getState());
    }
  }

  private async retryConnection(): Promise<void> {
    await executeRetryConnectionButtonAction({
      button: this.retryButton,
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
}
