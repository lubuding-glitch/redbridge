// Pure helpers for "Show to Locals" Pocket Cards — extracting bilingual
// "Translated Name (中文名)" pairs from AI answers and managing saved cards.

const CJK_TERM_RE =
  /([^\n()（）[\]]{1,60}?)\s*[（(]\s*([\u4e00-\u9fff][\u4e00-\u9fff0-9·\s]{0,17}[\u4e00-\u9fff0-9])\s*[)）]/g;

function cleanLabel(raw) {
  let s = String(raw || '').trim();
  // Strip Markdown list markers, bold/italic markers, quotes, and leading prepositions/punctuation
  s = s.replace(/^[\s\-*•\d.)>:]+/, '').replace(/\*\*/g, '').replace(/[*_`~"]/g, '').trim();
  // Keep only the last clause after sentence/clause separators so prose before the name is trimmed
  const parts = s.split(/(?:[.;:!?—–]|,\s+|\s+(?:at|in|near|try|visit|called|like|such as|for)\s+)/i);
  s = (parts[parts.length - 1] || s).replace(/^(?:at|in|near|try|visit|called|like|such as|for|and|or)\s+/i, '').trim();
  return s.slice(0, 60);
}

/**
 * Extract unique `{ zh, label }` pairs from Markdown text such as
 * `Try **Jia Jia Tang Bao (佳家汤包)** for crab-roe dumplings (蟹粉小笼)`.
 */
export function extractBilingualTerms(markdown, max = 10) {
  const text = String(markdown || '');
  const seen = new Set();
  const out = [];
  for (const m of text.matchAll(CJK_TERM_RE)) {
    const zh = m[2].replace(/\s+/g, ' ').trim();
    if (!zh || zh.length < 2 || seen.has(zh)) continue;
    const label = cleanLabel(m[1]);
    seen.add(zh);
    out.push({ zh, label });
    if (out.length >= max) break;
  }
  return out;
}

export function sanitizePocketCard(input = {}) {
  const zh = String(input.zh || '').replace(/\s+/g, ' ').trim().slice(0, 30);
  if (!zh) return null;
  const label = String(input.label || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const savedAt = Number.isFinite(input.savedAt) ? input.savedAt : Date.now();
  return { zh, label, savedAt };
}

export function upsertPocketCard(list = [], rawCard, max = 50) {
  const card = sanitizePocketCard(rawCard);
  if (!card) return [...list];
  const rest = list.filter((c) => c?.zh && c.zh !== card.zh);
  return [card, ...rest].slice(0, max);
}

export function removePocketCard(list = [], zh) {
  return list.filter((c) => c?.zh !== zh);
}
