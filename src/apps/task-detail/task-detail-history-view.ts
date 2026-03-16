import {
  ARTIFACT_HISTORY_PAGING_POLICY,
  TIMELINE_HISTORY_PAGING_POLICY,
  toggleHistoryVisibleCount,
} from "./task-detail-history-controls";

export class TaskDetailHistoryView {
  private taskId: string | undefined;
  private outputExpandedTaskId: string | undefined;
  private visibleTimelineCount: number | undefined;
  private visibleArtifactCount: number | undefined;
  private readonly expandedArtifactIds = new Set<string>();

  syncTask(taskId: string | undefined): void {
    if (this.taskId === taskId) {
      return;
    }

    this.taskId = taskId;
    this.outputExpandedTaskId = undefined;
    this.visibleTimelineCount = undefined;
    this.visibleArtifactCount = undefined;
    this.expandedArtifactIds.clear();
  }

  isOutputExpanded(taskId: string): boolean {
    return this.outputExpandedTaskId === taskId;
  }

  toggleOutput(taskId: string): void {
    this.outputExpandedTaskId = this.outputExpandedTaskId === taskId ? undefined : taskId;
  }

  getVisibleTimelineCount(): number | undefined {
    return this.visibleTimelineCount;
  }

  getVisibleArtifactCount(): number | undefined {
    return this.visibleArtifactCount;
  }

  getExpandedArtifactIds(): ReadonlySet<string> {
    return this.expandedArtifactIds;
  }

  toggleArtifactPreview(artifactId: string): void {
    if (this.expandedArtifactIds.has(artifactId)) {
      this.expandedArtifactIds.delete(artifactId);
      return;
    }

    this.expandedArtifactIds.add(artifactId);
  }

  toggleTimeline(totalEventCount: number): void {
    this.visibleTimelineCount = toggleHistoryVisibleCount({
      currentVisibleCount: this.visibleTimelineCount,
      totalCount: totalEventCount,
      policy: TIMELINE_HISTORY_PAGING_POLICY,
    });
  }

  toggleArtifacts(totalArtifactCount: number): void {
    this.visibleArtifactCount = toggleHistoryVisibleCount({
      currentVisibleCount: this.visibleArtifactCount,
      totalCount: totalArtifactCount,
      policy: ARTIFACT_HISTORY_PAGING_POLICY,
    });
  }
}
