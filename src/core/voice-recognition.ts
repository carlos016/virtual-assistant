type SpeechRecognitionConstructor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
};

export interface VoiceRecognitionCallbacks {
  onStart?: () => void;
  onTranscript?: (text: string) => void;
  onError?: (errorMessage: string) => void;
  onEnd?: () => void;
}

export class VoiceRecognitionEngine {
  private recognition: InstanceType<SpeechRecognitionConstructor> | null = null;
  private isListening = false;
  private startTimeoutId: number | null = null;

  constructor() {
    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };

    const RecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!RecognitionClass) {
      console.warn('[Virtual Assistant] Este navegador no soporta SpeechRecognition.');
      return;
    }

    this.recognition = new RecognitionClass();
    this.recognition.lang = 'es-ES';
    this.recognition.interimResults = false;
    this.recognition.continuous = false;
    this.recognition.maxAlternatives = 1;
  }

  public isSupported(): boolean {
    return this.recognition !== null;
  }

  private clearStartTimeout(): void {
    if (this.startTimeoutId !== null) {
      window.clearTimeout(this.startTimeoutId);
      this.startTimeoutId = null;
    }
  }

  public forceReset(): void {
    this.clearStartTimeout();
    this.isListening = false;
    try {
      this.recognition?.abort?.();
    } catch {
      // Ignoramos errores al abortar una instancia colgada
    }
  }

  public listen(callbacks: VoiceRecognitionCallbacks): void {
    if (!this.recognition) {
      callbacks.onError?.('El reconocimiento de voz no está disponible en este contexto.');
      return;
    }

    // Si había una escucha anterior abierta o colgada, la limpiamos antes de iniciar
    this.forceReset();

    this.recognition.onstart = () => {
      this.clearStartTimeout();
      this.isListening = true;
      console.log('[Virtual Assistant] Escuchando...');
      callbacks.onStart?.();
    };

    this.recognition.onresult = (event) => {
      this.clearStartTimeout();
      const lastResult = event.results[event.results.length - 1];
      const transcript = lastResult?.[0]?.transcript?.trim() || '';
      console.log('[Virtual Assistant] Has dicho:', transcript);
      callbacks.onTranscript?.(transcript);
    };

    this.recognition.onerror = (event) => {
      this.clearStartTimeout();
      this.isListening = false;
      console.error('[Virtual Assistant] Error de reconocimiento de voz:', event.error);
      callbacks.onError?.(event.error);
    };

    this.recognition.onend = () => {
      this.clearStartTimeout();
      this.isListening = false;
      console.log('[Virtual Assistant] Fin de la escucha.');
      callbacks.onEnd?.();
    };

    try {
      this.isListening = true;
      this.recognition.start();

      // Si en 4 segundos no arranca (típico cuando el motor del navegador no responde), avisamos y limpiamos
      this.startTimeoutId = window.setTimeout(() => {
        if (!this.recognition) return;
        console.warn('[Virtual Assistant] Timeout al iniciar SpeechRecognition.');
        this.forceReset();
        callbacks.onError?.('no-responde-el-motor');
      }, 4000);
    } catch (err) {
      this.clearStartTimeout();
      this.isListening = false;
      console.error('[Virtual Assistant] No se pudo iniciar la escucha:', err);
      callbacks.onError?.('no-se-pudo-iniciar');
    }
  }

  public stopListening(): void {
    this.clearStartTimeout();
    if (!this.recognition || !this.isListening) return;
    try {
      this.recognition.stop();
    } catch {
      this.forceReset();
    }
  }
}
