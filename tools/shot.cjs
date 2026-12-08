// Quick phone screenshots of each tab. node tools/shot.cjs <url> <outdir>
const puppeteer = require('/workspace/tools/jarvis-hallmark/node_modules/puppeteer-core');
(async () => {
  const url = process.argv[2], out = process.argv[3] || '/tmp/vhshots';
  require('fs').mkdirSync(out, { recursive: true });
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--mute-audio'] });
  const pg = await b.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await pg.goto(url, { waitUntil: 'networkidle0' });
  for (const t of ['board', 'cast', 'frames', 'base', 'extend', 'post']) {
    await pg.click(`[data-tab="${t}"]`); await new Promise((r) => setTimeout(r, 500));
    await pg.screenshot({ path: `${out}/${t}.png` });
  }
  console.log('errors:', JSON.stringify(errs));
  await b.close();
})();
