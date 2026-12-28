import { SpeechEngine } from '../core/speech-engine';
import { transcribeAudio } from '../core/audio-transcriber';

const RECORD_DURATION_MS = 4000;
const CLOSE_DELAY_MS = 1800;

const speech = new SpeechEngine();
const statusEl = document.getElementById('status');

let mediaRecorder: MediaRecorder | null = null;
let audioChunks: BlobPart[] = [];
let currentStream: MediaStream | null = null;
let autoStopTimeoutId: number | null = null;
let isFinishing = false;

function setStatus(text: string): void {
  if (statusEl) {
    statusEl.textContent = text;
  }
}

function cleanupStream(): void {
  currentStream?.getTracks().forEach((track) => track.stop());
  currentStream = null;
}

function clearAutoStop(): void {
  if (autoStopTimeoutId !== null) {
    window.clearTimeout(autoStopTimeoutId);
    autoStopTimeoutId = null;
  }
}

function playCueTone(frequency = 660, durationMs = 140): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.value = 0.08;

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start();
    window.setTimeout(() => {
      osc.stop();
      void ctx.close();
    }, durationMs);
  } catch {
    // Si el audio de cortesía falla, no bloqueamos el flujo
  }
}

function speakAndWait(text: string, fallbackMs = 1600): Promise<void> {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const timer = window.setTimeout(done, fallbackMs);

    try {
      speech.speak(text);
    } catch {
      window.clearTimeout(timer);
      done();
      return;
    }

    // SpeechEngine actual no expone callback onend, así que usamos un margen prudente
    window.setTimeout(() => {
      window.clearTimeout(timer);
      done();
    }, fallbackMs);
  });
}

function scheduleClose(): void {
  window.setTimeout(() => {
    window.close();
  }, CLOSE_DELAY_MS);
}

function stopRecordingEarly(): void {
  clearAutoStop();
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
  }
}

async function runAccessibleVoiceCapture(): Promise<void> {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    setStatus('Micrófono no disponible en este navegador.');
    await speakAndWait('Micrófono no disponible.');
    scheduleClose();
    return;
  }

  try {
    setStatus('Te escucho. Di leer o parar...');
    await speakAndWait('Te escucho.', 900);

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    currentStream = stream;
    audioChunks = [];

    const recorder = new MediaRecorder(stream);
    mediaRecorder = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        audioChunks.push(event.data);
      }
    };

    recorder.onstop = async () => {
      if (isFinishing) return;
      isFinishing = true;

      clearAutoStop();
      cleanupStream();
      playCueTone(440, 120);

      const blob = new Blob(audioChunks, { type: recorder.mimeType || 'audio/webm' });
      setStatus('Procesando orden...');

      const result = await transcribeAudio(blob);

      if (result.source === 'placeholder') {
        setStatus('Audio capturado. Falta conectar el motor de transcripción.');
        await speakAndWait(
          'Audio capturado, pero aún no hay motor de transcripción configurado.',
          2600
        );
        scheduleClose();
        return;
      }

      if (result.action === 'LEER_PAGINA' || result.action === 'DETENER_LECTURA') {
        chrome.runtime.sendMessage({
          action: 'COMANDO_VOZ_RECONOCIDO',
          transcript: result.transcript,
          voiceAction: result.action,
        });
        setStatus('Orden enviada al portal.');
        await speakAndWait(
          result.action === 'LEER_PAGINA' ? 'Leyendo página.' : 'Deteniendo lectura.',
          1200
        );
      } else {
        setStatus('No se reconoció una orden válida.');
        await speakAndWait('No he entendido la orden.', 1500);
      }

      scheduleClose();
    };

    playCueTone(880, 140);
    recorder.start();
    setStatus('Grabando... habla ahora.');

    autoStopTimeoutId = window.setTimeout(() => {
      stopRecordingEarly();
    }, RECORD_DURATION_MS);
  } catch (err) {
    console.error('[Virtual Assistant] Error en captura accesible:', err);
    clearAutoStop();
    cleanupStream();
    setStatus('No se pudo acceder al micrófono.');
    await speakAndWait('No se pudo acceder al micrófono.', 1800);
    scheduleClose();
  }
}

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' || event.code === 'Space') {
    event.preventDefault();
    stopRecordingEarly();
  }
});

void runAccessibleVoiceCapture();
