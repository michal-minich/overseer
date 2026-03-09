export class CoordinatorRunState {
  private readonly queue: string[] = [];
  private readonly runningTaskControllers = new Map<string, AbortController>();
  private processing = false;

  enqueue(taskId: string): void {
    if (this.queue.includes(taskId)) {
      return;
    }

    this.queue.push(taskId);
  }

  enqueueMany(taskIds: readonly string[]): void {
    for (const taskId of taskIds) {
      this.enqueue(taskId);
    }
  }

  takeNextQueuedTask(): string | undefined {
    return this.queue.shift();
  }

  hasQueuedTasks(): boolean {
    return this.queue.length > 0;
  }

  removeQueuedTask(taskId: string): void {
    for (let index = this.queue.length - 1; index >= 0; index -= 1) {
      if (this.queue[index] === taskId) {
        this.queue.splice(index, 1);
      }
    }
  }

  startProcessing(): boolean {
    if (this.processing) {
      return false;
    }

    this.processing = true;
    return true;
  }

  finishProcessing(): void {
    this.processing = false;
  }

  startExecution(taskId: string): AbortController {
    const controller = new AbortController();
    this.runningTaskControllers.set(taskId, controller);
    return controller;
  }

  finishExecution(taskId: string): void {
    this.runningTaskControllers.delete(taskId);
  }

  abortTask(taskId: string): boolean {
    const controller = this.runningTaskControllers.get(taskId);
    if (!controller || controller.signal.aborted) {
      return false;
    }

    controller.abort();
    return true;
  }

  abortAll(): void {
    for (const controller of this.runningTaskControllers.values()) {
      if (!controller.signal.aborted) {
        controller.abort();
      }
    }

    this.runningTaskControllers.clear();
  }

  clearQueuedTasks(): void {
    this.queue.length = 0;
  }
}
