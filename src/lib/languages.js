// Languages the AI can answer in. UI translations exist for a subset
// (see src/i18n/strings.js); answers can be produced in any of these.

export const ANSWER_LANGUAGES = [
  { code: 'en', english: 'English', native: 'English' },
  { code: 'ja', english: 'Japanese', native: '日本語' },
  { code: 'ko', english: 'Korean', native: '한국어' },
  { code: 'es', english: 'Spanish', native: 'Español' },
  { code: 'fr', english: 'French', native: 'Français' },
  { code: 'de', english: 'German', native: 'Deutsch' },
  { code: 'pt', english: 'Portuguese', native: 'Português' },
  { code: 'it', english: 'Italian', native: 'Italiano' },
  { code: 'ru', english: 'Russian', native: 'Русский' },
  { code: 'ar', english: 'Arabic', native: 'العربية' },
  { code: 'hi', english: 'Hindi', native: 'हिन्दी' },
  { code: 'id', english: 'Indonesian', native: 'Bahasa Indonesia' },
  { code: 'vi', english: 'Vietnamese', native: 'Tiếng Việt' },
  { code: 'th', english: 'Thai', native: 'ไทย' },
  { code: 'tr', english: 'Turkish', native: 'Türkçe' },
  { code: 'nl', english: 'Dutch', native: 'Nederlands' },
  { code: 'pl', english: 'Polish', native: 'Polski' },
  { code: 'zh-Hant', english: 'Traditional Chinese', native: '繁體中文' },
];

export function languageName(code) {
  const l = ANSWER_LANGUAGES.find((x) => x.code === code);
  return l ? l.english : 'English';
}
