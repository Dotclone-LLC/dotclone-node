# Changelog

## 0.1.1 (2026-12-14)

- README: install with `npm install @dotclone/node`.
- First release published automatically from GitHub, with npm provenance.

## 0.1.0 (2026-12-14)

First beta.

- `Dotclone` client with every public endpoint: agents, calls, call campaigns, chats,
  phone numbers, phone providers, text to speech and voices (50 methods).
- TypeScript types for every parameter; works with `import` and `require`.
- No dependencies: uses the `fetch` built into Node.js 18+.
- `listAll()` walks every page with `for await`.
- One error class per status (`AuthenticationError`, `InsufficientCreditsError`,
  `RateLimitError`, ...).
- Automatic retries with backoff; requests that create something are never sent twice.
- `tts.download()` saves generated audio; `voices.clone()` uploads paths, blobs or bytes.
- Refuses to run in a browser, where the secret key would be exposed.
