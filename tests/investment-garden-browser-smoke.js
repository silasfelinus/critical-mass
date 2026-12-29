'use strict';
// Static, credential-free browser smoke: node tests/investment-garden-browser-smoke.js
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { startChrome } = require('../scripts/lib/perf-cdp');

async function main() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-garden-smoke-'));
  let browser, server;
  const errors = [];
  const requests = [];
  try {
    const admin = path.resolve(__dirname, '../admin');
    const requireAdmin = createRequire(path.join(admin, 'package.json'));
    const { build } = await import(pathToFileURL(requireAdmin.resolve('vite')).href);
    const { default: react } = await import(pathToFileURL(requireAdmin.resolve('@vitejs/plugin-react')).href);
    await build({ root: admin, configFile: false, plugins: [react()], logLevel: 'silent',
      build: { outDir: dir, rolldownOptions: { input: path.join(admin, 'tests/investment-garden-smoke.html') } } });
    server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://fixture');
      const file = path.resolve(dir, '.' + decodeURIComponent(url.pathname));
      if (!file.startsWith(dir + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
        res.writeHead(404).end(); return;
      }
      const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
      res.setHeader('content-type', mime[path.extname(file)] || 'application/octet-stream');
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    // Software WebGL only for this trusted, static test; no network or gateway.
    browser = await startChrome(undefined, ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']);
    browser.on('Runtime.exceptionThrown', () => errors.push('uncaught browser exception'));
    browser.on('Runtime.consoleAPICalled', event => { if (event.type === 'error') errors.push('browser console error: ' + event.args.map(arg => arg.value || arg.description).join(' ')); });
    browser.on('Network.requestWillBeSent', event => requests.push(event.request.url));
    const resize = async (width, height) => browser.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await resize(1200, 900);
    await browser.call('Page.navigate', { url: origin + '/tests/investment-garden-smoke.html' });
    const waitFor = async expression => {
      for (let i = 0; i < 300; i++) {
        assert.deepEqual(errors, []);
        if (await browser.evaluate(expression)) return;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      throw new Error('Rendering assertion timed out: ' + expression);
    };
    const evaluate = expression => browser.evaluate(expression);
    const click = selector => evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const selection = () => evaluate('document.querySelector(".garden-inspect select").value');
    const drawCount = () => evaluate('window.__gardenDraws()');
    const assertLayout = async () => {
      const layout = await evaluate(`(() => {
        const canvas = document.querySelector('.garden-viewport canvas').getBoundingClientRect();
        const [price, cost] = [...document.querySelectorAll('dl[aria-label$="prices"] dd')].map(e => e.getBoundingClientRect());
        return { canvasWidth: canvas.width, canvasHeight: canvas.height, canvasInside: canvas.left >= 0 && canvas.right <= innerWidth,
          pricesAdjacent: Math.abs(price.top - cost.top) < 2 && price.right <= cost.left,
          overflow: document.documentElement.scrollWidth > innerWidth };
      })()`);
      assert.ok(layout.canvasWidth > 200 && layout.canvasHeight >= 260, JSON.stringify(layout));
      assert.ok(layout.canvasInside && layout.pricesAdjacent && !layout.overflow, JSON.stringify(layout));
    };
    const capture = async name => {
      const { data } = await browser.call('Page.captureScreenshot', { format: 'png' });
      const png = Buffer.from(data, 'base64');
      assert.ok(png.length > 10000, name + ': expected visible screenshot pixels');
      if (process.env.CM_GARDEN_SCREENSHOTS) {
        fs.mkdirSync(process.env.CM_GARDEN_SCREENSHOTS, { recursive: true });
        fs.writeFileSync(path.join(process.env.CM_GARDEN_SCREENSHOTS, name + '.png'), png);
      }
    };

    await waitFor('window.__gardenDraws?.() > 5');
    await assertLayout();
    assert.equal(await selection(), 'fixture-0');
    assert.match(await evaluate('document.querySelector("main").textContent'), /Current price\$0\.04721Average cost\$0\.04741/);
    assert.match(await evaluate('document.querySelector(".garden-mode").textContent'), /Paper trading/);
    assert.equal(await evaluate('document.querySelector(".garden-inspect select").options.length'), 12);
    await capture('doge-desktop');

    // Select a real mesh through the browser's pointer, not the HTML inspector.
    const bounds = await evaluate('document.querySelector(".garden-viewport canvas").getBoundingClientRect().toJSON()');
    for (const ny of [.55, .65, .45, .75]) {
      for (const nx of [.5, .42, .58, .34, .66]) {
        if (await selection() !== 'fixture-0') break;
        const x = bounds.left + bounds.width * nx, y = bounds.top + bounds.height * ny;
        await browser.call('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await browser.call('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      }
      if (await selection() !== 'fixture-0') break;
    }
    assert.notEqual(await selection(), 'fixture-0', 'a plot should respond to an actual canvas click');

    // Camera commands must actually redraw; identical polling updates must not replace the canvas.
    for (const label of ['Orbit left', 'Orbit right', 'Zoom in', 'Zoom out']) {
      const before = await drawCount();
      await click('button[aria-label="' + label + '"]');
      await waitFor('window.__gardenDraws() > ' + before);
    }
    await evaluate('window.__firstGardenCanvas = document.querySelector(".garden-viewport canvas")');
    await click('#refresh-snapshot');
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.equal(await evaluate('window.__firstGardenCanvas === document.querySelector(".garden-viewport canvas")'), true);
    await click('.garden-camera button:last-child');
    await click('.garden-pages button:last-child');
    await waitFor('document.querySelector(".garden-inspect select").value === "fixture-12" && window.__gardenDraws() > 5');
    assert.equal(await evaluate('document.querySelector(".garden-inspect select").options.length'), 1);
    await evaluate(`(() => { const sort = document.querySelector('.garden-sort select'); sort.value = 'size'; sort.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await waitFor('document.querySelector(".garden-inspect select").options.length === 12 && window.__gardenDraws() > 5');
    assert.equal(await selection(), 'fixture-12');

    await click('#change-species');
    await waitFor('document.querySelector(".garden-kicker").textContent.includes("Golden Grove") && window.__gardenDraws() > 5');
    await capture('bitcoin-desktop');
    await resize(768, 1024);
    await waitFor('document.querySelector(".garden-viewport canvas").getBoundingClientRect().width < 768');
    await assertLayout();
    await capture('bitcoin-tablet');
    await resize(390, 844);
    await waitFor('document.querySelector(".garden-viewport canvas").getBoundingClientRect().width < 390');
    await assertLayout();
    assert.ok(await evaluate('document.querySelector(".garden-viewport").getBoundingClientRect().height <= 300'), 'phone canvas should remain compact');
    await capture('bitcoin-phone');

    await click('.garden-controls [role="group"] button:last-child');
    await waitFor('document.querySelector(".garden-record").textContent.includes("-1.25 USD") && window.__gardenDraws() > 5');
    assert.doesNotMatch(await evaluate('document.querySelector(".garden-record").textContent'), /999/);
    await capture('paper-harvest');
    await click('.garden-view');
    await waitFor('!document.querySelector(".garden-viewport canvas")');
    assert.match(await evaluate('document.querySelector(".garden-record").textContent'), /-1\.25 USD/);
    await click('.garden-view');
    await waitFor('window.__gardenDraws() > 5');
    await evaluate('document.querySelector(".garden-viewport canvas").dispatchEvent(new Event("webglcontextlost", { cancelable: true }))');
    await waitFor('!!document.querySelector(".garden-fallback")');
    assert.match(await evaluate('document.querySelector(".garden-record").textContent'), /-1\.25 USD/);
    await evaluate('window.__gardenUnmount()');
    assert.equal(await evaluate('document.querySelectorAll("canvas, .alien-garden").length'), 0);
    assert.deepEqual(errors, []);
    assert.ok(requests.every(url => url.startsWith(origin + '/') && !url.startsWith(origin + '/api/')), JSON.stringify(requests));
    console.log('PASS: actual garden WebGL draws, raycast selection, camera controls, stable polling canvas, pagination/sorting, DOGE/BTC, desktop/tablet/phone, paired prices, isolated paper harvest, list and context-loss fallback, cleanup, no API requests.');
  } finally {
    const results = await Promise.allSettled([browser?.stop(), server && new Promise(resolve => server.close(resolve))]);
    fs.rmSync(dir, { recursive: true, force: true });
    if (results.some(result => result.status === 'rejected')) throw new Error('Garden fixture cleanup failed');
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
