// Built-in AI engine definitions.
// First-class engines: OpenAI, Google Gemini (native REST), xAI Grok,
// plus compatible presets (DeepSeek, OpenRouter, local Ollama, Custom).

export const PROVIDERS = Object.freeze([
  {
    id: 'openai',
    name: 'OpenAI',
    featured: true,
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4.1-mini',
    models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o'],
    keyPlaceholder: 'sk-…',
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    featured: true,
    protocol: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
    keyPlaceholder: 'AIza…',
  },
  {
    id: 'grok',
    name: 'xAI Grok',
    featured: true,
    protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    defaultModel: 'grok-3-mini',
    models: ['grok-3-mini', 'grok-3', 'grok-2-latest'],
    keyPlaceholder: 'xai-…',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    featured: false,
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    keyPlaceholder: 'sk-…',
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    featured: false,
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4.1-mini',
    models: ['openai/gpt-4.1-mini', 'google/gemini-2.5-flash', 'x-ai/grok-3-mini', 'qwen/qwen-2.5-72b-instruct'],
    keyPlaceholder: 'sk-or-…',
  },
  {
    id: 'ollama',
    name: 'Ollama (local)',
    featured: false,
    protocol: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    models: ['qwen2.5:7b', 'llama3.1:8b'],
    keyPlaceholder: '(not required)',
  },
]);

/** Hosts pre-declared in manifest.json host_permissions. */
export const PREGRANTED_HOSTS = new Set([
  'api.openai.com',
  'generativelanguage.googleapis.com',
  'api.x.ai',
]);

export function getProvider(id) {
  return PROVIDERS.find((p) => p.id === id) || null;
}

/** Infer provider ID from a base URL (returns 'custom' if unknown). */
export function detectProviderId(baseUrl) {
  const clean = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return 'openai';
  for (const p of PROVIDERS) {
    if (p.baseUrl === clean) return p.id;
  }
  try {
    const { hostname, pathname } = new URL(clean);
    if (hostname === 'generativelanguage.googleapis.com' && !pathname.includes('/openai')) return 'gemini';
    if (hostname === 'api.x.ai') return 'grok';
    if (hostname === 'api.openai.com') return 'openai';
  } catch {
    /* ignore */
  }
  return 'custom';
}

/**
 * Determine wire protocol ('gemini' vs 'openai') from provider id and baseUrl.
 * Note: Gemini's /v1beta/openai compatibility endpoint uses the 'openai' wire format.
 */
export function resolveProtocol(providerId, baseUrl) {
  const clean = String(baseUrl || '').trim();
  try {
    const u = new URL(clean);
    if (u.hostname === 'generativelanguage.googleapis.com') {
      return u.pathname.includes('/openai') ? 'openai' : 'gemini';
    }
  } catch {
    /* fall through */
  }
  const p = getProvider(providerId);
  return p?.protocol || 'openai';
}

/** Human-friendly label for the active AI engine, e.g. "Gemini · gemini-2.5-flash". */
export function formatActiveEngine(settings) {
  const p = getProvider(settings.provider) || getProvider(detectProviderId(settings.apiBaseUrl));
  const shortName =
    p?.id === 'gemini' ? 'Gemini' : p?.id === 'grok' ? 'Grok' : p?.id === 'ollama' ? 'Ollama' : p?.name || 'Custom';
  return `${shortName} · ${settings.model || 'model'}`;
}
