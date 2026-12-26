// RedBridge service worker: opens the side panel and runs AI calls for the
// floating translate button in the content script.
import { loadSettings, answerLanguage } from '../lib/settings.js';
import { translateNote } from '../lib/ai.js';

chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    // First run: show the sign-up guide / settings in a tab.
    chrome.tabs.create({ url: chrome.runtime.getURL('src/sidepanel/sidepanel.html#guide') });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === 'RB_TRANSLATE_NOTE') {
    (async () => {
      const settings = await loadSettings();
      const data = await translateNote(settings, msg.note || {}, answerLanguage(settings, globalThis.navigator?.language));
      return data;
    })().then(
      (data) => sendResponse({ ok: true, data }),
      (e) => sendResponse({ ok: false, error: String(e?.message || e) }),
    );
    return true;
  }
  return false;
});
