# Architecture

RedBridge is a zero-dependency, no-build Chrome Manifest V3 extension written in plain ES modules. Pure logic is separated from Chrome extension APIs so that the core can be unit-tested directly with `node --test`.

## High-level layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ Side Panel (src/sidepanel/)                                          │
│  sidepanel.html / sidepanel.css / sidepanel.js                       │
│  research.js  ──► orchestrates keyword gen → tab nav → LLM answer    │
└───────────────┬──────────────────────────────────┬───────────────────┘
                │ chrome.tabs.sendMessage          │ fetch (OpenAI API)
                ▼                                  ▼
┌────────────────────────────────────┐   ┌─────────────────────────────┐
│ Content Script (src/content/)      │   │ User-configured LLM API     │
│  selectors.js (DOM selectors only) │   │ (OpenAI / DeepSeek /        │
│  content.js   (DOM read + floating │   │  OpenRouter / local Ollama) │
│                Translate button)   │   └──────────────▲──────────────┘
└───────────────┬────────────────────┘                  │
                │ chrome.runtime.sendMessage            │
                ▼                                       │
┌───────────────────────────────────────────────────────┴──────────────┐
│ Background Service Worker (src/background/service_worker.js)         │
│  • Opens the side panel on action click                              │
│  • Opens the sign-up guide on first install                          │
│  • Handles RB_TRANSLATE_NOTE from the floating content button        │
└──────────────────────────────────────────────────────────────────────┘
```

## Module boundaries

### `src/lib/` — Pure, testable core
No `chrome.*` calls except `loadSettings` / `saveSettings` in `settings.js`.
- `providers.js` — Built-in AI engine definitions (**OpenAI**, **Google Gemini**, **xAI Grok**, plus DeepSeek, OpenRouter, local Ollama), wire-protocol resolution (`openai` vs native `gemini`), and pre-granted host checks.
- `llm.js` — Multi-protocol LLM client supporting both OpenAI-compatible Chat Completions (`/chat/completions` for OpenAI, Grok, DeepSeek, Ollama…) and Google Gemini native REST (`/models/{model}:generateContent` with `x-goog-api-key`, `systemInstruction`, `responseMimeType: 'application/json'`, and Gemini 2.5 `thought` part filtering).
- `marketing.js` — Hybrid heuristic + AI-merged marketing & soft-ad detector (`analyzeMarketing`, `mergeMarketing`, `annotateSources`) catching sponsored tags, DM/WeChat lead-gen funnels ("引流帖"), commercial agency/shop accounts, and promo pitches.
- `url.js` — Desktop & mobile (`m.xiaohongshu.com`) URL classification, note ID parsing, `xsec_token`-preserving `/explore/<id>` conversion, search URL construction, and `extractXhsUrlFromText()` for copied mobile app share snippets (`xiaohongshu.com` & `xhslink.com`).
- `json.js` — `parseJsonLoose()` extracts valid JSON from raw strings, fenced ` ```json ` blocks, or prose-wrapped responses.
- `prompts.js` — Prompt builders and response parsers for:
  1. Question → Simplified Chinese Xiaohongshu search queries
  2. Numbered `<source>` blocks (with `marketing_signals` annotations) → cited Markdown answer
  3. Single note + top comments → translated note + summary + slang explanations + semantic `marketing` verdict
  4. Batch search-card titles → translated titles
- `sources.js` — Like-count parsing (`1.2万`, `10w+`, `2k`), round-robin deduplicated merging across keywords, and organic-first top-N selection for deep reading.
- `markdown.js` — Small allowlist Markdown renderer that escapes all HTML first, allows only `http(s)` links, and turns `[1]` into clickable source citations.
- `languages.js` — Supported answer languages (18).
- `settings.js` — Schema defaults, sanitisation, and `chrome.storage.local` persistence.
- `ai.js` — High-level wrappers wiring `llm.js` and `prompts.js`.

### `src/i18n/strings.js`
Single source of truth for UI copy across 7 languages (`en`, `ja`, `ko`, `es`, `fr`, `de`, `zh-CN`) and the sign-up phrasebook. `tests/i18n.test.js` enforces key parity and `{placeholder}` parity across every language.

### `src/content/`
- `selectors.js` — Isolated list of CSS selector candidates for search cards, note details, comments, and login modals. Keeping selectors in one file makes maintenance trivial when the site updates its markup.
- `content.js` — Responds to `RB_EXTRACT` messages by reading only the visible DOM of the user's current tab, and renders a closed Shadow DOM floating "Translate" button on note pages.

### `src/sidepanel/`
- `research.js` — Runs the multi-step "Ask RedNote" flow using a single background tab owned by the user's browser session. Loads pages sequentially with jittered pauses (`1.5–3s` between searches, `2–4s` between notes), supports aborting via `AbortSignal`, and stops cleanly if a login wall is detected.
- `sidepanel.js` — Four-tab UI (*Ask*, *This page*, *Sign-up guide*, *Settings*), local question history (capped at 20), and optional host-permission requests when saving a custom non-OpenAI endpoint.

## Security & privacy model

1. **Prompt-injection defence**: Untrusted page text is wrapped in `<source id="N">…</source>` tags with an explicit system instruction to treat it strictly as data. Model output is never evaluated or trusted as HTML.
2. **XSS defence**: `renderMarkdown()` escapes HTML before applying a narrow set of formatting rules; all other UI elements use `textContent`. The floating content-script widget lives inside a closed Shadow DOM.
3. **Least-privilege permissions**: Only `xiaohongshu.com` and `api.openai.com` are declared in `host_permissions`. Custom model providers (DeepSeek, OpenRouter, Ollama, etc.) are requested on demand via `chrome.permissions.request()` inside a user gesture.
4. **No backend**: API keys stay in `chrome.storage.local` (never `sync`) and are sent solely to the configured base URL.
