import type { IncomingMessage, ServerResponse } from "node:http";
import type { ResolveApprovalRequest } from "../../../shared/protocol.js";
import {
  normalizeApprovalId,
  selectApprovalDecision,
} from "../api.js";
import { writeJson } from "../../http/response.js";
import type { ApiHandlerContext } from "../api.js";
import { readBodyOrError, writeCoordinatorResult, writeError } from "../api.js";
import type { ApiRouteHandlers } from "../api.js";

export function createApprovalApiHandlers(
  context: ApiHandlerContext,
): Pick<ApiRouteHandlers, "listApprovals" | "resolveApproval"> {
  return {
    listApprovals({ response }) {
      writeApprovalList(response, context);
    },
    async resolveApproval({ request, response }, approvalId) {
      await handleApprovalResolve(context, request, response, approvalId);
    },
  };
}

async function handleApprovalResolve(
  context: ApiHandlerContext,
  request: IncomingMessage,
  response: ServerResponse,
  approvalId: string,
): Promise<void> {
  const normalizedApprovalId = normalizeApprovalId(approvalId);
  if (!normalizedApprovalId) {
    writeError(response, 400, "Approval id is required.");
    return;
  }

  const requestBody = await readBodyOrError<ResolveApprovalRequest>(request, response);
  if (!requestBody) {
    return;
  }

  const decision = selectApprovalDecision(requestBody);
  if (!decision) {
    writeError(response, 400, "Decision must be 'approved' or 'denied'.");
    return;
  }

  writeCoordinatorResult(
    response,
    200,
    context.coordinator.resolveApproval(normalizedApprovalId, decision),
    (value) => ({
      approval: value.approval,
      task: value.task,
    }),
  );
}

function writeApprovalList(
  response: ServerResponse,
  context: ApiHandlerContext,
): void {
  writeJson(response, 200, {
    approvals: context.coordinator.listApprovals(),
  });
}
