// Renders icons/*.svg to PNG with headless Chrome. node tools/icons.cjs
const puppeteer = require('/workspace/tools/jarvis-hallmark/node_modules/puppeteer-core');
const fs = require('fs'), path = require('path');
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--disable-gpu'] });
  const pg = await b.newPage();
  const jobs = [['logo.svg', 'icon-192.png', 192], ['logo.svg', 'icon-512.png', 512], ['maskable.svg', 'maskable-512.png', 512], ['logo.svg', 'apple-touch-icon.png', 180], ['logo.svg', '../videohub-logo.png', 512]];
  for (const [src, out, size] of jobs) {
    const svg = fs.readFileSync(path.join(__dirname, '../icons', src), 'utf8');
    await pg.setViewport({ width: size, height: size });
    await pg.setContent(`<html><body style="margin:0">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await pg.screenshot({ path: path.join(__dirname, '../icons', out), omitBackground: false });
  }
  await b.close();
})();
