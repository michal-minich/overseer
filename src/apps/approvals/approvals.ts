import type { ApprovalRequest } from "../../../shared/protocol";
import {
    describeLiveReconnectHint,
    describeUnavailableHint,
    hasActiveConnection,
    isConnecting,
    isReconnecting,
} from "../../system/connection-state";
import { H } from "../../helpers/h";
import { resolveScopeEmptyState } from "../../system/scope-empty-state-copy";
import { APPROVALS_ORDER_STORAGE_KEY, APPROVALS_SCOPE_STORAGE_KEY } from "../../system/storage-keys";
import { formatClockTime } from "../../system/ui-format";

export interface ApprovalsViewState {
    hintText: string;
    showEmptyCard: boolean;
}

export type ApprovalScope = "all" | "pending" | "recent";
export type ApprovalRecentOrderMode = "newest" | "oldest";

export interface ApprovalControlPreferences {
    scope: ApprovalScope;
    orderMode: ApprovalRecentOrderMode;
}

export interface ApprovalControlPreferencesStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
}

export interface ApprovalRenderLists {
    pendingApprovals: ApprovalRequest[];
    recentApprovals: ApprovalRequest[];
    pendingTotalCount: number;
    recentTotalCount: number;
}

export interface ApprovalCardState {
    id: string;
    titleText: string;
    contextText: string;
    detailText: string;
    statusText: string;
    statusClassName: string;
    metaText: string;
    showActions: boolean;
    actionsDisabled: boolean;
}

export interface ApprovalEmptyCardState {
    titleText: string;
    detailText: string;
}

export interface ApprovalsElements {
    root: HTMLElement;
    hintElement: HTMLParagraphElement;
    scopeSelectElement: HTMLSelectElement;
    orderSelectElement: HTMLSelectElement;
    statusElement: HTMLParagraphElement;
    retryButton: HTMLButtonElement;
    listElement: HTMLDivElement;
}

export interface ApprovalCardActions {
    onApprove: () => void;
    onDeny: () => void;
    onOpenTask: () => void;
}

export interface ApprovalSectionState {
    titleText: string;
    metaText: string;
}

export function createApprovalsElements(): ApprovalsElements {
    const heading = H.create("h2").class("section-title").text("Approvals").el();
    const hintElement = H.create("p")
        .class("section-hint")
        .text("Explicit approval gates for write actions and sensitive commands.")
        .el();
    const scopeSelectElement = H.create("select")
        .class("approvals-filter__scope")
        .append(
            H.option("all", "All"),
            H.option("pending", "Pending"),
            H.option("recent", "Recent Decisions"),
        )
        .el();
    const orderSelectElement = H.create("select")
        .class("approvals-filter__order")
        .append(
            H.option("newest", "Newest First"),
            H.option("oldest", "Oldest First"),
        )
        .el();
    const filterRow = H.div()
        .class("approvals-filter")
        .append(scopeSelectElement, orderSelectElement)
        .el();
    const statusElement = H.create("p").class("section-hint").text("").el();
    statusElement.hidden = true;
    const retryButton = H.button().class("approval-card__utility").attr("type", "button").text("Retry Connection").el();
    const listElement = H.div().class("approvals-list").el();
    const root = H.div()
        .class("app-view", "approvals-view")
        .append(heading, hintElement, filterRow, statusElement, retryButton, listElement)
        .el();

    return {
        root,
        hintElement,
        scopeSelectElement,
        orderSelectElement,
        statusElement,
        retryButton,
        listElement,
    };
}

export function createApprovalEmptyCardElement(
    state: ApprovalEmptyCardState,
): HTMLElement {
    return createApprovalEmptyCardShellElement(state);
}

export function createApprovalScopeEmptyCardElement(
    state: ApprovalEmptyCardState,
): HTMLElement {
    return createApprovalEmptyCardShellElement(state);
}

export function createApprovalSectionElement(
    state: ApprovalSectionState,
    cards: readonly HTMLElement[],
): HTMLElement {
    return H.create("section")
        .class("approvals-section")
        .append(
            H.div()
                .class("approvals-section__head")
                .append(
                    H.strong().class("approvals-section__title").text(state.titleText).el(),
                    H.create("p").class("approvals-section__meta").text(state.metaText).el(),
                )
                .el(),
            H.div().class("approvals-section__list").append(cards).el(),
        )
        .el();
}

export function createApprovalCardElement(
    state: ApprovalCardState,
    actions: ApprovalCardActions,
): HTMLElement {
    const title = H.strong().class("approval-card__title").text(state.titleText).el();
    const stateElement = H.span().class(state.statusClassName).text(state.statusText).el();
    const context = H.create("p").class("approval-card__context").text(state.contextText).el();
    const detail = H.create("p").class("approval-card__detail").text(state.detailText).el();
    const meta = H.create("p").class("approval-card__meta").text(state.metaText).el();
    const actionContainer = H.div().class("approval-card__actions").el();
    const utilityButton = H.button()
        .class("approval-card__utility")
        .attr("type", "button")
        .text("Open Task")
        .on("click", actions.onOpenTask)
        .el();

    if (state.showActions) {
        const approveButton = H.button()
            .class("approval-card__action", "approval-card__action--approve")
            .attr("type", "button")
            .text("Approve")
            .on("click", actions.onApprove)
            .el();
        const denyButton = H.button()
            .class("approval-card__action", "approval-card__action--deny")
            .attr("type", "button")
            .text("Deny")
            .on("click", actions.onDeny)
            .el();
        approveButton.disabled = state.actionsDisabled;
        denyButton.disabled = state.actionsDisabled;
        utilityButton.classList.add("approval-card__utility--inline");
        actionContainer.append(approveButton, denyButton, utilityButton);
    }
    actionContainer.hidden = !state.showActions;

    return H.create("article")
        .class("approval-card")
        .append(
            H.div().class("approval-card__header").append(title, stateElement).el(),
            context,
            detail,
            meta,
            actionContainer,
            state.showActions ? undefined : utilityButton,
        )
        .el();
}

export function buildApprovalsViewState(options: {
    approvals: readonly ApprovalRequest[];
    connected: boolean;
    connectionPhase: "connecting" | "connected" | "reconnecting" | "offline";
    connectionError?: string;
}): ApprovalsViewState {
    const pendingCount = options.approvals.filter((item) => item.status === "pending").length;
    const resolvedCount = options.approvals.length - pendingCount;

    if (pendingCount > 0) {
        return {
            hintText: resolvedCount > 0
                ? `Pending ${pendingCount}. Recent ${resolvedCount} below.`
                : `Pending ${pendingCount}.`,
            showEmptyCard: false,
        };
    }

    if (options.approvals.length > 0) {
        return {
            hintText: `No pending approvals. Recent ${resolvedCount}.`,
            showEmptyCard: false,
        };
    }

    if (hasActiveConnection(options)) {
        return {
            hintText: "No approval requests yet.",
            showEmptyCard: true,
        };
    }

    if (isConnecting(options)) {
        return {
            hintText: "Connecting to Overseer backend and loading approvals...",
            showEmptyCard: true,
        };
    }

    if (isReconnecting(options)) {
        return {
            hintText: describeLiveReconnectHint("approvals", options.connectionError),
            showEmptyCard: options.approvals.length === 0,
        };
    }

    return {
        hintText: describeUnavailableHint("Approval stream paused.", options.connectionError),
        showEmptyCard: true,
    };
}

export function buildApprovalEmptyCardState(): ApprovalEmptyCardState {
    return {
        titleText: "No pending approvals",
        detailText: "Write actions that require confirmation will appear here.",
    };
}

export function buildApprovalScopeEmptyCardState(scope: ApprovalScope): ApprovalEmptyCardState {
    return resolveScopeEmptyState({
        scope,
        byScope: {
            pending: {
                titleText: "No pending approvals",
                detailText: "Switch to Recent Decisions to review previous decisions.",
            },
            recent: {
                titleText: "No recent decisions",
                detailText: "Resolve an approval request to populate this view.",
            },
        },
        fallback: buildApprovalEmptyCardState(),
    });
}

export function buildApprovalControlPreferences(options: {
    scopeValue?: string;
    orderModeValue?: string;
}): ApprovalControlPreferences {
    return {
        scope: resolveApprovalScope(options.scopeValue),
        orderMode: resolveApprovalRecentOrderMode(options.orderModeValue),
    };
}

export function readApprovalControlPreferences(
    storage: ApprovalControlPreferencesStorage,
): ApprovalControlPreferences {
    try {
        const scopeValue = storage.getItem(APPROVALS_SCOPE_STORAGE_KEY);
        const orderModeValue = storage.getItem(APPROVALS_ORDER_STORAGE_KEY);

        return buildApprovalControlPreferences({
            ...(scopeValue === null ? {} : { scopeValue }),
            ...(orderModeValue === null ? {} : { orderModeValue }),
        });
    } catch {
        return buildApprovalControlPreferences({});
    }
}

export function writeApprovalControlPreferences(
    storage: ApprovalControlPreferencesStorage,
    preferences: ApprovalControlPreferences,
): void {
    try {
        storage.setItem(APPROVALS_SCOPE_STORAGE_KEY, preferences.scope);
        storage.setItem(APPROVALS_ORDER_STORAGE_KEY, preferences.orderMode);
    } catch {
        // Ignore storage persistence failures (private mode, denied storage, etc.).
    }
}

export function resolveApprovalScope(value: string | undefined): ApprovalScope {
    if (value === "pending" || value === "recent") {
        return value;
    }

    return "all";
}

export function resolveApprovalRecentOrderMode(value: string | undefined): ApprovalRecentOrderMode {
    if (value === "oldest") {
        return "oldest";
    }

    return "newest";
}

export function buildApprovalRenderLists(
    approvals: readonly ApprovalRequest[],
    options: {
        pendingLimit?: number;
        recentLimit?: number;
        recentOrderMode?: ApprovalRecentOrderMode;
    } = {},
): ApprovalRenderLists {
    const pendingAll = approvals.filter((approval) => approval.status === "pending");
    const recentAll = approvals
        .filter((approval) => approval.status !== "pending")
        .sort((left, right) => compareRecentApprovals(left, right, options.recentOrderMode ?? "newest"));
    const pendingApprovals = pendingAll.slice(0, options.pendingLimit ?? 20);
    const recentApprovals = recentAll.slice(0, options.recentLimit ?? 12);

    return {
        pendingApprovals,
        recentApprovals,
        pendingTotalCount: pendingAll.length,
        recentTotalCount: recentAll.length,
    };
}

export function applyApprovalScope(
    lists: ApprovalRenderLists,
    scope: ApprovalScope,
): ApprovalRenderLists {
    switch (scope) {
        case "pending":
            return {
                ...lists,
                recentApprovals: [],
                recentTotalCount: 0,
            };
        case "recent":
            return {
                ...lists,
                pendingApprovals: [],
                pendingTotalCount: 0,
            };
        case "all":
        default:
            return lists;
    }
}

export function buildApprovalsSectionMetaText(options: {
    visibleCount: number;
    totalCount: number;
    label: string;
}): string {
    if (options.totalCount <= 0) {
        return `No ${options.label}`;
    }

    if (options.visibleCount < options.totalCount) {
        return `Showing ${options.visibleCount} of ${options.totalCount} ${options.label}`;
    }

    return options.totalCount === 1
        ? `1 ${options.label}`
        : `${options.totalCount} ${options.label}`;
}

export function buildApprovalCardState(input: {
    approval: ApprovalRequest;
    inFlight: boolean;
}): ApprovalCardState {
    return {
        id: input.approval.id,
        titleText: input.approval.reason,
        contextText: `Task ${input.approval.taskId}`,
        detailText: describeApprovalDetail(input.approval),
        statusText: input.approval.status,
        statusClassName: `approval-card__state approval-card__state--${toApprovalStateClass(input.approval.status)}`,
        metaText: describeApprovalMeta(input.approval),
        showActions: input.approval.status === "pending",
        actionsDisabled: input.inFlight,
    };
}

function createApprovalEmptyCardShellElement(state: ApprovalEmptyCardState): HTMLElement {
    return H.create("article")
        .class("approval-card")
        .append(
            H.div().class("approval-card__header").append(H.strong().class("approval-card__title").text(state.titleText).el()).el(),
            H.create("p").class("approval-card__detail").text(state.detailText).el(),
        )
        .el();
}

function describeApprovalMeta(approval: ApprovalRequest): string {
    if (approval.resolvedAt) {
        return `Resolved ${formatClockTime(approval.resolvedAt)} · ${approval.id}`;
    }

    return `Requested ${formatClockTime(approval.createdAt)} · ${approval.id}`;
}

function describeApprovalDetail(approval: ApprovalRequest): string {
    if (approval.status === "pending") {
        return "Awaiting operator decision.";
    }

    return approval.status === "approved"
        ? "Approved by operator."
        : "Denied by operator.";
}

function toApprovalStateClass(status: ApprovalRequest["status"]): string {
    if (status === "approved") {
        return "approved";
    }

    if (status === "denied") {
        return "denied";
    }

    return "pending";
}

function compareRecentApprovals(
    left: ApprovalRequest,
    right: ApprovalRequest,
    orderMode: ApprovalRecentOrderMode,
): number {
    const leftTimestamp = approvalRecentTimestamp(left);
    const rightTimestamp = approvalRecentTimestamp(right);
    const timeDelta = orderMode === "oldest"
        ? leftTimestamp.localeCompare(rightTimestamp)
        : rightTimestamp.localeCompare(leftTimestamp);
    if (timeDelta !== 0) {
        return timeDelta;
    }

    return orderMode === "oldest"
        ? left.id.localeCompare(right.id)
        : right.id.localeCompare(left.id);
}

function approvalRecentTimestamp(approval: ApprovalRequest): string {
    return approval.resolvedAt ?? approval.createdAt;
}
