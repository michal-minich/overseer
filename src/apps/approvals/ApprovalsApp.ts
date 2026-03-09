import { H } from "../../helpers/h";
import { OverseerClient } from "../../system/overseer-client";
import type { OverseerState } from "../../system/overseer-store";
import { OverseerStore } from "../../system/overseer-store";
import type { ApprovalDecision, ApprovalRequest } from "../../../shared/protocol";
import type { AppView } from "../../system/common";
import { formatClockTime, normalizeError } from "../../system/ui-format";

export class ApprovalsApp implements AppView {
  readonly id = "approvals" as const;
  readonly title = "Approvals";
  readonly root: HTMLElement;

  private readonly hintElement: HTMLParagraphElement;
  private readonly listElement: HTMLDivElement;
  private readonly inFlight = new Set<string>();

  private unsubscribeFromStore: (() => void) | undefined;

  constructor(
    private readonly store: OverseerStore,
    private readonly client: OverseerClient,
  ) {
    const heading = H.create("h2").class("section-title").text("Approvals").el();
    this.hintElement = H.create("p")
      .class("section-hint")
      .text("Explicit approval gates for write actions and sensitive commands.")
      .el();

    this.listElement = H.div().class("approvals-list").el();

    this.root = H.div().class("app-view", "approvals-view").append(heading, this.hintElement, this.listElement).el();

    this.unsubscribeFromStore = this.store.subscribe((state) => {
      this.render(state);
    });
  }

  dispose(): void {
    this.unsubscribeFromStore?.();
  }

  private render(state: OverseerState): void {
    const approvals = state.approvals;
    const pendingCount = approvals.filter((item) => item.status === "pending").length;

    if (pendingCount > 0) {
      this.hintElement.textContent = `${pendingCount} approval request(s) waiting.`;
    } else if (approvals.length > 0) {
      this.hintElement.textContent = "No pending approvals. Showing recent decisions.";
    } else if (state.connected) {
      this.hintElement.textContent = "No approval requests yet.";
    } else {
      this.hintElement.textContent = "Backend disconnected. Approval stream paused.";
    }

    if (approvals.length === 0) {
      const emptyCard = H.create("article")
        .class("approval-card")
        .append(
          H.div().class("approval-card__header").append(H.strong().class("approval-card__title").text("No pending approvals").el()).el(),
          H.create("p").class("approval-card__detail").text("Write actions that require confirmation will appear here.").el(),
        )
        .el();
      this.listElement.replaceChildren(emptyCard);
      return;
    }

    const cards = approvals.slice(0, 30).map((approval) => this.createApprovalCard(approval).el());
    this.listElement.replaceChildren(...cards);
  }

  private createApprovalCard(approval: ApprovalRequest) {
    const stateElement = H.span()
      .class("approval-card__state", `approval-card__state--${toStateClass(approval.status)}`)
      .text(approval.status)
      .el();

    const title = H.strong().class("approval-card__title").text(`Task ${approval.taskId}`).el();

    const detail = H.create("p").class("approval-card__detail").text(approval.reason).el();

    const metaText = approval.resolvedAt
      ? `Resolved ${formatClockTime(approval.resolvedAt)}`
      : `Requested ${formatClockTime(approval.createdAt)}`;
    const meta = H.create("p").class("approval-card__meta").text(metaText).el();

    const actions = H.div().class("approval-card__actions").el();

    if (approval.status === "pending") {
      const approveButton = H.button()
        .class("approval-card__action", "approval-card__action--approve")
        .attr("type", "button")
        .text("Approve")
        .el();

      const denyButton = H.button()
        .class("approval-card__action", "approval-card__action--deny")
        .attr("type", "button")
        .text("Deny")
        .el();

      const isDisabled = this.inFlight.has(approval.id);
      approveButton.disabled = isDisabled;
      denyButton.disabled = isDisabled;

      approveButton.addEventListener("click", () => {
        void this.resolveApproval(approval.id, "approved");
      });

      denyButton.addEventListener("click", () => {
        void this.resolveApproval(approval.id, "denied");
      });

      actions.append(approveButton, denyButton);
    }

    return H.create("article")
      .class("approval-card")
      .append(H.div().class("approval-card__header").append(title, stateElement).el(), detail, meta, actions);
  }

  private async resolveApproval(approvalId: string, decision: ApprovalDecision): Promise<void> {
    if (this.inFlight.has(approvalId)) {
      return;
    }

    this.inFlight.add(approvalId);

    try {
      await this.client.resolveApproval(approvalId, decision);
    } catch (error) {
      const message = normalizeError(error);
      console.warn(`[approvals] resolve failed for ${approvalId}`, message);
    } finally {
      this.inFlight.delete(approvalId);
      this.render(this.store.getState());
    }
  }
}

function toStateClass(status: ApprovalRequest["status"]): string {
  if (status === "approved") {
    return "approved";
  }
  if (status === "denied") {
    return "denied";
  }
  return "pending";
}
