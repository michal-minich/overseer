import type { TaskEvent } from "../../../shared/protocol";
import { OverseerClient } from "../../system/OverseerClient";
import { normalizeError } from "../../system/ui-format";
import { mergeTaskEvents } from "./task-detail-timeline";

export class TaskEventHistory {
  private readonly taskEventsCache = new Map<string, TaskEvent[]>();
  private readonly loadingTaskEventIds = new Set<string>();
  private readonly failedTaskEventIds = new Set<string>();

  constructor(
    private readonly client: OverseerClient,
    private readonly onChange: () => void,
  ) {}

  read(taskId: string, liveTaskEvents: readonly TaskEvent[]): TaskEvent[] {
    const cachedTaskEvents = this.taskEventsCache.get(taskId) ?? [];
    return mergeTaskEvents(liveTaskEvents, cachedTaskEvents);
  }

  isLoading(taskId: string): boolean {
    return this.loadingTaskEventIds.has(taskId);
  }

  didFail(taskId: string): boolean {
    return this.failedTaskEventIds.has(taskId);
  }

  ensureLoaded(taskId: string): void {
    if (this.taskEventsCache.has(taskId) || this.loadingTaskEventIds.has(taskId)) {
      return;
    }

    this.loadingTaskEventIds.add(taskId);
    this.onChange();

    void this.client.fetchTaskEvents(taskId)
      .then((events) => {
        this.taskEventsCache.set(taskId, events);
        this.failedTaskEventIds.delete(taskId);
      })
      .catch((error) => {
        this.failedTaskEventIds.add(taskId);
        console.warn(`[task-detail] failed to load task events for ${taskId}`, normalizeError(error));
      })
      .finally(() => {
        this.loadingTaskEventIds.delete(taskId);
        this.onChange();
      });
  }
}
