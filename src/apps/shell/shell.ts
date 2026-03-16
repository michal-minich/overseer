import type { ApprovalRequest } from "../../../shared/protocol";
import type { AppId } from "../../system/common";

export interface TaskbarIconCommand {
    tag: "path" | "circle" | "line";
    attrs: Record<string, string>;
}

export function iconCommandsForApp(appId: AppId): TaskbarIconCommand[] {
    switch (appId) {
        case "missions":
            return [
                { tag: "line", attrs: { x1: "5", y1: "3", x2: "5", y2: "21" } },
                { tag: "path", attrs: { d: "M5 4h12l-2 4 2 4H5" } },
            ];
        case "task-detail":
            return [
                { tag: "path", attrs: { d: "M7 3h7l5 5v13H7z" } },
                { tag: "path", attrs: { d: "M14 3v5h5" } },
                { tag: "line", attrs: { x1: "10", y1: "13", x2: "16", y2: "13" } },
                { tag: "line", attrs: { x1: "10", y1: "17", x2: "16", y2: "17" } },
            ];
        case "workers":
            return [
                { tag: "circle", attrs: { cx: "9", cy: "9", r: "3" } },
                { tag: "circle", attrs: { cx: "17", cy: "10", r: "2.5" } },
                { tag: "path", attrs: { d: "M4 20c0-3 2.5-5 5-5s5 2 5 5" } },
                { tag: "path", attrs: { d: "M14 20c0-2.2 1.8-3.8 4-3.8 1.3 0 2.4.4 3 1.2" } },
            ];
        case "approvals":
            return [
                { tag: "path", attrs: { d: "m12 3 7 4v5c0 5-3.5 8-7 9-3.5-1-7-4-7-9V7z" } },
                { tag: "path", attrs: { d: "m9 12 2 2 4-4" } },
            ];
        case "settings":
            return [
                { tag: "circle", attrs: { cx: "12", cy: "12", r: "3" } },
                {
                    tag: "path",
                    attrs: {
                        d:
                            "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
                    },
                },
            ];
        default:
            return [{ tag: "circle", attrs: { cx: "12", cy: "12", r: "4" } }];
    }
}

export function shouldShowApprovalsTaskbarButton(options: {
    approvals: readonly ApprovalRequest[];
    taskApprovalsEnabled: boolean;
}): boolean {
    return options.taskApprovalsEnabled || options.approvals.some((approval) => approval.status === "pending");
}
