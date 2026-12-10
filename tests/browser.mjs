import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';

const require = createRequire(import.meta.url);
const deps = process.env.LAB_BROWSER_DEPS;
const { chromium, devices } = require(deps ? join(deps, 'playwright') : 'playwright');
const axe = await readFile(require.resolve(deps ? join(deps, 'axe-core/axe.min.js') : 'axe-core/axe.min.js'), 'utf8');
const fixtures = JSON.parse(await readFile(new URL('../evidence/python-predictions.json', import.meta.url)));
const files = new Set(['index.html', 'app.mjs', 'engine.mjs', 'style.css', 'lab.json']);
const types = {'.html':'text/html', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json'};
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const file = basename(url.pathname) || 'index.html';
  if (!files.has(file)) {res.writeHead(404).end(); return;}
  const payload = await readFile(new URL('../site/' + file, import.meta.url));
  res.writeHead(200, {'content-type': types[extname(file)]}).end(payload);
});
const external = process.env.LAB_TEST_URL;
if (!external) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = external || 'http://127.0.0.1:' + server.address().port + '/';
const capture = process.argv.includes('--capture');
const evidence = new URL('../evidence/', import.meta.url);
const report = [];
let browser;
try {
  browser = await chromium.launch({executablePath: process.env.LAB_CHROMIUM, headless: true});
  for (const [name, viewport] of [['desktop', {width:1440,height:1024}], ['mobile', {width:390,height:844}], ['small', {width:320,height:740}]]) {
    const config = name === 'desktop' ? {} : devices['Pixel 7'];
    const context = await browser.newContext({...config, viewport,
      ...(capture && name === 'desktop' ? {recordVideo:{dir: 'test-results', size:{width:1080,height:768}}} : {})});
    const page = await context.newPage();
    const errors = [], requests = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    page.on('request', req => requests.push(req.url()));
    const response = await page.goto(base);
    assert.equal(response.status(), 200);
    await page.locator('#dashboard').waitFor({state:'visible'});
    await page.getByText('inferência no navegador', {exact:false}).first().waitFor();
    const parity = await page.evaluate(async expected => {
      const artifact = await (await fetch('lab.json')).json();
      const { runModel } = await import(new URL('engine.mjs', location.href));
      let max = 0, count = 0;
      for (const [kind, model] of Object.entries(artifact.models)) {
        for (const [name, series] of Object.entries(artifact.history)) {
          for (let h = 1; h <= 12; h++) {
            max = Math.max(max, Math.abs(runModel(model, series, h).point - expected[kind][name][h - 1]));
            count++;
          }
        }
      }
      return { max, count };
    }, fixtures);
    assert.ok(parity.max <= 1e-8, 'Maximum Python/browser error: ' + parity.max);
    const initial = await page.locator('#cards').innerText();
    if (capture && name !== 'small') await page.screenshot({path: new URL(name + '.png', evidence).pathname.replace(/^\/(?=[A-Z]:)/i, '')});
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('href')), '#main');
    await page.locator('#unit').selectOption('Recife');
    await page.locator('#horizon').selectOption('12');
    await page.locator('#coverage').selectOption('i95');
    assert.notEqual(await page.locator('#cards').innerText(), initial);
    await page.locator('#model').selectOption('ridge');
    assert.match(await page.locator('#forecast-info').innerText(), /Ridge/);
    await page.locator('#model').selectOption('seasonal');
    for (let i = 0; i < 8; i++) {
      await page.locator('#case').selectOption(String(i));
      assert.match(await page.locator('#case-text').innerText(), /Próximo passo/);
    }
    await page.locator('#reset').click();
    assert.equal(await page.locator('#scenario-demand').inputValue(), '0');
    await page.locator('#scenario-demand').fill('10000');
    await page.locator('#scenario-demand').blur();
    assert.equal(await page.locator('#scenario-demand').inputValue(), '100');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.evaluate(axe);
    const violations = await page.evaluate(async () => (await window.axe.run()).violations.map(v => ({id:v.id, targets:v.nodes.map(n=>n.target)})));
    assert.deepEqual(violations, []);
    const perf = await page.evaluate(() => {
      const n = performance.getEntriesByType('navigation')[0];
      const resources = performance.getEntriesByType('resource');
      return {loadMs:Math.round(n.loadEventEnd), domMs:Math.round(n.domContentLoadedEventEnd),
        bytes:n.encodedBodySize + resources.reduce((s,e)=>s+e.encodedBodySize,0)};
    });
    assert.ok(perf.bytes > 0 && perf.bytes < 350000);
    assert.deepEqual(errors, []);
    assert.ok(requests.every(u => new URL(u).origin === new URL(base).origin));
    report.push({name, viewport, parity, perf, violations, localRequestsOnly:true, eightCases:true});
    if (capture && name === 'desktop') {
      await page.locator('#reset').click();
      await page.locator('a[href="#executivo"]').click();
      await page.waitForTimeout(2100);
      await page.locator('a[href="#forecasting"]').click();
      await page.locator('#coverage').selectOption('i95');
      await page.waitForTimeout(2600);
      await page.locator('a[href="#cenarios"]').click();
      await page.locator('#case').selectOption('1');
      await page.waitForTimeout(2800);
      await page.locator('a[href="#capacidade"]').click();
      await page.waitForTimeout(2500);
      await page.locator('a[href="#tecnica"]').click();
      await page.waitForTimeout(3000);
    }
    const video = page.video();
    await context.close();
    if (video) await rename(await video.path(), new URL('demonstracao.webm', evidence));
  }
  if (capture) await writeFile(new URL('browser-local.json', evidence), JSON.stringify({ browser:browser.version(), base, report }, null, 2) + '\n');
  console.log(JSON.stringify({browser:browser.version(), base, report}, null, 2));
} finally {
  await browser?.close();
  if (!external) server.close();
}
