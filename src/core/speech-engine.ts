export class SpeechEngine {
  private synth: SpeechSynthesis = window.speechSynthesis;
  private voice: SpeechSynthesisVoice | null = null;

  constructor() {
    this.loadSpanishVoice();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = () => this.loadSpanishVoice();
    }
  }

  private loadSpanishVoice(): void {
    const voices = this.synth.getVoices();
    this.voice =
      voices.find((v) => v.lang === 'es-ES' && v.localService) ||
      voices.find((v) => v.lang.startsWith('es')) ||
      null;
  }

  public speak(text: string, interrupt = true): void {
    if (interrupt) {
      this.stop();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    if (this.voice) {
      utterance.voice = this.voice;
    }
    utterance.lang = 'es-ES';
    utterance.rate = 1.05;
    this.synth.speak(utterance);
  }

  public stop(): void {
    if (this.synth.speaking || this.synth.pending) {
      this.synth.cancel();
    }
  }
}