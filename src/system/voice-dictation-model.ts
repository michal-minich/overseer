export interface VoiceDictationRenderState {
  buttonHidden: boolean;
  buttonDisabled: boolean;
  buttonText: string;
  statusText: string;
}

export type VoiceDictationToggleAction = "start" | "stop" | "noop";

export function resolveVoiceDictationToggleAction(options: {
  recognitionAvailable: boolean;
  inputEnabled: boolean;
  busy: boolean;
  listening: boolean;
  hidden: boolean;
}): VoiceDictationToggleAction {
  if (
    options.hidden
    || !options.recognitionAvailable
    || !options.inputEnabled
    || options.busy
  ) {
    return "noop";
  }

  return options.listening ? "stop" : "start";
}

export function buildVoiceDictationRenderState(options: {
  recognitionAvailable: boolean;
  inputEnabled: boolean;
  busy: boolean;
  listening: boolean;
  hidden: boolean;
  currentStatusText: string;
  buttonText?: string;
  stopButtonText?: string;
  readyStatusText?: string;
  listeningStatusText?: string;
  disabledStatusText?: string;
}): VoiceDictationRenderState {
  const buttonText = options.buttonText ?? "Voice";
  const stopButtonText = options.stopButtonText ?? "Stop Voice";
  const readyStatusText = options.readyStatusText ?? "Voice dictation ready.";
  const listeningStatusText = options.listeningStatusText ?? "Listening... Tap Voice again to stop.";
  const disabledStatusText = options.disabledStatusText ?? "Voice dictation is disabled in Settings.";

  if (options.hidden) {
    return {
      buttonHidden: true,
      buttonDisabled: true,
      buttonText,
      statusText: "",
    };
  }

  if (!options.recognitionAvailable) {
    return {
      buttonHidden: false,
      buttonDisabled: true,
      buttonText,
      statusText: "",
    };
  }

  if (!options.inputEnabled) {
    return {
      buttonHidden: false,
      buttonDisabled: true,
      buttonText,
      statusText: disabledStatusText,
    };
  }

  let statusText = options.currentStatusText.trim();
  if (!options.listening && /^listening/i.test(statusText)) {
    statusText = readyStatusText;
  }

  if (options.listening && !statusText) {
    statusText = listeningStatusText;
  }

  if (!statusText) {
    statusText = readyStatusText;
  }

  return {
    buttonHidden: false,
    buttonDisabled: options.busy,
    buttonText: options.listening ? stopButtonText : buttonText,
    statusText,
  };
}

export function describeVoiceDictationListening(): string {
  return "Listening... Tap Voice again to stop.";
}

export function describeVoiceDictationStartFailure(): string {
  return "Voice input could not start in this browser tab.";
}

export function describeVoiceDictationError(errorMessage: string): string {
  return `Voice input error: ${errorMessage}`;
}
