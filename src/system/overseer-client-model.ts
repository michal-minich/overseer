import type { CreateTaskRequest } from "../../shared/protocol";
import { normalizeApiBaseUrl } from "./api-base";
import { normalizeTrimmedText } from "./normalized-text";

export interface CreateTaskInput {
  prompt: string;
  title?: string | undefined;
  continueSessionId?: string | undefined;
  continueSessionCwd?: string | undefined;
  projectName?: string | undefined;
  model?: string | undefined;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh" | undefined;
  autoApprove?: boolean;
}

export function normalizeBasePath(basePath: string): string {
  return normalizeApiBaseUrl(basePath) ?? "/api";
}

export function buildCreateTaskRequest(input: CreateTaskInput): CreateTaskRequest {
  const body: CreateTaskRequest = {
    prompt: input.prompt,
  };

  setTrimmedString(body, "title", input.title);
  setTrimmedString(body, "continueSessionId", input.continueSessionId);
  setTrimmedString(body, "continueSessionCwd", input.continueSessionCwd);
  setTrimmedString(body, "projectName", input.projectName);
  setTrimmedString(body, "model", input.model);
  setTrimmedString(body, "reasoningEffort", input.reasoningEffort);
  if (input.autoApprove === true) {
    body.autoApprove = true;
  }

  return body;
}

function setTrimmedString<T extends object, K extends keyof T>(
  record: T,
  key: K,
  value: string | undefined,
): void {
  const normalized = normalizeTrimmedText(value);
  if (!normalized) {
    return;
  }

  (record as Record<keyof T, unknown>)[key] = normalized;
}
