export interface TaskSessionSendCopyInput {
  taskId: string;
  blockedByApprovalId?: string | undefined;
}

export interface TaskCreateCopyInput {
  taskId: string;
  blockedByApprovalId?: string | undefined;
  continueSessionId?: string | undefined;
  projectName?: string | undefined;
}

export function describeTaskSessionSendSuccessCopy(options: TaskSessionSendCopyInput): string {
  if (options.blockedByApprovalId) {
    return `Session send queued as task ${options.taskId}; waiting for approval (${options.blockedByApprovalId}).`;
  }

  return `Session send queued as task ${options.taskId}.`;
}

export function describeTaskSessionSendFailureCopy(errorMessage: string): string {
  return `Session send failed: ${errorMessage}`;
}

export function describeTaskCreateResultCopy(options: TaskCreateCopyInput): string {
  if (options.blockedByApprovalId) {
    return `Task ${options.taskId} queued and waiting for approval (${options.blockedByApprovalId}). Open Approvals tab.`;
  }

  const sessionText = options.continueSessionId ? ` continuing session ${options.continueSessionId}` : "";
  const projectText = options.projectName ? ` in project ${options.projectName}` : "";
  return `Task ${options.taskId} queued${sessionText}${projectText}.`;
}
