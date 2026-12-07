chrome.runtime.onInstalled.addListener(() => {
  console.log('[Virtual Assistant] Extensión instalada correctamente.');
});

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  if (command === 'leer-pagina') {
    chrome.tabs.sendMessage(tab.id, { action: 'LEER_PAGINA' });
  } else if (command === 'detener-lectura') {
    chrome.tabs.sendMessage(tab.id, { action: 'DETENER_LECTURA' });
  }
});