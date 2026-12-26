import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown, escapeHtml } from '../src/lib/markdown.js';

test('escapes HTML from the model', () => {
  const html = renderMarkdown('<img src=x onerror=alert(1)> **hi**');
  assert.ok(!html.includes('<img'));
  assert.match(html, /&lt;img/);
  assert.match(html, /<strong>hi<\/strong>/);
});

test('renders lists, headings and paragraphs', () => {
  const html = renderMarkdown('# Title\n\n- a\n- b\n\n1. one\n2. two\n\ntext');
  assert.match(html, /<h4>Title<\/h4>/);
  assert.match(html, /<ul>\n<li>a<\/li>\n<li>b<\/li>\n<\/ul>/);
  assert.match(html, /<ol>\n<li>one<\/li>\n<li>two<\/li>\n<\/ol>/);
  assert.match(html, /<p>text<\/p>/);
});

test('citations link to source URLs; unknown citations are plain', () => {
  const html = renderMarkdown('Great [1][3]', ['https://www.xiaohongshu.com/explore/abc']);
  assert.match(html, /<a class="cite" href="https:\/\/www.xiaohongshu.com\/explore\/abc"[^>]*>\[1\]<\/a>/);
  assert.match(html, /<span class="cite">\[3\]<\/span>/);
});

test('links only allow http(s)', () => {
  assert.match(renderMarkdown('[ok](https://example.com/a?b=1&c=2)'), /href="https:\/\/example.com\/a\?b=1&amp;c=2"/);
  assert.ok(!renderMarkdown('[x](javascript:alert(1))').includes('href'));
});

test('code spans are not formatted', () => {
  assert.match(renderMarkdown('`**x**`'), /<code>\*\*x\*\*<\/code>/);
});

test('escapeHtml', () => {
  assert.equal(escapeHtml(`<a href="x">'&`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
});
