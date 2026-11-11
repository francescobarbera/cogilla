const { chromium } = require('/home/box/.npm/_npx/257a462f87570f9c/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
  const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  const U='http://127.0.0.1:47391/index.html';
  await p.goto(U + '#s=landing');
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); // skip, google
  console.log('focus', await p.evaluate(() => document.activeElement.textContent.trim()));
  await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  await p.keyboard.press('Tab'); // -> ?
  // submit consent without check
  await p.click('button[type=submit]'); console.log('consentErr', await p.isVisible('#consent-err'), 'focused', await p.evaluate(()=>document.activeElement.id));
  await p.keyboard.press('Space'); await p.click('button[type=submit]');
  console.log('screen ask?', await p.isVisible('#q'), 'focused', await p.evaluate(()=>document.activeElement.id));
  await p.keyboard.type('Come ha fatto Galileo a scoprire le lune di Giove?'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter');
  await p.waitForSelector('.sentences', { timeout: 5000 });
  console.log('counter', await p.textContent('.counter'));
  await p.focus('[data-s="5"]'); await p.keyboard.press('Enter');
  console.log('obj focused', await p.evaluate(()=>document.activeElement.id));
  await p.keyboard.type('Era in latino');
  await p.focus('[data-s="2"]'); await p.keyboard.press('Space'); await p.keyboard.type('Non si vedevano');
  await p.focus('[data-s="7"]'); await p.keyboard.press('Enter'); await p.keyboard.type('Fu solo ammonito');
  await p.focus('[data-s="1"]'); await p.keyboard.press('Enter'); await p.keyboard.type('Motivo mai inviato'); await p.focus('[data-s="1"]'); await p.keyboard.press('Enter');
  console.log('unmark removes field', !(await p.isVisible('#t-1')));
  await p.screenshot({ path: __dirname + '/screenshots/extra-sticky-actionbar-390.png' });
  await p.focus('[data-s="2"]'); await p.screenshot({ path: __dirname + '/screenshots/extra-focus-visible-390.png' });
  await p.click('[data-act=contest]'); await p.waitForSelector('.msg--ai .badge', { timeout: 5000 });
  console.log('badges', await p.$$eval('.msg--ai .badge', b => b.map(x => x.textContent)));
  console.log('LOCK: sentence buttons left', await p.$$eval('[data-s]', b => b.length), '| static', await p.$$eval('.s-static', b => b.length), '| hint', (await p.textContent('.locked-hint')).trim());
  const tabs = []; await p.focus('.avatar'); for (let i = 0; i < 12; i++) { await p.keyboard.press('Tab'); tabs.push(await p.evaluate(() => document.activeElement.tagName + '.' + document.activeElement.className + ':' + document.activeElement.textContent.trim().slice(0, 18))); }
  console.log('tab order after lock', tabs);
  await p.click('[data-act=giveup][data-id="7"]');
  await p.click('[data-act=insist][data-id="2"]'); console.log('ins focus', await p.evaluate(()=>document.activeElement.id));
  await p.keyboard.type('Ma erano piccole'); await p.click('[data-act=send-insist]'); await p.waitForSelector('#th-2 .closed-line', { timeout: 5000 });
  console.log('closed', await p.textContent('#th-2 .closed-line'));
  await p.click('.actionbar [data-act=review]'); console.log('review h1', await p.textContent('h1'), await p.$$eval('.r-item .badge', b => b.map(x => x.textContent)));
  console.log('score', await p.textContent('.score .good .big'), '| reason', await p.$$eval('.r-facts span', b => b.map(x => x.textContent).filter(t => /motivo/i.test(t))), '| note', await p.textContent('.half-note'));
  await p.click('.avatar'); await p.keyboard.press('Escape'); console.log('menu closed', !(await p.isVisible('#account-menu')), await p.evaluate(()=>document.activeElement.className));
  await p.click('.avatar'); await p.click('[data-act=ask-delete]'); console.log('dialog', await p.evaluate(()=>document.getElementById('del').open), await p.evaluate(()=>document.activeElement.textContent));
  await p.keyboard.press('Escape'); console.log('dialog closed', !(await p.evaluate(()=>document.getElementById('del')?.open)));
  await p.goto(U + '#s=consent'); await p.click('a[data-anchor=termini]'); await p.waitForTimeout(200);
  console.log('terms anchor focus', await p.evaluate(() => document.activeElement.id + ' inView=' + (document.activeElement.getBoundingClientRect().top < innerHeight)));
  await p.click('[data-act=back]'); console.log('back to consent', await p.isVisible('#consent'));
  console.log('errs', errs);
  await b.close();
})();
