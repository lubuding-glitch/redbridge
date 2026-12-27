import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeBaseUrl,
  buildChatRequest,
  buildGeminiRequest,
  extractContent,
  extractGeminiContent,
  chat,
  isLocalEndpoint,
  LlmError,
} from '../src/lib/llm.js';

test('normalizeBaseUrl strips trailing slash and endpoint suffixes', () => {
  assert.equal(normalizeBaseUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1');
  assert.equal(normalizeBaseUrl('https://x.test/v1/chat/completions'), 'https://x.test/v1');
  assert.throws(() => normalizeBaseUrl(''), LlmError);
  assert.throws(() => normalizeBaseUrl('ftp://x.test'), LlmError);
});

test('buildChatRequest works for OpenAI, Grok and local Ollama', () => {
  const msgs = [{ role: 'user', content: 'hi' }];
  assert.throws(() => buildChatRequest({ baseUrl: 'https://api.openai.com/v1', model: 'm', messages: msgs }), /API key/);

  const grok = buildChatRequest({
    baseUrl: 'https://api.x.ai/v1',
    apiKey: 'xai-key',
    model: 'grok-3-mini',
    messages: msgs,
    json: true,
  });
  assert.equal(grok.url, 'https://api.x.ai/v1/chat/completions');
  assert.equal(grok.init.headers.Authorization, 'Bearer xai-key');
  assert.equal(JSON.parse(grok.init.body).model, 'grok-3-mini');

  const local = buildChatRequest({ baseUrl: 'http://localhost:11434/v1', model: 'm', messages: msgs, json: true });
  assert.equal(local.url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(local.init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(local.init.body).response_format, { type: 'json_object' });
  assert.ok(isLocalEndpoint('http://127.0.0.1:1234/v1'));
});

test('buildGeminiRequest formats native Gemini REST payload and header auth', () => {
  const req = buildGeminiRequest({
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKey: 'AIza-test',
    model: 'models/gemini-2.5-flash',
    messages: [
      { role: 'system', content: 'You are helpful.' },
      { role: 'user', content: 'Hello' },
      { role: 'assistant', content: 'Hi!' },
      { role: 'user', content: 'Translate this' },
    ],
    temperature: 0.2,
    json: true,
  });
  assert.equal(req.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(req.init.headers['x-goog-api-key'], 'AIza-test');
  const body = JSON.parse(req.init.body);
  assert.deepEqual(body.systemInstruction, { parts: [{ text: 'You are helpful.' }] });
  assert.equal(body.contents.length, 3);
  assert.equal(body.contents[1].role, 'model');
  assert.equal(body.generationConfig.responseMimeType, 'application/json');
});

test('extractGeminiContent filters thought parts and surfaces safety blocks', () => {
  const out = extractGeminiContent({
    candidates: [
      {
        content: {
          parts: [
            { thought: true, text: 'internal reasoning...' },
            { text: '{"keywords":["上海"]}' },
          ],
        },
        finishReason: 'STOP',
      },
    ],
  });
  assert.equal(out, '{"keywords":["上海"]}');

  assert.throws(
    () => extractGeminiContent({ promptFeedback: { blockReason: 'SAFETY' } }),
    (e) => e instanceof LlmError && /SAFETY/.test(e.message),
  );
});

test('extractContent handles string and array content', () => {
  assert.equal(extractContent({ choices: [{ message: { content: 'ok' } }] }), 'ok');
  assert.equal(extractContent({ choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }] }), 'ab');
  assert.throws(() => extractContent({}), LlmError);
});

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    const r = responses.shift();
    return { ok: r.status < 400, status: r.status, statusText: '', text: async () => JSON.stringify(r.body) };
  };
  return { impl, calls };
}

test('chat routes OpenAI/Grok vs native Gemini automatically', async () => {
  const { impl: oaImpl, calls: oaCalls } = fakeFetch([
    { status: 200, body: { choices: [{ message: { content: 'hello from grok' } }] } },
  ]);
  const grokOut = await chat(
    { provider: 'grok', baseUrl: 'https://api.x.ai/v1', apiKey: 'xai-1', model: 'grok-3-mini', messages: [] },
    { fetchImpl: oaImpl },
  );
  assert.equal(grokOut, 'hello from grok');
  assert.equal(oaCalls[0].headers.Authorization, 'Bearer xai-1');

  const { impl: gemImpl, calls: gemCalls } = fakeFetch([
    { status: 200, body: { candidates: [{ content: { parts: [{ text: 'hello from gemini' }] } }] } },
  ]);
  const gemOut = await chat(
    {
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'AIza-1',
      model: 'gemini-2.5-flash',
      messages: [{ role: 'user', content: 'hi' }],
    },
    { fetchImpl: gemImpl },
  );
  assert.equal(gemOut, 'hello from gemini');
  assert.equal(gemCalls[0].headers['x-goog-api-key'], 'AIza-1');
  assert.match(gemCalls[0].url, /gemini-2\.5-flash:generateContent$/);
});

test('chat retries without response_format when the server rejects it', async () => {
  const { impl, calls } = fakeFetch([
    { status: 400, body: { error: { message: "Unsupported parameter: 'response_format'" } } },
    { status: 200, body: { choices: [{ message: { content: '{}' } }] } },
  ]);
  const out = await chat({ baseUrl: 'https://x.test/v1', apiKey: 'k', model: 'm', messages: [], json: true }, { fetchImpl: impl });
  assert.equal(out, '{}');
  assert.ok(calls[0].body.response_format);
  assert.equal(calls[1].body.response_format, undefined);
});

test('chat surfaces API errors with status', async () => {
  const { impl } = fakeFetch([{ status: 401, body: { error: { message: 'Incorrect API key' } } }]);
  await assert.rejects(
    chat({ baseUrl: 'https://x.test/v1', apiKey: 'k', model: 'm', messages: [] }, { fetchImpl: impl }),
    (e) => e instanceof LlmError && e.status === 401 && /Incorrect API key/.test(e.message),
  );
});
