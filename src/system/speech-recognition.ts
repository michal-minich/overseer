export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: {
    transcript: string;
  };
}

export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}

export interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}

export function createSpeechRecognition(): SpeechRecognitionLike | undefined {
  const speechWindow = window as typeof window & {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };

  const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
  if (!Recognition) {
    return undefined;
  }

  return new Recognition();
}

export function configureSpeechRecognition(
  recognition: SpeechRecognitionLike | undefined,
  options: {
    language: string;
    onTranscript(transcript: string): void;
    onError(error: string): void;
    onEnd(): void;
  },
): void {
  if (!recognition) {
    return;
  }

  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = options.language;

  recognition.onresult = (event) => {
    const transcript = readTranscript(event).trim();
    if (!transcript) {
      return;
    }

    options.onTranscript(transcript);
  };

  recognition.onerror = (event) => {
    options.onError(event.error ?? "unknown");
  };

  recognition.onend = () => {
    options.onEnd();
  };
}

function readTranscript(event: SpeechRecognitionEventLike): string {
  let transcript = "";

  for (let index = event.resultIndex; index < event.results.length; index += 1) {
    const result = event.results[index];
    if (!result) {
      continue;
    }

    const alternative = result[0];
    if (!alternative) {
      continue;
    }

    transcript += alternative.transcript;
  }

  return transcript;
}
