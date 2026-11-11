const { chromium } = require('/home/box/.npm/_npx/257a462f87570f9c/node_modules/playwright');
const fs = require('fs');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js', { paths: ['/home/box/.npm/_npx'].concat(fs.readdirSync('/home/box/.npm/_npx').map(d => '/home/box/.npm/_npx/' + d + '/node_modules')) }), 'utf8');
const STATES = process.argv[2] ? process.argv[2].split(',') : null;
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const out = '/workspace/deficienza-artificiale/design/screenshots';
  const report = {};
  const p0 = await b.newPage(); await p0.goto('http://127.0.0.1:47391/index.html?shot');
  const keys = STATES || await p0.$$eval('#mock-list a', as => as.map(a => a.getAttribute('href').slice(3)));
  await p0.close();
  for (const w of [390, 1280]) {
    const ctx = await b.newContext({ viewport: { width: w, height: w === 390 ? 844 : 900 }, deviceScaleFactor: w === 390 ? 2 : 1, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errs = []; page.on('console', m => m.type() === 'error' && errs.push(m.text())); page.on('pageerror', e => errs.push(String(e)));
    for (const k of keys) {
      await page.goto('about:blank');
      await page.goto(`http://127.0.0.1:47391/index.html?shot#s=${k}`);
      await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250);
      const ov = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await page.screenshot({ path: `${out}/${k}-${w}.png`, fullPage: true });
      await page.addScriptTag({ content: AXE });
      const ax = await page.evaluate(async () => { const r = await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'] }); return { v: r.violations.map(v => ({ id: v.id, n: v.nodes.length, t: v.nodes.slice(0,3).map(n => n.target.join(' ') + ' :: ' + n.failureSummary.slice(0,160)) })), inc: r.incomplete.map(v => ({ id: v.id, n: v.nodes.length, t: v.nodes.slice(0,4).map(n=>n.target.join(' ')) })) }; });
      report[`${k}-${w}`] = { overflow: ov, ...ax };
      console.log(k, w, 'ov=' + ov, 'viol=' + ax.v.map(v => v.id + 'x' + v.n).join(',') || 0);
    }
    if (errs.length) console.log('CONSOLE', w, errs);
    await ctx.close();
  }
  fs.writeFileSync(__dirname + '/axe-report.json', JSON.stringify(report, null, 1));
  await b.close();
})();
