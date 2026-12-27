// High-level AI operations shared by the side panel and the service worker.
import { chat } from './llm.js';
import { analyzeMarketing, mergeMarketing } from './marketing.js';
import {
  buildKeywordMessages,
  parseKeywordResponse,
  buildAnswerMessages,
  buildFollowUpMessages,
  buildTranslateMessages,
  parseTranslateResponse,
  buildTitlesMessages,
  parseTitlesResponse,
} from './prompts.js';

function conn(settings) {
  return {
    provider: settings.provider,
    baseUrl: settings.apiBaseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
  };
}

export async function generateKeywords(settings, question, answerLang) {
  const text = await chat({ ...conn(settings), messages: buildKeywordMessages(question, answerLang), json: true, temperature: 0.2 });
  return parseKeywordResponse(text);
}

export async function answerFromSources(settings, question, answerLang, sources) {
  return chat({ ...conn(settings), messages: buildAnswerMessages(question, answerLang, sources), temperature: 0.3 });
}

export async function askFollowUp(settings, params) {
  return chat({ ...conn(settings), messages: buildFollowUpMessages(params), temperature: 0.3 });
}

export async function translateNote(settings, note, targetLang) {
  const text = await chat({ ...conn(settings), messages: buildTranslateMessages(note, targetLang), json: true, temperature: 0.2 });
  const parsed = parseTranslateResponse(text, Math.min((note.comments || []).length, 10));
  const heuristic = analyzeMarketing(note);
  return {
    ...parsed,
    marketing: mergeMarketing(heuristic, parsed.marketing),
  };
}

export async function translateTitles(settings, titles, targetLang) {
  if (!titles.length) return [];
  const text = await chat({ ...conn(settings), messages: buildTitlesMessages(titles, targetLang), json: true, temperature: 0.2 });
  return parseTitlesResponse(text, titles.length);
}

export async function testConnection(settings) {
  const text = await chat(
    { ...conn(settings), messages: [{ role: 'user', content: 'Reply with the single word: OK' }], temperature: 0 },
    { timeoutMs: 30_000 },
  );
  return text.trim();
}
