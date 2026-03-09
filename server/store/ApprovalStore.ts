import type { ApprovalDecision, ApprovalRequest } from "../../shared/protocol.js";
import { allocateEntityId, inferNextEntityId } from "./entity-id.js";
import { normalizeNextId } from "./IdCounters.js";

export class ApprovalStore {
  private readonly approvals = new Map<string, ApprovalRequest>();
  private nextId: number;

  constructor(initialApprovals: readonly ApprovalRequest[] = [], initialNextId?: number) {
    for (const approval of initialApprovals) {
      this.approvals.set(approval.id, approval);
    }

    const inferredNextId = inferNextEntityId(initialApprovals.map((approval) => approval.id), "approval");
    this.nextId = Math.max(inferredNextId, normalizeNextId(initialNextId, 1));
  }

  create(taskId: string, reason: string): ApprovalRequest {
    const now = new Date().toISOString();
    const id = this.allocateApprovalId();
    const approval: ApprovalRequest = {
      id,
      taskId,
      reason,
      status: "pending",
      createdAt: now,
    };

    this.approvals.set(approval.id, approval);
    return approval;
  }

  get(approvalId: string): ApprovalRequest | undefined {
    return this.approvals.get(approvalId);
  }

  list(): ApprovalRequest[] {
    return [...this.approvals.values()].sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  findPendingByTaskId(taskId: string): ApprovalRequest | undefined {
    for (const approval of this.approvals.values()) {
      if (approval.taskId === taskId && approval.status === "pending") {
        return approval;
      }
    }
    return undefined;
  }

  resolve(approvalId: string, decision: ApprovalDecision): ApprovalRequest | undefined {
    const current = this.approvals.get(approvalId);
    if (!current || current.status !== "pending") {
      return undefined;
    }

    const next: ApprovalRequest = {
      ...current,
      status: decision,
      resolvedAt: new Date().toISOString(),
    };

    this.approvals.set(approvalId, next);
    return next;
  }

  clear(): void {
    this.approvals.clear();
  }

  getNextId(): number {
    return this.nextId;
  }

  private allocateApprovalId(): string {
    const allocated = allocateEntityId("approval", this.nextId, (id) => this.approvals.has(id));
    this.nextId = allocated.nextId;
    return allocated.id;
  }
}
