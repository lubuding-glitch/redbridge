import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSearchUrl,
  isXhsUrl,
  noteIdFromUrl,
  classifyXhsUrl,
  toExploreUrl,
  keywordFromSearchUrl,
  absolutizeXhsHref,
} from '../src/lib/url.js';

const ID = '6650a1b2c3d4e5f601234567';

test('buildSearchUrl encodes Chinese keywords', () => {
  const url = buildSearchUrl(' 上海 小笼包 ');
  assert.equal(new URL(url).searchParams.get('keyword'), '上海 小笼包');
  assert.ok(url.startsWith('https://www.xiaohongshu.com/search_result?'));
  assert.throws(() => buildSearchUrl('  '));
});

test('isXhsUrl only accepts https xiaohongshu.com', () => {
  assert.ok(isXhsUrl('https://www.xiaohongshu.com/explore'));
  assert.ok(!isXhsUrl('http://www.xiaohongshu.com/explore'));
  assert.ok(!isXhsUrl('https://xiaohongshu.com.evil.example/explore'));
  assert.ok(!isXhsUrl('not a url'));
});

test('noteIdFromUrl handles the known note URL shapes', () => {
  assert.equal(noteIdFromUrl(`https://www.xiaohongshu.com/explore/${ID}?xsec_token=abc`), ID);
  assert.equal(noteIdFromUrl(`https://www.xiaohongshu.com/discovery/item/${ID}`), ID);
  assert.equal(noteIdFromUrl(`/search_result/${ID}?xsec_token=abc`), ID);
  assert.equal(noteIdFromUrl(`https://www.xiaohongshu.com/user/profile/5f0000000000000000000001/${ID}`), ID);
  assert.equal(noteIdFromUrl('https://www.xiaohongshu.com/explore'), null);
  assert.equal(noteIdFromUrl(`https://example.com/explore/${ID}`), null);
});

test('classifyXhsUrl', () => {
  assert.equal(classifyXhsUrl(`https://www.xiaohongshu.com/explore/${ID}`), 'note');
  assert.equal(classifyXhsUrl('https://www.xiaohongshu.com/search_result?keyword=a'), 'search');
  assert.equal(classifyXhsUrl('https://www.xiaohongshu.com/explore'), 'other');
  assert.equal(classifyXhsUrl('https://example.com'), null);
});

test('toExploreUrl keeps xsec_token and sets a source', () => {
  const u = new URL(toExploreUrl(`/search_result/${ID}?xsec_token=TOKEN%3D&xsec_source=`));
  assert.equal(u.pathname, `/explore/${ID}`);
  assert.equal(u.searchParams.get('xsec_token'), 'TOKEN=');
  assert.equal(u.searchParams.get('xsec_source'), 'pc_search');
  assert.equal(toExploreUrl(`/explore/${ID}`), `https://www.xiaohongshu.com/explore/${ID}`);
  assert.equal(toExploreUrl('https://example.com/explore/x'), null);
});

test('keywordFromSearchUrl / absolutizeXhsHref', () => {
  assert.equal(keywordFromSearchUrl(buildSearchUrl('火锅')), '火锅');
  assert.equal(keywordFromSearchUrl('https://www.xiaohongshu.com/explore'), null);
  assert.equal(absolutizeXhsHref('/explore'), 'https://www.xiaohongshu.com/explore');
  assert.equal(absolutizeXhsHref('https://evil.example/'), null);
});
