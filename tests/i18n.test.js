import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, UI_LANGUAGES, PHRASES, t, resolveUiLang } from '../src/i18n/strings.js';
import { sanitizeSettings, answerLanguage, DEFAULT_SETTINGS } from '../src/lib/settings.js';

const enKeys = Object.keys(STRINGS.en).sort();

test('every UI language defines exactly the English keys', () => {
  for (const { code } of UI_LANGUAGES) {
    assert.ok(STRINGS[code], `missing language ${code}`);
    assert.deepEqual(Object.keys(STRINGS[code]).sort(), enKeys, `key mismatch in ${code}`);
    for (const k of enKeys) assert.ok(STRINGS[code][k].trim(), `empty ${code}.${k}`);
  }
});

test('placeholders are preserved in translations', () => {
  for (const k of enKeys) {
    const vars = (STRINGS.en[k].match(/\{\w+\}/g) || []).sort();
    for (const { code } of UI_LANGUAGES) {
      assert.deepEqual((STRINGS[code][k].match(/\{\w+\}/g) || []).sort(), vars, `${code}.${k}`);
    }
  }
});

test('phrasebook has a meaning for each non-Chinese UI language', () => {
  for (const p of PHRASES) {
    for (const { code } of UI_LANGUAGES) if (code !== 'zh-CN') assert.ok(p[code], `${p.zh} missing ${code}`);
  }
});

test('t interpolates and falls back', () => {
  assert.equal(t('en', 'progress.search', { kw: '火锅', i: 1, n: 3 }), 'Searching “火锅” (1/3)…');
  assert.equal(t('xx', 'tab.ask'), 'Ask');
  assert.equal(t('en', 'no.such.key'), 'no.such.key');
});

test('resolveUiLang', () => {
  assert.equal(resolveUiLang('', 'ja-JP'), 'ja');
  assert.equal(resolveUiLang('', 'zh-CN'), 'zh-CN');
  assert.equal(resolveUiLang('', 'pt-BR'), 'en');
  assert.equal(resolveUiLang('de', 'ja'), 'de');
});

test('settings sanitising and answer language', () => {
  const s = sanitizeSettings({ deepReadCount: '99', maxSources: 'x', apiKey: '  sk  ' });
  assert.equal(s.deepReadCount, 8);
  assert.equal(s.maxSources, DEFAULT_SETTINGS.maxSources);
  assert.equal(s.apiKey, 'sk');
  assert.equal(answerLanguage({ answerLang: 'ko', uiLang: 'en' }), 'ko');
  assert.equal(answerLanguage({ answerLang: '', uiLang: 'fr' }), 'fr');
  assert.equal(answerLanguage({ answerLang: '', uiLang: 'zh-CN' }), 'en');
});
