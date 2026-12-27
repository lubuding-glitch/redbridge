// RedBridge service worker:
// - Opens the side panel on desktop, or falls back to a full mobile tab on
//   mobile Chromium browsers (Kiwi, Lemur, Edge Android, Mises, etc.) that do
//   not implement chrome.sidePanel.
// - Runs AI translation & local marketing-signal scoring for the content script.
import { loadSettings, answerLanguage } from '../lib/settings.js';
import { translateNote } from '../lib/ai.js';
import { analyzeMarketing } from '../lib/marketing.js';

const PANEL_URL = chrome.runtime.getURL('src/sidepanel/sidepanel.html');

async function openFullTab(hash = '') {
  const target = hash ? `${PANEL_URL}#${hash}` : PANEL_URL;
  const existing = await chrome.tabs.query({ url: `${PANEL_URL}*` });
  if (existing.length) {
    await chrome.tabs.update(existing[0].id, { active: true });
    return;
  }
  await chrome.tabs.create({ url: target });
}

if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
} else {
  chrome.action.onClicked.addListener(() => {
    openFullTab('ask');
  });
}

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') {
    openFullTab('guide');
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'RB_TRANSLATE_NOTE') {
    (async () => {
      const settings = await loadSettings();
      return translateNote(settings, msg.note || {}, answerLanguage(settings, globalThis.navigator?.language));
    })().then(
      (data) => sendResponse({ ok: true, data }),
      (e) => sendResponse({ ok: false, error: String(e?.message || e) }),
    );
    return true;
  }

  if (msg?.type === 'RB_SCORE_ITEMS') {
    try {
      const items = Array.isArray(msg.items) ? msg.items : [];
      sendResponse({ ok: true, data: items.map((item) => analyzeMarketing(item)) });
    } catch (e) {
      sendResponse({ ok: false, error: String(e?.message || e) });
    }
    return false;
  }

  return false;
});
