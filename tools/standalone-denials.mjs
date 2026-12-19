import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

// Each failure starts with a loaded shell and a fresh browser context with no package cache.
export async function checkDenials(browser, origin, approval) {
  const evidence = [];
  const base = '/packages/' + approval.id + '/';
  const manifest = base + 'package.json';
  const module = base + 'plugin.wasm';
  for (const [scenario, expected] of [
    ['missing-gc', []],
    ['offline', [manifest]],
    ['integrity', [manifest, module]],
    ['incompatible-abi', [manifest]]
  ]) {
    const page = await browser.newPage();
    try {
      const requests = [];
      let workers = 0;
      page.on('worker', () => workers++);
      page.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path.startsWith('/packages/') || path === '/host/worker.js') requests.push(path);
      });
      await page.goto(origin);
      assert.deepEqual(requests, [], 'premature plugin load');
      const descriptor = {...approval};
      if (scenario === 'incompatible-abi') {
        // Approve the modified bytes so only the ABI check can reject this manifest.
        const response = await page.request.get(new URL(manifest, origin).href);
        assert.equal(response.status(), 200);
        const body = JSON.stringify({...await response.json(), abi:'99.0'});
        descriptor.manifest = createHash('sha256').update(body).digest('hex');
        await page.route('**' + manifest, route => route.fulfill({contentType:'application/json', body}));
      } else if (scenario === 'integrity') {
        await page.route('**' + module, route => route.fulfill({
          contentType:'application/wasm', body:Buffer.from('unexpected module')
        }));
      } else if (scenario === 'missing-gc') {
        await page.evaluate(() => { WebAssembly.validate = () => false; });
      } else {
        await page.context().setOffline(true);
      }
      // Count fetch calls as well as network requests. Offline attempts can fail before transport.
      await page.evaluate(() => {
        const original = window.fetch;
        window.attempts = [];
        window.fetch = (url, options) => {
          window.attempts.push(new URL(url, location.href).pathname);
          return original(url, options);
        };
      });
      const scripts = [];
      page.on('request', request => {
        if (request.resourceType() === 'script') scripts.push(new URL(request.url()).pathname);
      });
      assert.equal(await page.evaluate(value => window.openPlugin(0, value), descriptor), false, scenario);
      if (scenario === 'offline') await page.context().setOffline(false);
      const observationMs = 250;
      await delay(observationMs);
      const result = await page.evaluate(() => ({
        attempts:window.attempts,
        empty:!document.querySelector('#slot0').hasChildNodes(),
        status:document.querySelector('#status0').textContent
      }));
      assert.deepEqual(result, {attempts:expected, empty:true, status:'Plugin unavailable'}, scenario);
      if (scenario !== 'offline' || requests.length) assert.deepEqual(requests, expected, scenario);
      assert.deepEqual(scripts, [], scenario);
      assert.equal(workers, 0, scenario);
      evidence.push({scenario, ...result, requests, scripts, workers, observationMs});
    } finally {
      await page.close();
    }
  }
  return evidence;
}
