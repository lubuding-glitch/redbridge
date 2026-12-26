import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeBaseUrl, buildChatRequest, extractContent, chat, isLocalEndpoint, LlmError } from '../src/lib/llm.js';

test('normalizeBaseUrl strips trailing slash and /chat/completions', () => {
  assert.equal(normalizeBaseUrl('https://api.openai.com/v1/'), 'https://api.openai.com/v1');
  assert.equal(normalizeBaseUrl('https://x.test/v1/chat/completions'), 'https://x.test/v1');
  assert.throws(() => normalizeBaseUrl(''), LlmError);
  assert.throws(() => normalizeBaseUrl('ftp://x.test'), LlmError);
});

test('buildChatRequest requires a key unless local', () => {
  const msgs = [{ role: 'user', content: 'hi' }];
  assert.throws(() => buildChatRequest({ baseUrl: 'https://api.openai.com/v1', model: 'm', messages: msgs }), /API key/);
  const local = buildChatRequest({ baseUrl: 'http://localhost:11434/v1', model: 'm', messages: msgs, json: true });
  assert.equal(local.url, 'http://localhost:11434/v1/chat/completions');
  assert.equal(local.init.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(local.init.body).response_format, { type: 'json_object' });
  assert.ok(isLocalEndpoint('http://127.0.0.1:1234/v1'));
});

test('extractContent handles string and array content', () => {
  assert.equal(extractContent({ choices: [{ message: { content: 'ok' } }] }), 'ok');
  assert.equal(extractContent({ choices: [{ message: { content: [{ text: 'a' }, { text: 'b' }] } }] }), 'ab');
  assert.throws(() => extractContent({}), LlmError);
});

function fakeFetch(responses) {
  const calls = [];
  const impl = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), auth: init.headers.Authorization });
    const r = responses.shift();
    return { ok: r.status < 400, status: r.status, statusText: '', text: async () => JSON.stringify(r.body) };
  };
  return { impl, calls };
}

test('chat sends bearer token and returns content', async () => {
  const { impl, calls } = fakeFetch([{ status: 200, body: { choices: [{ message: { content: 'hello' } }] } }]);
  const out = await chat({ baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt', messages: [] }, { fetchImpl: impl });
  assert.equal(out, 'hello');
  assert.equal(calls[0].auth, 'Bearer sk-test');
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
