export interface MissionDetailSectionState {
  messagesCollapsed: boolean;
}

const MOBILE_MISSION_DETAIL_COLLAPSE_MAX_WIDTH = 720;

export function createMissionDetailSectionState(options: {
  viewportWidth: number;
}): MissionDetailSectionState {
  const collapsedByDefault = options.viewportWidth <= MOBILE_MISSION_DETAIL_COLLAPSE_MAX_WIDTH;
  return {
    messagesCollapsed: collapsedByDefault,
  };
}

export function toggleMissionDetailSection(
  state: MissionDetailSectionState,
): MissionDetailSectionState {
  return {
    ...state,
    messagesCollapsed: !state.messagesCollapsed,
  };
}

export function describeMissionDetailSectionToggleText(input: {
  collapsed: boolean;
  messageCount: number;
}): string {
  if (!input.collapsed) {
    return "Hide Messages";
  }

  return `Show Messages (${input.messageCount})`;
}
