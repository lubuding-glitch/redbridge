# Security Policy

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Use GitHub's private
[security advisory](../../security/advisories/new) form instead. We aim to respond within 7 days.

Examples of what we care about:

- Content from a RedNote page (or a model response) being able to execute script in the side panel or the page (XSS / prompt-injection leading to actions).
- The API key being exposed to pages, other extensions or any host other than the configured endpoint.
- Permissions broader than documented in [PRIVACY.md](PRIVACY.md).

## Design notes

- All model output is HTML-escaped before rendering (`src/lib/markdown.js`); links are restricted to http(s).
- Scraped page text is passed to the model inside `<source>` tags with an explicit "untrusted data" instruction.
- The floating translate UI lives in a closed Shadow DOM and only uses `textContent`.
- The API key is stored in `chrome.storage.local` and only read by extension pages / the service worker.

## Supported versions

Only the latest release receives fixes.
