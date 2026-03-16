export interface MissionDetailRenderSnapshot {
  detailScrollTop: number;
  focusedField?: "prompt" | "nextTaskMessage";
  selectionStart?: number;
  selectionEnd?: number;
  selectionDirection?: "forward" | "backward" | "none";
  inputScrollTop?: number;
}

export function captureMissionDetailRenderSnapshot(input: {
  detailScrollTop: number;
  activeElement: Element | null;
  missionPromptInput: HTMLTextAreaElement;
  nextTaskMessageInput: HTMLTextAreaElement;
}): MissionDetailRenderSnapshot {
  if (input.activeElement === input.missionPromptInput) {
    return {
      detailScrollTop: input.detailScrollTop,
      focusedField: "prompt",
      selectionStart: input.missionPromptInput.selectionStart,
      selectionEnd: input.missionPromptInput.selectionEnd,
      selectionDirection: input.missionPromptInput.selectionDirection,
      inputScrollTop: input.missionPromptInput.scrollTop,
    };
  }

  if (input.activeElement === input.nextTaskMessageInput) {
    return {
      detailScrollTop: input.detailScrollTop,
      focusedField: "nextTaskMessage",
      selectionStart: input.nextTaskMessageInput.selectionStart,
      selectionEnd: input.nextTaskMessageInput.selectionEnd,
      selectionDirection: input.nextTaskMessageInput.selectionDirection,
      inputScrollTop: input.nextTaskMessageInput.scrollTop,
    };
  }

  return {
    detailScrollTop: input.detailScrollTop,
  };
}

export function restoreMissionDetailRenderSnapshot(
  snapshot: MissionDetailRenderSnapshot,
  input: {
    detailElement: HTMLElement;
    missionPromptInput: HTMLTextAreaElement;
    nextTaskMessageInput: HTMLTextAreaElement;
  },
): void {
  input.detailElement.scrollTop = snapshot.detailScrollTop;

  if (!snapshot.focusedField) {
    return;
  }

  const target = snapshot.focusedField === "prompt"
    ? input.missionPromptInput
    : input.nextTaskMessageInput;
  target.focus();

  if (typeof snapshot.selectionStart === "number" && typeof snapshot.selectionEnd === "number") {
    target.setSelectionRange(
      snapshot.selectionStart,
      snapshot.selectionEnd,
      snapshot.selectionDirection,
    );
  }

  if (typeof snapshot.inputScrollTop === "number") {
    target.scrollTop = snapshot.inputScrollTop;
  }
}
