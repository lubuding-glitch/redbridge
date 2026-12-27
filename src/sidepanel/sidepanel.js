// RedBridge side panel & mobile full-tab UI.
import { t, UI_LANGUAGES, PHRASES, resolveUiLang, phraseMeaning } from '../i18n/strings.js';
import { loadSettings, saveSettings, answerLanguage, sanitizeSettings, DEEP_READ_MAX } from '../lib/settings.js';
import { PROVIDERS, PREGRANTED_HOSTS, getProvider, detectProviderId, formatActiveEngine } from '../lib/providers.js';
import { analyzeMarketing, annotateSources } from '../lib/marketing.js';
import { extractBilingualTerms, upsertPocketCard, removePocketCard } from '../lib/pocket.js';
import { ANSWER_LANGUAGES } from '../lib/languages.js';
import { renderMarkdown } from '../lib/markdown.js';
import { buildSearchUrl, classifyXhsUrl, extractXhsUrlFromText } from '../lib/url.js';
import { isLocalEndpoint, LlmError } from '../lib/llm.js';
import { translateNote, translateTitles, answerFromSources, askFollowUp, testConnection } from '../lib/ai.js';
import { research, ResearchError, extractFromTab, getWorkTabId } from './research.js';

const REPO_URL = 'https://github.com/lubuding-glitch/redbridge';
const HISTORY_MAX = 20;

const $ = (id) => document.getElementById(id);
let settings;
let draftKeys = {}; // tracks per-provider API keys while editing Settings
let lang = 'en';
let abortCtrl = null;
let currentResult = null; // active Ask result + followUps thread
let pocketCards = [];

// ------------------------------------------------------------------ utils
function h(tag, props = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // only ever used with renderMarkdown output
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null) el[k] = v;
  }
  for (const c of [].concat(children)) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

function applyI18n() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(lang, el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(lang, el.dataset.i18nPlaceholder);
}

function errorMessage(e) {
  if (e instanceof LlmError && e.code === 'no_api_key') return t(lang, 'err.noKey');
  return `${t(lang, 'err.generic')} ${e?.message || e}`;
}

function showNotice(text, action) {
  const n = $('notice');
  n.replaceChildren(h('div', { textContent: text }));
  if (action) n.append(h('button', { class: 'ghost', textContent: action.label, onclick: action.onClick }));
  n.hidden = false;
}

const answerLang = () => answerLanguage(settings, navigator.language);

function hasUsableAi(s = settings) {
  return Boolean(s?.apiKey || isLocalEndpoint(s?.apiBaseUrl));
}

function updateAiPill() {
  const pill = $('ai-pill');
  if (!pill) return;
  if (hasUsableAi()) {
    const label = formatActiveEngine(settings);
    pill.textContent = `⚡ ${label}`;
    pill.title = label;
    pill.className = 'ai-pill';
  } else {
    pill.textContent = `⚠️ ${t(lang, 'ai.setKey')}`;
    pill.title = t(lang, 'err.noKey');
    pill.className = 'ai-pill unconfigured';
  }
}

// ------------------------------------------------ marketing UI helpers
function formatMarketingReasons(mkt) {
  if (!mkt || mkt.level === 'none') return '';
  const codeLabels = (mkt.codes || []).map((c) => t(lang, `marketing.reason.${c}`)).filter(Boolean);
  return [mkt.aiReason, codeLabels.join(' · ')].filter(Boolean).join(' — ');
}

function marketingBadge(mkt) {
  if (!settings?.flagMarketing || !mkt || mkt.level === 'none') return null;
  const text = mkt.level === 'likely' ? `📢 ${t(lang, 'marketing.likely')}` : `⚠️ ${t(lang, 'marketing.possible')}`;
  const why = formatMarketingReasons(mkt);
  return h('span', { class: `mkt-badge ${mkt.level}`, textContent: text, title: why || text });
}

function marketingBanner(mkt) {
  if (!settings?.flagMarketing || !mkt || mkt.level === 'none') return null;
  const title = mkt.level === 'likely' ? `📢 ${t(lang, 'marketing.likely')}` : `⚠️ ${t(lang, 'marketing.possible')}`;
  const why = formatMarketingReasons(mkt);
  return h('div', { class: `mkt-banner ${mkt.level}` }, [
    h('strong', { textContent: title }),
    why ? h('span', { textContent: why }) : null,
  ]);
}

// ------------------------------------------------------------------- tabs
function showTab(name) {
  if (!['ask', 'page', 'guide', 'settings'].includes(name)) name = 'ask';
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === name));
  for (const s of document.querySelectorAll('.tab')) s.hidden = s.id !== `tab-${name}`;
  history.replaceState(null, '', `#${name}`);
  if (name === 'page') refreshPage();
}

// -------------------------------------------------------------------- ask
class Progress {
  constructor(el) {
    this.el = el;
    el.replaceChildren();
    el.hidden = false;
  }
  step(text) {
    this.el.querySelector('li.active')?.classList.replace('active', 'done');
    this.el.append(h('li', { class: 'active', textContent: text }));
  }
  finish() {
    this.el.querySelector('li.active')?.classList.replace('active', 'done');
    setTimeout(() => (this.el.hidden = true), 1200);
  }
}

function setBusy(busy) {
  $('ask').disabled = busy;
  $('stop').hidden = !busy;
}

async function onAsk() {
  const q = $('q').value.trim();
  if (!q) return $('q').focus();
  settings = await loadSettings();
  updateAiPill();
  $('notice').hidden = true;
  if (!hasUsableAi()) {
    showNotice(t(lang, 'err.noKey'), { label: t(lang, 'tab.settings'), onClick: () => showTab('settings') });
    return;
  }
  setBusy(true);
  $('result').hidden = true;
  abortCtrl = new AbortController();
  const progress = new Progress($('progress'));
  try {
    const res = await research(
      q,
      settings,
      answerLang(),
      (e) => {
        if (e.stage === 'keywords') progress.step(t(lang, 'progress.keywords'));
        else if (e.stage === 'search') progress.step(t(lang, 'progress.search', e));
        else if (e.stage === 'read') progress.step(t(lang, 'progress.read', e));
        else if (e.stage === 'answer') progress.step(t(lang, 'progress.answer'));
      },
      abortCtrl.signal,
    );
    progress.finish();
    const entry = { q, ...res, followUps: [], at: Date.now() };
    renderResult(entry);
    await pushHistory(entry);
  } catch (e) {
    $('progress').hidden = true;
    if (e instanceof ResearchError && e.code === 'aborted') return;
    if (e instanceof ResearchError && e.code === 'login') {
      showNotice(t(lang, 'err.login'), {
        label: t(lang, 'err.openTab'),
        onClick: async () => {
          const id = getWorkTabId();
          if (id != null) await chrome.tabs.update(id, { active: true }).catch(() => chrome.tabs.create({ url: 'https://www.xiaohongshu.com' }));
          else await chrome.tabs.create({ url: 'https://www.xiaohongshu.com' });
        },
      });
    } else {
      showNotice(errorMessage(e));
    }
  } finally {
    setBusy(false);
    abortCtrl = null;
  }
}

function sourceItem(s, translated) {
  const mkt = s.marketing?.level ? s.marketing : analyzeMarketing(s);
  const isFlagged = settings?.flagMarketing && mkt.level !== 'none';
  const meta = [s.author, s.likes ? `♥ ${s.likes}` : '', s.keyword ? `#${s.keyword}` : ''].filter(Boolean).join(' · ');
  const why = isFlagged ? formatMarketingReasons(mkt) : '';
  return h('li', { class: isFlagged ? 'is-promo' : '', dataset: { promo: isFlagged ? '1' : '0' } }, [
    h('a', { href: s.url, target: '_blank', rel: 'noopener', textContent: s.title || '(untitled)' }),
    marketingBadge(mkt),
    translated ? h('span', { class: 'tr', textContent: translated }) : null,
    why ? h('div', { class: `mkt-why ${mkt.level}`, textContent: why }) : null,
    meta ? h('div', { class: 'meta', textContent: meta }) : null,
  ]);
}

function attachPromoFilter(summaryEl, listEl, items) {
  if (!settings?.flagMarketing) {
    summaryEl.hidden = true;
    return;
  }
  const flagged = items.filter((s) => (s.marketing?.level ? s.marketing.level : analyzeMarketing(s).level) !== 'none').length;
  if (!flagged) {
    summaryEl.hidden = true;
    return;
  }
  let hiddenPromo = false;
  const toggleBtn = h('button', {
    type: 'button',
    class: 'link',
    textContent: t(lang, 'marketing.hide'),
    onclick: () => {
      hiddenPromo = !hiddenPromo;
      toggleBtn.textContent = t(lang, hiddenPromo ? 'marketing.showAll' : 'marketing.hide');
      for (const li of listEl.children) {
        if (li.classList.contains('is-promo')) li.hidden = hiddenPromo;
      }
    },
  });
  summaryEl.replaceChildren(
    h('span', { textContent: `⚠️ ${t(lang, 'marketing.flaggedCount', { n: flagged, total: items.length })}` }),
    toggleBtn,
  );
  summaryEl.hidden = false;
}

function openTaxiCard(card) {
  $('taxi-zh').textContent = card.zh;
  $('taxi-label').textContent = card.label || '';
  $('taxi-modal').hidden = false;
}

async function savePocket(card) {
  pocketCards = upsertPocketCard(pocketCards, card);
  await chrome.storage.local.set({ pocketCards });
  renderPocketList();
  if (currentResult) renderPocketSuggestions(currentResult);
}

async function deletePocket(zh) {
  pocketCards = removePocketCard(pocketCards, zh);
  await chrome.storage.local.set({ pocketCards });
  renderPocketList();
  if (currentResult) renderPocketSuggestions(currentResult);
}

function renderPocketSuggestions({ answer = '', followUps = [] } = {}) {
  const combined = [answer, ...followUps.map((f) => f.a)].filter(Boolean).join('\n');
  const terms = extractBilingualTerms(combined, 10);
  const wrap = $('pocket-suggest');
  if (!terms.length) {
    wrap.hidden = true;
    return;
  }
  const savedSet = new Set(pocketCards.map((c) => c.zh));
  $('pocket-chips').replaceChildren(
    ...terms.map((term) => {
      const isSaved = savedSet.has(term.zh);
      return h('button', {
        type: 'button',
        class: `chip-btn ${isSaved ? 'saved' : ''}`,
        textContent: isSaved ? `🔍 ${term.zh}` : `+ ${term.zh}`,
        title: term.label || term.zh,
        onclick: async () => {
          if (isSaved) openTaxiCard(term);
          else await savePocket(term);
        },
      });
    }),
  );
  wrap.hidden = false;
}

function renderPocketList() {
  $('pocket-empty').hidden = pocketCards.length > 0;
  $('pocket-list').replaceChildren(
    ...pocketCards.map((c) =>
      h('li', {}, [
        h('div', {}, [
          h('div', { class: 'pocket-item-zh', textContent: c.zh }),
          c.label ? h('div', { class: 'pocket-item-label', textContent: c.label }) : null,
        ]),
        h('div', { class: 'pocket-actions' }, [
          h('button', { type: 'button', class: 'ghost', textContent: `🔍 ${t(lang, 'pocket.show')}`, onclick: () => openTaxiCard(c) }),
          h('button', { type: 'button', class: 'link', textContent: '×', onclick: () => deletePocket(c.zh) }),
        ]),
      ]),
    ),
  );
}

async function onAddPocketCard() {
  const zh = $('pocket-zh').value.trim();
  if (!zh) return $('pocket-zh').focus();
  const label = $('pocket-label').value.trim();
  $('pocket-zh').value = '';
  $('pocket-label').value = '';
  await savePocket({ zh, label });
}

function renderFollowUps(followUps = [], citeUrls = []) {
  $('followups').replaceChildren(
    ...followUps.map((turn) =>
      h('div', { class: 'followup-turn' }, [
        h('div', { class: 'followup-q', textContent: `↳ ${turn.q}` }),
        h('div', { class: 'followup-a', html: renderMarkdown(turn.a, citeUrls) }),
      ]),
    ),
  );
}

async function onFollowUp() {
  if (!currentResult?.answer || !currentResult?.sources?.length) return;
  const input = $('followup-q');
  const nextQuestion = input.value.trim();
  if (!nextQuestion) return input.focus();
  settings = await loadSettings();
  updateAiPill();
  if (!hasUsableAi()) {
    showNotice(t(lang, 'err.noKey'), { label: t(lang, 'tab.settings'), onClick: () => showTab('settings') });
    return;
  }
  const btn = $('followup-btn');
  btn.disabled = true;
  input.disabled = true;
  try {
    const reply = await askFollowUp(settings, {
      question: currentResult.q || $('q').value.trim(),
      answer: currentResult.answer,
      followUps: currentResult.followUps || [],
      nextQuestion,
      answerLang: answerLang(),
      sources: currentResult.sources,
    });
    currentResult.followUps = [...(currentResult.followUps || []), { q: nextQuestion, a: reply }];
    input.value = '';
    renderFollowUps(currentResult.followUps, currentResult.sources.map((s) => s.url));
    renderPocketSuggestions(currentResult);
    await pushHistory({ ...currentResult, at: currentResult.at || Date.now() });
  } catch (e) {
    showNotice(errorMessage(e));
  } finally {
    btn.disabled = false;
    input.disabled = false;
  }
}

function renderResult({ q, understood, keywords = [], sources = [], answer, followUps = [], at }) {
  const annotated = annotateSources(sources);
  const questionText = q || $('q').value.trim();
  currentResult = { q: questionText, understood, keywords, sources: annotated, answer, followUps, at };
  if (q) $('q').value = q;
  $('understood').textContent = understood ? `${t(lang, 'result.understood')}: ${understood}` : '';
  $('keywords').replaceChildren(
    ...keywords.map((kw) => h('a', { href: buildSearchUrl(kw), target: '_blank', rel: 'noopener', textContent: kw })),
  );
  const citeUrls = annotated.map((s) => s.url);
  if (answer) $('answer').innerHTML = renderMarkdown(answer, citeUrls);
  else $('answer').replaceChildren(h('p', { textContent: t(lang, 'result.noResults') }));
  renderPocketSuggestions(currentResult);
  renderFollowUps(followUps, citeUrls);
  $('followup-bar').hidden = !(answer && annotated.length);
  $('sources').replaceChildren(...annotated.map((s) => sourceItem(s)));
  attachPromoFilter($('mkt-summary'), $('sources'), annotated);
  $('result').hidden = false;
}

// ---------------------------------------------------------------- history
async function getHistory() {
  const { history = [] } = await chrome.storage.local.get('history');
  return history;
}

async function pushHistory(entry) {
  const slim = {
    ...entry,
    followUps: (entry.followUps || []).slice(-10),
    sources: (entry.sources || []).map(({ title, author, likes, url, keyword, marketing, desc, comments }) => ({
      title,
      author,
      likes,
      url,
      keyword,
      marketing,
      ...(desc ? { desc: String(desc).slice(0, 1500) } : {}),
      ...(comments?.length ? { comments: comments.slice(0, 5) } : {}),
    })),
  };
  const list = [slim, ...(await getHistory()).filter((x) => x.q !== entry.q)].slice(0, HISTORY_MAX);
  await chrome.storage.local.set({ history: list });
  renderHistory(list);
}

function renderHistory(list) {
  $('history-wrap').hidden = !list.length;
  $('history').replaceChildren(
    ...list.map((e) => h('li', { textContent: e.q, title: new Date(e.at).toLocaleString(), onclick: () => renderResult(e) })),
  );
}

// --------------------------------------------------------------- this page
/**
 * Find the target Xiaohongshu tab. On desktop sidepanel, that's the active tab;
 * on mobile browsers where RedBridge itself is open as a full tab, fall back to
 * the most recently active xiaohongshu.com tab.
 */
async function findTargetXhsTab() {
  const [active] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (active?.url && classifyXhsUrl(active.url)) return active;
  if (active?.url && active.url.startsWith('chrome-extension://')) {
    const allTabs = await chrome.tabs.query({
      url: ['https://www.xiaohongshu.com/*', 'https://m.xiaohongshu.com/*'],
    });
    if (allTabs.length) {
      allTabs.sort((a, b) => (b.lastAccessed || 0) - (a.lastAccessed || 0));
      return allTabs[0];
    }
  }
  return active || null;
}

async function onOpenPastedLink() {
  const raw = $('paste-input').value.trim();
  const errEl = $('paste-err');
  errEl.hidden = true;
  if (!raw) return $('paste-input').focus();
  const url = extractXhsUrlFromText(raw);
  if (!url) {
    errEl.textContent = t(lang, 'page.badLink');
    errEl.hidden = false;
    return;
  }
  $('paste-input').value = '';
  const target = await findTargetXhsTab();
  if (target?.url && classifyXhsUrl(target.url)) {
    await chrome.tabs.update(target.id, { url, active: true });
  } else {
    await chrome.tabs.create({ url, active: true });
  }
}

function askBox(getSources) {
  const input = h('input', { type: 'text', placeholder: t(lang, 'page.askPlaceholder') });
  const out = h('div', { class: 'answer', hidden: true });
  const btn = h('button', { class: 'primary', textContent: t(lang, 'page.askButton') });
  const run = async () => {
    const q = input.value.trim();
    if (!q) return;
    btn.disabled = true;
    out.hidden = false;
    out.textContent = '…';
    try {
      settings = await loadSettings();
      const sources = annotateSources(getSources());
      const md = await answerFromSources(settings, q, answerLang(), sources);
      out.innerHTML = renderMarkdown(md, sources.map((s) => s.url));
    } catch (e) {
      out.replaceChildren(h('p', { class: 'err', textContent: errorMessage(e) }));
    } finally {
      btn.disabled = false;
    }
  };
  btn.addEventListener('click', run);
  input.addEventListener('keydown', (e) => e.key === 'Enter' && run());
  return h('div', {}, [h('div', { class: 'row' }, [input, btn]), out]);
}

function renderNoteTools(note) {
  $('page-title').textContent = t(lang, 'page.note');
  const initialMkt = analyzeMarketing(note);
  const result = h('div');
  const btn = h('button', { class: 'primary', textContent: `🌐 ${t(lang, 'page.translate')}` });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    result.replaceChildren(h('p', { class: 'hint', textContent: '…' }));
    try {
      settings = await loadSettings();
      const tr = await translateNote(settings, note, answerLang());
      const comments = tr.comments.filter(Boolean);
      result.replaceChildren(
        h('div', { class: 'card' }, [
          h('h4', { textContent: tr.title || note.title }),
          marketingBanner(tr.marketing),
          tr.summary ? h('div', { class: 'label', textContent: t(lang, 'page.summary') }) : null,
          tr.summary ? h('p', { textContent: tr.summary }) : null,
          tr.body ? h('p', { textContent: tr.body }) : null,
          comments.length ? h('div', { class: 'label', textContent: t(lang, 'page.comments') }) : null,
          comments.length ? h('ul', {}, comments.map((c) => h('li', { textContent: c }))) : null,
        ]),
      );
    } catch (e) {
      result.replaceChildren(h('p', { class: 'err', textContent: errorMessage(e) }));
    } finally {
      btn.disabled = false;
    }
  });
  const meta = [note.author, note.likes ? `♥ ${note.likes}` : '', note.date].filter(Boolean).join(' · ');
  $('page-body').replaceChildren(
    h('div', { class: 'card' }, [
      h('h4', { textContent: note.title || '(untitled)' }),
      marketingBanner(initialMkt),
      meta ? h('div', { class: 'orig', textContent: meta }) : null,
      h('p', { class: 'orig', textContent: (note.desc || '').slice(0, 500) + ((note.desc || '').length > 500 ? '…' : '') }),
    ]),
    btn,
    result,
    askBox(() => [{ ...note, marketing: initialMkt }]),
  );
}

function renderSearchTools(info) {
  $('page-title').textContent = t(lang, 'page.search', { kw: info.keyword || '' });
  const cards = annotateSources(info.cards.slice(0, 20));
  const summaryEl = h('div', { class: 'mkt-summary', hidden: true });
  const list = h('ol', { class: 'sources' }, cards.map((c) => sourceItem(c)));
  attachPromoFilter(summaryEl, list, cards);

  const btn = h('button', { class: 'primary', textContent: `🌐 ${t(lang, 'page.translateTitles')}` });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      settings = await loadSettings();
      const titles = await translateTitles(settings, cards.map((c) => c.title || ''), answerLang());
      list.replaceChildren(...cards.map((c, i) => sourceItem(c, titles[i])));
      attachPromoFilter(summaryEl, list, cards);
    } catch (e) {
      list.before(h('p', { class: 'err', textContent: errorMessage(e) }));
    } finally {
      btn.disabled = false;
    }
  });
  $('page-body').replaceChildren(h('div', { class: 'row between sources-head' }, [btn, summaryEl]), list, askBox(() => cards));
}

let refreshTimer;
async function refreshPage() {
  clearTimeout(refreshTimer);
  const body = $('page-body');
  $('page-title').textContent = '';
  const tab = await findTargetXhsTab();
  const notXhs = () =>
    body.replaceChildren(
      h('p', { class: 'hint', textContent: t(lang, 'page.notXhs') }),
      h('button', {
        class: 'ghost',
        textContent: t(lang, 'page.openXhs'),
        onclick: () => chrome.tabs.create({ url: 'https://www.xiaohongshu.com/explore' }),
      }),
    );
  if (!tab?.url || !classifyXhsUrl(tab.url)) return notXhs();
  body.replaceChildren(h('p', { class: 'hint', textContent: '…' }));
  try {
    const info = await extractFromTab(tab.id, 'auto', 1500);
    if (info.pageType === 'note' && info.note) renderNoteTools(info.note);
    else if (info.cards?.length) renderSearchTools(info);
    else notXhs();
  } catch (e) {
    body.replaceChildren(h('p', { class: 'err', textContent: errorMessage(e) }));
  }
}

function scheduleRefresh() {
  if ($('tab-page').hidden) return;
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(refreshPage, 800);
}

// ------------------------------------------------------------------ guide
async function renderGuide() {
  renderPocketList();
  const { guideDone = [] } = await chrome.storage.local.get('guideDone');
  const done = new Set(guideDone);
  const steps = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const cb = h('input', { type: 'checkbox', checked: done.has(n) });
    const li = h('li', { class: done.has(n) ? 'done' : '' }, [
      h('label', {}, [cb, h('span', { textContent: t(lang, `guide.s${n}.title`) })]),
      h('p', { textContent: t(lang, `guide.s${n}.body`) }),
    ]);
    cb.addEventListener('change', async () => {
      cb.checked ? done.add(n) : done.delete(n);
      li.classList.toggle('done', cb.checked);
      await chrome.storage.local.set({ guideDone: [...done] });
    });
    return li;
  });
  $('guide-steps').replaceChildren(...steps);
  $('phrases').replaceChildren(
    ...PHRASES.map((p) =>
      h('tr', {}, [
        h('td', {}, [h('div', { class: 'zh', textContent: p.zh }), h('div', { class: 'py', textContent: p.py })]),
        h('td', { textContent: phraseMeaning(p, lang) }),
      ]),
    ),
  );
}

// --------------------------------------------------------------- settings
function fillModelList(providerId) {
  const p = getProvider(providerId);
  $('model-list').replaceChildren(...(p?.models || []).map((m) => h('option', { value: m })));
  $('s-key').placeholder = p?.keyPlaceholder || 'sk-…';
}

function renderEngineCards(activeId) {
  const featured = PROVIDERS.filter((p) => p.featured);
  $('engine-cards').replaceChildren(
    ...featured.map((p) =>
      h(
        'button',
        {
          type: 'button',
          class: `engine-card ${activeId === p.id ? 'active' : ''}`,
          onclick: () => selectProvider(p.id),
        },
        [h('span', { textContent: p.name }), h('small', { textContent: p.defaultModel })],
      ),
    ),
  );
}

function selectProvider(providerId) {
  // Stash current input key under the previous provider before switching
  const prevId = $('s-preset').value || 'openai';
  draftKeys[prevId] = $('s-key').value.trim();

  $('s-preset').value = providerId;
  const p = getProvider(providerId);
  if (p) {
    $('s-base').value = p.baseUrl;
    $('s-model').value = p.defaultModel;
  }
  $('s-key').value = draftKeys[providerId] || '';
  fillModelList(providerId);
  renderEngineCards(providerId);
  setStatus('');
}

function renderSettings() {
  draftKeys = { ...(settings.apiKeys || {}) };
  if (settings.apiKey) draftKeys[settings.provider] = settings.apiKey;

  $('s-preset').replaceChildren(
    ...PROVIDERS.map((p) => h('option', { value: p.id, textContent: p.name })),
    h('option', { value: 'custom', textContent: t(lang, 'settings.custom') }),
  );
  $('s-ui').replaceChildren(
    h('option', { value: '', textContent: t(lang, 'settings.auto') }),
    ...UI_LANGUAGES.map((l) => h('option', { value: l.code, textContent: l.native })),
  );
  $('s-answer').replaceChildren(
    h('option', { value: '', textContent: t(lang, 'settings.sameAsUi') }),
    ...ANSWER_LANGUAGES.map((l) => h('option', { value: l.code, textContent: `${l.native} (${l.english})` })),
  );

  const activeProvider = settings.provider || detectProviderId(settings.apiBaseUrl);
  $('s-preset').value = activeProvider;
  $('s-base').value = settings.apiBaseUrl;
  $('s-key').value = settings.apiKey;
  $('s-model').value = settings.model;
  $('s-marketing').checked = settings.flagMarketing !== false;
  $('s-ui').value = settings.uiLang;
  $('s-answer').value = settings.answerLang;
  $('s-deep').value = settings.deepReadCount;
  $('s-deep').max = DEEP_READ_MAX;
  fillModelList(activeProvider);
  renderEngineCards(activeProvider);
}

function formSettings() {
  const provider = $('s-preset').value || detectProviderId($('s-base').value);
  const currentKey = $('s-key').value.trim();
  const nextKeys = { ...draftKeys };
  if (currentKey) nextKeys[provider] = currentKey;
  else delete nextKeys[provider];

  return sanitizeSettings({
    ...settings,
    provider,
    apiBaseUrl: $('s-base').value,
    apiKey: currentKey,
    apiKeys: nextKeys,
    model: $('s-model').value,
    flagMarketing: $('s-marketing').checked,
    uiLang: $('s-ui').value,
    answerLang: $('s-answer').value,
    deepReadCount: $('s-deep').value,
  });
}

/** Request host permission for a non-pregranted custom API endpoint. Must run inside a user gesture. */
async function ensureOriginPermission(baseUrl) {
  const u = new URL(baseUrl);
  if (PREGRANTED_HOSTS.has(u.hostname)) return true;
  if (!chrome.permissions?.request) return true;
  return chrome.permissions.request({ origins: [`${u.protocol}//${u.hostname}/*`] });
}

function setStatus(text, kind = '') {
  $('s-status').textContent = text;
  $('s-status').className = `status ${kind}`;
}

async function onSaveSettings(e) {
  e.preventDefault();
  const next = formSettings();
  try {
    if (!(await ensureOriginPermission(next.apiBaseUrl))) return setStatus(t(lang, 'settings.permissionDenied'), 'err');
  } catch (err) {
    return setStatus(errorMessage(err), 'err');
  }
  const prevLang = lang;
  settings = await saveSettings(next);
  lang = resolveUiLang(settings.uiLang, navigator.language);
  updateAiPill();
  if (lang !== prevLang) rerenderAll();
  setStatus(t(lang, 'settings.saved'), 'ok');
}

async function onTestSettings() {
  const s = formSettings();
  setStatus('…');
  try {
    if (!(await ensureOriginPermission(s.apiBaseUrl))) return setStatus(t(lang, 'settings.permissionDenied'), 'err');
    await testConnection(s);
    setStatus(`${t(lang, 'settings.testOk')} (${formatActiveEngine(s)})`, 'ok');
  } catch (e) {
    setStatus(errorMessage(e), 'err');
  }
}

// -------------------------------------------------------------------- init
function rerenderAll() {
  applyI18n();
  updateAiPill();
  renderGuide();
  renderSettings();
  if (!$('tab-page').hidden) refreshPage();
}

async function init() {
  settings = await loadSettings();
  const stored = await chrome.storage.local.get('pocketCards');
  pocketCards = Array.isArray(stored.pocketCards) ? stored.pocketCards : [];
  lang = resolveUiLang(settings.uiLang, navigator.language);
  $('repo-link').href = REPO_URL;

  $('ai-pill').addEventListener('click', () => showTab('settings'));
  $('pocket-add-btn').addEventListener('click', onAddPocketCard);
  $('pocket-label').addEventListener('keydown', (e) => e.key === 'Enter' && onAddPocketCard());
  $('taxi-close').addEventListener('click', () => ($('taxi-modal').hidden = true));
  $('taxi-modal').addEventListener('click', (e) => {
    if (e.target === $('taxi-modal')) $('taxi-modal').hidden = true;
  });
  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  $('ask').addEventListener('click', onAsk);
  $('q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onAsk();
  });
  $('stop').addEventListener('click', () => abortCtrl?.abort());
  $('followup-btn').addEventListener('click', onFollowUp);
  $('followup-q').addEventListener('keydown', (e) => e.key === 'Enter' && onFollowUp());
  $('history-clear').addEventListener('click', async () => {
    await chrome.storage.local.set({ history: [] });
    renderHistory([]);
  });
  $('paste-open').addEventListener('click', onOpenPastedLink);
  $('paste-input').addEventListener('keydown', (e) => e.key === 'Enter' && onOpenPastedLink());
  $('page-refresh').addEventListener('click', refreshPage);
  $('guide-reset').addEventListener('click', async () => {
    await chrome.storage.local.set({ guideDone: [] });
    renderGuide();
  });
  $('settings-form').addEventListener('submit', onSaveSettings);
  $('s-test').addEventListener('click', onTestSettings);

  let prevPreset = settings.provider || detectProviderId(settings.apiBaseUrl);
  $('s-preset').addEventListener('focus', () => {
    prevPreset = $('s-preset').value;
  });
  $('s-preset').addEventListener('change', () => {
    draftKeys[prevPreset] = $('s-key').value.trim();
    const nextId = $('s-preset').value;
    prevPreset = nextId;
    const p = getProvider(nextId);
    if (p) {
      $('s-base').value = p.baseUrl;
      $('s-model').value = p.defaultModel;
    }
    $('s-key').value = draftKeys[nextId] || '';
    fillModelList(nextId);
    renderEngineCards(nextId);
  });
  $('s-base').addEventListener('input', () => {
    const inferred = detectProviderId($('s-base').value.trim());
    $('s-preset').value = inferred;
    prevPreset = inferred;
    renderEngineCards(inferred);
  });

  chrome.tabs.onActivated.addListener(scheduleRefresh);
  chrome.tabs.onUpdated.addListener((_id, info, tab) => {
    if (tab.active && (info.status === 'complete' || info.url)) scheduleRefresh();
  });

  rerenderAll();
  renderHistory(await getHistory());
  showTab(location.hash.slice(1) || 'ask');
}

init();
