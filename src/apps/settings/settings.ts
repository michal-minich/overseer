import type {
  AuthStatusResponse,
  CodexSessionSummary,
  SubscriptionRateLimitsResponse,
  AvailableModelOption,
  ReasoningEffort,
} from "../../../shared/protocol";
import { H } from "../../helpers/h";
import { normalizeApiBaseUrl } from "../../system/api-base";
import {
  describeAuthStatusLoadFailure,
  describeAuthStatusLoading,
  describeAuthStatusSummary,
} from "../../system/auth-session-copy";
import { buildModelOptions } from "../../system/model-options";
import { REASONING_EFFORT_OPTIONS, resolveReasoningEffortOptions } from "../../system/reasoning-effort-options";
import { formatSubscriptionRateLimitPercent } from "../../system/subscription-rate-limit-badge";
import {
  describeSubscriptionRateLimitGuardrailSaveStart,
  describeSubscriptionRateLimitStatusAndGuardrailsLoading,
  describeSubscriptionRateLimitStatusLoading,
} from "../../system/subscription-rate-limit-copy";
import { formatDateTime } from "../../system/ui-format";

export interface SettingsElements {
  root: HTMLElement;
  hintElement: HTMLParagraphElement;
  runtimeAuthStatusElement: HTMLSpanElement;
  permissionStateElement: HTMLSpanElement;
  notificationsToggle: HTMLInputElement;
  speechPlaybackToggle: HTMLInputElement;
  speechInputToggle: HTMLInputElement;
  taskApprovalsToggle: HTMLInputElement;
  requestPermissionButton: HTMLButtonElement;
  voiceInputStatusElement: HTMLParagraphElement;
  defaultModelSelect: HTMLSelectElement;
  defaultReasoningEffortSelect: HTMLSelectElement;
  executionDefaultsStatusElement: HTMLParagraphElement;
  missionMemoryPromptTextarea: HTMLTextAreaElement;
  taskMemoryPromptTextarea: HTMLTextAreaElement;
  saveMemoryPromptsButton: HTMLButtonElement;
  memoryPromptsStatusElement: HTMLParagraphElement;
  currentPasswordInput: HTMLInputElement;
  newPasswordInput: HTMLInputElement;
  changePasswordButton: HTMLButtonElement;
  passwordStatusElement: HTMLParagraphElement;
  sessionSelectElement: HTMLSelectElement;
  sessionStatusElement: HTMLParagraphElement;
  refreshSessionsButton: HTMLButtonElement;
  importSessionButton: HTMLButtonElement;
  continueSessionButton: HTMLButtonElement;
  resetToRealButton: HTMLButtonElement;
  apiBaseInput: HTMLInputElement;
  apiBaseStatusElement: HTMLParagraphElement;
  applyApiBaseButton: HTMLButtonElement;
  resetApiBaseButton: HTMLButtonElement;
  reloadStateButton: HTMLButtonElement;
  projectRootsTextarea: HTMLTextAreaElement;
  projectTodoFilePathInput: HTMLInputElement;
  projectRootsStatusElement: HTMLParagraphElement;
  saveProjectRootsButton: HTMLButtonElement;
  fiveHourRateLimitInput: HTMLInputElement;
  weeklyRateLimitInput: HTMLInputElement;
  saveRateLimitGuardrailsButton: HTMLButtonElement;
  rateLimitStatusElement: HTMLParagraphElement;
}

interface CreateSettingsElementsInput {
  hintText: string;
  authStatusText: string;
  permissionText: string;
  passwordStatusText: string;
  sessionStatusText: string;
  apiBaseStatusText: string;
  projectRootsStatusText: string;
  rateLimitStatusText: string;
  voiceInputStatusText: string;
  executionDefaultsStatusText: string;
  memoryPromptsStatusText: string;
}

export function createSettingsElements(input: CreateSettingsElementsInput): SettingsElements {
  const heading = H.create("h2").class("section-title").text("Settings").el();
  const hintElement = H.create("p").class("section-hint").text(input.hintText).el();

  const runtimeSection = buildRuntimeSection(input.authStatusText);
  const defaultModelSelect = H.create("select").class("settings-select").el();
  const defaultReasoningEffortSelect = H.create("select")
    .class("settings-select")
    .append(H.option("low", "Low"), H.option("medium", "Medium"), H.option("high", "High"), H.option("xhigh", "X-High"))
    .el();
  const executionDefaultsStatusElement = H.create("p")
    .class("settings-meta")
    .text(input.executionDefaultsStatusText)
    .el();
  const missionMemoryPromptTextarea = H.create("textarea")
    .class("settings-input")
    .attr("rows", "8")
    .attr("placeholder", "Default mission start prompt")
    .el();
  const taskMemoryPromptTextarea = H.create("textarea")
    .class("settings-input")
    .attr("rows", "6")
    .attr("placeholder", "Default task start prompt")
    .el();
  const saveMemoryPromptsButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Save Prompt Defaults")
    .el();
  const memoryPromptsStatusElement = H.create("p")
    .class("settings-meta")
    .text(input.memoryPromptsStatusText)
    .el();
  const executionDefaultsSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Execution Defaults").el(),
      H.create("p")
        .class("settings-meta")
        .text("Applies when opening Start Mission and New Task. Mission Detail falls back to this reasoning effort when older missions do not have one saved yet.")
        .el(),
      defaultModelSelect,
      H.div()
        .class("settings-grid-two")
        .append(createInlineField("Reasoning Effort", defaultReasoningEffortSelect))
        .el(),
      executionDefaultsStatusElement,
      H.create("p")
        .class("settings-meta")
        .text("These defaults are pasted into new Mission/Task dialog textboxes so you can edit per run. Saving here updates future dialog defaults only.")
        .el(),
      H.create("p")
        .class("settings-meta")
        .text("Default Mission Prompt")
        .el(),
      missionMemoryPromptTextarea,
      H.create("p")
        .class("settings-meta")
        .text("Default Task Prompt")
        .el(),
      taskMemoryPromptTextarea,
      saveMemoryPromptsButton,
      memoryPromptsStatusElement,
    )
    .el();
  const fiveHourRateLimitInput = H.create("input")
    .class("settings-input", "settings-input--compact")
    .attr("type", "number")
    .attr("min", "0")
    .attr("max", "100")
    .attr("step", "1")
    .attr("placeholder", "20")
    .el();
  const weeklyRateLimitInput = H.create("input")
    .class("settings-input", "settings-input--compact")
    .attr("type", "number")
    .attr("min", "0")
    .attr("max", "100")
    .attr("step", "1")
    .attr("placeholder", "20")
    .el();
  const saveRateLimitGuardrailsButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Apply Start Guardrail")
    .el();
  const rateLimitStatusElement = H.create("p").class("settings-meta").text(input.rateLimitStatusText).el();
  const rateLimitSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Subscription Rate Limits").el(),
      H.create("p")
        .class("settings-meta")
        .text("Stop starting new runs when remaining 5h/weekly subscription budget drops below thresholds. Use 0 to disable a threshold, which allows starts while any credits remain (runs can still fail once credits are exhausted).")
        .el(),
      H.div()
        .class("settings-grid-two")
        .append(
          createInlineField("5h limit %", fiveHourRateLimitInput),
          createInlineField("Weekly limit %", weeklyRateLimitInput),
        )
        .el(),
      saveRateLimitGuardrailsButton,
      rateLimitStatusElement,
    )
    .el();

  const projectRootsTextarea = H.create("textarea")
    .class("settings-input")
    .attr("rows", "4")
    .attr("placeholder", "/Users/you/Documents")
    .el();
  const projectTodoFilePathInput = H.create("input")
    .class("settings-input")
    .attr("type", "text")
    .attr("placeholder", "docs/todo.md")
    .el();
  const saveProjectRootsButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Save Project Roots")
    .el();
  const projectRootsStatusElement = H.create("p").class("settings-meta").text(input.projectRootsStatusText).el();
  const projectRootsSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Project Roots").el(),
      H.create("p")
        .class("settings-meta")
        .text("Use one absolute path per line. Existing project names are scanned across all roots, and new project folders are created under the first root.")
        .el(),
      projectRootsTextarea,
      H.create("p")
        .class("settings-meta")
        .text("Default project todo file path (relative to project folder)")
        .el(),
      projectTodoFilePathInput,
      saveProjectRootsButton,
      projectRootsStatusElement,
    )
    .el();

  const requestPermissionButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Request Browser Notifications")
    .el();

  const notificationsToggle = createToggleInput();
  const speechPlaybackToggle = createToggleInput();
  const speechInputToggle = createToggleInput();
  const taskApprovalsToggle = createToggleInput();
  const permissionStateElement = H.span().class("settings-meta").text(input.permissionText).el();
  const voiceInputStatusElement = H.create("p").class("settings-meta").text(input.voiceInputStatusText).el();

  const uxSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Notifications and Voice").el(),
      createChoiceRow(notificationsToggle, "Enable browser notifications for approvals and completions"),
      createChoiceRow(speechPlaybackToggle, "Read overseer responses aloud"),
      createChoiceRow(speechInputToggle, "Enable voice dictation in message composers"),
      createChoiceRow(taskApprovalsToggle, "Require approvals for one-off Tasks (missions stay auto-approved)"),
      requestPermissionButton,
      permissionStateElement,
      voiceInputStatusElement,
    )
    .el();

  const currentPasswordInput = H.create("input")
    .class("settings-input")
    .attr("type", "password")
    .attr("autocomplete", "current-password")
    .attr("placeholder", "Current password")
    .el();
  const newPasswordInput = H.create("input")
    .class("settings-input")
    .attr("type", "password")
    .attr("autocomplete", "new-password")
    .attr("placeholder", "New password (minimum 8 characters)")
    .el();
  const changePasswordButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Change Password")
    .el();
  const passwordStatusElement = H.create("p").class("settings-meta").text(input.passwordStatusText).el();

  const passwordSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Local Password").el(),
      H.create("p")
        .class("settings-meta")
        .text("Change the app unlock password stored by Overseer setup-state. Env-managed passwords must be changed in the environment.")
        .el(),
      currentPasswordInput,
      newPasswordInput,
      changePasswordButton,
      passwordStatusElement,
    )
    .el();

  const sessionSelectElement = H.create("select").class("settings-select").el();
  const refreshSessionsButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Refresh Codex Sessions")
    .el();
  const importSessionButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Import Selected Session")
    .el();
  const continueSessionButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Continue in Tasks")
    .el();
  const resetToRealButton = H.button()
    .class("settings-action")
    .attr("type", "button")
    .text("Reset to Real History")
    .el();
  const sessionStatusElement = H.create("p").class("settings-meta").text(input.sessionStatusText).el();

  const codexSessionSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Codex Session Import").el(),
      H.create("p")
        .class("settings-meta")
        .text("Import previous Codex sessions, then continue them from the Tasks dialog.")
        .el(),
      sessionSelectElement,
      H.div()
        .class("settings-inline-actions")
        .append(refreshSessionsButton, importSessionButton, continueSessionButton, resetToRealButton)
        .el(),
      sessionStatusElement,
    )
    .el();

  const apiBaseInput = H.create("input")
    .class("settings-input")
    .attr("type", "text")
    .attr("placeholder", "https://your-backend.example.com/api or /api")
    .el();

  const applyApiBaseButton = H.button().class("settings-action").attr("type", "button").text("Apply API URL").el();
  const resetApiBaseButton = H.button().class("settings-action").attr("type", "button").text("Reset API URL").el();
  const reloadStateButton = H.button().class("settings-action").attr("type", "button").text("Reload App State").el();
  const apiBaseStatusElement = H.create("p").class("settings-meta").text(input.apiBaseStatusText).el();

  const apiBaseSection = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Backend API").el(),
      H.create("p")
        .class("settings-meta")
        .text("Use full URL for remote backend, or keep /api for same-origin proxy.")
        .el(),
      apiBaseInput,
      H.div()
        .class("settings-inline-actions")
        .append(applyApiBaseButton, resetApiBaseButton, reloadStateButton)
        .el(),
      apiBaseStatusElement,
    )
    .el();

  const root = H.div()
    .class("app-view", "settings-view")
    .append(
      heading,
      hintElement,
      runtimeSection.section,
      executionDefaultsSection,
      rateLimitSection,
      projectRootsSection,
      uxSection,
      passwordSection,
      codexSessionSection,
      apiBaseSection,
    )
    .el();

  return {
    root,
    hintElement,
    runtimeAuthStatusElement: runtimeSection.authStatusElement,
    permissionStateElement,
    notificationsToggle,
    speechPlaybackToggle,
    speechInputToggle,
    taskApprovalsToggle,
    requestPermissionButton,
    voiceInputStatusElement,
    defaultModelSelect,
    defaultReasoningEffortSelect,
    executionDefaultsStatusElement,
    missionMemoryPromptTextarea,
    taskMemoryPromptTextarea,
    saveMemoryPromptsButton,
    memoryPromptsStatusElement,
    currentPasswordInput,
    newPasswordInput,
    changePasswordButton,
    passwordStatusElement,
    sessionSelectElement,
    sessionStatusElement,
    refreshSessionsButton,
    importSessionButton,
    continueSessionButton,
    resetToRealButton,
    apiBaseInput,
    apiBaseStatusElement,
    applyApiBaseButton,
    resetApiBaseButton,
    reloadStateButton,
    projectRootsTextarea,
    projectTodoFilePathInput,
    projectRootsStatusElement,
    saveProjectRootsButton,
    fiveHourRateLimitInput,
    weeklyRateLimitInput,
    saveRateLimitGuardrailsButton,
    rateLimitStatusElement,
  };
}

function buildRuntimeSection(authStatusText: string): {
  section: HTMLElement;
  authStatusElement: HTMLSpanElement;
} {
  const authStatusElement = H.span().class("settings-readonly__value").text(authStatusText).el();
  const authStatusLine = H.div()
    .class("settings-readonly")
    .append(H.span().class("settings-readonly__label").text("Auth").el(), authStatusElement)
    .el();

  const section = H.create("section")
    .class("settings-card")
    .append(
      H.strong().class("settings-card__title").text("Runtime mode").el(),
      createReadOnlyLine("Primary", "Codex via ChatGPT subscription"),
      createReadOnlyLine("Optional", "Agents API worker path (needs OPENAI_API_KEY)"),
      createReadOnlyLine("Approvals", "Task approvals are configurable in Settings; missions stay auto-approved."),
      authStatusLine,
    )
    .el();

  return {
    section,
    authStatusElement,
  };
}

function createReadOnlyLine(label: string, value: string): HTMLElement {
  const labelElement = H.span().class("settings-readonly__label").text(label).el();
  const valueElement = H.span().class("settings-readonly__value").text(value).el();
  return H.div().class("settings-readonly").append(labelElement, valueElement).el();
}

function createToggleInput(): HTMLInputElement {
  return H.create("input").attr("type", "checkbox").el();
}

function createChoiceRow(input: HTMLInputElement, label: string): HTMLLabelElement {
  input.classList.add("settings-choice__input");
  return H.create("label")
    .class("settings-choice")
    .append(input, H.span().text(label).el())
    .el();
}

function createInlineField(label: string, input: HTMLInputElement | HTMLSelectElement): HTMLElement {
  return H.create("label")
    .class("settings-inline-field")
    .append(H.span().class("settings-inline-field__label").text(label).el(), input)
    .el();
}

export interface SettingsSessionOption {
  value: string;
  label: string;
}

export interface SettingsPasswordControlsState {
  currentPasswordDisabled: boolean;
  newPasswordDisabled: boolean;
  submitDisabled: boolean;
}

export interface SettingsSessionControlsState {
  selectDisabled: boolean;
  refreshDisabled: boolean;
  importDisabled: boolean;
  continueDisabled: boolean;
  resetDisabled: boolean;
}

export interface SettingsExecutionDefaultsRenderState {
  modelOptions: SettingsSessionOption[];
  modelValue: string;
  modelDisabled: boolean;
  reasoningOptions: SettingsSessionOption[];
  reasoningValue: ReasoningEffort;
  reasoningDisabled: boolean;
}

export interface SettingsApiControlsState {
  applyDisabled: boolean;
  resetDisabled: boolean;
  reloadDisabled: boolean;
}

export interface SettingsProjectRootsControlsState {
  inputDisabled: boolean;
  saveDisabled: boolean;
}

export interface SettingsRateLimitControlsState {
  fiveHourDisabled: boolean;
  weeklyDisabled: boolean;
  applyDisabled: boolean;
}

export interface SettingsMemoryPromptControlsState {
  inputDisabled: boolean;
  saveDisabled: boolean;
}

export interface SettingsPasswordSubmitKeyInput {
  key: string;
  isComposing?: boolean;
  defaultPrevented?: boolean;
}

export interface SettingsSessionSelectState {
  options: SettingsSessionOption[];
  selectedSessionId: string;
}

export type ApiBaseApplyResult =
  | {
      ok: true;
      normalized: string;
      message: string;
    }
  | {
      ok: false;
      message: string;
    };

export const SETTINGS_HINT_TEXT =
  "Primary path uses Codex subscription. Approvals are disabled by default.";
export const SETTINGS_PASSWORD_INITIAL_TEXT =
  "Change the stored app password here when Overseer is using setup-state auth.";
export const SETTINGS_SESSION_INITIAL_TEXT = "Load sessions to import existing VS Code Codex history.";
export const SETTINGS_API_BASE_HINT_TEXT = "Set backend API URL for mobile/Vercel access.";
export const SETTINGS_PROJECT_ROOTS_INITIAL_TEXT = "Loading project roots...";
export const SETTINGS_RATE_LIMIT_INITIAL_TEXT =
  describeSubscriptionRateLimitStatusAndGuardrailsLoading();
export const SETTINGS_MEMORY_PROMPT_INITIAL_TEXT =
  "Edit default Mission/Task prompts.";
export const SETTINGS_AUTH_STATUS_INITIAL_TEXT = describeAuthStatusLoading();
export const SETTINGS_SESSION_PLACEHOLDER_VALUE = "";
export const SETTINGS_SESSION_PLACEHOLDER_LABEL = "Select a Codex session...";

// Auth

export function describeSettingsAuthStatusLoadStart(): string {
  return describeAuthStatusLoading();
}

export function describeSettingsAuthStatus(response: AuthStatusResponse): string {
  return describeAuthStatusSummary({
    authenticated: response.authenticated,
    passwordSource: response.passwordSourceDetail ?? response.passwordSource ?? "unknown",
  });
}

export function describeSettingsAuthStatusLoadFailure(errorMessage: string): string {
  return describeAuthStatusLoadFailure(errorMessage);
}

// Sessions

export function buildSettingsSessionOptions(
  sessions: readonly CodexSessionSummary[],
): SettingsSessionOption[] {
  return sessions.map((session) => {
    const source = session.source ?? "unknown";
    return {
      value: session.id,
      label: `${session.title} · ${source} · ${formatDateTime(session.updatedAt)}`,
    };
  });
}

export function resolveSettingsSessionSelection(options: {
  sessions: readonly CodexSessionSummary[];
  selectedSessionId?: string;
}): SettingsSessionSelectState {
  const sessionOptions = buildSettingsSessionOptions(options.sessions);
  const selectedSessionId = findSettingsSelectedSessionId(options.sessions, options.selectedSessionId) ?? "";
  return {
    options:
      sessionOptions.length === 0
        ? []
        : [{ value: SETTINGS_SESSION_PLACEHOLDER_VALUE, label: SETTINGS_SESSION_PLACEHOLDER_LABEL }, ...sessionOptions],
    selectedSessionId,
  };
}

export function buildSettingsSessionControlsState(options: {
  loadingSessions: boolean;
  importingSession: boolean;
  resettingState: boolean;
  sessionCount: number;
  selectedSessionId?: string;
}): SettingsSessionControlsState {
  const noSessions = options.sessionCount === 0;
  const noSelection = !options.selectedSessionId;
  const sessionActionDisabled = options.loadingSessions || options.importingSession || noSessions || noSelection;

  return {
    selectDisabled: options.loadingSessions || options.importingSession || noSessions,
    refreshDisabled: options.loadingSessions || options.importingSession,
    importDisabled: sessionActionDisabled,
    continueDisabled: sessionActionDisabled,
    resetDisabled: options.loadingSessions || options.importingSession || options.resettingState,
  };
}

export function describeSettingsSessionLoadStart(): string {
  return "Loading sessions...";
}

export function describeSettingsSessionLoadResult(sessionCount: number): string {
  if (sessionCount === 0) {
    return "No local Codex sessions found.";
  }

  return `${sessionCount} sessions loaded. Select one to import or continue.`;
}

export function describeSettingsSessionLoadFailure(errorMessage: string): string {
  return `Failed to load sessions: ${errorMessage}`;
}

export function describeSettingsSessionSelectionRequired(): string {
  return "Select a Codex session first.";
}

export function describeSettingsSessionImportStart(): string {
  return "Importing session...";
}

export function describeSettingsSessionImportSuccess(taskId: string, sessionId: string): string {
  return `Imported as task ${taskId}. Open Tasks to continue session ${sessionId}.`;
}

export function describeSettingsSessionImportFailure(errorMessage: string): string {
  return `Import failed: ${errorMessage}`;
}

export function describeSettingsSessionContinuationPrepared(sessionId: string): string {
  return `Continuation prepared in Tasks for session ${sessionId}.`;
}

export function describeSettingsSessionResetStart(): string {
  return "Resetting runtime state and importing recent Codex sessions...";
}

export function describeSettingsSessionResetSuccess(importedCount: number, taskCount: number): string {
  return `Reset complete: imported ${importedCount} sessions (${taskCount} tasks now in state).`;
}

export function describeSettingsSessionResetFailure(errorMessage: string): string {
  return `Reset failed: ${errorMessage}`;
}

// API Base

export function resolveApiBaseApply(candidate: string): ApiBaseApplyResult {
  const normalized = normalizeApiBaseUrl(candidate);
  if (!normalized) {
    return {
      ok: false,
      message: "Invalid API URL. Use /api or absolute http(s) URL.",
    };
  }

  return {
    ok: true,
    normalized,
    message: `Saved API URL: ${normalized}. Reloading...`,
  };
}

export function buildSettingsApiControlsState(options: {
  reloadingState: boolean;
}): SettingsApiControlsState {
  return {
    applyDisabled: options.reloadingState,
    resetDisabled: options.reloadingState,
    reloadDisabled: options.reloadingState,
  };
}

export function describeSettingsStateReloadStart(): string {
  return "Reloading app state from backend...";
}

export function describeSettingsStateReloadSuccess(): string {
  return "App state refreshed from backend.";
}

export function describeSettingsStateReloadFailure(errorMessage: string): string {
  return `State reload failed: ${errorMessage}`;
}

// Project Roots

export function buildSettingsProjectRootsControlsState(options: {
  loadingProjectRoots: boolean;
  savingProjectRoots: boolean;
}): SettingsProjectRootsControlsState {
  const disabled = options.loadingProjectRoots || options.savingProjectRoots;
  return {
    inputDisabled: disabled,
    saveDisabled: disabled,
  };
}

export function parseProjectRootsInput(
  candidate: string,
):
  | {
      ok: true;
      roots: string[];
    }
  | {
      ok: false;
      message: string;
    } {
  const roots: string[] = [];
  for (const line of candidate.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    if (!isLikelyAbsolutePath(trimmed)) {
      return {
        ok: false,
        message: "Project roots must use absolute paths, one per line.",
      };
    }

    if (!roots.includes(trimmed)) {
      roots.push(trimmed);
    }
  }

  return {
    ok: true,
    roots,
  };
}

export function parseProjectTodoFilePathInput(
  candidate: string,
):
  | {
      ok: true;
      value: string;
    }
  | {
      ok: false;
      message: string;
    } {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: "Default todo file path is required.",
    };
  }

  const slashNormalized = trimmed.replace(/\\/g, "/");
  if (
    slashNormalized.startsWith("/")
    || /^[a-zA-Z]:\//.test(slashNormalized)
    || slashNormalized.startsWith("//")
  ) {
    return {
      ok: false,
      message: "Default todo file path must be relative to the project directory.",
    };
  }

  const normalized = slashNormalized.replace(/^\.\/+/, "");
  if (!normalized || normalized.endsWith("/")) {
    return {
      ok: false,
      message: "Default todo file path must point to a file inside the project directory.",
    };
  }

  if (normalized.startsWith("../") || normalized.includes("/../")) {
    return {
      ok: false,
      message: "Default todo file path cannot traverse outside the project directory.",
    };
  }

  return {
    ok: true,
    value: normalized,
  };
}

export function describeSettingsProjectRootsLoadStart(): string {
  return "Loading project roots...";
}

export function describeSettingsProjectRootsLoadResult(
  rootCount: number,
  projectCount: number,
  defaultTodoFilePath: string,
): string {
  return `${rootCount} ${pluralize("project root", rootCount)} loaded. ${projectCount} known ${pluralize("project", projectCount)} available in the pickers. Default todo path: ${defaultTodoFilePath}.`;
}

export function describeSettingsProjectRootsLoadFailure(errorMessage: string): string {
  return `Failed to load project roots: ${errorMessage}`;
}

export function describeSettingsProjectRootsSaveStart(): string {
  return "Saving project roots...";
}

export function describeSettingsProjectRootsSaveSuccess(rootCount: number, defaultTodoFilePath: string): string {
  return `${rootCount} ${pluralize("project root", rootCount)} saved. New projects will use the first root. Default todo path: ${defaultTodoFilePath}.`;
}

export function describeSettingsProjectRootsSaveFailure(errorMessage: string): string {
  return `Failed to save project roots: ${errorMessage}`;
}

// Rate Limits

export function buildSettingsRateLimitControlsState(options: {
  loadingRateLimits: boolean;
  savingRateLimits: boolean;
}): SettingsRateLimitControlsState {
  const disabled = options.loadingRateLimits || options.savingRateLimits;
  return {
    fiveHourDisabled: disabled,
    weeklyDisabled: disabled,
    applyDisabled: disabled,
  };
}

export function parseRateLimitThresholdInput(
  candidate: string,
  label: "5h" | "weekly",
):
  | {
      ok: true;
      value: number;
    }
  | {
      ok: false;
      message: string;
    } {
  const trimmed = candidate.trim();
  if (!trimmed) {
    return {
      ok: false,
      message: `${label} limit threshold is required (0-100).`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      ok: false,
      message: `${label} limit threshold must be a number from 0 to 100.`,
    };
  }

  if (parsed < 0 || parsed > 100) {
    return {
      ok: false,
      message: `${label} limit threshold must stay within 0 to 100.`,
    };
  }

  if (parsed === 0) {
    return {
      ok: true,
      value: 0,
    };
  }

  const normalized = Math.trunc(parsed);
  if (normalized <= 0) {
    return {
      ok: true,
      value: 1,
    };
  }

  return {
    ok: true,
    value: Math.max(1, normalized),
  };
}

export function describeSettingsRateLimitLoadStart(): string {
  return describeSubscriptionRateLimitStatusLoading();
}

export function describeSettingsRateLimitLoadFailure(errorMessage: string): string {
  return `Failed to load subscription rate limits: ${errorMessage}`;
}

export function describeSettingsRateLimitSaveStart(): string {
  return describeSubscriptionRateLimitGuardrailSaveStart();
}

export function describeSettingsRateLimitSaveFailure(errorMessage: string): string {
  return `Failed to save rate-limit guardrails: ${errorMessage}`;
}

export function describeSettingsRateLimitStatus(response: SubscriptionRateLimitsResponse): string {
  const fiveHourThreshold = response.settings.fiveHourStopPercent;
  const weeklyThreshold = response.settings.weeklyStopPercent;
  const guardrailText = `Guardrails ${fiveHourThreshold}% / ${weeklyThreshold}% (5h / weekly).`;
  const remainingText = `Remaining ${formatSubscriptionRateLimitPercent(response.snapshot?.fiveHour?.remainingPercent)} / ${formatSubscriptionRateLimitPercent(response.snapshot?.weekly?.remainingPercent)}.`;
  const startText = response.status.blocked
    ? "New runs are currently blocked."
    : "New runs are currently allowed.";

  if (!response.available) {
    const unavailableStartText = response.status.blocked
      ? startText
      : "Rate-limit snapshot unavailable. New runs stay allowed until local data appears.";
    return `${guardrailText} ${unavailableStartText} ${response.message}`;
  }

  return `${guardrailText} ${remainingText} ${startText}`;
}

// Memory Prompts

export function buildSettingsMemoryPromptControlsState(options: {
  savingMemoryPrompt: boolean;
  dirty: boolean;
}): SettingsMemoryPromptControlsState {
  return {
    inputDisabled: options.savingMemoryPrompt,
    saveDisabled: options.savingMemoryPrompt || !options.dirty,
  };
}

export function describeSettingsMemoryPromptSaveStart(): string {
  return "Saving default prompts...";
}

export function describeSettingsMemoryPromptSaveSuccess(options: {
  missionEnabled: boolean;
  taskEnabled: boolean;
}): string {
  if (!options.missionEnabled && !options.taskEnabled) {
    return "Prompt defaults updated. Mission/Task dialogs may start empty where configured.";
  }

  if (options.missionEnabled && options.taskEnabled) {
    return "Mission/Task prompt defaults saved.";
  }

  return options.missionEnabled
    ? "Mission prompt default saved. Task dialog default is empty."
    : "Task prompt default saved. Mission dialog default is empty.";
}

export function describeSettingsMemoryPromptSaveFailure(errorMessage: string): string {
  return `Failed to save prompt defaults: ${errorMessage}`;
}

// Execution Defaults

export function buildSettingsExecutionDefaultsRenderState(options: {
  availableModels: readonly AvailableModelOption[];
  defaultModelId: string;
  defaultReasoningEffort: ReasoningEffort;
  loadingAvailableModels: boolean;
}): SettingsExecutionDefaultsRenderState {
  const modelOptions = buildModelOptions(options.availableModels);
  const selectModelOptions =
    options.defaultModelId && !modelOptions.some((option) => option.value === options.defaultModelId)
      ? [{ value: options.defaultModelId, label: `${options.defaultModelId} (saved default)` }, ...modelOptions]
      : modelOptions;

  const reasoningOptions = resolveReasoningEffortOptions(options.availableModels, options.defaultModelId);
  const reasoningValue = reasoningOptions.some((option) => option.value === options.defaultReasoningEffort)
    ? options.defaultReasoningEffort
    : reasoningOptions[0]?.value ?? REASONING_EFFORT_OPTIONS[0]!.value;

  return {
    modelOptions: selectModelOptions,
    modelValue: options.defaultModelId,
    modelDisabled: options.loadingAvailableModels || !selectModelOptions.some((option) => option.value.trim().length > 0),
    reasoningOptions: reasoningOptions.map((option) => ({ value: option.value, label: option.label })),
    reasoningValue,
    reasoningDisabled: false,
  };
}

// Notification And Speech

export function describeNotificationPermission(
  permission: NotificationPermission | "unsupported",
): string {
  if (permission === "unsupported") {
    return "Browser notification API is not available.";
  }

  if (permission === "granted") {
    return "Notification permission: granted";
  }

  if (permission === "denied") {
    return "Notification permission: denied";
  }

  return "Notification permission: default";
}

export function describeNotificationPermissionRequestResult(
  result: NotificationPermission | "unsupported",
): string {
  if (result === "granted") {
    return "Notification permission granted.";
  }

  if (result === "denied") {
    return "Notification permission denied in browser settings.";
  }

  if (result === "unsupported") {
    return "Notifications are not supported in this browser.";
  }

  return "Notification permission was dismissed.";
}

export function describeSettingsVoiceInputAvailability(recognitionAvailable: boolean): string {
  return recognitionAvailable
    ? "Voice dictation is available in Tasks and Missions."
    : "Voice dictation is not available in this browser.";
}

// Password

export function buildSettingsPasswordControlsState(options: {
  changingPassword: boolean;
}): SettingsPasswordControlsState {
  return {
    currentPasswordDisabled: options.changingPassword,
    newPasswordDisabled: options.changingPassword,
    submitDisabled: options.changingPassword,
  };
}

export function shouldSubmitSettingsPasswordFormWithKey(
  input: SettingsPasswordSubmitKeyInput,
): boolean {
  if (input.defaultPrevented || input.isComposing) {
    return false;
  }

  return input.key === "Enter" || input.key === "NumpadEnter";
}

export function describeSettingsPasswordValidationError(): string {
  return "Enter both current and new password.";
}

export function describeSettingsPasswordChangeStart(): string {
  return "Changing password...";
}

export function describeSettingsPasswordChangeSuccess(): string {
  return "Password changed for future unlocks.";
}

export function describeSettingsPasswordChangeFailure(errorMessage: string): string {
  return `Password change failed: ${errorMessage}`;
}


function findSettingsSelectedSessionId(
  sessions: readonly CodexSessionSummary[],
  selectedSessionId: string | undefined,
): string | undefined {
  if (!selectedSessionId) {
    return undefined;
  }

  return sessions.some((session) => session.id === selectedSessionId) ? selectedSessionId : undefined;
}

function isLikelyAbsolutePath(candidate: string): boolean {
  return candidate.startsWith("/")
    || /^[a-zA-Z]:[\\/]/.test(candidate)
    || candidate.startsWith("\\\\");
}

function pluralize(noun: string, count: number): string {
  return count === 1 ? noun : `${noun}s`;
}
