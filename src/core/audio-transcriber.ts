export type VoiceAction = 'LEER_PAGINA' | 'DETENER_LECTURA' | 'DESCONOCIDO';

export interface TranscriptionResult {
  transcript: string;
  action: VoiceAction;
  source: 'placeholder' | 'remote-api' | 'local-stt';
}

export function mapTranscriptToAction(rawTranscript: string): VoiceAction {
  const text = rawTranscript.toLowerCase().trim();

  if (!text) {
    return 'DESCONOCIDO';
  }

  if (
    text.includes('para') ||
    text.includes('parar') ||
    text.includes('calla') ||
    text.includes('detén') ||
    text.includes('deten')
  ) {
    return 'DETENER_LECTURA';
  }

  if (
    text.includes('lee') ||
    text.includes('leer') ||
    text.includes('página') ||
    text.includes('pagina')
  ) {
    return 'LEER_PAGINA';
  }

  return 'DESCONOCIDO';
}

/**
 * Punto único de extensión para la transcripción (STT):
 * - Opción A (API remota / nube): enviar `blob` vía fetch con FormData.
 * - Opción B (local / servidor propio): apuntar a tu endpoint local (p. ej. Whisper).
 */
export async function transcribeAudio(blob: Blob): Promise<TranscriptionResult> {
  void blob;

  // Esqueleto preparado: aún no hay motor STT conectado.
  return {
    transcript: '',
    action: 'DESCONOCIDO',
    source: 'placeholder',
  };
}
