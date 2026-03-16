import type {
  ApprovalRequest,
  Task,
  TaskStatus,
} from "../../shared/protocol";
import type { OverseerState } from "./OverseerStore";

export interface NotificationCenterTracker {
  initialized: boolean;
  knownPendingApprovals: Set<string>;
  knownTaskStatus: Map<string, TaskStatus>;
}

export interface NotificationCenterEffect {
  nextTracker: NotificationCenterTracker;
  title: string;
  notifications: Array<{
    title: string;
    body: string;
  }>;
}

export function createNotificationCenterTracker(): NotificationCenterTracker {
  return {
    initialized: false,
    knownPendingApprovals: new Set(),
    knownTaskStatus: new Map(),
  };
}

export function buildNotificationCenterEffect(
  state: OverseerState,
  tracker: NotificationCenterTracker,
  notificationsEnabled: boolean,
): NotificationCenterEffect {
  const nextTracker = snapshotNotificationTracker(state);
  const title = buildOverseerDocumentTitle(state);

  if (!tracker.initialized || !notificationsEnabled) {
    return {
      nextTracker: {
        ...nextTracker,
        initialized: true,
      },
      title,
      notifications: [],
    };
  }

  const notifications = [
    ...collectApprovalNotifications(state.approvals, tracker.knownPendingApprovals),
    ...collectTaskStatusNotifications(state.tasks, tracker.knownTaskStatus),
  ];

  return {
    nextTracker: {
      ...nextTracker,
      initialized: true,
    },
    title,
    notifications,
  };
}

function buildOverseerDocumentTitle(state: OverseerState): string {
  const pendingApprovals = state.approvals.filter(
    (approval) => approval.status === "pending",
  ).length;
  const runningTasks = state.tasks.filter(
    (task) => task.status === "running",
  ).length;

  const parts: string[] = ["Overseer"];
  if (pendingApprovals > 0) {
    parts.push(`${pendingApprovals} approvals`);
  }
  if (runningTasks > 0) {
    parts.push(`${runningTasks} running`);
  }

  return parts.join(" · ");
}

function snapshotNotificationTracker(
  state: OverseerState,
): NotificationCenterTracker {
  return {
    initialized: true,
    knownPendingApprovals: new Set(
      state.approvals
        .filter((approval) => approval.status === "pending")
        .map((approval) => approval.id),
    ),
    knownTaskStatus: new Map(state.tasks.map((task) => [task.id, task.status])),
  };
}

function collectApprovalNotifications(
  approvals: readonly ApprovalRequest[],
  knownPendingApprovals: ReadonlySet<string>,
): NotificationCenterEffect["notifications"] {
  const notifications: NotificationCenterEffect["notifications"] = [];

  for (const approval of approvals) {
    if (approval.status !== "pending" || knownPendingApprovals.has(approval.id)) {
      continue;
    }

    notifications.push({
      title: "Approval required",
      body: `${approval.taskId}: ${approval.reason}`,
    });
  }

  return notifications;
}

function collectTaskStatusNotifications(
  tasks: readonly Task[],
  knownTaskStatus: ReadonlyMap<string, TaskStatus>,
): NotificationCenterEffect["notifications"] {
  const notifications: NotificationCenterEffect["notifications"] = [];

  for (const task of tasks) {
    const previousStatus = knownTaskStatus.get(task.id);
    if (!previousStatus || previousStatus === task.status) {
      continue;
    }

    if (task.status === "completed") {
      notifications.push({
        title: "Task completed",
        body: `${task.id}: ${task.title}`,
      });
      continue;
    }

    if (task.status === "failed") {
      notifications.push({
        title: "Task failed",
        body: `${task.id}: ${task.error ?? "Unknown error"}`,
      });
    }
  }

  return notifications;
}
