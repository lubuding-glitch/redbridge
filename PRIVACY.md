# Privacy Policy

_Last updated: 2026-12-26_

RedBridge is an open-source browser extension. It has **no backend server** and the maintainers receive **no data** from you.

## What is stored, and where

| Data | Where | Why |
| --- | --- | --- |
| Settings (API base URL, model, languages) | `chrome.storage.local` on your device | To remember your preferences |
| Your API key | `chrome.storage.local` on your device (never synced) | To call the model provider you chose |
| Recent questions and answers (last 20) | `chrome.storage.local` on your device | "Recent questions" list; clear it anytime |
| Sign-up guide progress | `chrome.storage.local` on your device | Checklist state |

Uninstalling the extension deletes all of it.

## What is sent, and to whom

When you ask a question or press *Translate*, RedBridge sends the following **only to the API base URL you configured** (OpenAI by default, or e.g. a local Ollama server):

- your question;
- text from RedNote pages that you have open or that RedBridge opened in your tab on your request (titles, note text, top comments, author nicknames, like counts).

That provider's own privacy policy applies. For maximum privacy, use a local model.

RedBridge does **not** send your RedNote cookies, account details or browsing history anywhere, and contains no analytics, ads or remote code.

## Permissions

- `https://www.xiaohongshu.com/*` and `https://m.xiaohongshu.com/*` — read the desktop or mobile pages you browse there and open search/note pages in your tab when you ask a question.
- `https://api.openai.com/*`, `https://generativelanguage.googleapis.com/*`, and `https://api.x.ai/*` — call your chosen AI engine (OpenAI, Google Gemini, or xAI Grok).
- Optional host permission for a custom API endpoint — requested only when you save another provider URL (e.g. DeepSeek, OpenRouter, or local Ollama).
- `storage`, `sidePanel`, `tabs`, `scripting` — save settings locally, show the side panel (or mobile tab), find/open your RedNote tab, and (re)inject the content script.

## Contact

Open an issue on the GitHub repository.
