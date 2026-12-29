chrome.runtime.onInstalled.addListener(() => {
  console.log('[Virtual Assistant] Extensión instalada correctamente.');
});

const popupCooldownByWindow = new Map<number, number>();
const POPUP_COOLDOWN_MS = 5000;

function canOpenPopup(windowId: number): boolean {
  const now = Date.now();
  const last = popupCooldownByWindow.get(windowId) ?? 0;
  if (now - last < POPUP_COOLDOWN_MS) {
    return false;
  }
  popupCooldownByWindow.set(windowId, now);
  return true;
}

async function openMicPopup(windowId?: number): Promise<void> {
  const winId = windowId ?? chrome.windows.WINDOW_ID_CURRENT;
  if (!canOpenPopup(typeof winId === 'number' ? winId : -1)) {
    return;
  }

  const micUrl = chrome.runtime.getURL('dist/mic.html');
  try {
    await chrome.windows.create({
      url: micUrl,
      type: 'popup',
      width: 420,
      height: 240,
      focused: true,
    });
  } catch {
    chrome.tabs.create({ url: micUrl, active: true });
  }
}

function sendToTopFrame(
  tabId: number,
  payload: Record<string, unknown>,
  callback?: (response?: unknown, error?: chrome.runtime.LastError) => void
): void {
  chrome.tabs.sendMessage(tabId, payload, { frameId: 0 }, (response) => {
    const err = chrome.runtime.lastError;
    callback?.(response, err);
  });
}

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  const tabId = tab.id;
  const windowId = tab.windowId;

  if (command === 'leer-pagina') {
    sendToTopFrame(tabId, { action: 'LEER_PAGINA' });
    return;
  }

  if (command === 'detener-lectura') {
    sendToTopFrame(tabId, { action: 'DETENER_LECTURA' });
    return;
  }

  if (command === 'escuchar-voz') {
    // Siempre enviamos al TOP para que haga toggle (iniciar si está libre, detener si ya graba)
    sendToTopFrame(tabId, { action: 'INICIAR_ESCUCHA_EN_PAGINA' }, (_res, err) => {
      if (err) {
        void openMicPopup(windowId);
      }
    });
  }
});

chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  if (message.action === 'INLINE_CAPTURE_STARTED' || message.action === 'INLINE_CAPTURE_ENDED') {
    sendResponse?.({ ok: true });
    return;
  }

  if (message.action === 'ABRIR_MIC_FALLBACK') {
    void openMicPopup(sender.tab?.windowId);
    return;
  }

  if (message.action === 'COMANDO_VOZ_RECONOCIDO') {
    const targetTabId = sender.tab?.id;
    if (targetTabId) {
      sendToTopFrame(targetTabId, {
        action: 'EJECUTAR_TEXTO_VOZ',
        transcript: message.transcript,
        voiceAction: message.voiceAction,
      });
      return;
    }

    const tabs = await chrome.tabs.query({ currentWindow: true });
    const targetTab = tabs.find((t) => t.id && t.url && !t.url.startsWith('chrome-extension://'));
    if (targetTab?.id) {
      sendToTopFrame(targetTab.id, {
        action: 'EJECUTAR_TEXTO_VOZ',
        transcript: message.transcript,
        voiceAction: message.voiceAction,
      });
    }
  }
});
