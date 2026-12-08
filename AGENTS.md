# VideoHub 3 — agent notes

Static PWA, no build step, no dependencies at runtime. Plain JS (ES5-style IIFEs), one CSS file on Hallmark Midnight tokens.

- `prompts.js` — pure prompt engine (browser + Node). All prompt wording lives here.
- `app.js` — UI, IndexedDB storage, swipe, library, export, SW registration. `VERSION`/`CHANNEL` at top.
- `sw.js` — cache `videohub-<version>`; bump on every publish. Network-first for the page, cache-first for assets.
- `sample.js` — Carpenter Johnny Wild West fence sample. Never add "Deadly Decks" to Johnny content.

Rules: dead simple on a phone; no text selection outside fields; swipe left reveals Delete, tap to confirm; vertical drags scroll; data stays on device; no CDNs, no paid APIs; every video prompt says no music, no sound, no dialogue, no on-screen text; SFX cues never enter video prompts.

Checks before publishing: `node test/prompts.test.js`, `node test/e2e.cjs <url>`, Hallmark `sloplint.mjs` on index.html + app.css (0 FAIL).
