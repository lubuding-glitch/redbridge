import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractBilingualTerms, sanitizePocketCard, upsertPocketCard, removePocketCard } from '../src/lib/pocket.js';

test('extractBilingualTerms finds Chinese places and dishes in AI Markdown answers', () => {
  const md = [
    'Locals recommend two spots:',
    '- **Jia Jia Tang Bao (佳家汤包)** near People’s Square [1]',
    '- Try crab-roe soup dumplings (蟹粉小笼) at Lai Lai Xiao Long (莱莱小笼) [2]',
    '- Avoid tourist traps inside Yu Garden（豫园）.',
    '- Duplicate mention of Yu Garden (豫园) is ignored.',
  ].join('\n');

  const terms = extractBilingualTerms(md);
  assert.deepEqual(
    terms.map((t) => t.zh),
    ['佳家汤包', '蟹粉小笼', '莱莱小笼', '豫园'],
  );
  assert.equal(terms[0].label, 'Jia Jia Tang Bao');
  assert.equal(terms[2].label, 'Lai Lai Xiao Long');
});

test('upsertPocketCard and removePocketCard dedupe and cap cleanly', () => {
  assert.equal(sanitizePocketCard({ zh: '   ' }), null);
  let list = [];
  list = upsertPocketCard(list, { zh: ' 佳家汤包 ', label: 'Soup dumplings', savedAt: 1 });
  list = upsertPocketCard(list, { zh: '豫园', label: 'Yu Garden', savedAt: 2 });
  assert.equal(list.length, 2);
  assert.equal(list[0].zh, '豫园');

  // Updating an existing card moves it to the top with updated label
  list = upsertPocketCard(list, { zh: '佳家汤包', label: 'Jia Jia Tang Bao (People’s Sq)', savedAt: 3 });
  assert.equal(list.length, 2);
  assert.equal(list[0].zh, '佳家汤包');
  assert.match(list[0].label, /People’s Sq/);

  list = removePocketCard(list, '佳家汤包');
  assert.deepEqual(list.map((c) => c.zh), ['豫园']);
});
