import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonLoose } from '../src/lib/json.js';

test('parses plain JSON', () => {
  assert.deepEqual(parseJsonLoose('{"a":1}'), { a: 1 });
});

test('parses fenced JSON', () => {
  assert.deepEqual(parseJsonLoose('Sure!\n```json\n{"keywords":["上海"]}\n```\nDone'), { keywords: ['上海'] });
});

test('finds JSON embedded in prose, ignoring braces in strings', () => {
  assert.deepEqual(parseJsonLoose('Here: {"t":"a } b","n":[1,2]} thanks'), { t: 'a } b', n: [1, 2] });
});

test('skips invalid brace groups and finds a later valid one', () => {
  assert.deepEqual(parseJsonLoose('{not json} then {"ok":true}'), { ok: true });
});

test('throws when there is no JSON', () => {
  assert.throws(() => parseJsonLoose('no json here'), SyntaxError);
  assert.throws(() => parseJsonLoose(42), TypeError);
});
