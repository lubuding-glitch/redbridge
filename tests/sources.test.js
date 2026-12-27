import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCount, mergeCards, pickForDeepRead } from '../src/lib/sources.js';

const id = (n) => n.toString(16).padStart(24, '0');
const card = (n, likes = '', extra = {}) => ({
  url: `https://www.xiaohongshu.com/explore/${id(n)}`,
  title: `t${n}`,
  likes,
  ...extra,
});

test('parseCount understands RedNote formats', () => {
  assert.equal(parseCount('3456'), 3456);
  assert.equal(parseCount('1.2万'), 12000);
  assert.equal(parseCount('10w+'), 100000);
  assert.equal(parseCount('2k'), 2000);
  assert.equal(parseCount('赞'), 0);
  assert.equal(parseCount(''), 0);
});

test('mergeCards round-robins across keywords and dedupes', () => {
  const merged = mergeCards(
    [
      { keyword: 'A', cards: [card(1), card(2), card(3)] },
      { keyword: 'B', cards: [card(2), card(4)] },
    ],
    10,
  );
  assert.deepEqual(merged.map((c) => c.title), ['t1', 't2', 't3', 't4']);
  assert.equal(merged[1].keyword, 'B');
});

test('mergeCards respects max', () => {
  const merged = mergeCards([{ keyword: 'A', cards: [card(1), card(2), card(3)] }], 2);
  assert.equal(merged.length, 2);
});

test('pickForDeepRead prefers organic most-liked notes over likely ads', () => {
  const picked = pickForDeepRead(
    [
      card(1, '5万', { sponsored: true }), // high likes, but paid ad
      card(2, '1.5万'),
      card(3, ''),
      card(4, '200'),
    ],
    2,
  );
  assert.deepEqual(picked.map((c) => c.title), ['t2', 't4']);
  assert.equal(pickForDeepRead([card(1)], 0).length, 0);
});
