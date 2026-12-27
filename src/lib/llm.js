// Multi-engine LLM client supporting:
//   1. OpenAI & xAI Grok (& DeepSeek, OpenRouter, Ollama, vLLM, ...) via
//      OpenAI-compatible Chat Completions (/chat/completions)
//   2. Google Gemini via native REST API (/models/{model}:generateContent)
import { resolveProtocol } from './providers.js';

export class LlmError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
    this.code = code;
  }
}

/** Normalise a base URL: strip trailing slashes and accidental endpoint suffixes. */
export function normalizeBaseUrl(baseUrl) {
  let u = String(baseUrl || '').trim();
  if (!u) throw new LlmError('API base URL is empty', { code: 'no_base_url' });
  u = u.replace(/\/+$/, '').replace(/\/chat\/completions$/, '').replace(/:generateContent$/, '');
  const parsed = new URL(u);
  if (!/^https?:$/.test(parsed.protocol)) throw new LlmError('API base URL must be http(s)', { code: 'bad_base_url' });
  return u;
}

/** True if the endpoint is a local server that usually needs no API key. */
export function isLocalEndpoint(baseUrl) {
  try {
    const { hostname } = new URL(baseUrl);
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

/**
 * Build fetch() arguments for an OpenAI-compatible Chat Completions endpoint
 * (OpenAI, xAI Grok, DeepSeek, OpenRouter, Ollama, ...).
 */
export function buildChatRequest({ baseUrl, apiKey, model, messages, temperature = 0.3, json = false }) {
  const url = `${normalizeBaseUrl(baseUrl)}/chat/completions`;
  if (!model) throw new LlmError('Model name is empty', { code: 'no_model' });
  if (!apiKey && !isLocalEndpoint(baseUrl)) throw new LlmError('API key is missing — open Settings', { code: 'no_api_key' });
  const body = { model, messages, temperature };
  if (json) body.response_format = { type: 'json_object' };
  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  return { url, init: { method: 'POST', headers, body: JSON.stringify(body) } };
}

/**
 * Build fetch() arguments for Google Gemini native generateContent REST API.
 */
export function buildGeminiRequest({ baseUrl, apiKey, model, messages = [], temperature = 0.3, json = false }) {
  const base = normalizeBaseUrl(baseUrl);
  const cleanModel = String(model || '').trim().replace(/^models\//, '');
  if (!cleanModel) throw new LlmError('Model name is empty', { code: 'no_model' });
  if (!apiKey && !isLocalEndpoint(baseUrl)) throw new LlmError('API key is missing — open Settings', { code: 'no_api_key' });

  const url = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent`;
  const sysParts = [];
  const contents = [];
  for (const m of messages) {
    const text = String(m?.content ?? '');
    if (m?.role === 'system') {
      if (text) sysParts.push({ text });
    } else {
      contents.push({
        role: m?.role === 'assistant' ? 'model' : 'user',
        parts: [{ text }],
      });
    }
  }
  if (!contents.length) contents.push({ role: 'user', parts: [{ text: '' }] });

  const generationConfig = { temperature };
  if (json) generationConfig.responseMimeType = 'application/json';

  const body = { contents, generationConfig };
  if (sysParts.length) body.systemInstruction = { parts: sysParts };

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers['x-goog-api-key'] = apiKey;
  return { url, init: { method: 'POST', headers, body: JSON.stringify(body) } };
}

/** Extract assistant text from an OpenAI-compatible Chat Completions response body. */
export function extractContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p) => p?.text ?? '').join('');
  throw new LlmError('Unexpected response from model API', { code: 'bad_response' });
}

/** Extract assistant text from a Google Gemini generateContent response body. */
export function extractGeminiContent(data) {
  const blockReason = data?.promptFeedback?.blockReason;
  if (blockReason) {
    throw new LlmError(`Gemini blocked request (${blockReason})`, { code: 'blocked' });
  }
  const candidate = data?.candidates?.[0];
  const parts = candidate?.content?.parts;
  if (Array.isArray(parts)) {
    const visibleParts = parts.filter((p) => !p?.thought && typeof p?.text === 'string');
    if (visibleParts.length) return visibleParts.map((p) => p.text).join('');
  }
  if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
    throw new LlmError(`Gemini stopped without text (${candidate.finishReason})`, { code: 'blocked' });
  }
  throw new LlmError('Unexpected response from Gemini API', { code: 'bad_response' });
}

/**
 * Call the configured AI engine (OpenAI, Gemini, Grok, or custom compatible server).
 * Automatically retries without structured JSON mode if an endpoint rejects it.
 * @returns {Promise<string>} assistant message text
 */
export async function chat(opts, { fetchImpl = fetch, timeoutMs = 90_000 } = {}) {
  const protocol = opts.protocol || resolveProtocol(opts.provider, opts.baseUrl);
  const isGemini = protocol === 'gemini';

  const attempt = async (json) => {
    const { url, init } = isGemini ? buildGeminiRequest({ ...opts, json }) : buildChatRequest({ ...opts, json });
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await fetchImpl(url, { ...init, signal: ctrl.signal });
    } catch (e) {
      if (e?.name === 'AbortError') throw new LlmError('Model API timed out', { code: 'timeout' });
      throw new LlmError(`Network error calling model API: ${e?.message || e}`, { code: 'network' });
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    let data;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!res.ok) {
      const msg = data?.error?.message || data?.message || text.slice(0, 300) || res.statusText;
      throw new LlmError(`Model API error ${res.status}: ${msg}`, {
        status: res.status,
        code: data?.error?.code || data?.error?.status,
      });
    }
    return isGemini ? extractGeminiContent(data) : extractContent(data);
  };

  try {
    return await attempt(Boolean(opts.json));
  } catch (e) {
    if (
      opts.json &&
      e instanceof LlmError &&
      e.status === 400 &&
      /response_format|responseMimeType|json_object/i.test(e.message)
    ) {
      return attempt(false);
    }
    throw e;
  }
}
