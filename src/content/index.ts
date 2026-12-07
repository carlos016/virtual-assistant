import { DOMParserEngine } from '../core/dom-parser';
import { SpeechEngine } from '../core/speech-engine';

const parser = new DOMParserEngine();
const speech = new SpeechEngine();

function summarizeAndReadPage(): void {
  const snapshot = parser.parseCurrentPage();

  const hasContent =
    snapshot.headings.length > 0 ||
    snapshot.mainTextSummary.length > 0 ||
    snapshot.fields.length > 0;

  // Ignora los marcos vacíos de Google Apps Script
  if (!hasContent) {
    return;
  }

  const parts: string[] = [];

  if (snapshot.headings.length > 0) {
    parts.push(`Encabezado principal: ${snapshot.headings[0].text}.`);
  }

  // Lee todo el contenido de texto detectado en la página
  if (snapshot.mainTextSummary.length > 0) {
    // Quitamos el primer elemento si es idéntico al encabezado principal para no repetirlo seguido
    const firstHeading = snapshot.headings[0]?.text.trim();
    const bodyTexts = snapshot.mainTextSummary.filter((t) => t.trim() !== firstHeading);
    if (bodyTexts.length > 0) {
      parts.push(bodyTexts.join('. ') + '.');
    }
  }

  // Al final, indica si hay o no campos de formulario por rellenar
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

chrome.runtime.onMessage.addListener((message) => {
  if (message.action === 'LEER_PAGINA') {
    summarizeAndReadPage();
  } else if (message.action === 'DETENER_LECTURA') {
    speech.stop();
  }
});

console.info(
  `[Virtual Assistant] Content script cargado en ${window.self === window.top ? 'TOP' : 'IFRAME'}. Pulsa Ctrl+Shift+U.`
);