// Settings persisted in chrome.storage.local (never synced, so API keys
// stay on this device).
import { resolveUiLang } from '../i18n/strings.js';
import { detectProviderId, getProvider } from './providers.js';

export const DEFAULT_SETTINGS = Object.freeze({
  provider: 'openai',
  apiBaseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  apiKeys: {}, // per-provider saved keys: { openai, gemini, grok, ... }
  model: 'gpt-4.1-mini',
  uiLang: '', // '' = auto-detect from browser
  answerLang: '', // '' = same as UI language
  deepReadCount: 3, // notes opened per question for full text (0 = titles only)
  maxSources: 12,
  flagMarketing: true, // detect & badge suspected marketing / soft-ad content
});

export const DEEP_READ_MAX = 8;

export function sanitizeSettings(input = {}) {
  const raw = input && typeof input === 'object' ? input : {};
  const s = { ...DEFAULT_SETTINGS, ...raw };

  s.apiBaseUrl = String(raw.apiBaseUrl || DEFAULT_SETTINGS.apiBaseUrl).trim();
  const inferredProvider = detectProviderId(s.apiBaseUrl);
  s.provider = String(raw.provider || inferredProvider).trim() || inferredProvider;
  if (s.provider !== 'custom' && !getProvider(s.provider)) {
    s.provider = inferredProvider;
  }

  // Clean per-provider key map while keeping active `apiKey` in sync.
  const cleanedKeys = {};
  if (raw.apiKeys && typeof raw.apiKeys === 'object') {
    for (const [k, v] of Object.entries(raw.apiKeys)) {
      const trimmed = String(v || '').trim();
      if (trimmed) cleanedKeys[k] = trimmed;
    }
  }
  const explicitKey = raw.apiKey !== undefined ? String(raw.apiKey || '').trim() : undefined;
  if (explicitKey !== undefined) {
    s.apiKey = explicitKey;
    if (explicitKey) cleanedKeys[s.provider] = explicitKey;
    else delete cleanedKeys[s.provider];
  } else {
    s.apiKey = cleanedKeys[s.provider] || '';
  }
  s.apiKeys = cleanedKeys;

  const preset = getProvider(s.provider);
  s.model = String(raw.model || preset?.defaultModel || DEFAULT_SETTINGS.model).trim();
  s.uiLang = String(raw.uiLang || '');
  s.answerLang = String(raw.answerLang || '');

  const n = Number.parseInt(raw.deepReadCount, 10);
  s.deepReadCount = Number.isFinite(n) ? Math.min(Math.max(n, 0), DEEP_READ_MAX) : DEFAULT_SETTINGS.deepReadCount;
  const m = Number.parseInt(raw.maxSources, 10);
  s.maxSources = Number.isFinite(m) ? Math.min(Math.max(m, 3), 30) : DEFAULT_SETTINGS.maxSources;
  s.flagMarketing = raw.flagMarketing === undefined ? true : Boolean(raw.flagMarketing);
  return s;
}

export async function loadSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  return sanitizeSettings(settings);
}

export async function saveSettings(patch = {}) {
  const current = await loadSettings();
  const mergedKeys = { ...current.apiKeys, ...(patch.apiKeys || {}) };
  const merged = { ...current, ...patch, apiKeys: mergedKeys };
  if (patch.provider && patch.provider !== current.provider && patch.apiKey === undefined) {
    merged.apiKey = mergedKeys[patch.provider] || '';
  }
  const next = sanitizeSettings(merged);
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
