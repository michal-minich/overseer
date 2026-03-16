import type { ReasoningEffort } from "../../../shared/protocol";
import type { TaskStartDraftPersistence } from "./task-start-draft-storage";

export interface TaskStartDraftState {
  promptDraft: string;
  selectedProjectName: string;
  selectedModelId: string;
  selectedReasoningEffort: ReasoningEffort;
}

export function hydrateTaskStartDraftState(
  base: TaskStartDraftState,
  persisted: TaskStartDraftPersistence,
): TaskStartDraftState {
  return {
    promptDraft: typeof persisted.promptDraft === "string" ? persisted.promptDraft : base.promptDraft,
    selectedProjectName:
      typeof persisted.selectedProjectName === "string"
        ? persisted.selectedProjectName
        : base.selectedProjectName,
    selectedModelId:
      typeof persisted.selectedModelId === "string"
        ? persisted.selectedModelId
        : base.selectedModelId,
    selectedReasoningEffort: persisted.selectedReasoningEffort ?? base.selectedReasoningEffort,
  };
}

export function buildTaskStartDraftPersistenceFromState(
  state: TaskStartDraftState,
): TaskStartDraftPersistence {
  return {
    ...(state.promptDraft.trim().length > 0 ? { promptDraft: state.promptDraft } : {}),
    ...(state.selectedProjectName.trim().length > 0
      ? { selectedProjectName: state.selectedProjectName }
      : {}),
    ...(state.selectedModelId.trim().length > 0 ? { selectedModelId: state.selectedModelId } : {}),
    selectedReasoningEffort: state.selectedReasoningEffort,
  };
}

export function taskStartDraftHasContent(state: TaskStartDraftState): boolean {
  return state.promptDraft.trim().length > 0 || state.selectedProjectName.trim().length > 0;
}
