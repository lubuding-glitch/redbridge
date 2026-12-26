// Minimal client for any OpenAI-compatible Chat Completions endpoint
// (OpenAI, Azure-compatible proxies, DeepSeek, Ollama, LM Studio, vLLM, ...).

export class LlmError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'LlmError';
    this.status = status;
    this.code = code;
  }
}

/** Normalise a base URL: strip trailing slashes and an accidental /chat/completions suffix. */
export function normalizeBaseUrl(baseUrl) {
  let u = String(baseUrl || '').trim();
  if (!u) throw new LlmError('API base URL is empty', { code: 'no_base_url' });
  u = u.replace(/\/+$/, '').replace(/\/chat\/completions$/, '');
  // Validate.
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
 * Build the fetch() arguments for a chat completion. Exported for testing.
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

/** Extract assistant text from a Chat Completions response body. */
export function extractContent(data) {
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((p) => p?.text ?? '').join('');
  throw new LlmError('Unexpected response from model API', { code: 'bad_response' });
}

/**
 * Call the chat completions endpoint.
 * If `json` is requested but the server rejects response_format, retry without it.
 * @returns {Promise<string>} assistant message text
 */
export async function chat(opts, { fetchImpl = fetch, timeoutMs = 90_000 } = {}) {
  const attempt = async (json) => {
    const { url, init } = buildChatRequest({ ...opts, json });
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
      throw new LlmError(`Model API error ${res.status}: ${msg}`, { status: res.status, code: data?.error?.code });
    }
    return extractContent(data);
  };

  try {
    return await attempt(Boolean(opts.json));
  } catch (e) {
    if (opts.json && e instanceof LlmError && e.status === 400 && /response_format/i.test(e.message)) {
      return attempt(false);
    }
    throw e;
  }
}
