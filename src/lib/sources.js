// Merging and ranking search-result cards from several keywords. Pure.
import { noteIdFromUrl } from './url.js';
import { analyzeMarketing } from './marketing.js';

/** Parse RedNote like counts such as "1.2万", "3456", "10w+" into numbers. */
export function parseCount(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(/[,+\s]/g, '');
  const m = s.match(/^(\d+(?:\.\d+)?)(万|w|千|k|亿)?$/);
  if (!m) return 0;
  const n = Number.parseFloat(m[1]);
  const mult = { 万: 1e4, w: 1e4, 千: 1e3, k: 1e3, 亿: 1e8 }[m[2]] || 1;
  return Math.round(n * mult);
}

/**
 * Merge per-keyword card lists. Takes cards round-robin across keywords (so
 * every query is represented), dedupes by note id, and caps at `max`.
 * @param {Array<{keyword: string, cards: Array<{url: string}>}>} groups
 */
export function mergeCards(groups, max = 12) {
  const seen = new Set();
  const out = [];
  const queues = groups.map((g) => (g.cards || []).map((c) => ({ ...c, keyword: g.keyword })));
  let progressed = true;
  while (out.length < max && progressed) {
    progressed = false;
    for (const q of queues) {
      while (q.length) {
        const card = q.shift();
        const id = card.noteId || noteIdFromUrl(card.url) || card.url;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push(card);
        progressed = true;
        break;
      }
      if (out.length >= max) break;
    }
  }
  return out;
}

/**
 * Pick which merged cards to deep-read: prefer non-promotional notes first,
 * then rank by like count so we spend deep-reads on genuine user experiences.
 */
export function pickForDeepRead(cards, n) {
  return [...cards]
    .map((c, i) => {
      const mkt = c.marketing?.level ? c.marketing : analyzeMarketing(c);
      return { c, i, likes: parseCount(c.likes), isLikelyAd: mkt.level === 'likely' ? 1 : 0 };
    })
    .sort((a, b) => a.isLikelyAd - b.isLikelyAd || b.likes - a.likes || a.i - b.i)
    .slice(0, Math.max(0, n))
    .map((x) => x.c);
}
