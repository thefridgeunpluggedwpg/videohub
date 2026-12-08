# VideoHub 3

**Open it:** https://thefridgeunpluggedwpg.github.io/videohub/ — tap Share → Add to Home Screen (iPhone) or Install app (Android/Chrome).

A phone app for planning Grok Imagine videos the keyframe way, by Hammer and Pixel Studios.

1. **Storyboard** — one card per keyframe: scene, action (each one different; the app warns when two look alike), camera, setting continuity, extension length.
2. **Keyframe images** — a copy-ready image prompt per scene, locked to the same character.
3. **Silent base clip** — one 10-second prompt: N held keyframes, hard cuts, no music, no sound, no dialogue, no on-screen text.
4. **Extensions** — one prompt per anchor with its start time, the beat, and a handoff to the next scene. Choose *branch from anchors* or *sequential extends*.
5. **Post** — a timed sound cue sheet for the editor. It never goes into a video prompt.

Also: up to 7 reference images (@image1–@image7) with drag reorder, saved projects and cast presets, backup export/import as a JSON file, and "copy everything" as Markdown.

**Privacy:** everything stays on your device (IndexedDB). No accounts, no server, no tracking. See [PRIVACY.md](PRIVACY.md).

Version 3.0.0, live channel. Rebuilt from VideoHub v2.2.

## Run and test

```bash
python3 -m http.server 8000          # open http://localhost:8000
node test/prompts.test.js            # prompt engine checks
node test/e2e.cjs http://localhost:8000/   # phone-size end-to-end (needs puppeteer-core + Chrome)
```

Publishing a change: bump `VERSION` in `app.js`, `CACHE` in `sw.js`, and the version text in `index.html` together.

Credits and licences: [NOTICE.md](NOTICE.md).
