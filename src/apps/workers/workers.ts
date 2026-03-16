import type { ApprovalRequest, Task, TaskStatus, Worker, WorkerStatus } from "../../../shared/protocol";
import { H } from "../../helpers/h";
import {
    describeReconnectHint,
    describeUnavailableHint,
    hasActiveConnection,
    isConnecting,
} from "../../system/connection-state";
import { resolveScopeEmptyState } from "../../system/scope-empty-state-copy";
import { WORKERS_ORDER_STORAGE_KEY, WORKERS_SCOPE_STORAGE_KEY } from "../../system/storage-keys";
import { formatClockTime } from "../../system/ui-format";

export interface WorkersElements {
    root: HTMLElement;
    hintElement: HTMLParagraphElement;
    scopeSelectElement: HTMLSelectElement;
    orderSelectElement: HTMLSelectElement;
    retryButton: HTMLButtonElement;
    summaryElement: HTMLDivElement;
    listElement: HTMLDivElement;
}

export interface WorkersListState {
    hintText: string;
    hintHidden: boolean;
    showEmptyCard: boolean;
}

export interface WorkerStatusActionState {
    canToggle: boolean;
    actionLabel: string;
    nextStatus?: WorkerStatus;
    unsupportedReason?: string;
}

export interface WorkerCardState {
    id: string;
    status: WorkerStatus;
    runtimeText: string;
    focusText: string;
    secondaryFocusText: string;
    attentionHintText: string;
    updatedText: string;
    actionLabel: string;
    showAction: boolean;
    actionDisabled: boolean;
    noteText: string;
    showOpenTaskAction: boolean;
    openTaskLabel: string;
    currentTaskId?: string;
}

export interface WorkersOverviewState {
    workerCounts: {
        busy: number;
        idle: number;
        offline: number;
    };
    taskCounts: {
        running: number;
        queued: number;
        blocked: number;
    };
    chips: WorkersOverviewChipState[];
}

export interface WorkersOverviewChipState {
    key: string;
    label: string;
    tone: "neutral" | "active" | "attention";
}

export interface WorkerSectionState {
    key: "busy" | "idle" | "offline";
    titleText: string;
    metaText: string;
    workers: Worker[];
}

export type WorkerScope = "all" | "busy" | "ready" | "offline" | "assigned";
export type WorkerOrderMode = "default" | "attention";

export interface WorkerControlPreferences {
    scope: WorkerScope;
    orderMode: WorkerOrderMode;
}

export interface WorkerControlPreferencesStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export interface WorkerScopeEmptyCardState {
    scopeLabel: string;
    detailText: string;
}

export { WORKERS_SCOPE_STORAGE_KEY, WORKERS_ORDER_STORAGE_KEY };

export function createWorkersElements(): WorkersElements {
    const heading = H.create("h2").class("section-title").text("Workers").el();
    const hintElement = H.create("p").class("section-hint").text("Loading worker status...").el();
    const scopeSelectElement = H.create("select")
        .class("workers-filter__scope")
        .append(
            H.option("all", "All"),
            H.option("busy", "Busy"),
            H.option("ready", "Ready"),
            H.option("offline", "Offline"),
            H.option("assigned", "Assigned Task"),
        )
        .el();
    const orderSelectElement = H.create("select")
        .class("workers-filter__order")
        .append(
            H.option("default", "Default Order"),
            H.option("attention", "Attention First"),
        )
        .el();
    const filterRow = H.div()
        .class("workers-filter")
        .append(scopeSelectElement, orderSelectElement)
        .el();
    const retryButton = H.button().class("worker-card__action").attr("type", "button").text("Retry Connection").el();
    const summaryElement = H.div().class("workers-summary").el();
    const listElement = H.div().class("workers-sections").el();
    const root = H.div()
        .class("app-view", "workers-view")
        .append(heading, hintElement, filterRow, retryButton, summaryElement, listElement)
        .el();

    return {
        root,
        hintElement,
        scopeSelectElement,
        orderSelectElement,
        retryButton,
        summaryElement,
        listElement,
    };
}

export function createWorkersEmptyCardElement(actions?: { onOpenSettings?: () => void }): HTMLElement {
    const actionElement = actions?.onOpenSettings
        ? H.button()
              .class("worker-card__action")
              .attr("type", "button")
              .text("Open Settings")
              .on("click", actions.onOpenSettings)
              .el()
        : undefined;

    return createWorkerCardShell({
        titleText: "waiting",
        statusText: "offline",
        statusVariant: "offline",
        bodyElements: [
            H.create("p").class("worker-card__runtime").text("Start server with npm run dev:server").el(),
            H.create("p").class("worker-card__focus").text("No runtime connection").el(),
        ],
        actionElement,
    });
}

export function createWorkersScopeEmptyCardElement(options: {
    detailText: string;
    onShowAll: () => void;
}): HTMLElement {
    return createWorkerCardShell({
        titleText: "No matches",
        statusText: "scope",
        statusVariant: "offline",
        bodyElements: [H.create("p").class("worker-card__focus").text(options.detailText).el()],
        actionElement: H.button()
            .class("worker-card__action")
            .attr("type", "button")
            .text("Show All")
            .on("click", options.onShowAll)
            .el(),
    });
}

export function renderWorkersOverviewElement(
    container: HTMLDivElement,
    state: WorkersOverviewState,
): void {
    const chips = state.chips.map((chip) =>
        H.span()
            .class("workers-summary__chip", `workers-summary__chip--${chip.tone}`)
            .text(chip.label)
            .el(),
    );

    container.replaceChildren(...chips);
}

export function createWorkersSectionElement(
    state: WorkerSectionState,
    cards: readonly HTMLElement[],
): HTMLElement {
    return H.create("section")
        .class("workers-section", `workers-section--${state.key}`)
        .append(
            H.div()
                .class("workers-section__head")
                .append(
                    H.strong().class("workers-section__title").text(state.titleText).el(),
                    H.create("p").class("workers-section__meta").text(state.metaText).el(),
                )
                .el(),
            H.div().class("workers-grid").append(cards).el(),
        )
        .el();
}

export function createWorkerCardElement(
    state: WorkerCardState,
    actions: {
        onToggle: () => void;
        onOpenTask: () => void;
    },
): HTMLElement {
    const title = H.strong().class("worker-card__name").text(state.id).el();
    const status = H.span()
        .class("worker-card__status", `worker-card__status--${state.status}`)
        .text(state.status)
        .el();
    const runtime = H.create("p").class("worker-card__runtime").text(state.runtimeText).el();
    const focus = H.create("p").class("worker-card__focus").text(state.focusText).el();
    const secondaryFocus = H.create("p").class("worker-card__focus-meta").text(state.secondaryFocusText).el();
    const attentionHint = H.create("p").class("worker-card__hint").text(state.attentionHintText).el();
    const updatedAt = H.create("p").class("worker-card__updated").text(state.updatedText).el();
    const action = H.button()
        .class("worker-card__action")
        .attr("type", "button")
        .text(state.actionLabel)
        .on("click", actions.onToggle)
        .el();
    const openTaskAction = H.button()
        .class("worker-card__action", "worker-card__action--secondary")
        .attr("type", "button")
        .text(state.openTaskLabel)
        .on("click", actions.onOpenTask)
        .el();
    const note = H.create("p").class("worker-card__note").text(state.noteText).el();

    action.hidden = !state.showAction;
    action.disabled = state.actionDisabled;
    openTaskAction.hidden = !state.showOpenTaskAction;
    secondaryFocus.hidden = !state.secondaryFocusText;
    attentionHint.hidden = !state.attentionHintText;
    note.hidden = !state.noteText;

    return H.create("article")
        .class("worker-card")
        .append(
            H.div().class("worker-card__header").append(title, status).el(),
            runtime,
            focus,
            secondaryFocus,
            attentionHint,
            updatedAt,
            H.div().class("worker-card__actions").append(openTaskAction, action).el(),
            note,
        )
        .el();
}

export function buildWorkersListState(options: {
    workerCount: number;
    connected: boolean;
    connectionPhase: "connecting" | "connected" | "reconnecting" | "offline";
    connectionError?: string;
}): WorkersListState {
    if (options.workerCount === 0) {
        if (isConnecting(options)) {
            return {
                hintHidden: false,
                hintText: "Connecting to Overseer backend and loading workers...",
                showEmptyCard: true,
            };
        }

        return {
            hintHidden: false,
            hintText: hasActiveConnection(options)
                ? "No workers reported yet."
                : describeUnavailableHint("Workers will appear after runtime starts.", options.connectionError),
            showEmptyCard: true,
        };
    }

    if (hasActiveConnection(options)) {
        return {
            hintHidden: true,
            hintText: "",
            showEmptyCard: false,
        };
    }

    return {
        hintHidden: false,
        hintText: describeReconnectHint("workers", options.connectionError),
        showEmptyCard: false,
    };
}

export function buildWorkerCardState(input: {
    worker: Worker;
    tasksById: ReadonlyMap<string, Task>;
    inFlight: boolean;
    attentionHint?: string;
    actionNote?: string;
}): WorkerCardState {
    const actionState = resolveWorkerStatusAction(input.worker);
    const noteText = input.actionNote ?? actionState.unsupportedReason ?? "";
    const assignedTask = input.worker.currentTaskId ? input.tasksById.get(input.worker.currentTaskId) : undefined;

    return {
        id: input.worker.id,
        status: input.worker.status,
        runtimeText: input.worker.runtime,
        focusText: describeWorkerFocusText(input.worker, assignedTask),
        secondaryFocusText: describeWorkerSecondaryFocusText(input.worker, assignedTask),
        attentionHintText: input.attentionHint ?? "",
        updatedText: `Updated ${formatClockTime(input.worker.updatedAt)}`,
        actionLabel: actionState.actionLabel,
        showAction: actionState.canToggle,
        actionDisabled: input.inFlight,
        noteText,
        showOpenTaskAction: !!input.worker.currentTaskId,
        openTaskLabel: assignedTask ? "Open Task" : "Open Task Id",
        ...(input.worker.currentTaskId ? { currentTaskId: input.worker.currentTaskId } : {}),
    };
}

export function buildWorkersOverviewState(input: {
    workers: readonly Worker[];
    tasks: readonly Task[];
    approvals: readonly ApprovalRequest[];
}): WorkersOverviewState {
    const workerCounts = {
        busy: input.workers.filter((worker) => worker.status === "busy").length,
        idle: input.workers.filter((worker) => worker.status === "idle").length,
        offline: input.workers.filter((worker) => worker.status === "offline").length,
    };
    const taskCounts = {
        running: countTasksByStatus(input.tasks, "running"),
        queued: countTasksByStatus(input.tasks, "queued"),
        blocked: input.approvals.filter((approval) => approval.status === "pending").length,
    };

    return {
        workerCounts,
        taskCounts,
        chips: buildWorkersOverviewChips({
            workerCounts,
            taskCounts,
            workerTotal: input.workers.length,
        }),
    };
}

export function buildWorkersOverviewChips(input: {
    workerCounts: WorkersOverviewState["workerCounts"];
    taskCounts: WorkersOverviewState["taskCounts"];
    workerTotal: number;
}): WorkersOverviewChipState[] {
    const chips: WorkersOverviewChipState[] = [];

    if (input.taskCounts.blocked > 0) {
        chips.push({
            key: "blocked",
            label: `Blocked ${input.taskCounts.blocked}`,
            tone: "attention",
        });
    }

    if (input.workerCounts.busy > 0) {
        chips.push({
            key: "busy",
            label: `Busy ${input.workerCounts.busy}`,
            tone: "active",
        });
    }

    if (input.taskCounts.running > 0) {
        chips.push({
            key: "running",
            label: `Running ${input.taskCounts.running}`,
            tone: "active",
        });
    }

    if (input.taskCounts.queued > 0) {
        chips.push({
            key: "queued",
            label: `Queued ${input.taskCounts.queued}`,
            tone: "neutral",
        });
    }

    if (input.workerCounts.offline > 0) {
        chips.push({
            key: "offline",
            label: `Offline ${input.workerCounts.offline}`,
            tone: "attention",
        });
    }

    if (chips.length > 0) {
        return chips;
    }

    if (input.workerCounts.idle > 0) {
        return [{
            key: "ready",
            label: `Ready ${input.workerCounts.idle}`,
            tone: "neutral",
        }];
    }

    if (input.workerTotal > 0) {
        return [{
            key: "available",
            label: `${input.workerTotal} workers`,
            tone: "neutral",
        }];
    }

    return [{
        key: "none",
        label: "No workers",
        tone: "neutral",
    }];
}

export function buildWorkerSectionStates(workers: readonly Worker[]): WorkerSectionState[] {
    const workersForScan = sortWorkersForScan(workers);
    const sections: WorkerSectionState[] = [];

    for (const status of ["busy", "idle", "offline"] as const) {
        const sectionWorkers = workersForScan.filter((worker) => worker.status === status);
        if (sectionWorkers.length === 0) {
            continue;
        }

        sections.push({
            key: status,
            titleText: describeWorkerSectionTitle(status),
            metaText: describeWorkerSectionMeta(sectionWorkers.length, status),
            workers: sectionWorkers,
        });
    }

    return sections;
}

export function applyWorkerScope(
    sections: readonly WorkerSectionState[],
    scope: WorkerScope,
): WorkerSectionState[] {
    switch (scope) {
        case "busy":
            return sections.filter((section) => section.key === "busy");
        case "ready":
            return sections.filter((section) => section.key === "idle");
        case "offline":
            return sections.filter((section) => section.key === "offline");
        case "assigned":
            return sections
                .map((section) => {
                    const workers = section.workers.filter((worker) => !!worker.currentTaskId);
                    if (workers.length === 0) {
                        return undefined;
                    }

                    return {
                        ...section,
                        workers,
                        metaText: describeWorkerSectionMeta(workers.length, section.key),
                    };
                })
                .filter((section): section is WorkerSectionState => !!section);
        case "all":
        default:
            return [...sections];
    }
}

export function describeWorkerScopeLabel(scope: WorkerScope): string {
    return resolveScopeEmptyState({
        scope,
        byScope: {
            busy: "Busy",
            ready: "Ready",
            offline: "Offline",
            assigned: "Assigned",
        },
        fallback: "All",
    });
}

export function buildWorkerScopeEmptyCardState(scope: WorkerScope): WorkerScopeEmptyCardState {
    const scopeLabel = describeWorkerScopeLabel(scope);
    return {
        scopeLabel,
        detailText: `No workers in ${scopeLabel} scope.`,
    };
}

export function buildWorkerControlPreferences(options: {
    scopeValue?: string;
    orderModeValue?: string;
}): WorkerControlPreferences {
    return {
        scope: resolveWorkerScope(options.scopeValue),
        orderMode: resolveWorkerOrderMode(options.orderModeValue),
    };
}

export function readWorkerControlPreferences(
    storage: WorkerControlPreferencesStorage,
): WorkerControlPreferences {
    try {
        const storedScope = storage.getItem(WORKERS_SCOPE_STORAGE_KEY);
        const storedOrderMode = storage.getItem(WORKERS_ORDER_STORAGE_KEY);
        return buildWorkerControlPreferences({
            ...(storedScope !== null ? { scopeValue: storedScope } : {}),
            ...(storedOrderMode !== null ? { orderModeValue: storedOrderMode } : {}),
        });
    } catch {
        return buildWorkerControlPreferences({});
    }
}

export function writeWorkerControlPreferences(
    storage: WorkerControlPreferencesStorage,
    preferences: WorkerControlPreferences,
): void {
    try {
        storage.setItem(WORKERS_SCOPE_STORAGE_KEY, preferences.scope);
        storage.setItem(WORKERS_ORDER_STORAGE_KEY, preferences.orderMode);
    } catch {
        // Ignore storage persistence failures (private mode, denied storage, etc.).
    }
}

export function resolveWorkerScope(value: string | undefined): WorkerScope {
    if (value === "busy" || value === "ready" || value === "offline" || value === "assigned") {
        return value;
    }

    return "all";
}

export function resolveWorkerOrderMode(value: string | undefined): WorkerOrderMode {
    return value === "attention" ? "attention" : "default";
}

export function orderWorkerSections(
    sections: readonly WorkerSectionState[],
    mode: WorkerOrderMode,
): WorkerSectionState[] {
    const orderedSections = sections.map((section) => ({
        ...section,
        workers: [...section.workers],
    }));

    if (mode !== "attention") {
        return orderedSections;
    }

    orderedSections.sort((left, right) => {
        const priorityDelta = resolveAttentionSectionPriority(left.key) - resolveAttentionSectionPriority(right.key);
        if (priorityDelta !== 0) {
            return priorityDelta;
        }

        return left.titleText.localeCompare(right.titleText);
    });

    for (const section of orderedSections) {
        if (section.key !== "busy") {
            continue;
        }

        section.workers.sort((left, right) => {
            const attentionDelta = resolveBusyWorkerAttentionPriority(left) - resolveBusyWorkerAttentionPriority(right);
            if (attentionDelta !== 0) {
                return attentionDelta;
            }

            const timeDelta = Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
            if (timeDelta !== 0) {
                return timeDelta;
            }

            return left.id.localeCompare(right.id);
        });
    }

    return orderedSections;
}

export function describeWorkerAttentionHint(
    worker: Worker,
    options: {
        orderMode: WorkerOrderMode;
    },
): string | undefined {
    if (options.orderMode !== "attention") {
        return undefined;
    }

    if (worker.status === "offline") {
        return "Attention: worker is offline.";
    }

    if (worker.status === "busy" && !worker.currentTaskId) {
        return "Attention: busy worker has no task id.";
    }

    return undefined;
}

export function sortWorkersForScan(workers: readonly Worker[]): Worker[] {
    return [...workers].sort((left, right) => {
        const statusDelta = resolveWorkerScanPriority(left.status) - resolveWorkerScanPriority(right.status);
        if (statusDelta !== 0) {
            return statusDelta;
        }

        const timeDelta = Date.parse(right.updatedAt) - Date.parse(left.updatedAt);
        if (timeDelta !== 0) {
            return timeDelta;
        }

        return left.id.localeCompare(right.id);
    });
}

export function resolveWorkerStatusAction(worker: Worker): WorkerStatusActionState {
    const unsupportedReason = describeWorkerStatusControlLimit(worker);
    const actionLabel = worker.status === "offline" ? "Bring Online" : "Set Offline";

    if (unsupportedReason) {
        return {
            canToggle: false,
            actionLabel,
            unsupportedReason,
        };
    }

    if (worker.status !== "idle" && worker.status !== "offline") {
        return {
            canToggle: false,
            actionLabel,
        };
    }

    return {
        canToggle: true,
        actionLabel,
        nextStatus: worker.status === "idle" ? "offline" : "idle",
    };
}

function createWorkerCardShell(options: {
    titleText: string;
    statusText: string;
    statusVariant: WorkerCardState["status"];
    bodyElements: readonly HTMLElement[];
    actionElement: HTMLElement | undefined;
}): HTMLElement {
    const card = H.create("article")
        .class("worker-card")
        .append(
            H.div()
                .class("worker-card__header")
                .append(
                    H.strong().class("worker-card__name").text(options.titleText).el(),
                    H.span().class("worker-card__status", `worker-card__status--${options.statusVariant}`).text(options.statusText).el(),
                )
                .el(),
            ...options.bodyElements,
        );

    if (options.actionElement) {
        card.append(options.actionElement);
    }

    return card.el();
}

function describeWorkerFocusText(worker: Worker, assignedTask?: Task): string {
    if (assignedTask) {
        return assignedTask.title;
    }

    if (worker.currentTaskId) {
        return `Current task: ${worker.currentTaskId}`;
    }

    if (worker.status === "idle") {
        return "Waiting for new task";
    }

    return "No active task";
}

function describeWorkerSecondaryFocusText(worker: Worker, assignedTask?: Task): string {
    if (assignedTask) {
        return `Task ${assignedTask.id} · ${assignedTask.status}`;
    }

    if (worker.currentTaskId) {
        return `Task ${worker.currentTaskId}`;
    }

    return "";
}

function describeWorkerStatusControlLimit(worker: Worker): string | undefined {
    if (worker.runtime === "local-runtime") {
        return "Local automation runtime is not implemented yet.";
    }

    if (worker.status === "busy") {
        return "Busy worker cannot be changed right now.";
    }

    return undefined;
}

function countTasksByStatus(tasks: readonly Task[], status: TaskStatus): number {
    return tasks.filter((task) => task.status === status).length;
}

function resolveWorkerScanPriority(status: WorkerStatus): number {
    switch (status) {
        case "busy":
            return 0;
        case "idle":
            return 1;
        case "offline":
            return 2;
        default:
            return 3;
    }
}

function describeWorkerSectionTitle(status: WorkerStatus): string {
    switch (status) {
        case "busy":
            return "Busy Now";
        case "idle":
            return "Ready";
        case "offline":
            return "Offline";
        default:
            return "Workers";
    }
}

function describeWorkerSectionMeta(count: number, status: WorkerStatus): string {
    switch (status) {
        case "busy":
            return `${count} active`;
        case "idle":
            return `${count} ready`;
        case "offline":
            return `${count} offline`;
        default:
            return `${count} workers`;
    }
}

function resolveAttentionSectionPriority(key: WorkerSectionState["key"]): number {
    switch (key) {
        case "offline":
            return 0;
        case "busy":
            return 1;
        case "idle":
        default:
            return 2;
    }
}

function resolveBusyWorkerAttentionPriority(worker: Worker): number {
    return worker.currentTaskId ? 1 : 0;
}
