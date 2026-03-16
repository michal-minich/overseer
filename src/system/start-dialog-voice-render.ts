export function applyStartDialogVoiceRenderState(options: {
  statusElement: HTMLElement;
  buttonElement: HTMLButtonElement;
  voiceStatusHidden: boolean;
  voiceStatusText: string;
  voiceButtonDisabled: boolean;
  voiceButtonText: string;
  voiceButtonHidden?: boolean;
}): void {
  options.statusElement.hidden = options.voiceStatusHidden;
  options.statusElement.textContent = options.voiceStatusText;
  options.buttonElement.disabled = options.voiceButtonDisabled;
  options.buttonElement.textContent = options.voiceButtonText;
  if (typeof options.voiceButtonHidden === "boolean") {
    options.buttonElement.hidden = options.voiceButtonHidden;
  }
}
