import type { MissionDetailElements } from "./mission-detail-elements";
import type { MissionModelEditorState } from "./mission-detail-model";

export function applyMissionModelEditorState(
  elements: Pick<
    MissionDetailElements,
    "missionModelSelect" | "missionReasoningSelect" | "saveMissionModelButton" | "missionModelHintElement"
  >,
  state: MissionModelEditorState,
): void {
  elements.missionModelSelect.disabled = state.missionModelDisabled;
  elements.missionReasoningSelect.disabled = state.missionModelDisabled;
  elements.saveMissionModelButton.disabled = state.saveMissionModelDisabled;
  elements.missionModelHintElement.textContent = state.missionModelHint;
}
