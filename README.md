<p align="center">
  <img src="docs/logo.png" width="96" alt="RedBridge logo" />
</p>

<h1 align="center">RedBridge</h1>

<p align="center">
  <b>Ask RedNote (小红书 / Xiaohongshu) anything — in your own language.</b><br/>
  An open-source browser extension that helps non-Chinese speakers sign up for RedNote, search it with AI-generated Chinese keywords, and read translated, cited answers.
</p>

<p align="center">
  <a href="https://github.com/lubuding-glitch/redbridge/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/lubuding-glitch/redbridge/actions/workflows/ci.yml/badge.svg" /></a>
  <img alt="Manifest V3" src="https://img.shields.io/badge/Chrome-Manifest%20V3-ff2442" />
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue" />
  <img alt="No build step" src="https://img.shields.io/badge/build-none%20needed-success" />
</p>

<p align="center">
  <a href="README.zh-CN.md">简体中文</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="docs/ARCHITECTURE.md">Architecture</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

---

## Why

RedNote (小红书) is where hundreds of millions of people in China share first-hand reviews, travel guides, restaurant tips, product comparisons and everyday life. When the app went viral abroad in 2025, millions of foreigners joined — and ran straight into a wall: **the app is in Chinese, search only works well in Chinese, and the best information is buried in Chinese slang and comments.**

RedBridge closes that gap:

| Problem | RedBridge |
| --- | --- |
| "I don't know how to sign up — every button is in Chinese." | A step-by-step **sign-up guide** in 7 languages, plus a phrasebook of the buttons you'll see (同意, 手机号登录, 获取验证码…). |
| "I can't search because I don't know the Chinese words." | Ask in **any language** → AI writes the search terms a native user would type (e.g. *"best soup dumplings in Shanghai"* → `上海 小笼包 推荐`, `上海 小笼包 避雷`). |
| "I found a post but can't read it." | One-click **Translate** button on every note — title, body, top comments, plus a key-takeaways summary. Slang like 绝绝子 / 避雷 / yyds is explained. |
| "Machine translation of 20 posts is still too much to read." | **Cited answers**: RedBridge reads the top notes and writes a short answer in your language with `[1][2]` links back to the original posts, and flags posts that look like ads. |

## Features

- 💬 **Ask** — natural-language questions in any language; cited answers in 18 languages.
- ⚡ **OpenAI, Google Gemini & xAI Grok built in** — pick the concrete AI engine working behind the scenes (**OpenAI** `gpt-4.1-mini`, **Google Gemini** native `gemini-2.5-flash`, or **xAI Grok** `grok-3-mini`), with per-provider saved API keys and full compatibility with DeepSeek, OpenRouter, Ollama, LM Studio, vLLM…
- 📢 **Marketing & soft-ad detector ("营销号 / 软广 / 引流帖")** — flags sponsored posts, DM/WeChat lead-gen funnels (`私信我`, `扣1`, `加V`), and commercial agency/shop accounts directly on RedNote cards, in translated notes, and in answer sources (with a one-click *Hide promo* filter).
- 📱 **Mobile-ready** — works on mobile Chromium extension browsers (Kiwi, Lemur, Edge Mobile, Mises) with automatic full-tab fallback, `m.xiaohongshu.com` support, bottom-sheet translation drawer, 44px touch targets, and a paste box for copied RedNote app share snippets (`xiaohongshu.com` / `xhslink.com`).
- 🌐 **Translate & Ask about this page** — floating button on note pages + side-panel translation of notes, search-result titles, and follow-up page Q&A.
- 🧭 **Sign-up guide** — interactive checklist and phrasebook in 7 UI languages (English, 日本語, 한국어, Español, Français, Deutsch, 简体中文).
- 🔒 **Privacy first & respectful by design** — no server, no analytics; your API keys stay in `chrome.storage.local` ([PRIVACY.md](PRIVACY.md)). Uses only *your own* logged-in tab, one page at a time, with human-like pauses.

## Quick start

> Requires Chrome, Edge, Brave or another Chromium browser (v116+). No build step, no `npm install`.

1. **Download** this repository (`git clone` or *Code → Download ZIP* and unzip).
2. Open `chrome://extensions` (or `edge://extensions`), enable **Developer mode**.
3. Click **Load unpacked** and select the repository folder (the one containing `manifest.json`).
4. The **sign-up guide** opens automatically. Follow it to create a RedNote account with your phone number, then log in on [xiaohongshu.com](https://www.xiaohongshu.com) by scanning the QR code with the app.
5. Click the RedBridge toolbar icon to open the side panel → **Settings** → paste an API key (e.g. from [platform.openai.com](https://platform.openai.com/api-keys)) → **Test connection** → **Save**.
6. Go to **Ask** and try: *"What do locals say about the Great Wall at Mutianyu vs Badaling?"*

### Supported AI engines

| Provider | Protocol / Base URL | Default / Example model |
| --- | --- | --- |
| **OpenAI** (built-in) | `https://api.openai.com/v1` | `gpt-4.1-mini`, `gpt-4.1`, `gpt-4o-mini` |
| **Google Gemini** (built-in, native REST) | `https://generativelanguage.googleapis.com/v1beta` | `gemini-2.5-flash`, `gemini-2.5-pro` |
| **xAI Grok** (built-in) | `https://api.x.ai/v1` | `grok-3-mini`, `grok-3` |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` |
| OpenRouter | `https://openrouter.ai/api/v1` | `openai/gpt-4.1-mini`, `google/gemini-2.5-flash` |
| Ollama (local) | `http://localhost:11434/v1` | `qwen2.5:7b` |

For Ollama, allow the extension origin: `OLLAMA_ORIGINS="chrome-extension://*" ollama serve`. Qwen models are particularly good at Chinese.

## How it works

```mermaid
sequenceDiagram
    participant U as You (any language)
    participant P as Side panel
    participant L as LLM (OpenAI-compatible)
    participant T as Your RedNote tab
    U->>P: "Best hotpot in Chengdu for a first-timer?"
    P->>L: Generate native Chinese search terms
    L-->>P: 成都 火锅 推荐 / 成都 火锅 避雷 / 成都 老火锅
    loop each keyword (with pauses)
        P->>T: open search page
        T-->>P: visible result cards (title, author, likes, link)
    end
    loop top N notes by likes (default 3)
        P->>T: open note
        T-->>P: note text + top comments
    end
    P->>L: Question + numbered sources (as untrusted data)
    L-->>P: Answer in your language with [1][2] citations
    P-->>U: Answer, sources, Chinese keywords
```

Everything RedBridge reads is what *you* could see in your own browser tab. Details in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Project structure

```
manifest.json            Chrome MV3 manifest
src/
  background/            service worker (translate requests from the page button)
  content/               content script + selectors.js (all DOM selectors in one place)
  sidepanel/             side panel UI and the research orchestrator
  lib/                   pure, unit-tested modules: LLM client, prompts, URL & ranking helpers, safe Markdown
  i18n/                  UI strings (7 languages) and the sign-up phrasebook
_locales/                store name/description translations
tests/                   node:test unit tests (no dependencies)
scripts/                 static checks and icon generator
dev/                     preview the UI in a normal browser tab, no extension install needed
```

## Development

```bash
npm test          # unit tests (Node 20+, zero dependencies)
npm run check     # manifest / imports / i18n consistency checks
npm run package   # build dist/redbridge.zip for the Chrome Web Store
python3 -m http.server 8000   # then open http://localhost:8000/dev/preview.html
```

When RedNote changes its web markup, extraction may break. Almost always the fix is a one-line change in [`src/content/selectors.js`](src/content/selectors.js) — please [open an issue](../../issues/new/choose) or PR.

## Roadmap

- [x] v0.1 — Ask with citations, note & title translation, page Q&A, sign-up guide, 7 UI languages, BYO model
- [x] v0.2 — Native OpenAI / Google Gemini / xAI Grok engine switcher, marketing & soft-ad account flagging ("营销号识别"), mobile browser & share-snippet optimisation
- [x] v0.3 — Follow-up questions in the same conversation & Show-to-Locals pocket cards for Chinese places/dishes
- [ ] Image OCR + translation for text-in-image notes (vision models) — see [#3](https://github.com/lubuding-glitch/redbridge/issues/3)
- [ ] More UI languages (pt, it, ru, id, vi, th…) — see [#4](https://github.com/lubuding-glitch/redbridge/issues/4)
- [ ] Firefox (MV3) build
- [ ] Optional DOM fixture tests for selector regressions

## Responsible use

RedBridge is a reading aid for individuals. It does **not** create accounts, bypass verification, solve CAPTCHAs, call private APIs or collect data in bulk. Respect [RedNote's terms](https://www.xiaohongshu.com), the community guidelines, and the authors of the content you read. RedBridge is an independent project and is not affiliated with, endorsed by, or sponsored by Xiaohongshu / RedNote.

## License

[MIT](LICENSE)
