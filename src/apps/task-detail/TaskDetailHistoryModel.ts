import type { Task, TaskEvent } from "../../../shared/protocol";
import { OverseerClient } from "../../system/OverseerClient";
import { buildTaskDetailHistoryState, type TaskDetailHistoryState } from "./task-detail-history-state";
import { TaskDetailHistoryView } from "./task-detail-history-view";
import { TaskEventHistory } from "./TaskEventHistory";

export class TaskDetailHistoryModel {
  private readonly taskEventHistory;
  private readonly historyView = new TaskDetailHistoryView();

  constructor(
    client: OverseerClient,
    onChange: () => void,
  ) {
    this.taskEventHistory = new TaskEventHistory(client, onChange);
  }

  syncTask(taskId: string | undefined): void {
    this.historyView.syncTask(taskId);
  }

  isOutputExpanded(taskId: string): boolean {
    return this.historyView.isOutputExpanded(taskId);
  }

  getExpandedArtifactIds(): ReadonlySet<string> {
    return this.historyView.getExpandedArtifactIds();
  }

  toggleOutput(taskId: string): void {
    this.historyView.toggleOutput(taskId);
  }

  toggleArtifactPreview(artifactId: string): void {
    this.historyView.toggleArtifactPreview(artifactId);
  }

  toggleTimeline(task: Task, liveTaskEvents: readonly TaskEvent[]): void {
    this.historyView.toggleTimeline(this.buildState(task, liveTaskEvents).timeline.totalEventCount);
  }

  toggleArtifacts(task: Task, liveTaskEvents: readonly TaskEvent[]): void {
    this.historyView.toggleArtifacts(this.buildState(task, liveTaskEvents).artifacts.totalArtifactCount);
  }

  buildState(task: Task, liveTaskEvents: readonly TaskEvent[]): TaskDetailHistoryState {
    this.taskEventHistory.ensureLoaded(task.id);
    const taskEvents = this.taskEventHistory.read(task.id, liveTaskEvents);

    const visibleTimelineCount = this.historyView.getVisibleTimelineCount();
    const visibleArtifactCount = this.historyView.getVisibleArtifactCount();

    return buildTaskDetailHistoryState({
      task,
      taskEvents,
      loading: this.taskEventHistory.isLoading(task.id),
      failed: this.taskEventHistory.didFail(task.id),
      ...(typeof visibleTimelineCount === "number" ? { visibleTimelineCount } : {}),
      ...(typeof visibleArtifactCount === "number" ? { visibleArtifactCount } : {}),
    });
  }
}
