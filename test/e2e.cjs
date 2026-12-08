// Phone-size end-to-end check. node test/e2e.cjs <url> [shotDir]
const puppeteer = require('/workspace/tools/jarvis-hallmark/node_modules/puppeteer-core');
const fs = require('fs'), path = require('path'), os = require('os');
const URL_ = process.argv[2] || 'http://127.0.0.1:18790/';
const SHOTS = process.argv[3] || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0, fails = 0;
function ok(cond, name, extra) { n++; if (cond) console.log('ok', n, name); else { fails++; console.log('NOT OK', n, name, extra !== undefined ? JSON.stringify(extra).slice(0, 300) : ''); } }

(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] });
  const origin = new URL(URL_).origin;
  await b.defaultBrowserContext().overridePermissions(origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
  const pg = await b.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'vhdl-'));
  const cdp = await pg.target().createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dl }).catch(() => {});
  await pg.goto(URL_, { waitUntil: 'networkidle0' });
  const clip = () => pg.evaluate(() => navigator.clipboard.readText());
  const val = (sel) => pg.$eval(sel, (e) => e.value);
  const tab = async (t) => { await pg.click(`[data-tab="${t}"]`); await sleep(250); };
  const shot = async (name) => { if (SHOTS) { await pg.evaluate(() => { document.querySelector('#toastSlot').innerHTML = ''; }); fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, name) }); } };

  ok((await pg.$eval('#ver', (e) => e.textContent)) === '3.0.0 · live', 'version and channel shown in the header');

  // Board
  await tab('board');
  ok((await pg.$$('[data-scene-well]')).length === 5, 'sample opens with 5 keyframe cards');
  ok((await pg.$$eval('.anchor', (a) => a.map((x) => x.textContent))).join(',') === '0s,2s,4s,6s,8s', 'ruler anchors at 0/2/4/6/8 s');
  await pg.$eval('#kf', (e) => { e.value = 6; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(150);
  ok((await pg.$$('[data-scene-well]')).length === 6, 'slider to 6 adds a card');
  await pg.$eval('#kf', (e) => { e.value = 5; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(150);
  ok((await val('#f-scene-title-0')) === 'The walk-in', 'slider back to 5 keeps the storyboard');
  ok(await pg.$$eval('[data-warn]', (w) => w.every((x) => x.hidden)), 'no look-alike warning on the sample');
  const a3 = await val('#f-scene-action-3');
  await pg.$eval('#f-scene-action-3', (e) => { e.value = 'Johnny walks into the yard and squints at the fence'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(100);
  const warn = await pg.$eval('[data-warn="3"]', (e) => (e.hidden ? '' : e.textContent));
  ok(/keyframe 1/.test(warn), 'look-alike action warning fires', warn);
  await pg.evaluate(() => { const w = document.querySelector('[data-scene-well="3"]'); window.scrollTo(0, w.getBoundingClientRect().top + scrollY - 220); });
  await sleep(150);
  await shot('01-storyboard-warning.png');
  await pg.$eval('#f-scene-action-3', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, a3);

  // Swipe: vertical drag must not open; horizontal left reveals Delete; nothing deleted until tapped
  const headBox = async (i) => (await pg.$(`[data-scene-well="${i}"] .well__head`)).boundingBox();
  await pg.evaluate(() => window.scrollTo(0, 0)); await sleep(100);
  await pg.evaluate(() => { const w = document.querySelector('[data-scene-well="1"]'); window.scrollTo(0, w.getBoundingClientRect().top + scrollY - 300); }); await sleep(150);
  let hb = await headBox(1);
  await pg.touchscreen.touchStart(hb.x + 200, hb.y + hb.height / 2);
  await pg.touchscreen.touchMove(hb.x + 202, hb.y + hb.height / 2 - 60);
  await pg.touchscreen.touchMove(hb.x + 203, hb.y + hb.height / 2 - 120);
  await pg.touchscreen.touchEnd(); await sleep(300);
  ok(!(await pg.$eval('[data-scene-well="1"]', (w) => w.closest('.swipe').classList.contains('is-open'))), 'vertical drag does not open Delete');
  hb = await headBox(1);
  await pg.touchscreen.touchStart(hb.x + 300, hb.y + hb.height / 2);
  for (let k = 1; k <= 8; k++) await pg.touchscreen.touchMove(hb.x + 300 - k * 20, hb.y + hb.height / 2 + 2);
  await pg.touchscreen.touchEnd(); await sleep(350);
  ok(await pg.$eval('[data-scene-well="1"]', (w) => w.closest('.swipe').classList.contains('is-open')), 'left swipe reveals Delete');
  ok((await pg.$$('[data-scene-well]')).length === 5, 'swipe alone deletes nothing');
  await pg.click('.swipe.is-open .swipe__del'); await sleep(250);
  ok((await pg.$$('[data-scene-well]')).length === 4, 'tapping Delete removes the card');
  await pg.click('.toast button'); await sleep(250);
  ok((await pg.$$('[data-scene-well]')).length === 5 && (await val('#f-scene-title-1')) === 'The rip', 'Undo brings it back in place');

  // Cast: upload a reference image
  await tab('cast');
  const [chooser] = await Promise.all([pg.waitForFileChooser(), pg.click('[data-ref-pick]')]);
  await chooser.accept(['/tmp/ref-test.png']);
  await sleep(600);
  ok((await pg.$$('.ref__img img')).length === 1, 'reference image uploads and previews');
  ok((await pg.$eval('#refGuide', (e) => e.textContent)).includes('@image1: Johnny, face and cap, front view (uploaded)'), 'reference order guide updates');
  await pg.click('#addRef'); await sleep(150);
  ok((await pg.$$('[data-ref]')).length === 3, 'add reference slot');
  await pg.click('#saveCast'); await sleep(300);
  await pg.evaluate(() => { const r = document.querySelector('#refs'); window.scrollTo(0, r.getBoundingClientRect().top + scrollY - 160); }); await sleep(150);
  await shot('02-cast-references.png');

  // Frames
  await tab('frames');
  await pg.click('[data-copy="kfp-0"]'); await sleep(200);
  const k0 = await val('#kfp-0');
  ok((await clip()) === k0 && k0.includes('ACTION, frozen mid-motion: Johnny walks into the yard'), 'keyframe 1 prompt copies exactly');
  await pg.click('#copyAllFrames'); await sleep(200);
  ok((await clip()).split('---').length === 5, 'copy all keyframe prompts');

  // Base
  await tab('base');
  const base = await val('#basePrompt');
  ok(/SILENT 10-SECOND BASE CLIP: 5 distinct held keyframes, one every 2\.0s/.test(base) && base.includes('8.0s–10.0s: Hard cut → Keyframe 5'), 'base clip prompt has every anchor');
  ok(/no music/.test(base) && /no sound effects/.test(base) && /no dialogue/.test(base) && /No captions/.test(base), 'base clip prompt is silent with no on-screen text');
  const popup = b.waitForTarget((t) => /grok\.com\/imagine/.test(t.url()), { timeout: 6000 }).then((t) => t.url()).catch(() => '');
  await pg.click('#copyOpen');
  const purl = await popup;
  await sleep(200);
  for (const p of await b.pages()) if (p !== pg) await p.close();
  await pg.bringToFront(); await sleep(150);
  ok((await clip()) === base, 'copy-and-open puts the base prompt on the clipboard');
  ok(/grok\.com\/imagine/.test(purl), 'copy-and-open opens Grok Imagine', purl);

  // Extend
  await tab('extend');
  const e1 = await val('#ext-1');
  ok(e1.includes('EXTEND FROM FRAME 2 (at 2.0s)') && e1.includes('sets up Keyframe 3 (The cut)'), 'extension 2 starts at 2.0 s and hands off to keyframe 3');
  await pg.click('[data-regen="1"]'); await sleep(150);
  ok((await val('#ext-1')).includes('VARIATION 2:'), 'Regenerate makes a new variation');
  await pg.click('[data-copy="ext-1"]'); await sleep(200);
  ok((await clip()) === (await val('#ext-1')), 'extension prompt copies exactly');
  await pg.click('[data-seg="mode"] [data-val="sequential"]'); await sleep(200);
  ok((await val('#ext-2')).includes('EXTEND FROM THE END OF EXTENSION 2'), 'sequential mode chains extensions');
  const proj = await pg.evaluate(() => window.VideoHub.project);
  const cues = proj.scenes.flatMap((s) => s.sfx.map((c) => c.cue));
  const allPrompts = await pg.$$eval('.prompt__text', (t) => t.map((x) => x.value).join('\n'));
  ok(cues.length > 0 && cues.every((c) => !allPrompts.includes(c)), 'no sound cue leaks into any extension prompt');
  await shot('03-extensions.png');
  await pg.click('[data-seg="mode"] [data-val="branch"]'); await sleep(150);

  // Post
  await tab('post');
  const before = (await pg.$$('[data-scene-well="2"] .cue')).length;
  await pg.click('[data-add-cue="2"]'); await sleep(150);
  await pg.type('[data-scene-well="2"] .cue:last-child input[type="text"]', 'Sawdust hiss');
  ok((await pg.$$('[data-scene-well="2"] .cue')).length === before + 1, 'add a cue');
  await pg.click('#copySheet'); await sleep(200);
  const sheet = await clip();
  ok(sheet.includes('Scene 3 · The cut · 00:12.0–00:18.0') && sheet.includes('Sawdust hiss'), 'cue sheet copies with final-cut times');
  await pg.evaluate(() => window.scrollTo(0, 0)); await sleep(100);
  await shot('04-post-cue-sheet.png');

  // Export everything
  await pg.click('#btnExport'); await sleep(250);
  await pg.click('[data-lib="copy-md"]'); await sleep(250);
  const md = await clip();
  ok(md.includes('## 1. Storyboard') && md.includes('## 3. Silent base clip prompt') && md.includes('## Sound cue sheet') && !/deadly decks/i.test(md), 'copy everything exports the whole storyboard as Markdown');
  await pg.click('[data-lib="download-md"]'); await sleep(800);
  await pg.click('#sheetClose'); await sleep(150);

  // Library: save project, rename current, reload, reopen saved
  await pg.click('#btnLibrary'); await sleep(300);
  await pg.click('[data-lib="save"]'); await sleep(400);
  ok((await pg.$$('#libProjects .swipe')).length === 1, 'project saved to the library');
  ok((await pg.$$('#libCasts .swipe')).length === 1, 'cast preset saved to the library');
  await pg.click('[data-lib="export-json"]'); await sleep(800);
  await pg.click('#sheetClose'); await sleep(150);
  await tab('cast');
  await pg.$eval('#f-name', (e) => { e.value = 'Autosave check'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(600);
  await pg.reload({ waitUntil: 'networkidle0' }); await sleep(400);
  ok((await val('#f-name')) === 'Autosave check', 'current project survives a reload');
  ok((await pg.$$('.ref__img img')).length === 1, 'uploaded image survives a reload');
  await pg.click('#btnLibrary'); await sleep(300);
  await pg.click('#libProjects [data-lib="open"]'); await sleep(300);
  ok((await pg.evaluate(() => window.VideoHub.project.name)) === 'Wild West fence (sample)', 'saved project reopens from the library');
  const files = fs.readdirSync(dl);
  ok(files.some((f) => f.endsWith('.md')) && files.some((f) => f.endsWith('.json')), 'Markdown and JSON backup files download', files);
  // import the backup back in
  const jf = files.find((f) => f.endsWith('.json'));
  if (jf) {
    const data = JSON.parse(fs.readFileSync(path.join(dl, jf), 'utf8'));
    ok(data.app === 'VideoHub' && data.library.length === 2, 'backup file holds the library', data.library && data.library.length);
    await pg.click('#btnLibrary'); await sleep(300);
    await pg.$$eval('#libProjects .swipe', () => 0);
    const [ch2] = await Promise.all([pg.waitForFileChooser(), pg.click('[data-lib="import-json"]')]);
    await ch2.accept([path.join(dl, jf)]); await sleep(600);
    ok((await pg.$eval('#toastSlot', (e) => e.textContent)).includes('Imported'), 'import the backup file');
    // swipe delete in the library
    const row = await (await pg.$('#libCasts .lib__row')).boundingBox();
    await pg.touchscreen.touchStart(row.x + 250, row.y + row.height / 2);
    for (let k = 1; k <= 8; k++) await pg.touchscreen.touchMove(row.x + 250 - k * 20, row.y + row.height / 2);
    await pg.touchscreen.touchEnd(); await sleep(350);
    ok(await pg.$eval('#libCasts .swipe', (s) => s.classList.contains('is-open')), 'library row swipes to reveal Delete');
    await pg.click('#sheetClose'); await sleep(150);
  }

  // Native feel
  const nf = await pg.evaluate(() => {
    const ev = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    const h = document.querySelector('.mark'); h.dispatchEvent(ev);
    const ta = document.querySelector('textarea, input[type=text]');
    return { body: getComputedStyle(document.body).userSelect || getComputedStyle(document.body).webkitUserSelect, field: getComputedStyle(ta).userSelect || getComputedStyle(ta).webkitUserSelect, blocked: ev.defaultPrevented, tap: getComputedStyle(document.body).webkitTapHighlightColor };
  });
  ok(nf.body === 'none' && nf.field !== 'none' && nf.blocked, 'no text selection or long-press menu outside fields', nf);
  const hscroll = await pg.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  ok(!hscroll, 'no sideways scroll at 390 px');

  // PWA
  const pwa = await pg.evaluate(async () => {
    const m = await (await fetch('manifest.webmanifest')).json();
    const icons = await Promise.all(m.icons.map(async (i) => (await fetch(i.src)).status));
    const reg = await navigator.serviceWorker.ready;
    const keys = await caches.keys();
    return { name: m.short_name, display: m.display, start: m.start_url, icons, maskable: m.icons.some((i) => i.purpose === 'maskable'), sw: reg.active && reg.active.scriptURL, keys, controlled: !!navigator.serviceWorker.controller };
  });
  ok(pwa.display === 'standalone' && pwa.icons.every((s) => s === 200) && pwa.maskable, 'manifest valid with 192/512/maskable icons', pwa);
  ok(/sw\.js$/.test(pwa.sw || '') && pwa.keys.includes('videohub-3.0.0'), 'service worker active with cache videohub-3.0.0', pwa);
  await pg.setOfflineMode(true);
  await pg.reload({ waitUntil: 'domcontentloaded' }); await sleep(800);
  ok((await pg.$$('.tab')).length === 6 && (await pg.$eval('#ver', (e) => e.textContent)) === '3.0.0 · live', 'app opens offline after first load');
  await pg.setOfflineMode(false);

  ok(errs.length === 0, 'no console errors', errs);
  console.log(fails ? `FAILED ${fails} of ${n}` : `PASS ${n} checks`);
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
