// Settings persisted in chrome.storage.local (never synced, so the API key
// stays on this device).
import { resolveUiLang } from '../i18n/strings.js';

export const DEFAULT_SETTINGS = Object.freeze({
  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4.1-mini',
  uiLang: '', // '' = auto-detect from browser
  answerLang: '', // '' = same as UI language
  deepReadCount: 3, // notes opened per question for full text (0 = titles only)
  maxSources: 12,
});

export const DEEP_READ_MAX = 8;

export function sanitizeSettings(input = {}) {
  const s = { ...DEFAULT_SETTINGS, ...input };
  s.apiBaseUrl = String(s.apiBaseUrl || DEFAULT_SETTINGS.apiBaseUrl).trim();
  s.apiKey = String(s.apiKey || '').trim();
  s.model = String(s.model || DEFAULT_SETTINGS.model).trim();
  s.uiLang = String(s.uiLang || '');
  s.answerLang = String(s.answerLang || '');
  const n = Number.parseInt(s.deepReadCount, 10);
  s.deepReadCount = Number.isFinite(n) ? Math.min(Math.max(n, 0), DEEP_READ_MAX) : DEFAULT_SETTINGS.deepReadCount;
  const m = Number.parseInt(s.maxSources, 10);
  s.maxSources = Number.isFinite(m) ? Math.min(Math.max(m, 3), 30) : DEFAULT_SETTINGS.maxSources;
  return s;
}

export async function loadSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return sanitizeSettings(settings);
}

export async function saveSettings(patch) {
  const current = await loadSettings();
  const next = sanitizeSettings({ ...current, ...patch });
  await chrome.storage.local.set({ settings: next });
  return next;
}

/**
 * Language the AI should answer / translate into. Defaults to the UI
 * language; Chinese UI users get English (translating zh -> zh is pointless).
 */
export function answerLanguage(settings, browserLang = 'en') {
  if (settings.answerLang) return settings.answerLang;
  const ui = resolveUiLang(settings.uiLang, browserLang);
  return ui === 'zh-CN' ? 'en' : ui;
}
