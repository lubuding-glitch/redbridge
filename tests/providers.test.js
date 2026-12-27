import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDERS, detectProviderId, resolveProtocol, formatActiveEngine } from '../src/lib/providers.js';
import { sanitizeSettings } from '../src/lib/settings.js';

test('featured providers include OpenAI, Google Gemini and xAI Grok', () => {
  const featured = PROVIDERS.filter((p) => p.featured).map((p) => p.id);
  assert.deepEqual(featured, ['openai', 'gemini', 'grok']);
});

test('detectProviderId and resolveProtocol recognise OpenAI, Gemini native, Gemini OpenAI-compat, and Grok', () => {
  assert.equal(detectProviderId('https://api.openai.com/v1'), 'openai');
  assert.equal(resolveProtocol('openai', 'https://api.openai.com/v1'), 'openai');

  assert.equal(detectProviderId('https://generativelanguage.googleapis.com/v1beta/'), 'gemini');
  assert.equal(resolveProtocol('gemini', 'https://generativelanguage.googleapis.com/v1beta'), 'gemini');
  // Gemini OpenAI-compatible path uses OpenAI wire format
  assert.equal(resolveProtocol('custom', 'https://generativelanguage.googleapis.com/v1beta/openai'), 'openai');

  assert.equal(detectProviderId('https://api.x.ai/v1'), 'grok');
  assert.equal(resolveProtocol('grok', 'https://api.x.ai/v1'), 'openai');

  assert.equal(detectProviderId('https://my-proxy.example.com/v1'), 'custom');
});

test('sanitizeSettings preserves per-provider API keys when switching engines', () => {
  const s1 = sanitizeSettings({
    provider: 'openai',
    apiBaseUrl: 'https://api.openai.com/v1',
    apiKey: 'sk-openai-1',
    apiKeys: { gemini: 'AIza-gemini-2', grok: 'xai-grok-3' },
  });
  assert.equal(s1.apiKey, 'sk-openai-1');
  assert.equal(s1.apiKeys.openai, 'sk-openai-1');
  assert.equal(s1.apiKeys.gemini, 'AIza-gemini-2');
  assert.equal(s1.apiKeys.grok, 'xai-grok-3');

  // Switch active provider to Gemini without passing explicit apiKey -> pulls from apiKeys.gemini
  const s2 = sanitizeSettings({
    provider: 'gemini',
    apiBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    apiKeys: s1.apiKeys,
    model: 'gemini-2.5-flash',
  });
  assert.equal(s2.apiKey, 'AIza-gemini-2');
  assert.equal(formatActiveEngine(s2), 'Gemini · gemini-2.5-flash');

  // Switch active provider to Grok
  const s3 = sanitizeSettings({
    provider: 'grok',
    apiBaseUrl: 'https://api.x.ai/v1',
    apiKeys: s1.apiKeys,
    model: 'grok-3-mini',
  });
  assert.equal(s3.apiKey, 'xai-grok-3');
  assert.equal(formatActiveEngine(s3), 'Grok · grok-3-mini');
});
