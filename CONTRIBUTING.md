# Contributing to RedBridge

Thanks for helping people around the world read RedNote! All kinds of contributions are welcome: bug reports, selector fixes, new UI languages, prompt improvements, docs and features.

## Getting started

```bash
git clone https://github.com/lubuding-glitch/redbridge.git
cd redbridge
npm test          # Node 20+, no dependencies to install
npm run check
```

Load the folder as an unpacked extension (`chrome://extensions` → Developer mode → Load unpacked). After editing, click the reload icon on the extension card and refresh any open xiaohongshu.com tabs.

To iterate on the side-panel UI without installing the extension:

```bash
python3 -m http.server 8000
# open http://localhost:8000/dev/preview.html
```

## Where things live

| You want to… | Edit |
| --- | --- |
| Fix extraction after RedNote changed its HTML | `src/content/selectors.js` |
| Improve keyword generation, answers or translation | `src/lib/prompts.js` (+ `tests/prompts.test.js`) |
| Add or fix a UI language | `src/i18n/strings.js` (+ `_locales/<lang>/messages.json`) |
| Change the research flow (pacing, ranking) | `src/sidepanel/research.js`, `src/lib/sources.js` |
| Support a new LLM provider quirk | `src/lib/llm.js` |

## Adding a UI language

1. Add `{ code, native }` to `UI_LANGUAGES` in `src/i18n/strings.js`.
2. Copy the whole `en` block into a new block keyed by that code and translate every value. Keep `{placeholders}` and the Chinese button names (同意, 手机号登录 …) intact.
3. Add the language to each entry of `PHRASES`.
4. Add the same language to the `LABELS` map in `src/content/content.js` (floating button).
5. Optionally add `_locales/<code>/messages.json` (store name ≤ 75 chars, description ≤ 132 chars).
6. `npm test` will tell you about any missing key.

## Principles

RedBridge must stay a respectful, personal reading aid. PRs will not be accepted if they:

- automate account creation, or solve / bypass CAPTCHAs, slider puzzles or other verification;
- call RedNote's private APIs, forge request signatures, or reuse cookies outside the user's own browser tab;
- read content the user could not see in their own logged-in session, or collect data in bulk;
- add telemetry, remote code, or send data anywhere other than the user-configured model endpoint.

Keep the code dependency-free and build-free unless there is a strong reason.

## Style

- Modern JavaScript (ES2022 modules), 2-space indent, single quotes.
- Pure logic goes in `src/lib/` with unit tests; browser glue stays thin.
- Never insert untrusted text with `innerHTML` — use `textContent`, or `renderMarkdown()` which escapes first.

## Commit & PR

Small, focused PRs with a clear description are easiest to review. Make sure `npm test` and `npm run check` pass — CI runs both.
