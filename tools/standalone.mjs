import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {readFileSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {chromium, firefox, webkit} from 'playwright';
import {webAwesomeRoute} from './visual-checks.mjs';
import {checkDenials} from './standalone-denials.mjs';

const hash = data => createHash('sha256').update(data).digest('hex');
const policy = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'none'";

export async function qualify(editor, tally) {
  const routes = new Map([
    ['/', ['text/html', readFileSync('host/standalone.html')]],
    ['/host/plugin.mjs', ['text/javascript', readFileSync('host/plugin.mjs')]],
    ['/tools/dom.mjs', ['text/javascript', readFileSync('tools/dom.mjs')]],
    ['/host/worker.js', ['text/javascript', readFileSync('compiler/target/host/worker.js')]]
  ]);
  const host = Object.fromEntries([...routes].map(([path, [, bytes]]) => [path, hash(bytes)]));
  const packages = [];
  for (const files of [editor, tally]) {
    const bytes = files.get('package.json');
    const {id, version, module, runtime} = JSON.parse(bytes);
    const approval = {id, version, module, runtime, manifest:hash(bytes)};
    const sizes = {};
    for (const [name, data] of files) {
      sizes[name] = data.length;
      if (name.endsWith('.js')) continue;
      routes.set('/packages/' + id + '/' + name,
        [name.endsWith('.wasm') ? 'application/wasm' : 'application/json', data]);
    }
    packages.push({approval, sizes});
  }
  const [one, two] = packages.map(entry => entry.approval);
  assert.notEqual(one.id, two.id);
  assert.notEqual(one.module, two.module);
  // Model a catalog publishing a replacement under the original ID with fresh approval.
  const replacement = new Map(tally);
  replacement.set('package.json', Buffer.from(JSON.stringify({
    ...JSON.parse(tally.get('package.json')), id:one.id, version:'2.0.0'
  })));
  const upgrade = {...two, id:one.id, version:'2.0.0', manifest:hash(replacement.get('package.json'))};
  function publish(files) {
    for (const [path, bytes] of files) {
      if (!path.endsWith('.js')) routes.get('/packages/' + one.id + '/' + path)[1] = bytes;
    }
  }
  const server = createServer(({url}, res) => {
    const route = routes.get(url) ?? webAwesomeRoute(url);
    if (!route) return res.writeHead(404).end();
    if (url === '/host/worker.js') res.setHeader('Content-Security-Policy', policy);
    res.writeHead(200, {'Content-Type':route[0], 'Cache-Control':'no-store'}).end(route[1]);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  try {
    for (const engine of [chromium, firefox, webkit]) {
      const browser = await engine.launch();
      try {
        const name = engine.name();
        console.log('Standalone', name, browser.version());
        const trace = await exercise(browser, origin, one, two, upgrade,
          upgraded => publish(upgraded ? replacement : editor));
        const denials = await checkDenials(browser, origin, two);
        const report = {name, version:browser.version(), host, packages, upgrade, trace, denials};
        writeFileSync('compiler/target/' + name + '.json', JSON.stringify(report, null, 2) + '\n');
        console.log(name, 'PASS standalone', trace.steps, denials.map(d => d.scenario));
      } finally {
        await browser.close();
      }
    }
  } finally {
    server.close();
  }
}

async function exercise(browser, origin, one, two, upgrade, publish) {
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  const requests = [], steps = [], errors = [];
  page.on('request', req => requests.push(new URL(req.url()).pathname));
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    window.active = new Set();
    window.Worker = class extends Worker {
      constructor(...args) { super(...args); active.add(this); }
      terminate() { active.delete(this); super.terminate(); }
    };
  });
  await page.goto(origin);
  assert(!requests.some(path => path.startsWith('/packages/')));
  const first = page.locator('#slot0'), second = page.locator('#slot1');
  async function timed(action, run) {
    const start = performance.now();
    await run();
    steps.push({action, ms:Math.round(performance.now() - start),
      workers:await page.evaluate(() => active.size)});
  }
  async function open(index, approval) {
    await timed('mount ' + index + ' ' + approval.id + '@' + approval.version, async () => {
      assert(await page.evaluate(([i, a]) => window.openPlugin(i, a), [index, approval]),
        'mount failed: ' + approval.id);
    });
  }
  async function increment(slot) {
    await slot.getByText('Tally 0', {exact:true}).waitFor();
    await timed('increment', async () => {
      await slot.getByRole('button', {name:'Increment'}).click();
      await slot.getByText('Tally 1', {exact:true}).waitFor();
    });
  }
  for (let cycle = 0; cycle < 2; cycle++) {
    await open(0, one);
    await open(1, two);
    assert.equal(steps.at(-1).workers, 2);
    await timed('reverse', async () => {
      await first.getByRole('button', {name:'Reverse'}).click();
      await first.getByText('Changes 1', {exact:true}).waitFor();
    });
    assert.equal(await first.locator('li').first().textContent(), 'Two');
    await increment(second);
    assert.equal(await first.locator('li').first().textContent(), 'Two');
    if (cycle === 1) publish(true);
    await open(0, cycle === 1 ? upgrade : two);
    assert.equal(steps.at(-1).workers, 2);
    assert.equal(await first.locator('li').count(), 0);
    await increment(first);
    assert.equal(await second.locator('[data-key="n3"]').textContent(), 'Tally 1');
    await timed('dispose both', async () => {
      assert(await page.evaluate(() => {
        closePlugin(0);
        closePlugin(1);
        return !document.querySelector('#slot0').hasChildNodes() &&
          !document.querySelector('#slot1').hasChildNodes() && !active.size;
      }));
    });
  }
  publish(false);
  assert.deepEqual(errors, []);
  assert.equal(requests.filter(path => path === '/').length, 1);
  assert(!requests.some(path => path.startsWith('/packages/') && path.endsWith('.js')));
  await page.close();
  return {requests, steps};
}
