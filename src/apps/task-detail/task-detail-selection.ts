import type { Task } from "../../../shared/protocol";
import { formatDateTime, formatTaskDuration } from "../../system/ui-format";
import { readTaskDurationMilliseconds } from "./task-detail-summary";
import {
  clampSelectionIndex,
  resolveSelectionIndexById,
  resolveShiftBaseSelectionIndex,
} from "./task-detail-selection-index";
import { buildTaskStatusDisplayState } from "./task-detail-task-status";

export interface TaskSelectionResult {
  task: Task | undefined;
  selectedTaskId: string | undefined;
  pendingSelectedTaskId: string | undefined;
}

export interface TaskPickerOption {
  value: string;
  label: string;
}

export interface TaskPickerState {
  options: TaskPickerOption[];
  selectedTaskId: string | undefined;
  newerDisabled: boolean;
  olderDisabled: boolean;
  metaText: string;
  statusText: string;
  statusClassName: string;
}

export function resolveTaskSelection(
  tasks: readonly Task[],
  selectedTaskId: string | undefined,
  pendingSelectedTaskId: string | undefined,
): TaskSelectionResult {
  if (tasks.length === 0) {
    return {
      task: undefined,
      selectedTaskId: undefined,
      pendingSelectedTaskId: undefined,
    };
  }

  if (pendingSelectedTaskId) {
    const pendingSelectedTask = tasks.find((task) => task.id === pendingSelectedTaskId);
    if (pendingSelectedTask) {
      return {
        task: pendingSelectedTask,
        selectedTaskId: pendingSelectedTask.id,
        pendingSelectedTaskId: undefined,
      };
    }
  }

  if (selectedTaskId) {
    const selectedTask = tasks.find((task) => task.id === selectedTaskId);
    if (selectedTask) {
      return {
        task: selectedTask,
        selectedTaskId,
        pendingSelectedTaskId,
      };
    }
  }

  const newestTask = tasks[0];
  return {
    task: newestTask,
    selectedTaskId: newestTask?.id,
    pendingSelectedTaskId: pendingSelectedTaskId ? undefined : pendingSelectedTaskId,
  };
}

export function shiftTaskSelection(
  tasks: readonly Task[],
  selectedTaskId: string | undefined,
  delta: number,
): string | undefined {
  if (tasks.length === 0) {
    return undefined;
  }

  const currentIndex = resolveShiftBaseSelectionIndex(tasks, selectedTaskId);
  const nextIndex = clampSelectionIndex(currentIndex + delta, tasks.length);
  if (nextIndex === currentIndex) {
    return undefined;
  }

  return tasks[nextIndex]?.id;
}

export function buildTaskPickerState(
  tasks: readonly Task[],
  activeTaskId: string | undefined,
): TaskPickerState {
  const activeTask = activeTaskId ? tasks.find((task) => task.id === activeTaskId) : undefined;
  const statusState = buildTaskStatusDisplayState({
    status: activeTask?.status,
    baseClassName: "task-picker__status",
  });
  const options = tasks.map((task) => ({
    value: task.id,
    label: buildTaskPickerOptionLabel(task),
  }));

  const activeIndex = resolveSelectionIndexById(tasks, activeTaskId);

  return {
    options,
    selectedTaskId: activeTaskId,
    newerDisabled: activeIndex <= 0,
    olderDisabled: activeIndex < 0 || activeIndex >= tasks.length - 1,
    metaText: activeIndex < 0 ? "No task selected" : `Task ${activeIndex + 1} of ${tasks.length}`,
    statusText: statusState.text,
    statusClassName: statusState.className,
  };
}

function buildTaskPickerOptionLabel(task: Task): string {
  const parts = [`${task.id}`, formatDateTime(task.updatedAt)];
  const durationMs = readTaskDurationMilliseconds(task);
  if (typeof durationMs === "number") {
    parts.push(formatTaskDuration(durationMs));
  }
  parts.push(task.title);
  return parts.join(" · ");
}
