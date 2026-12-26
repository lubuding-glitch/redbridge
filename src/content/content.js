// RedBridge content script for www.xiaohongshu.com.
//
// It only READS what is rendered in the user's own tab (no private APIs, no
// request signing, no anti-bot circumvention). Two jobs:
//   1. Answer RB_EXTRACT messages with structured data from the current page.
//   2. Show a small floating "Translate" button on note pages.
(() => {
  if (globalThis.__redbridgeLoaded) return;
  globalThis.__redbridgeLoaded = true;

  const S = globalThis.RB_SELECTORS;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---------------------------------------------------------------- helpers
  const first = (root, list) => {
    for (const sel of list) {
      try {
        const el = root.querySelector(sel);
        if (el) return el;
      } catch {
        /* invalid selector — skip */
      }
    }
    return null;
  };
  const all = (root, list) => {
    for (const sel of list) {
      try {
        const els = root.querySelectorAll(sel);
        if (els.length) return [...els];
      } catch {
        /* skip */
      }
    }
    return [];
  };
  const text = (el) => (el ? (el.innerText || el.textContent || '').replace(/\u00a0/g, ' ').trim() : '');
  const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const meta = (name) =>
    document.querySelector(`meta[name="${name}"], meta[property="${name}"]`)?.getAttribute('content')?.trim() || '';

  const NOTE_RE = /^\/(?:explore|discovery\/item|search_result|user\/profile\/[0-9a-f]+)\/([0-9a-f]{24})\/?$/i;
  const noteIdFrom = (href) => {
    try {
      const m = new URL(href, location.origin).pathname.match(NOTE_RE);
      return m ? m[1].toLowerCase() : null;
    } catch {
      return null;
    }
  };

  // ------------------------------------------------------------- extraction
  function loginRequired() {
    return S.loginWall.some((sel) => {
      try {
        return [...document.querySelectorAll(sel)].some(visible);
      } catch {
        return false;
      }
    });
  }

  function extractSearch() {
    const cards = [];
    for (const card of all(document, S.searchCard)) {
      const link = first(card, S.cardLink);
      if (!link) continue;
      const url = new URL(link.getAttribute('href'), location.origin).href;
      const noteId = noteIdFrom(url);
      if (!noteId) continue;
      cards.push({
        noteId,
        url,
        title: text(first(card, S.cardTitle)),
        author: text(first(card, S.cardAuthor)),
        likes: text(first(card, S.cardLikes)),
      });
    }
    return cards;
  }

  const noteRoot = () => first(document, S.noteContainer) || document;
  const hasNote = () => {
    const el = first(document, S.noteDesc) || first(document, S.noteTitle);
    return !!el && visible(el);
  };

  function extractNote() {
    const root = noteRoot();
    const title = text(first(root, S.noteTitle)) || meta('og:title').replace(/\s*-\s*小红书\s*$/, '');
    const desc = text(first(root, S.noteDesc)) || meta('description');
    const seen = new Set();
    const comments = [];
    for (const el of all(root, S.comment)) {
      const c = text(el);
      if (c && !seen.has(c)) {
        seen.add(c);
        comments.push(c);
      }
      if (comments.length >= 10) break;
    }
    return {
      noteId: noteIdFrom(location.href),
      url: location.href,
      title,
      desc,
      author: text(first(root, S.noteAuthor)),
      date: text(first(root, S.noteDate)),
      likes: text(first(root, S.noteLikes)),
      collects: text(first(root, S.noteCollects)),
      tags: all(root, S.noteTags).map(text).filter(Boolean).slice(0, 15),
      comments,
    };
  }

  function pageType() {
    if (hasNote()) return 'note';
    if (location.pathname.replace(/\/$/, '') === '/search_result') return 'search';
    return 'other';
  }

  async function waitFor(pred, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (pred()) return true;
      await sleep(300);
    }
    return pred();
  }

  async function extract({ kind = 'auto', waitMs = 0 } = {}) {
    if (waitMs > 0) {
      if (kind === 'search') {
        await waitFor(() => extractSearch().length > 0 || loginRequired(), waitMs);
        await sleep(400); // let lazy cards settle
      } else if (kind === 'note') {
        const ok = await waitFor(() => hasNote() || loginRequired(), waitMs);
        if (ok && hasNote()) await waitFor(() => all(noteRoot(), S.comment).length > 0, 2500);
      }
    }
    const type = pageType();
    const info = {
      url: location.href,
      pageType: type,
      loginRequired: loginRequired(),
      keyword: new URL(location.href).searchParams.get('keyword'),
    };
    if (type === 'note') info.note = extractNote();
    if (kind === 'search' || location.pathname.startsWith('/search_result')) info.cards = extractSearch();
    return info;
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === 'RB_PING') {
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === 'RB_EXTRACT') {
      extract(msg).then(
        (data) => sendResponse({ ok: true, data }),
        (e) => sendResponse({ ok: false, error: String(e?.message || e) }),
      );
      return true; // async response
    }
    return false;
  });

  // ------------------------------------------------- floating translate UI
  const LABELS = {
    en: { translate: 'Translate', working: 'Translating…', close: 'Close', summary: 'Key takeaways', comments: 'Comments' },
    ja: { translate: '翻訳', working: '翻訳中…', close: '閉じる', summary: '要点', comments: 'コメント' },
    ko: { translate: '번역', working: '번역 중…', close: '닫기', summary: '핵심 요약', comments: '댓글' },
    es: { translate: 'Traducir', working: 'Traduciendo…', close: 'Cerrar', summary: 'Ideas clave', comments: 'Comentarios' },
    fr: { translate: 'Traduire', working: 'Traduction…', close: 'Fermer', summary: 'À retenir', comments: 'Commentaires' },
    de: { translate: 'Übersetzen', working: 'Übersetze…', close: 'Schließen', summary: 'Das Wichtigste', comments: 'Kommentare' },
    'zh-CN': { translate: '翻译', working: '翻译中…', close: '关闭', summary: '要点', comments: '评论' },
  };
  let L = LABELS.en;

  async function loadLabels() {
    try {
      const { settings } = await chrome.storage.local.get('settings');
      const pref = settings?.uiLang || navigator.language || 'en';
      const key = LABELS[pref] ? pref : /^zh/i.test(pref) ? 'zh-CN' : pref.split('-')[0];
      L = LABELS[key] || LABELS.en;
    } catch {
      L = LABELS.en;
    }
    if (button && !busy) button.textContent = `🌐 ${L.translate}`;
  }

  let host;
  let shadow;
  let button;
  let panel;
  let busy = false;
  let currentNoteKey = null;

  function ensureUi() {
    if (host) return;
    host = document.createElement('div');
    host.id = 'redbridge-root';
    shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host { all: initial; }
      .btn { position: fixed; right: 20px; bottom: 24px; z-index: 2147483646; font: 600 14px/1 system-ui, sans-serif;
        background: #ff2442; color: #fff; border: 0; border-radius: 999px; padding: 11px 16px; cursor: pointer;
        box-shadow: 0 4px 14px rgba(0,0,0,.2); }
      .btn[disabled] { opacity: .7; cursor: progress; }
      .panel { position: fixed; right: 20px; bottom: 76px; z-index: 2147483647; width: min(420px, calc(100vw - 40px));
        max-height: 70vh; overflow: auto; background: #fff; color: #222; border-radius: 14px; padding: 16px 18px;
        box-shadow: 0 10px 40px rgba(0,0,0,.25); font: 14px/1.55 system-ui, sans-serif; }
      .panel h3 { margin: 0 28px 8px 0; font-size: 16px; }
      .panel h4 { margin: 14px 0 4px; font-size: 13px; color: #ff2442; text-transform: uppercase; letter-spacing: .03em; }
      .panel p { margin: 0; white-space: pre-wrap; }
      .panel ul { margin: 0; padding-left: 18px; }
      .panel li { margin: 4px 0; }
      .close { position: absolute; top: 10px; right: 12px; background: none; border: 0; font-size: 20px; cursor: pointer; color: #888; }
      .err { color: #b00020; }
      .brand { margin-top: 12px; font-size: 11px; color: #999; }
    `;
    button = document.createElement('button');
    button.className = 'btn';
    button.textContent = `🌐 ${L.translate}`;
    button.addEventListener('click', onTranslate);
    panel = document.createElement('div');
    panel.className = 'panel';
    panel.hidden = true;
    shadow.append(style, button, panel);
    document.documentElement.appendChild(host);
  }

  function el(tag, props = {}, children = []) {
    const e = document.createElement(tag);
    Object.assign(e, props);
    for (const c of children) e.append(c);
    return e;
  }

  function showPanel(children) {
    panel.replaceChildren(
      el('button', { className: 'close', textContent: '×', title: L.close, onclick: () => (panel.hidden = true) }),
      ...children,
      el('div', { className: 'brand', textContent: 'RedBridge · AI translation may contain mistakes' }),
    );
    panel.hidden = false;
  }

  async function onTranslate() {
    if (busy) return;
    if (!chrome.runtime?.id) return; // extension was reloaded
    busy = true;
    button.disabled = true;
    button.textContent = `⏳ ${L.working}`;
    try {
      const note = extractNote();
      const res = await chrome.runtime.sendMessage({ type: 'RB_TRANSLATE_NOTE', note });
      if (!res?.ok) throw new Error(res?.error || 'Unknown error');
      const tr = res.data;
      const children = [el('h3', { textContent: tr.title || note.title })];
      if (tr.summary) {
        children.push(el('h4', { textContent: L.summary }));
        children.push(el('p', { textContent: tr.summary }));
      }
      if (tr.body) children.push(el('h4', { textContent: '📝' }), el('p', { textContent: tr.body }));
      const comments = (tr.comments || []).filter(Boolean);
      if (comments.length) {
        children.push(el('h4', { textContent: L.comments }));
        children.push(el('ul', {}, comments.map((c) => el('li', { textContent: c }))));
      }
      showPanel(children);
    } catch (e) {
      showPanel([el('p', { className: 'err', textContent: String(e?.message || e) })]);
    } finally {
      busy = false;
      button.disabled = false;
      button.textContent = `🌐 ${L.translate}`;
    }
  }

  function tick() {
    if (!chrome.runtime?.id) {
      host?.remove();
      return;
    }
    const onNote = hasNote();
    if (onNote) {
      ensureUi();
      button.hidden = false;
      const key = noteIdFrom(location.href) || location.href;
      if (key !== currentNoteKey) {
        currentNoteKey = key;
        panel.hidden = true;
      }
    } else if (host) {
      button.hidden = true;
      panel.hidden = true;
      currentNoteKey = null;
    }
  }

  loadLabels();
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.settings) loadLabels();
  });
  setInterval(tick, 1000);
})();
