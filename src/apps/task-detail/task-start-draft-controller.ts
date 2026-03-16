import {
  buildTaskStartDraftPersistenceFromState,
  hydrateTaskStartDraftState,
  taskStartDraftHasContent,
  type TaskStartDraftState,
} from "./task-start-draft-state";
import { clearTaskStartDraft, readTaskStartDraft, writeTaskStartDraft } from "./task-start-draft-storage";

export class TaskStartDraftController {
  private hydrated = false;

  hydrate(baseState: TaskStartDraftState): TaskStartDraftState {
    if (this.hydrated) {
      return baseState;
    }
    this.hydrated = true;
    return hydrateTaskStartDraftState(baseState, readTaskStartDraft());
  }

  hasContent(state: TaskStartDraftState): boolean {
    return taskStartDraftHasContent(state);
  }

  persist(state: TaskStartDraftState): void {
    writeTaskStartDraft(buildTaskStartDraftPersistenceFromState(state));
  }

  clear(): void {
    clearTaskStartDraft();
  }
}
