// RedBridge side panel UI (also used as the options page / first-run page).
import { t, UI_LANGUAGES, PHRASES, resolveUiLang, phraseMeaning } from '../i18n/strings.js';
import { loadSettings, saveSettings, answerLanguage, sanitizeSettings, DEEP_READ_MAX } from '../lib/settings.js';
import { ANSWER_LANGUAGES } from '../lib/languages.js';
import { renderMarkdown } from '../lib/markdown.js';
import { buildSearchUrl, classifyXhsUrl } from '../lib/url.js';
import { isLocalEndpoint, LlmError } from '../lib/llm.js';
import { translateNote, translateTitles, answerFromSources, testConnection } from '../lib/ai.js';
import { research, ResearchError, extractFromTab, getWorkTabId } from './research.js';

const REPO_URL = 'https://github.com/lubuding-glitch/redbridge';
const HISTORY_MAX = 20;

const PRESETS = [
  { id: 'openai', name: 'OpenAI', base: 'https://api.openai.com/v1', models: ['gpt-4.1-mini', 'gpt-4.1', 'gpt-4o-mini', 'gpt-4o'] },
  { id: 'deepseek', name: 'DeepSeek', base: 'https://api.deepseek.com/v1', models: ['deepseek-chat'] },
  { id: 'openrouter', name: 'OpenRouter', base: 'https://openrouter.ai/api/v1', models: ['openai/gpt-4.1-mini', 'qwen/qwen-2.5-72b-instruct'] },
  { id: 'ollama', name: 'Ollama (local)', base: 'http://localhost:11434/v1', models: ['qwen2.5:7b', 'llama3.1:8b'] },
];

const $ = (id) => document.getElementById(id);
let settings;
let lang = 'en';
let abortCtrl = null;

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
  $('notice').hidden = true;
  if (!settings.apiKey && !isLocalEndpoint(settings.apiBaseUrl)) {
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
    renderResult(res);
    await pushHistory({ q, ...res, at: Date.now() });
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
  const meta = [s.author, s.likes ? `♥ ${s.likes}` : '', s.keyword ? `#${s.keyword}` : ''].filter(Boolean).join(' · ');
  return h('li', {}, [
    h('a', { href: s.url, target: '_blank', rel: 'noopener', textContent: s.title || '(untitled)' }),
    translated ? h('span', { class: 'tr', textContent: translated }) : null,
    meta ? h('div', { class: 'meta', textContent: meta }) : null,
  ]);
}

function renderResult({ q, understood, keywords = [], sources = [], answer }) {
  if (q) $('q').value = q;
  $('understood').textContent = understood ? `${t(lang, 'result.understood')}: ${understood}` : '';
  $('keywords').replaceChildren(
    ...keywords.map((kw) => h('a', { href: buildSearchUrl(kw), target: '_blank', rel: 'noopener', textContent: kw })),
  );
  if (answer) $('answer').innerHTML = renderMarkdown(answer, sources.map((s) => s.url));
  else $('answer').replaceChildren(h('p', { textContent: t(lang, 'result.noResults') }));
  $('sources').replaceChildren(...sources.map((s) => sourceItem(s)));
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
    sources: (entry.sources || []).map(({ title, author, likes, url, keyword }) => ({ title, author, likes, url, keyword })),
  };
  const list = [slim, ...(await getHistory()).filter((x) => x.q !== entry.q)].slice(0, HISTORY_MAX);
  await chrome.storage.local.set({ history: list });
  renderHistory(list);
}

function renderHistory(list) {
  $('history-wrap').hidden = !list.length;
  $('history').replaceChildren(...list.map((e) => h('li', { textContent: e.q, title: new Date(e.at).toLocaleString(), onclick: () => renderResult(e) })));
}

// --------------------------------------------------------------- this page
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
      const sources = getSources();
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
      meta ? h('div', { class: 'orig', textContent: meta }) : null,
      h('p', { class: 'orig', textContent: (note.desc || '').slice(0, 500) + ((note.desc || '').length > 500 ? '…' : '') }),
    ]),
    btn,
    result,
    askBox(() => [note]),
  );
}

function renderSearchTools(info) {
  $('page-title').textContent = t(lang, 'page.search', { kw: info.keyword || '' });
  const cards = info.cards.slice(0, 20);
  const list = h('ol', { class: 'sources' }, cards.map((c) => sourceItem(c)));
  const btn = h('button', { class: 'primary', textContent: `🌐 ${t(lang, 'page.translateTitles')}` });
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    try {
      settings = await loadSettings();
      const titles = await translateTitles(settings, cards.map((c) => c.title || ''), answerLang());
      list.replaceChildren(...cards.map((c, i) => sourceItem(c, titles[i])));
    } catch (e) {
      list.before(h('p', { class: 'err', textContent: errorMessage(e) }));
    } finally {
      btn.disabled = false;
    }
  });
  $('page-body').replaceChildren(btn, list, askBox(() => cards));
}

let refreshTimer;
async function refreshPage() {
  clearTimeout(refreshTimer);
  const body = $('page-body');
  $('page-title').textContent = '';
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const notXhs = () =>
    body.replaceChildren(
      h('p', { class: 'hint', textContent: t(lang, 'page.notXhs') }),
      h('button', { class: 'ghost', textContent: t(lang, 'page.openXhs'), onclick: () => chrome.tabs.create({ url: 'https://www.xiaohongshu.com/explore' }) }),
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
function presetFor(base) {
  return PRESETS.find((p) => p.base === base.replace(/\/+$/, ''))?.id || 'custom';
}

function fillModelList(presetId) {
  const p = PRESETS.find((x) => x.id === presetId);
  $('model-list').replaceChildren(...(p?.models || []).map((m) => h('option', { value: m })));
}

function renderSettings() {
  $('s-preset').replaceChildren(
    ...PRESETS.map((p) => h('option', { value: p.id, textContent: p.name })),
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
  $('s-base').value = settings.apiBaseUrl;
  $('s-key').value = settings.apiKey;
  $('s-model').value = settings.model;
  $('s-ui').value = settings.uiLang;
  $('s-answer').value = settings.answerLang;
  $('s-deep').value = settings.deepReadCount;
  $('s-deep').max = DEEP_READ_MAX;
  $('s-preset').value = presetFor(settings.apiBaseUrl);
  fillModelList($('s-preset').value);
}

function formSettings() {
  return sanitizeSettings({
    ...settings,
    apiBaseUrl: $('s-base').value,
    apiKey: $('s-key').value,
    model: $('s-model').value,
    uiLang: $('s-ui').value,
    answerLang: $('s-answer').value,
    deepReadCount: $('s-deep').value,
  });
}

/** Request host permission for a custom API endpoint. Must run inside a user gesture. */
async function ensureOriginPermission(baseUrl) {
  const u = new URL(baseUrl);
  if (u.hostname === 'api.openai.com') return true;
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
  if (lang !== prevLang) rerenderAll();
  setStatus(t(lang, 'settings.saved'), 'ok');
}

async function onTestSettings() {
  const s = formSettings();
  setStatus('…');
  try {
    if (!(await ensureOriginPermission(s.apiBaseUrl))) return setStatus(t(lang, 'settings.permissionDenied'), 'err');
    await testConnection(s);
    setStatus(t(lang, 'settings.testOk'), 'ok');
  } catch (e) {
    setStatus(errorMessage(e), 'err');
  }
}

// -------------------------------------------------------------------- init
function rerenderAll() {
  applyI18n();
  renderGuide();
  renderSettings();
  if (!$('tab-page').hidden) refreshPage();
}

async function init() {
  settings = await loadSettings();
  lang = resolveUiLang(settings.uiLang, navigator.language);
  $('repo-link').href = REPO_URL;

  for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => showTab(b.dataset.tab));
  $('ask').addEventListener('click', onAsk);
  $('q').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) onAsk();
  });
  $('stop').addEventListener('click', () => abortCtrl?.abort());
  $('history-clear').addEventListener('click', async () => {
    await chrome.storage.local.set({ history: [] });
    renderHistory([]);
  });
  $('page-refresh').addEventListener('click', refreshPage);
  $('guide-reset').addEventListener('click', async () => {
    await chrome.storage.local.set({ guideDone: [] });
    renderGuide();
  });
  $('settings-form').addEventListener('submit', onSaveSettings);
  $('s-test').addEventListener('click', onTestSettings);
  $('s-preset').addEventListener('change', () => {
    const p = PRESETS.find((x) => x.id === $('s-preset').value);
    fillModelList($('s-preset').value);
    if (p) {
      $('s-base').value = p.base;
      $('s-model').value = p.models[0];
    }
  });
  $('s-base').addEventListener('input', () => {
    $('s-preset').value = presetFor($('s-base').value.trim());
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
