import type { ApprovalRequest } from "../../shared/protocol.js";
import { requiresWriteApproval } from "./task-routing.js";
import type { UpdateTaskPatch } from "../store/TaskStore.js";

export interface CoordinatorApprovalEventInput {
  type: "approval.requested" | "approval.resolved";
  summary: string;
  payload: Record<string, unknown>;
}

export function getTaskApprovalReason(
  approvalMode: "off" | "strict",
  prompt: string,
  autoApprove = false,
): string | undefined {
  if (autoApprove) {
    return undefined;
  }

  if (approvalMode !== "strict") {
    return undefined;
  }

  return requiresWriteApproval(prompt);
}

export function buildApprovalRequestedEvent(
  approval: ApprovalRequest,
): CoordinatorApprovalEventInput {
  return {
    type: "approval.requested",
    summary: `Approval required: ${approval.reason}`,
    payload: {
      approvalId: approval.id,
    },
  };
}

export function buildAutoDeniedApprovalEvent(
  approval: ApprovalRequest,
): CoordinatorApprovalEventInput {
  return {
    type: "approval.resolved",
    summary: "Approval automatically denied because task was cancelled.",
    payload: {
      approvalId: approval.id,
      decision: approval.status,
    },
  };
}

export function buildDeniedApprovalTaskPatch(): UpdateTaskPatch {
  return {
    status: "cancelled",
    blockedByApprovalId: null,
    error: "Denied by approval gate.",
  };
}

export function buildDeniedApprovalEvent(
  approval: ApprovalRequest,
): CoordinatorApprovalEventInput {
  return {
    type: "approval.resolved",
    summary: "Approval denied. Task cancelled.",
    payload: {
      approvalId: approval.id,
      decision: approval.status,
    },
  };
}

export function buildApprovedApprovalTaskPatch(): UpdateTaskPatch {
  return {
    blockedByApprovalId: null,
    status: "queued",
    error: null,
  };
}

export function buildApprovedApprovalEvent(
  approval: ApprovalRequest,
): CoordinatorApprovalEventInput {
  return {
    type: "approval.resolved",
    summary: "Approval granted. Task returned to queue.",
    payload: {
      approvalId: approval.id,
      decision: approval.status,
    },
  };
}
