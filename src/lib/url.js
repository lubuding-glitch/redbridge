// Pure helpers for RedNote (Xiaohongshu) desktop & mobile URLs and share snippets.
// No browser APIs here so they can be unit-tested with `node --test`.

export const XHS_ORIGIN = 'https://www.xiaohongshu.com';
const XHS_HOSTS = new Set(['www.xiaohongshu.com', 'xiaohongshu.com', 'm.xiaohongshu.com']);

/** Build the web search URL for a (Chinese) keyword. */
export function buildSearchUrl(keyword) {
  const kw = String(keyword ?? '').trim();
  if (!kw) throw new Error('keyword is required');
  const params = new URLSearchParams({ keyword: kw, source: 'web_search_result_notes' });
  return `${XHS_ORIGIN}/search_result?${params.toString()}`;
}

/** True if the URL belongs to xiaohongshu.com (including mobile m.xiaohongshu.com). */
export function isXhsUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && XHS_HOSTS.has(u.hostname);
  } catch {
    return false;
  }
}

const NOTE_PATH = /^\/(?:explore|discovery\/item|note|search_result|user\/profile\/[0-9a-f]+)\/([0-9a-f]{24})\/?$/i;

/** Extract the 24-hex note id from a desktop or mobile note URL, or null. */
export function noteIdFromUrl(url) {
  try {
    const u = new URL(url, XHS_ORIGIN);
    if (!isXhsUrl(u.href)) return null;
    const m = u.pathname.match(NOTE_PATH);
    return m ? m[1].toLowerCase() : null;
  } catch {
    return null;
  }
}

/** Classify a xiaohongshu URL: 'note' | 'search' | 'other' | null (not xhs). */
export function classifyXhsUrl(url) {
  if (!isXhsUrl(url)) return null;
  if (noteIdFromUrl(url)) return 'note';
  const u = new URL(url);
  const path = u.pathname.replace(/\/$/, '');
  if (path === '/search_result' || path === '/search') return 'search';
  return 'other';
}

/** Resolve a (possibly relative) href found on a xiaohongshu page to an absolute URL. */
export function absolutizeXhsHref(href) {
  try {
    const u = new URL(href, XHS_ORIGIN);
    return isXhsUrl(u.href) ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Turn a note link found on a search page or mobile share text
 * (e.g. /search_result/<id>?xsec_token=… or m.xiaohongshu.com/discovery/item/<id>)
 * into a directly openable /explore/<id> URL, keeping xsec_token if present.
 */
export function toExploreUrl(href) {
  const abs = absolutizeXhsHref(href);
  if (!abs) return null;
  const id = noteIdFromUrl(abs);
  if (!id) return null;
  const src = new URL(abs);
  const out = new URL(`/explore/${id}`, XHS_ORIGIN);
  const token = src.searchParams.get('xsec_token');
  if (token) {
    out.searchParams.set('xsec_token', token);
    out.searchParams.set('xsec_source', src.searchParams.get('xsec_source') || 'pc_search');
  }
  return out.href;
}

/** Return the search keyword from a search URL, or null. */
export function keywordFromSearchUrl(url) {
  if (classifyXhsUrl(url) !== 'search') return null;
  const u = new URL(url);
  return u.searchParams.get('keyword') || u.searchParams.get('kw');
}

/**
 * Extract a RedNote URL (`xiaohongshu.com` or `xhslink.com` short link) from
 * pasted mobile app share text, upgrading http:// to https://.
 */
export function extractXhsUrlFromText(text) {
  const raw = String(text ?? '');
  const matches = raw.match(/https?:\/\/[^\s"'<>，。！？、）】」]+/gi) || [];
  for (const candidate of matches) {
    const cleaned = candidate.replace(/[.,!?;:)'"\]]+$/, '');
    try {
      const u = new URL(cleaned);
      u.protocol = 'https:';
      if (XHS_HOSTS.has(u.hostname)) {
        return toExploreUrl(u.href) || u.href;
      }
      if (u.hostname === 'xhslink.com' || u.hostname === 'www.xhslink.com') {
        return u.href;
      }
    } catch {
      /* ignore malformed candidate */
    }
  }
  return null;
}
