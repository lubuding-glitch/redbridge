// Pure helpers for RedNote (Xiaohongshu) URLs. No browser APIs here so they
// can be unit-tested with `node --test`.

export const XHS_ORIGIN = 'https://www.xiaohongshu.com';

/** Build the web search URL for a (Chinese) keyword. */
export function buildSearchUrl(keyword) {
  const kw = String(keyword ?? '').trim();
  if (!kw) throw new Error('keyword is required');
  const params = new URLSearchParams({ keyword: kw, source: 'web_search_result_notes' });
  return `${XHS_ORIGIN}/search_result?${params.toString()}`;
}

/** True if the URL belongs to xiaohongshu.com. */
export function isXhsUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && (u.hostname === 'www.xiaohongshu.com' || u.hostname === 'xiaohongshu.com');
  } catch {
    return false;
  }
}

const NOTE_PATH = /^\/(?:explore|discovery\/item|search_result|user\/profile\/[0-9a-f]+)\/([0-9a-f]{24})\/?$/i;

/** Extract the 24-hex note id from a note URL, or null. */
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
  if (u.pathname.replace(/\/$/, '') === '/search_result') return 'search';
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
 * Turn a note link found on a search page (e.g. /search_result/<id>?xsec_token=…)
 * into a directly openable /explore/<id> URL, keeping the xsec_token which the
 * site requires to show the note.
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
  return new URL(url).searchParams.get('keyword');
}
