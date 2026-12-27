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
  extractXhsUrlFromText,
} from '../src/lib/url.js';

const ID = '6650a1b2c3d4e5f601234567';

test('buildSearchUrl encodes Chinese keywords', () => {
  const url = buildSearchUrl(' 上海 小笼包 ');
  assert.equal(new URL(url).searchParams.get('keyword'), '上海 小笼包');
  assert.ok(url.startsWith('https://www.xiaohongshu.com/search_result?'));
  assert.throws(() => buildSearchUrl('  '));
});

test('isXhsUrl accepts desktop and mobile https xiaohongshu.com', () => {
  assert.ok(isXhsUrl('https://www.xiaohongshu.com/explore'));
  assert.ok(isXhsUrl('https://m.xiaohongshu.com/explore'));
  assert.ok(!isXhsUrl('http://www.xiaohongshu.com/explore'));
  assert.ok(!isXhsUrl('https://xiaohongshu.com.evil.example/explore'));
  assert.ok(!isXhsUrl('not a url'));
});

test('noteIdFromUrl handles desktop and mobile note URL shapes', () => {
  assert.equal(noteIdFromUrl(`https://www.xiaohongshu.com/explore/${ID}?xsec_token=abc`), ID);
  assert.equal(noteIdFromUrl(`https://m.xiaohongshu.com/discovery/item/${ID}`), ID);
  assert.equal(noteIdFromUrl(`https://m.xiaohongshu.com/note/${ID}`), ID);
  assert.equal(noteIdFromUrl(`/search_result/${ID}?xsec_token=abc`), ID);
  assert.equal(noteIdFromUrl(`https://www.xiaohongshu.com/user/profile/5f0000000000000000000001/${ID}`), ID);
  assert.equal(noteIdFromUrl('https://www.xiaohongshu.com/explore'), null);
  assert.equal(noteIdFromUrl(`https://example.com/explore/${ID}`), null);
});

test('classifyXhsUrl', () => {
  assert.equal(classifyXhsUrl(`https://www.xiaohongshu.com/explore/${ID}`), 'note');
  assert.equal(classifyXhsUrl(`https://m.xiaohongshu.com/discovery/item/${ID}`), 'note');
  assert.equal(classifyXhsUrl('https://www.xiaohongshu.com/search_result?keyword=a'), 'search');
  assert.equal(classifyXhsUrl('https://m.xiaohongshu.com/search?kw=a'), 'search');
  assert.equal(classifyXhsUrl('https://www.xiaohongshu.com/explore'), 'other');
  assert.equal(classifyXhsUrl('https://example.com'), null);
});

test('toExploreUrl keeps xsec_token and normalises mobile note URLs', () => {
  const u = new URL(toExploreUrl(`/search_result/${ID}?xsec_token=TOKEN%3D&xsec_source=`));
  assert.equal(u.pathname, `/explore/${ID}`);
  assert.equal(u.searchParams.get('xsec_token'), 'TOKEN=');
  assert.equal(u.searchParams.get('xsec_source'), 'pc_search');
  assert.equal(toExploreUrl(`https://m.xiaohongshu.com/discovery/item/${ID}`), `https://www.xiaohongshu.com/explore/${ID}`);
  assert.equal(toExploreUrl('https://example.com/explore/x'), null);
});

test('keywordFromSearchUrl / absolutizeXhsHref', () => {
  assert.equal(keywordFromSearchUrl(buildSearchUrl('火锅')), '火锅');
  assert.equal(keywordFromSearchUrl('https://m.xiaohongshu.com/search?kw=成都'), '成都');
  assert.equal(keywordFromSearchUrl('https://www.xiaohongshu.com/explore'), null);
  assert.equal(absolutizeXhsHref('/explore'), 'https://www.xiaohongshu.com/explore');
  assert.equal(absolutizeXhsHref('https://evil.example/'), null);
});

test('extractXhsUrlFromText parses RedNote mobile app share snippets and xhslink URLs', () => {
  const shareShort =
    '74 沪上吃货发布了一篇小红书笔记，快来看吧！ 😆 http://xhslink.com/a/9zYxWv123 复制本条信息，打开【小红书】App查看精彩内容！';
  assert.equal(extractXhsUrlFromText(shareShort), 'https://xhslink.com/a/9zYxWv123');

  const shareFull = `看看这篇笔记 https://m.xiaohongshu.com/discovery/item/${ID}?xsec_token=TOK123，真的很不错！`;
  const parsed = new URL(extractXhsUrlFromText(shareFull));
  assert.equal(parsed.origin + parsed.pathname, `https://www.xiaohongshu.com/explore/${ID}`);
  assert.equal(parsed.searchParams.get('xsec_token'), 'TOK123');

  assert.equal(extractXhsUrlFromText('nothing here https://google.com/test'), null);
});
