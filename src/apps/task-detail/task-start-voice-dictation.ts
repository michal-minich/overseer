import {
  configureSpeechRecognition,
  type SpeechRecognitionLike,
} from "../../system/speech-recognition";
import {
  describeVoiceDictationError,
  describeVoiceDictationListening,
  describeVoiceDictationStartFailure,
  resolveVoiceDictationToggleAction,
} from "../../system/voice-dictation-model";

type TaskStartVoiceTarget = "session" | "task-start" | undefined;

export interface TaskStartVoiceDictationCallbacks {
  onTranscript: (transcript: string) => void;
  onTaskStartStateChange: () => void;
  onSessionStateChange: () => void;
}

export class TaskStartVoiceDictationController {
  private voiceTarget: TaskStartVoiceTarget;
  private taskStartStatusText = "";
  private sessionStatusText = "";

  constructor(
    private readonly recognition: SpeechRecognitionLike | undefined,
    language: string,
    private readonly callbacks: TaskStartVoiceDictationCallbacks,
  ) {
    configureSpeechRecognition(recognition, {
      language,
      onTranscript: (transcript) => {
        if (this.voiceTarget === "task-start" || this.voiceTarget === "session") {
          this.callbacks.onTranscript(transcript);
        }
      },
      onError: (error) => {
        this.handleRecognitionError(error);
      },
      onEnd: () => {
        this.handleRecognitionEnd();
      },
    });
  }

  isTaskStartListening(): boolean {
    return this.voiceTarget === "task-start";
  }

  isSessionListening(): boolean {
    return this.voiceTarget === "session";
  }

  getTaskStartStatusText(): string {
    return this.taskStartStatusText;
  }

  getSessionStatusText(): string {
    return this.sessionStatusText;
  }

  clearTaskStartStatusText(): void {
    this.taskStartStatusText = "";
  }

  stopTaskStartListening(): void {
    if (this.voiceTarget === "task-start") {
      this.stopListening();
    }
  }

  stopSessionListening(): void {
    if (this.voiceTarget === "session") {
      this.stopListening();
    }
  }

  stopListening(): void {
    if (this.recognition && this.voiceTarget) {
      this.recognition.stop();
    }
    this.voiceTarget = undefined;
  }

  toggleTaskStartListening(options: { inputEnabled: boolean; busy: boolean }): void {
    const action = resolveVoiceDictationToggleAction({
      recognitionAvailable: !!this.recognition,
      inputEnabled: options.inputEnabled,
      busy: options.busy,
      listening: this.isTaskStartListening(),
      hidden: false,
    });
    if (action === "noop") {
      return;
    }

    if (action === "stop") {
      this.stopTaskStartListening();
      this.notifyTaskStartStateChange();
      return;
    }

    try {
      this.stopSessionListening();
      this.recognition?.start();
      this.voiceTarget = "task-start";
      this.notifyTaskStartStateChange(describeVoiceDictationListening());
    } catch {
      this.voiceTarget = undefined;
      this.notifyTaskStartStateChange(describeVoiceDictationStartFailure());
    }
  }

  toggleSessionListening(options: { inputEnabled: boolean; busy: boolean; hidden: boolean }): void {
    const action = resolveVoiceDictationToggleAction({
      recognitionAvailable: !!this.recognition,
      inputEnabled: options.inputEnabled,
      busy: options.busy,
      listening: this.isSessionListening(),
      hidden: options.hidden,
    });
    if (action === "noop") {
      return;
    }

    if (action === "stop") {
      this.stopSessionListening();
      this.notifySessionStateChange();
      return;
    }

    try {
      this.stopTaskStartListening();
      this.recognition?.start();
      this.voiceTarget = "session";
      this.notifySessionStateChange(describeVoiceDictationListening());
    } catch {
      this.voiceTarget = undefined;
      this.notifySessionStateChange(describeVoiceDictationStartFailure());
    }
  }

  private handleRecognitionError(error: string): void {
    if (this.voiceTarget === "task-start") {
      this.voiceTarget = undefined;
      this.notifyTaskStartStateChange(describeVoiceDictationError(error));
      return;
    }

    this.voiceTarget = undefined;
    this.notifySessionStateChange(describeVoiceDictationError(error));
  }

  private handleRecognitionEnd(): void {
    if (this.voiceTarget === "task-start") {
      this.voiceTarget = undefined;
      this.notifyTaskStartStateChange();
      return;
    }

    if (this.voiceTarget === "session") {
      this.voiceTarget = undefined;
      this.notifySessionStateChange();
    }
  }

  private notifyTaskStartStateChange(statusText?: string): void {
    if (typeof statusText === "string") {
      this.taskStartStatusText = statusText;
    }
    this.callbacks.onTaskStartStateChange();
  }

  private notifySessionStateChange(statusText?: string): void {
    if (typeof statusText === "string") {
      this.sessionStatusText = statusText;
    }
    this.callbacks.onSessionStateChange();
  }
}
