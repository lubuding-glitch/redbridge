// Orchestrates "Ask RedNote": question -> Chinese keywords -> search in the
// user's own logged-in tab -> read a few notes -> answer in the user's language.
//
// Deliberately human-paced: one tab, sequential page loads, random pauses.
import { buildSearchUrl, toExploreUrl } from '../lib/url.js';
import { mergeCards, pickForDeepRead } from '../lib/sources.js';
import { analyzeMarketing } from '../lib/marketing.js';
import { generateKeywords, answerFromSources } from '../lib/ai.js';

export class ResearchError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'ResearchError';
    this.code = code;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const jitter = (min, max) => Math.round(min + Math.random() * (max - min));

function checkAbort(signal) {
  if (signal?.aborted) throw new ResearchError('Stopped', 'aborted');
}

async function pause(ms, signal) {
  const step = 200;
  for (let t = 0; t < ms; t += step) {
    checkAbort(signal);
    await sleep(Math.min(step, ms - t));
  }
}

let workTabId = null;

export function getWorkTabId() {
  return workTabId;
}

async function getWorkTab() {
  if (workTabId != null) {
    try {
      return await chrome.tabs.get(workTabId);
    } catch {
      workTabId = null;
    }
  }
  const tab = await chrome.tabs.create({ url: 'https://www.xiaohongshu.com/explore', active: false });
  workTabId = tab.id;
  return tab;
}

function waitForComplete(tabId, timeoutMs = 25_000) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    const listener = (id, info) => {
      if (id === tabId && info.status === 'complete') done();
    };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function navigate(tabId, url, signal) {
  const loaded = waitForComplete(tabId);
  await chrome.tabs.update(tabId, { url });
  await loaded;
  checkAbort(signal);
}

/** Ask the content script in `tabId` to extract data, injecting it if needed. */
export async function extractFromTab(tabId, kind = 'auto', waitMs = 0) {
  let injected = false;
  for (let attempt = 0; attempt < 12; attempt++) {
    try {
      const res = await chrome.tabs.sendMessage(tabId, { type: 'RB_EXTRACT', kind, waitMs });
      if (res?.ok) return res.data;
      throw new Error(res?.error || 'extract failed');
    } catch (e) {
      const noReceiver = /Receiving end does not exist|Could not establish connection/i.test(String(e?.message));
      if (!noReceiver) throw e;
      if (attempt >= 3 && !injected) {
        injected = true;
        try {
          await chrome.scripting.executeScript({
            target: { tabId },
            files: ['src/content/selectors.js', 'src/content/content.js'],
          });
        } catch {
          /* not a xiaohongshu page */
        }
      }
      await sleep(500);
    }
  }
  throw new ResearchError('Could not read the RedNote page', 'no_content_script');
}

/**
 * @param {string} question
 * @param {object} settings  sanitized settings
 * @param {string} lang      answer language code
 * @param {(e: object) => void} onProgress
 * @param {AbortSignal} [signal]
 */
export async function research(question, settings, lang, onProgress = () => {}, signal) {
  onProgress({ stage: 'keywords' });
  const { understood, keywords } = await generateKeywords(settings, question, lang);
  checkAbort(signal);
  onProgress({ stage: 'keywords-done', understood, keywords });

  const tab = await getWorkTab();
  const groups = [];
  let loginWall = false;

  for (let i = 0; i < keywords.length; i++) {
    onProgress({ stage: 'search', kw: keywords[i], i: i + 1, n: keywords.length });
    if (i > 0) await pause(jitter(1500, 3000), signal);
    await navigate(tab.id, buildSearchUrl(keywords[i]), signal);
    const info = await extractFromTab(tab.id, 'search', 10_000);
    checkAbort(signal);
    if (!info.cards?.length && info.loginRequired) {
      loginWall = true;
      break;
    }
    groups.push({ keyword: keywords[i], cards: info.cards || [] });
  }

  if (loginWall && !groups.some((g) => g.cards.length)) {
    throw new ResearchError('Login required', 'login');
  }

  const sources = mergeCards(groups, settings.maxSources).map((c) => {
    const item = { ...c, url: toExploreUrl(c.url) || c.url };
    item.marketing = analyzeMarketing(item);
    return item;
  });
  if (!sources.length) return { understood, keywords, sources: [], answer: null };

  const toRead = pickForDeepRead(sources, settings.deepReadCount);
  for (let j = 0; j < toRead.length; j++) {
    const card = toRead[j];
    onProgress({ stage: 'read', i: j + 1, n: toRead.length, title: card.title });
    await pause(jitter(2000, 4000), signal);
    await navigate(tab.id, card.url, signal);
    let info;
    try {
      info = await extractFromTab(tab.id, 'note', 10_000);
    } catch {
      continue; // skip unreadable notes
    }
    checkAbort(signal);
    const n = info.note;
    if (n && (n.desc || n.title)) {
      card.title = card.title || n.title;
      card.desc = n.desc;
      card.comments = n.comments;
      card.tags = n.tags;
      card.date = n.date;
      card.author = card.author || n.author;
      card.likes = card.likes || n.likes;
      card.sponsored = Boolean(card.sponsored || n.sponsored);
      // Re-score marketing signals now that we have full body, tags & comments
      card.marketing = analyzeMarketing(card);
    }
  }

  onProgress({ stage: 'answer' });
  const answer = await answerFromSources(settings, question, lang, sources);
  return { understood, keywords, sources, answer };
}
