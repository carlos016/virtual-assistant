import { DOMParserEngine } from '../core/dom-parser';
import { SpeechEngine } from '../core/speech-engine';
import { transcribeAudio } from '../core/audio-transcriber';

const RECORD_DURATION_MS = 4000;
const OVERLAY_ID = 'va-inline-voice-overlay';

const parser = new DOMParserEngine();
const speech = new SpeechEngine();

let mediaRecorder: MediaRecorder | null = null;
let audioChunks: BlobPart[] = [];
let currentStream: MediaStream | null = null;
let autoStopTimeoutId: number | null = null;
let isRecordingFlowActive = false;
let isFinishing = false;

function notifyBackground(action: 'INLINE_CAPTURE_STARTED' | 'INLINE_CAPTURE_ENDED'): void {
  try {
    chrome.runtime.sendMessage({ action }, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    // Ignorar si el contexto de extensión se ha recargado
  }
}

function ensureOverlay(): HTMLElement {
  let el = document.getElementById(OVERLAY_ID);
  if (!el) {
    el = document.createElement('div');
    el.id = OVERLAY_ID;
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.style.position = 'fixed';
    el.style.bottom = '16px';
    el.style.right = '16px';
    el.style.zIndex = '2147483647';
    el.style.padding = '12px 16px';
    el.style.borderRadius = '8px';
    el.style.background = '#14141c';
    el.style.color = '#ffffff';
    el.style.fontFamily = 'Arial, sans-serif';
    el.style.fontSize = '14px';
    el.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.35)';
    el.style.border = '1px solid rgba(255, 255, 255, 0.2)';
    document.body.appendChild(el);
  }
  return el;
}

function setOverlayStatus(text: string): void {
  const el = ensureOverlay();
  el.textContent = text;
}

function removeOverlayLater(delayMs = 1800): void {
  window.setTimeout(() => {
    document.getElementById(OVERLAY_ID)?.remove();
  }, delayMs);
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
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
    // Ignorar si el navegador bloquea el tono de cortesía
  }
}

function stopRecordingEarly(): void {
  clearAutoStop();
  if (mediaRecorder && mediaRecorder.state === 'recording') {
    mediaRecorder.stop();
  }
}

function summarizeAndReadPage(): void {
  const snapshot = parser.parseCurrentPage();

  const hasContent =
    snapshot.headings.length > 0 ||
    snapshot.mainTextSummary.length > 0 ||
    snapshot.fields.length > 0;

  if (!hasContent) {
    return;
  }

  const parts: string[] = [];

  if (snapshot.headings.length > 0) {
    parts.push(`Encabezado principal: ${snapshot.headings[0].text}.`);
  }

  if (snapshot.mainTextSummary.length > 0) {
    const firstHeading = snapshot.headings[0]?.text.trim();
    const bodyTexts = snapshot.mainTextSummary.filter((t) => t.trim() !== firstHeading);
    if (bodyTexts.length > 0) {
      parts.push(bodyTexts.join('. ') + '.');
    }
  }

  if (snapshot.fields.length > 0) {
    parts.push(`Se han detectado ${snapshot.fields.length} campos de formulario por rellenar.`);
  } else {
    parts.push('Esta página no contiene formularios.');
  }

  const fullMessage = parts.join(' ');
  console.log('[Virtual Assistant A11y Snapshot]:', snapshot);
  console.log('[Virtual Assistant Texto a leer]:', fullMessage);
  speech.speak(fullMessage);
}

function handleVoiceCommand(rawTranscript: string): void {
  const text = rawTranscript.toLowerCase().trim();

  if (!text) {
    speech.speak('No te he oído bien.');
    return;
  }

  if (
    text.includes('para') ||
    text.includes('parar') ||
    text.includes('calla') ||
    text.includes('detén')
  ) {
    speech.stop();
    return;
  }

  if (
    text.includes('lee') ||
    text.includes('leer') ||
    text.includes('página') ||
    text.includes('pagina')
  ) {
    summarizeAndReadPage();
    return;
  }

  speech.speak(
    `He entendido: ${rawTranscript}. Por ahora solo sé leer la página o parar la lectura.`
  );
}

async function startInlineVoiceCapture(): Promise<void> {
  if (window.self !== window.top) {
    return;
  }

  if (isRecordingFlowActive) {
    return;
  }

  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    chrome.runtime.sendMessage({ action: 'ABRIR_MIC_FALLBACK' }, () => {
      void chrome.runtime.lastError;
    });
    return;
  }

  isRecordingFlowActive = true;
  isFinishing = false;
  notifyBackground('INLINE_CAPTURE_STARTED');

  try {
    setOverlayStatus('Te escucho. Di leer o parar...');
    speech.speak('Te escucho.');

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
      setOverlayStatus('Procesando orden...');

      const result = await transcribeAudio(blob);

      if (result.source === 'placeholder') {
        setOverlayStatus('Audio capturado. Falta motor de transcripción.');
        speech.speak('Audio capturado, pero aún no hay motor de transcripción configurado.');
      } else if (result.action === 'LEER_PAGINA') {
        summarizeAndReadPage();
        setOverlayStatus('Leyendo página...');
      } else if (result.action === 'DETENER_LECTURA') {
        speech.stop();
        setOverlayStatus('Lectura detenida.');
      } else {
        handleVoiceCommand(result.transcript);
        setOverlayStatus('No he entendido la orden.');
      }

      isRecordingFlowActive = false;
      mediaRecorder = null;
      notifyBackground('INLINE_CAPTURE_ENDED');
      removeOverlayLater(2200);
    };

    playCueTone(880, 140);
    recorder.start();
    setOverlayStatus('Grabando... (Espacio o Escape para detener)');

    autoStopTimeoutId = window.setTimeout(() => {
      stopRecordingEarly();
    }, RECORD_DURATION_MS);
  } catch (err) {
    console.warn('[Virtual Assistant] Fallo en captura inline, usando fallback:', err);
    clearAutoStop();
    cleanupStream();
    isRecordingFlowActive = false;
    mediaRecorder = null;
    notifyBackground('INLINE_CAPTURE_ENDED');
    document.getElementById(OVERLAY_ID)?.remove();
    chrome.runtime.sendMessage({ action: 'ABRIR_MIC_FALLBACK' }, () => {
      void chrome.runtime.lastError;
    });
  }
}

window.addEventListener('keydown', (event) => {
  if (!isRecordingFlowActive) return;
  if (event.key === 'Escape' || event.code === 'Space') {
    event.preventDefault();
    stopRecordingEarly();
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (window.self !== window.top) {
    return;
  }

  if (message.action === 'LEER_PAGINA') {
    summarizeAndReadPage();
  } else if (message.action === 'DETENER_LECTURA') {
    speech.stop();
  } else if (message.action === 'INICIAR_ESCUCHA_EN_PAGINA') {
    const alreadyActive = isRecordingFlowActive;
    void startInlineVoiceCapture();
    sendResponse?.({ started: !alreadyActive });
    return true;
  } else if (message.action === 'EJECUTAR_TEXTO_VOZ') {
    if (message.voiceAction === 'LEER_PAGINA') {
      summarizeAndReadPage();
    } else if (message.voiceAction === 'DETENER_LECTURA') {
      speech.stop();
    } else {
      handleVoiceCommand(message.transcript || '');
    }
  }
});

console.info(
  `[Virtual Assistant] Content script cargado en ${window.self === window.top ? 'TOP' : 'IFRAME'}.`
);
