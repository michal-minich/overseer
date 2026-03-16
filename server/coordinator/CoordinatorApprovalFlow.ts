import type { ApprovalDecision, ApprovalRequest, Task } from "../../shared/protocol.js";
import type { CoordinatorResult } from "./CoordinatorResult.js";
import { fail, ok } from "./CoordinatorResult.js";
import type { CoordinatorState } from "./CoordinatorState.js";
import {
  buildApprovedApprovalEvent,
  buildApprovedApprovalTaskPatch,
  buildApprovalRequestedEvent,
  buildAutoDeniedApprovalEvent,
  buildDeniedApprovalEvent,
  buildDeniedApprovalTaskPatch,
  getTaskApprovalReason,
} from "./coordinator-approval-flow-model.js";
import { appendCoordinatorTaskEvent } from "./coordinator-task-event-sink.js";

export class CoordinatorApprovalFlow {
  constructor(
    private readonly state: CoordinatorState,
    private readonly approvalMode: "off" | "strict",
    private readonly enqueueTask: (taskId: string) => void,
  ) {}

  maybeBlockTask(task: Task): Task | undefined {
    const approvalReason = getTaskApprovalReason(this.approvalMode, task.prompt, task.autoApprove === true);
    if (!approvalReason) {
      return undefined;
    }

    const approval = this.state.createApproval(task.id, approvalReason);
    const blockedTask = this.state.updateTask(task.id, {
      blockedByApprovalId: approval.id,
    });

    appendCoordinatorTaskEvent(this.state, task.id, buildApprovalRequestedEvent(approval));

    return blockedTask ?? task;
  }

  resolveApproval(
    approvalId: string,
    decision: ApprovalDecision,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    const approval = this.state.approval(approvalId);
    if (!approval) {
      return fail(404, "Approval request not found.");
    }

    if (approval.status !== "pending") {
      return fail(409, "Approval request is already resolved.");
    }

    const task = this.state.task(approval.taskId);
    if (!task) {
      return fail(404, "Task for approval was not found.");
    }

    const resolved = this.state.resolveApproval(approvalId, decision);
    if (!resolved) {
      return fail(409, "Approval request could not be resolved.");
    }

    if (decision === "denied") {
      return this.handleDeniedApproval(task.id, resolved);
    }

    return this.handleApprovedApproval(task.id, resolved);
  }

  resolvePendingApprovalAfterCancellation(taskId: string): void {
    const pendingApproval = this.state.findPendingApprovalByTaskId(taskId);
    if (!pendingApproval) {
      return;
    }

    const deniedApproval = this.state.resolveApproval(pendingApproval.id, "denied");
    if (!deniedApproval) {
      return;
    }

    appendCoordinatorTaskEvent(this.state, taskId, buildAutoDeniedApprovalEvent(deniedApproval));
  }

  private handleDeniedApproval(
    taskId: string,
    approval: ApprovalRequest,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    const cancelledTask = this.state.updateTask(taskId, buildDeniedApprovalTaskPatch());

    if (!cancelledTask) {
      return fail(404, "Task disappeared while resolving approval.");
    }

    appendCoordinatorTaskEvent(this.state, taskId, buildDeniedApprovalEvent(approval));

    return ok({
      approval,
      task: cancelledTask,
    });
  }

  private handleApprovedApproval(
    taskId: string,
    approval: ApprovalRequest,
  ): CoordinatorResult<{ approval: ApprovalRequest; task: Task }> {
    const approvedTask = this.state.updateTask(taskId, buildApprovedApprovalTaskPatch());

    if (!approvedTask) {
      return fail(404, "Task disappeared while resolving approval.");
    }

    appendCoordinatorTaskEvent(this.state, taskId, buildApprovedApprovalEvent(approval));

    this.enqueueTask(taskId);

    return ok({
      approval,
      task: approvedTask,
    });
  }

}
