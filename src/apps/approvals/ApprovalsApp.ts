import type { ApprovalDecision } from "../../../shared/protocol";
import type { AppView } from "../../system/common";
import { OverseerClient } from "../../system/OverseerClient";
import type { OverseerState } from "../../system/OverseerStore";
import { OverseerStore } from "../../system/OverseerStore";
import { normalizeError } from "../../system/ui-format";
import { refreshSnapshot } from "../../system/snapshot-refresh";
import { executeRetryConnectionButtonAction, resolveRetryConnectionButtonHidden } from "../../system/retry-connection-button-state";
import {
  type ApprovalRecentOrderMode,
  type ApprovalScope,
  applyApprovalScope,
  buildApprovalCardState,
  buildApprovalEmptyCardState,
  buildApprovalRenderLists,
  buildApprovalScopeEmptyCardState,
  buildApprovalsSectionMetaText,
  buildApprovalsViewState,
  createApprovalCardElement,
  createApprovalEmptyCardElement,
  createApprovalScopeEmptyCardElement,
  createApprovalsElements,
  createApprovalSectionElement,
  readApprovalControlPreferences,
  resolveApprovalRecentOrderMode,
  resolveApprovalScope,
  writeApprovalControlPreferences,
} from "./approvals";
import { dispatchNavigateIntent, dispatchOpenTaskIntent } from "../../system/ui-intents";

export class ApprovalsApp implements AppView {
  readonly id = "approvals" as const;
  readonly title = "Approvals";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly scopeSelectElement: HTMLSelectElement;
  private readonly orderSelectElement: HTMLSelectElement;
  private readonly listElement: HTMLDivElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly statusElement: HTMLParagraphElement;
  private readonly inFlight = new Set<string>();
  private scope: ApprovalScope = "all";
  private orderMode: ApprovalRecentOrderMode = "newest";
  private statusNote = "";
  private unsubscribeFromStore: (() => void) | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
  ) {
    const persistedPreferences = readApprovalControlPreferences(window.localStorage);
    this.scope = persistedPreferences.scope;
    this.orderMode = persistedPreferences.orderMode;

    const elements = createApprovalsElements();
    this.root = elements.root;
    this.hintElement = elements.hintElement;
    this.scopeSelectElement = elements.scopeSelectElement;
    this.orderSelectElement = elements.orderSelectElement;
    this.listElement = elements.listElement;
    this.retryButton = elements.retryButton;
    this.statusElement = elements.statusElement;

    this.retryButton.addEventListener("click", () => {
      void this.retryConnection();
    });
    this.scopeSelectElement.addEventListener("change", () => {
      this.scope = resolveApprovalScope(this.scopeSelectElement.value);
      writeApprovalControlPreferences(window.localStorage, {
        scope: this.scope,
        orderMode: this.orderMode,
      });
      this.render(this.store.getState());
    });
    this.orderSelectElement.addEventListener("change", () => {
      this.orderMode = resolveApprovalRecentOrderMode(this.orderSelectElement.value);
      writeApprovalControlPreferences(window.localStorage, {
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

    const viewState = buildApprovalsViewState({
      approvals: state.approvals,
      connected: state.connected,
      connectionPhase: state.connectionPhase,
      ...(state.connectionError ? { connectionError: state.connectionError } : {}),
    });
    this.hintElement.textContent = viewState.hintText;
    this.retryButton.hidden = resolveRetryConnectionButtonHidden(state);
    this.statusElement.hidden = !this.statusNote;
    this.statusElement.textContent = this.statusNote;
    this.orderSelectElement.disabled = viewState.showEmptyCard;

    if (viewState.showEmptyCard) {
      this.listElement.replaceChildren(createApprovalEmptyCardElement(buildApprovalEmptyCardState()));
      return;
    }

    const renderLists = applyApprovalScope(buildApprovalRenderLists(state.approvals, {
      recentOrderMode: this.orderMode,
    }), this.scope);
    if (renderLists.pendingApprovals.length === 0 && renderLists.recentApprovals.length === 0) {
      this.listElement.replaceChildren(createApprovalScopeEmptyCardElement(buildApprovalScopeEmptyCardState(this.scope)));
      return;
    }

    const sections: HTMLElement[] = [];

    if (renderLists.pendingApprovals.length > 0) {
      sections.push(createApprovalSectionElement(
        {
          titleText: "Pending",
          metaText: buildApprovalsSectionMetaText({
            visibleCount: renderLists.pendingApprovals.length,
            totalCount: renderLists.pendingTotalCount,
            label: "waiting",
          }),
        },
        renderLists.pendingApprovals.map((approval) => this.createApprovalCard(approval)),
      ));
    }

    if (renderLists.recentApprovals.length > 0) {
      sections.push(createApprovalSectionElement(
        {
          titleText: "Recent Decisions",
          metaText: buildApprovalsSectionMetaText({
            visibleCount: renderLists.recentApprovals.length,
            totalCount: renderLists.recentTotalCount,
            label: "recent",
          }),
        },
        renderLists.recentApprovals.map((approval) => this.createApprovalCard(approval)),
      ));
    }

    this.listElement.replaceChildren(...sections);
  }

  private createApprovalCard(approval: OverseerState["approvals"][number]): HTMLElement {
    const cardState = buildApprovalCardState({
      approval,
      inFlight: this.inFlight.has(approval.id),
    });

    return createApprovalCardElement(cardState, {
      onApprove: () => {
        void this.resolveApproval(approval.id, "approved");
      },
      onDeny: () => {
        void this.resolveApproval(approval.id, "denied");
      },
      onOpenTask: () => {
        dispatchOpenTaskIntent({ taskId: approval.taskId });
        dispatchNavigateIntent({ appId: "task-detail" });
      },
    });
  }

  private async resolveApproval(approvalId: string, decision: ApprovalDecision): Promise<void> {
    if (this.inFlight.has(approvalId)) {
      return;
    }

    this.inFlight.add(approvalId);
    this.statusNote = `Submitting ${decision} decision for ${approvalId}...`;
    this.render(this.store.getState());

    try {
      await this.client.resolveApproval(approvalId, decision);
      this.statusNote = `Decision saved for ${approvalId}.`;
    } catch (error) {
      const message = normalizeError(error);
      this.statusNote = `Failed to resolve ${approvalId}: ${message}`;
      console.warn(`[approvals] resolve failed for ${approvalId}`, message);
    } finally {
      this.inFlight.delete(approvalId);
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
