// RedBridge content script for www.xiaohongshu.com & m.xiaohongshu.com.
//
// It only READS what is rendered in the user's own tab (no private APIs, no
// request signing, no anti-bot circumvention). Three jobs:
//   1. Answer RB_EXTRACT messages with structured data from the current page.
//   2. Show a mobile-friendly floating "Translate" button + bottom-sheet/panel on note pages.
//   3. Badge suspected marketing / promotional cards on feed & search pages.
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

  const NOTE_RE = /^\/(?:explore|discovery\/item|note|search_result|user\/profile\/[0-9a-f]+)\/([0-9a-f]{24})\/?$/i;
  const noteIdFrom = (href) => {
    try {
      const m = new URL(href, location.origin).pathname.match(NOTE_RE);
      return m ? m[1].toLowerCase() : null;
    } catch {
      return null;
    }
  };

  function hasSponsorBadge(root) {
    const badgeEl = first(root, S.sponsorBadge || []);
    if (badgeEl && /赞助|广告|合作|推广|AD/i.test(text(badgeEl) || '赞助')) return true;
    // Some cards render a plain small span saying "赞助" or "广告" in the footer
    for (const span of root.querySelectorAll('span, div')) {
      if (span.children.length === 0) {
        const t = (span.textContent || '').trim();
        if (t === '赞助' || t === '广告') return true;
      }
    }
    return false;
  }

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

  function extractCard(card) {
    const link = first(card, S.cardLink);
    if (!link) return null;
    const url = new URL(link.getAttribute('href'), location.origin).href;
    const noteId = noteIdFrom(url);
    if (!noteId) return null;
    return {
      noteId,
      url,
      title: text(first(card, S.cardTitle)),
      author: text(first(card, S.cardAuthor)),
      likes: text(first(card, S.cardLikes)),
      sponsored: hasSponsorBadge(card),
    };
  }

  function extractSearch() {
    const cards = [];
    for (const el of all(document, S.searchCard)) {
      const parsed = extractCard(el);
      if (parsed) cards.push(parsed);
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
      sponsored: hasSponsorBadge(root),
    };
  }

  function pageType() {
    if (hasNote()) return 'note';
    const path = location.pathname.replace(/\/$/, '');
    if (path === '/search_result' || path === '/search') return 'search';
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
        await sleep(400);
      } else if (kind === 'note') {
        const ok = await waitFor(() => hasNote() || loginRequired(), waitMs);
        if (ok && hasNote()) await waitFor(() => all(noteRoot(), S.comment).length > 0, 2500);
      }
    }
    const type = pageType();
    const u = new URL(location.href);
    const info = {
      url: location.href,
      pageType: type,
      loginRequired: loginRequired(),
      keyword: u.searchParams.get('keyword') || u.searchParams.get('kw'),
    };
    if (type === 'note') info.note = extractNote();
    if (kind === 'search' || location.pathname.startsWith('/search')) info.cards = extractSearch();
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
      return true;
    }
    return false;
  });

  // ----------------------------------------- labels & marketing preferences
  const LABELS = {
    en: {
      translate: 'Translate',
      working: 'Translating…',
      close: 'Close',
      summary: 'Key takeaways',
      comments: 'Comments',
      likely: 'Marketing / Ad',
      possible: 'Possible promo',
      reasons: {
        sponsored: 'Sponsored / PR',
        lead_gen: 'DM / WeChat funnel',
        commercial_account: 'Commercial account',
        promo_pitch: 'Promo / shop pitch',
        clickbait_template: 'Traffic template',
        ai_flagged: 'Promotional tone',
      },
    },
    ja: {
      translate: '翻訳',
      working: '翻訳中…',
      close: '閉じる',
      summary: '要点',
      comments: 'コメント',
      likely: '宣伝・業者',
      possible: '宣伝の可能性',
      reasons: {
        sponsored: 'PR・広告',
        lead_gen: 'DM・WeChat誘導',
        commercial_account: '業者アカウント',
        promo_pitch: '割引・販売誘導',
        clickbait_template: '集客テンプレ',
        ai_flagged: '宣伝トーン',
      },
    },
    ko: {
      translate: '번역',
      working: '번역 중…',
      close: '닫기',
      summary: '핵심 요약',
      comments: '댓글',
      likely: '마케팅·광고',
      possible: '홍보 의심',
      reasons: {
        sponsored: '광고·협찬',
        lead_gen: 'DM·위챗 유도',
        commercial_account: '상업 계정',
        promo_pitch: '할인·구매 유도',
        clickbait_template: '트래픽 템플릿',
        ai_flagged: '홍보성 어조',
      },
    },
    es: {
      translate: 'Traducir',
      working: 'Traduciendo…',
      close: 'Cerrar',
      summary: 'Ideas clave',
      comments: 'Comentarios',
      likely: 'Marketing / Anuncio',
      possible: 'Posible promo',
      reasons: {
        sponsored: 'Patrocinado / PR',
        lead_gen: 'Captación DM / WeChat',
        commercial_account: 'Cuenta comercial',
        promo_pitch: 'Código / venta',
        clickbait_template: 'Plantilla clickbait',
        ai_flagged: 'Tono promocional',
      },
    },
    fr: {
      translate: 'Traduire',
      working: 'Traduction…',
      close: 'Fermer',
      summary: 'À retenir',
      comments: 'Commentaires',
      likely: 'Marketing / Pub',
      possible: 'Promo possible',
      reasons: {
        sponsored: 'Sponsorisé / PR',
        lead_gen: 'Démarchage DM / WeChat',
        commercial_account: 'Compte commercial',
        promo_pitch: 'Code promo / vente',
        clickbait_template: 'Modèle à trafic',
        ai_flagged: 'Ton promotionnel',
      },
    },
    de: {
      translate: 'Übersetzen',
      working: 'Übersetze…',
      close: 'Schließen',
      summary: 'Das Wichtigste',
      comments: 'Kommentare',
      likely: 'Marketing / Werbung',
      possible: 'Evtl. Werbung',
      reasons: {
        sponsored: 'Gesponsert / PR',
        lead_gen: 'DM-/WeChat-Akquise',
        commercial_account: 'Kommerzielles Konto',
        promo_pitch: 'Rabatt / Verkauf',
        clickbait_template: 'Traffic-Vorlage',
        ai_flagged: 'Werblicher Ton',
      },
    },
    id: {
      translate: 'Terjemahkan',
      working: 'Menerjemahkan…',
      close: 'Tutup',
      summary: 'Poin utama',
      comments: 'Komentar',
      likely: 'Pemasaran / Iklan',
      possible: 'Mungkin promosi',
      reasons: {
        sponsored: 'Bersponsor / PR',
        lead_gen: 'Corong DM / WeChat',
        commercial_account: 'Akun komersial',
        promo_pitch: 'Kode promo / promosi toko',
        clickbait_template: 'Templat umpan klik',
        ai_flagged: 'Nada promosi',
      },
    },
    'zh-CN': {
      translate: '翻译',
      working: '翻译中…',
      close: '关闭',
      summary: '要点',
      comments: '评论',
      likely: '营销/推广',
      possible: '疑似营销',
      reasons: {
        sponsored: '广告/合作标识',
        lead_gen: '私信/加微引流',
        commercial_account: '商家/机构号',
        promo_pitch: '优惠码/带货',
        clickbait_template: '引流模板',
        ai_flagged: '软广倾向',
      },
    },
  };
  let L = LABELS.en;
  let flagMarketing = true;

  async function loadPrefs() {
    try {
      const { settings } = await chrome.storage.local.get('settings');
      const pref = settings?.uiLang || navigator.language || 'en';
      const key = LABELS[pref] ? pref : /^zh/i.test(pref) ? 'zh-CN' : pref.split('-')[0];
      L = LABELS[key] || LABELS.en;
      flagMarketing = settings?.flagMarketing !== false;
    } catch {
      L = LABELS.en;
      flagMarketing = true;
    }
    if (button && !busy) button.textContent = `🌐 ${L.translate}`;
    if (!flagMarketing) clearCardBadges();
  }

  // -------------------------------------- on-page marketing badges on cards
  function clearCardBadges() {
    for (const b of document.querySelectorAll('.rb-mkt-pill')) b.remove();
    for (const c of document.querySelectorAll('[data-rb-scanned]')) delete c.dataset.rbScanned;
  }

  async function scanFeedCards() {
    if (!flagMarketing || !chrome.runtime?.id) return;
    const unscanned = all(document, S.searchCard).filter((c) => !c.dataset.rbScanned);
    if (!unscanned.length) return;
    const batch = [];
    const targets = [];
    for (const cardEl of unscanned.slice(0, 25)) {
      cardEl.dataset.rbScanned = '1';
      const data = extractCard(cardEl);
      if (data) {
        batch.push(data);
        targets.push(cardEl);
      }
    }
    if (!batch.length) return;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'RB_SCORE_ITEMS', items: batch });
      if (!res?.ok || !Array.isArray(res.data)) return;
      res.data.forEach((mkt, i) => {
        if (!mkt || mkt.level === 'none') return;
        const cardEl = targets[i];
        if (!cardEl || cardEl.querySelector('.rb-mkt-pill')) return;
        const pill = document.createElement('span');
        pill.className = `rb-mkt-pill rb-mkt-${mkt.level}`;
        const label = mkt.level === 'likely' ? `📢 ${L.likely}` : `⚠️ ${L.possible}`;
        const why = (mkt.codes || []).map((c) => L.reasons[c] || c).join(' · ');
        pill.textContent = label;
        if (why) pill.title = why;
        if (getComputedStyle(cardEl).position === 'static') cardEl.style.position = 'relative';
        cardEl.appendChild(pill);
      });
    } catch {
      /* ignore background wake errors */
    }
  }

  // ---------------------------------------- floating translate UI (mobile-ready)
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
      .btn {
        position: fixed;
        right: 18px;
        bottom: calc(24px + env(safe-area-inset-bottom, 0px));
        z-index: 2147483646;
        font: 600 14px/1 system-ui, -apple-system, sans-serif;
        background: #ff2442;
        color: #fff;
        border: 0;
        border-radius: 999px;
        min-height: 44px;
        padding: 12px 18px;
        cursor: pointer;
        box-shadow: 0 4px 16px rgba(0,0,0,.22);
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
      }
      .btn[disabled] { opacity: .75; cursor: progress; }
      .panel {
        position: fixed;
        right: 18px;
        bottom: calc(78px + env(safe-area-inset-bottom, 0px));
        z-index: 2147483647;
        width: min(420px, calc(100vw - 36px));
        max-height: 70vh;
        overflow-y: auto;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior: contain;
        background: #fff;
        color: #222;
        border-radius: 16px;
        padding: 16px 18px;
        box-shadow: 0 12px 42px rgba(0,0,0,.28);
        font: 14px/1.55 system-ui, -apple-system, sans-serif;
        box-sizing: border-box;
      }
      @media (max-width: 600px) {
        .btn {
          right: 14px;
          bottom: calc(70px + env(safe-area-inset-bottom, 0px));
          font-size: 15px;
        }
        .panel {
          left: 0;
          right: 0;
          bottom: 0;
          width: 100%;
          max-height: 78vh;
          border-radius: 20px 20px 0 0;
          padding: 18px 18px calc(20px + env(safe-area-inset-bottom, 0px));
          font-size: 15px;
        }
      }
      .panel h3 { margin: 0 36px 8px 0; font-size: 16px; line-height: 1.35; }
      .panel h4 { margin: 14px 0 4px; font-size: 12.5px; color: #ff2442; text-transform: uppercase; letter-spacing: .03em; }
      .panel p { margin: 0; white-space: pre-wrap; word-break: break-word; }
      .panel ul { margin: 0; padding-left: 18px; }
      .panel li { margin: 5px 0; }
      .close {
        position: absolute;
        top: 8px;
        right: 8px;
        width: 36px;
        height: 36px;
        background: #f5f5f5;
        border: 0;
        border-radius: 50%;
        font-size: 20px;
        line-height: 1;
        cursor: pointer;
        color: #555;
        display: grid;
        place-items: center;
      }
      .mkt {
        margin: 8px 0 10px;
        padding: 8px 11px;
        border-radius: 10px;
        font-size: 12.5px;
        line-height: 1.45;
        background: #fff7e6;
        color: #8a4b00;
        border: 1px solid #ffd591;
      }
      .mkt.likely {
        background: #fff1f0;
        color: #a8071a;
        border-color: #ffa39e;
      }
      .mkt strong { display: block; font-weight: 700; }
      .err { color: #b00020; }
      .brand { margin-top: 14px; font-size: 11px; color: #999; }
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
    for (const c of children) if (c) e.append(c);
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

  function renderMarketingBanner(mkt) {
    if (!flagMarketing || !mkt || mkt.level === 'none') return null;
    const title = mkt.level === 'likely' ? `📢 ${L.likely}` : `⚠️ ${L.possible}`;
    const codeReasons = (mkt.codes || []).map((c) => L.reasons[c] || '').filter(Boolean);
    const detail = [mkt.aiReason, codeReasons.join(' · ')].filter(Boolean).join(' — ');
    return el('div', { className: `mkt ${mkt.level}` }, [
      el('strong', { textContent: title }),
      detail ? el('span', { textContent: detail }) : null,
    ]);
  }

  async function onTranslate() {
    if (busy) return;
    if (!chrome.runtime?.id) return;
    busy = true;
    button.disabled = true;
    button.textContent = `⏳ ${L.working}`;
    try {
      const note = extractNote();
      const res = await chrome.runtime.sendMessage({ type: 'RB_TRANSLATE_NOTE', note });
      if (!res?.ok) throw new Error(res?.error || 'Unknown error');
      const tr = res.data;
      const children = [el('h3', { textContent: tr.title || note.title }), renderMarketingBanner(tr.marketing)];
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
    scanFeedCards();
  }

  loadPrefs();
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.settings) loadPrefs();
  });
  setInterval(tick, 1200);
})();
