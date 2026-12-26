# Changelog

All notable changes to RedBridge are documented in this file.

## [0.1.0] - 2026-12-26

### Added
- **Ask RedNote**: Ask questions in any language; RedBridge generates Simplified Chinese search terms, searches in the user's own logged-in browser tab with human-like pacing, reads the top liked notes, and returns a cited answer in 18 languages.
- **One-click Note Translation**: Floating Shadow DOM translate button on xiaohongshu.com note pages, plus side-panel tools to translate notes, batch-translate search titles, and ask questions about the current page.
- **Interactive Sign-up Guide**: 7-step checklist with saved progress and a Chinese-to-native button phrasebook in 7 UI languages (`en`, `ja`, `ko`, `es`, `fr`, `de`, `zh-CN`).
- **Bring Your Own Model**: Defaults to OpenAI (`gpt-4.1-mini`) with presets for DeepSeek, OpenRouter, local Ollama, and any custom OpenAI-compatible endpoint.
- **Zero-dependency test suite & CI**: 41 unit tests (`node --test`), static manifest/import/i18n checks, and GitHub Actions workflow.
