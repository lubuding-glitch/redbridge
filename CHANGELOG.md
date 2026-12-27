# Changelog

All notable changes to RedBridge are documented in this file.

## [0.3.0] - 2026-12-27

### Added
- **Instant Follow-up Q&A (`#1`, `#5`)**: Ask multi-turn follow-up questions directly under any answer in the **Ask** tab using the already-collected RedNote sources without re-scraping pages; full threads persist in local history.
- **Show-to-Locals Pocket Cards (`#2`, `#6`)**: Automatically extracts bilingual Chinese place/dish names (`Jia Jia Tang Bao (佳家汤包)`) from answers into one-tap save chips, with a personal saved-card list and a full-screen large-character **Show to Locals** taxi/restaurant card view optimised for mobile phones.

## [0.2.0] - 2026-12-27

### Added
- **First-class OpenAI, Google Gemini & xAI Grok engines**:
  - Native Google Gemini `generateContent` REST client (`x-goog-api-key`, `systemInstruction`, `responseMimeType: 'application/json'`, Gemini 2.5 thinking-token filtering) alongside OpenAI and xAI Grok (`api.x.ai`).
  - Quick 3-engine switcher cards in Settings with per-provider saved API keys and a live active-engine pill in the header.
- **Marketing & Soft-Ad Account Flagging ("营销号 / 软广 / 引流帖" detection)**:
  - Hybrid heuristic (`src/lib/marketing.js`) + AI semantic detector catching sponsored/PR disclosures, DM/WeChat lead-gen funnels (`私信我`, `扣1`, `加V`), commercial agency/shop accounts, and promo pitches.
  - Real-time pill badges directly on RedNote feed/search cards, warning banners in translated notes, organic-first deep-read ranking, and a one-click "Hide promo" filter on answer sources.
- **Mobile & Touch Optimisation**:
  - Full-tab fallback on mobile Chromium browsers (Kiwi, Lemur, Edge Mobile, Mises) where `chrome.sidePanel` is unavailable, with smart background lookup of open `xiaohongshu.com` / `m.xiaohongshu.com` tabs.
  - Mobile bottom-sheet translation drawer, safe-area insets, 44px touch targets, 16px inputs (no focus auto-zoom), and a paste box that extracts RedNote URLs directly from copied mobile app share snippets (`xiaohongshu.com` and `xhslink.com`).

## [0.1.0] - 2026-12-26

### Added
- **Ask RedNote**: Ask questions in any language; RedBridge generates Simplified Chinese search terms, searches in the user's own logged-in browser tab with human-like pacing, reads the top liked notes, and returns a cited answer in 18 languages.
- **One-click Note Translation**: Floating Shadow DOM translate button on xiaohongshu.com note pages, plus side-panel tools to translate notes, batch-translate search titles, and ask questions about the current page.
- **Interactive Sign-up Guide**: 7-step checklist with saved progress and a Chinese-to-native button phrasebook in 7 UI languages (`en`, `ja`, `ko`, `es`, `fr`, `de`, `zh-CN`).
- **Bring Your Own Model**: Defaults to OpenAI (`gpt-4.1-mini`) with presets for DeepSeek, OpenRouter, local Ollama, and any custom OpenAI-compatible endpoint.
- **Zero-dependency test suite & CI**: Unit tests (`node --test`), static manifest/import/i18n checks, and GitHub Actions workflow.
