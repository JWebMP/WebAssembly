import {checkVisuals, webAwesomeRoute} from './visual-checks.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const policy = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'none'";

// Only this server can supply host code. The package endpoint deliberately has no script route.
export async function checkWorkers(browser, files) {
  const lock = JSON.parse(readFileSync('tools/teavm-0.16.0.json'));
  const routes = new Map([
    ['/', ['text/html', '<!doctype html><main></main><aside></aside>']],
    ['/host/worker.js', ['text/javascript', readFileSync('compiler/target/host/worker.js')]],
    ['/host/plugin.mjs', ['text/javascript', readFileSync('host/plugin.mjs')]],
    ['/tools/dom.mjs', ['text/javascript', readFileSync('tools/dom.mjs')]]
  ]);
  const descriptors = ['example.one', 'example.two'].map(id => {
    const manifest = {...JSON.parse(files.get('package.json')), id};
    const bytes = Buffer.from(JSON.stringify(manifest));
    const base = '/packages/' + id + '/';
    routes.set(base + 'package.json', ['application/json', bytes]);
    routes.set(base + 'plugin.wasm', ['application/wasm', files.get('plugin.wasm')]);
    routes.set(base + 'assets/en.json', ['application/json', files.get('assets/en.json')]);
    return {id, version:manifest.version, manifest:sha256(bytes), module:manifest.module,
      runtime:lock.runtime};
  });

  // A digest-approved fixture with a different import must still fail inside the worker.
  const foreign = Buffer.from(files.get('plugin.wasm'));
  const offset = foreign.indexOf(Buffer.from('jwebmp'));
  assert(offset >= 0);
  foreign.write('window', offset);
  assert(WebAssembly.Module.imports(new WebAssembly.Module(foreign)).some(i => i.module === 'window'));
  const id = 'example.foreign';
  const changed = {...JSON.parse(files.get('package.json')), id, module:sha256(foreign)};
  const bytes = Buffer.from(JSON.stringify(changed));
  routes.set('/packages/' + id + '/package.json', ['application/json', bytes]);
  routes.set('/packages/' + id + '/plugin.wasm', ['application/wasm', foreign]);
  routes.set('/packages/' + id + '/assets/en.json', ['application/json', files.get('assets/en.json')]);
  const requests = [];
  const server = createServer((req, res) => {
    requests.push(req.url);
    const route = routes.get(req.url) ?? webAwesomeRoute(req.url);
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/host/worker.js') res.setHeader('Content-Security-Policy', policy);
    if (!route) return res.writeHead(404).end();
    res.writeHead(200, {'Content-Type':route[0]}).end(route[1]);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const page = await browser.newPage();
  const origin = 'http://127.0.0.1:' + server.address().port;
  let timer;
  try {
    await page.goto(origin, {timeout:5000});
    await page.addStyleTag({url:'/wa/styles/themes/default.css'});
    await page.evaluate(async () => {
      await import('/wa/components/button/button.js');
      if (!customElements.get('wa-button')) throw Error('Web Awesome button failed to register');
    });
    const exercise = async () => {
      await page.evaluate(installHarness, descriptors);
      assert(!requests.some(path => path.startsWith('/packages/')), 'premature package download');
      await page.evaluate(async () => {
        const {roots:[one, two], open, check, deny, active} = window.harness;
        const [a, b] = await Promise.all([open(0), open(1)]);
        check(active.size === 2, 'expected two workers');
        const label = root => root.querySelector('button')?.textContent;
        check(label(one) === 'One' && label(two) === 'One', 'mount');
        const update = a.update;
        await deny(() => update.call({}), 'forged receiver');
        await deny(() => update.call(b), 'foreign receiver');
        await a.update();
        check(label(one) === 'First' && label(two) === 'One', 'isolated update');
        a.dispose();
        check(active.size === 1 && !one.hasChildNodes(), 'first worker still active');
        await deny(() => a.update(), 'revoked update');
        await b.update();
        check(label(two) === 'First' && !one.hasChildNodes(), 'survivor did not update');
        b.dispose();
        check(!active.size && !two.hasChildNodes(), 'second worker still active');
      });
      for (const descriptor of descriptors) {
        const trace = requests.filter(path => path.startsWith('/packages/' + descriptor.id + '/'));
        assert.deepEqual(trace.sort(), ['assets/en.json', 'package.json', 'plugin.wasm']
          .map(name => '/packages/' + descriptor.id + '/' + name));
        console.log(browser.browserType().name(), descriptor.id, 'module', descriptor.module,
          'imports', lock.imports.length, 'requests', trace.join(', '));
      }
      assert.equal(requests.filter(path => path === '/host/worker.js').length, 2);

      await page.evaluate(async approval => {
        const {roots, check, deny, active} = window.harness;
        const {mount} = await import('/host/plugin.mjs');
        await deny(() => mount(roots[0], approval), 'browser import');
        check(!active.size && !roots[0].hasChildNodes(), 'rejected import leaked a worker');
      }, {id, version:changed.version, module:changed.module, runtime:lock.runtime, manifest:sha256(bytes)});
      assert.equal(requests.filter(path => path === '/host/worker.js').length, 3);
      const failures = [
        ['/packages/example.one/package.json', ['application/json', '{}']],
        ['/packages/example.one/plugin.wasm', ['application/wasm', Buffer.from('wrong module')]],
        ['/packages/example.one/assets/en.json', null],
        ['/host/worker.js', ['text/javascript', "throw Error('controlled worker failure')"]],
        ['/host/worker.js', ['text/javascript', "self.postMessage({op:'bogus'})"]],
        ['/host/worker.js', ['text/javascript',
          'onmessage = ({data}) => postMessage({instance:data.instance,seq:data.seq-1,frame:false,batch:[]})']],
        ['/host/worker.js', ['text/javascript',
          'onmessage = ({data}) => postMessage({instance:data.instance,seq:data.seq,frame:false,batch:Array(257).fill("{}")})']],
        ['/host/worker.js', ['text/javascript', 'while (true) {}']]
      ];
      for (const [path, replacement] of failures) {
        const original = routes.get(path);
        routes.set(path, replacement);
        const start = requests.length;
        const stalled = replacement?.[1] === 'while (true) {}';
        const elapsed = await page.evaluate(async timeoutMs => {
          const {deny, open, active, roots, check} = window.harness;
          const start = performance.now();
          await deny(() => open(0, {timeoutMs}), 'bad mount');
          check(!active.size && !roots[0].hasChildNodes(), 'failed mount leaked resources');
          return performance.now() - start;
        }, stalled ? 1200 : 5000);
        assert(requests.slice(start).includes(path), 'fault not exercised: ' + path);
        if (stalled) assert(elapsed >= 1100 && elapsed < 7000, 'worker deadline: ' + elapsed);
        routes.set(path, original);
      }

      await page.evaluate(async () => {
        const {roots, open, check, deny, active} = window.harness;
        const sentinel = document.createElement('span');
        const duringLoad = open(0);
        roots[0].append(sentinel);
        await deny(() => duringLoad, 'host claimed pending root');
        check(roots[0].firstChild === sentinel && !active.size, 'unrelated host content cleared');
        sentinel.remove();
        const detached = await open(0);
        await detached.update();
        const parent = roots[0].parentNode;
        roots[1].append(roots[0]);
        await Promise.resolve();
        check(!active.size && !roots[0].hasChildNodes(), 'idle worker survived reparenting');
        await deny(() => detached.update(), 'moved root with empty patch');
        check(!active.size && !roots[0].hasChildNodes(), 'moved root retained state');
        parent.append(roots[0]);
        const controller = new AbortController();
        const recovered = await open(0, {signal:controller.signal});
        await recovered.update();
        check(roots[0].querySelector('button')?.textContent === 'First', 'recovery');
        controller.abort();
        await deny(() => recovered.update(), 'aborted update');
        await deny(() => open(0, {signal:controller.signal}), 'aborted mount');
        const fresh = await open(0);
        await deny(() => recovered.update(), 'replay after remount');
        check(roots[0].querySelector('button')?.textContent === 'One', 'stale update changed fresh instance');
        fresh.dispose();
        check(!active.size && !roots[0].hasChildNodes(), 'recovery leaked resources');
      });
      await checkInteractions(page);
      await checkTransport(page);
      console.log(browser.browserType().name(), 'PASS bounded projections, intent ordering, animation, opt-in and revocation');
      assert.equal(requests.filter(path => path === '/').length, 1, 'interaction reloaded the page');
      console.log(browser.browserType().name(), 'PASS worker pointer, keyboard, ordered edits, focus, input bounds, remount and isolation');
      assert(!requests.some(path => path.startsWith('/packages/') && /\.m?js$/.test(path)));
      console.log(browser.browserType().name(), 'PASS worker isolation, forged handles, replay, integrity, timeout, abort and recovery');
    };
    for (const [label, run] of [['worker', exercise], ['visual', () => checkVisuals(page)]]) {
      await Promise.race([run(), new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(label + ' checks exceeded 60s')), 60000);
      })]);
      clearTimeout(timer);
    }
  } finally {
    clearTimeout(timer);
    await page.close();
    server.close();
  }
}

async function installHarness(descriptors) {
  // Count explicit terminations, including workers whose bootstrap failed before mount resolved.
  const active = new Set();
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      active.add(this);
    }
    terminate() {
      super.terminate();
      active.delete(this);
    }
  };
  const {mount} = await import('/host/plugin.mjs');
  const roots = [document.querySelector('main'), document.querySelector('aside')];
  function check(condition, message) {
    if (!condition) throw Error(message);
  }
  async function deny(operation, label) {
    try { await operation(); } catch { return; }
    throw Error('unexpected success: ' + label);
  }
  function open(index, options = {}) {
    return mount(roots[index], descriptors[index], {timeoutMs:10000, ...options});
  }
  window.harness = {roots, active, open, check, deny};
}

async function checkInteractions(page) {
  const root = page.locator('main');
  const input = root.getByRole('textbox', {name:'Name', exact:true});
  const add = root.getByRole('button', {name:'Add', exact:true});
  const reverse = root.getByRole('button', {name:'Reverse', exact:true});
  const original = ['One', 'Two'];

  // Wait for the Java reply, then compare the whole list and both instance states.
  async function expectFrame(changes, labels, focused) {
    await root.getByText('Changes ' + changes, {exact:true}).waitFor({timeout:8000});
    assert.deepEqual(await root.locator('li').allTextContents(), labels);
    assert.deepEqual(await page.locator('aside li').allTextContents(), original);
    assert.equal(await page.locator('aside [data-key="n10"]').textContent(), 'Changes 0');
    if (focused) assert(await focused.evaluate(el => el === document.activeElement), 'focus lost');
    if (focused === input) assert.equal(await input.inputValue(), '');
  }

  await page.evaluate(async () => {
    const h = window.harness;
    [h.primary, h.other] = await Promise.all([h.open(0), h.open(1)]);
    h.check(h.active.size === 2, 'interactive workers missing');
  });
  await expectFrame(0, original);
  const literal = '<b title="not markup">世界 & 🌍</b>';
  await input.fill(literal);
  await input.press('Enter');
  await expectFrame(1, [...original, literal], input);
  assert.equal(await root.locator('li b').count(), 0, 'submitted name interpreted as HTML');

  await input.pressSequentially('Rapid edits');
  await add.click();
  const labels = [...original, literal, 'Rapid edits'];
  await expectFrame(2, labels, input);
  await reverse.click();
  await expectFrame(3, [...labels].reverse(), reverse);
  await reverse.press('Space');
  await expectFrame(4, labels, reverse);

  await input.fill('Kept');
  await input.fill('x'.repeat(257));
  assert.equal(await input.inputValue(), 'Kept', 'oversized input diverged from draft');
  // Bypass the input listener to exercise submit validation too.
  await input.evaluate(el => {
    el.value = '🌍'.repeat(128) + 'x';
    if (el.value.length !== 257) throw Error('oversized fixture truncated');
  });
  await input.press('Enter');
  await input.fill('Valid');
  await input.press('Enter');
  await expectFrame(5, [...labels, 'Valid'], input);

  for (let cycle = 0; cycle < 2; cycle++) {
    await page.evaluate(async () => {
      const h = window.harness;
      const stale = h.roots[0].querySelector('[data-key="n9"]');
      h.primary.dispose();
      h.check(!stale.isConnected && h.active.size === 1, 'previous instance still mounted');
      h.primary = await h.open(0);
      stale.click();
      h.check(h.active.size === 2, 'unexpected worker count after remount');
    });
    await expectFrame(0, original);
    await reverse.press('Enter');
    await expectFrame(1, [...original].reverse(), reverse);
  }
  await page.evaluate(() => {
    const h = window.harness;
    h.primary.dispose();
    h.other.dispose();
    h.check(!h.active.size && h.roots.every(root => !root.hasChildNodes()), 'interactive teardown failed');
  });
}

async function checkTransport(page) {
  await page.evaluate(async () => {
    const {open, deny, check, roots} = window.harness;
    await deny(() => open(0, {onIntent:true}), 'invalid opt-in');
    const ordinary = await open(0);
    await deny(() => ordinary.update('unapproved'), 'unapproved projection');
    ordinary.dispose();
    const received = window.received = [];
    const handle = window.projected = await open(0, {onIntent:raw => received.push(raw)});
    for (const item of [null, {}, '', '\n', '\0', '\ud800', '🌍'.repeat(65537)]) {
      await deny(() => handle.update(item), 'malformed projection');
    }
  });
  await page.getByRole('button',{name:'Spin',exact:true}).press('Enter',{timeout:5000});
  await page.evaluate(async () => {
    const {check, roots} = window.harness;
    const handle = window.projected;
    const root = roots[0];
    const first = handle.update('1|old');
    const second = handle.update('2|<img>|世界');
    await Promise.all([first,second]);
    check(root.querySelector('[data-key="n6"]').textContent === '2|<img>|世界' && !root.querySelector('img'),
      'projection ordering or escaping failed');
  });
  await page.getByRole('button',{name:'Reverse',exact:true}).press('Enter',{timeout:5000});
  await page.waitForFunction(() => received.length && document.querySelector('main [data-key="n206"]')?.textContent === '270°',
    null,{timeout:5000});
  await page.evaluate(async () => {
    const {open, deny, check, roots, active} = window.harness;
    check(received.length === 1 && received[0] === 'intent|reverse|2|<img>|世界', 'unexpected intent');
    projected.dispose();
    for (let i=0;i<3;i++) {
      const mount = await open(0,{onIntent:raw => received.push(raw)});
      const pending = mount.update('3|current');
      const queued = mount.update('4|stale');
      mount.dispose();
      const stopped = await Promise.allSettled([pending, queued]);
      check(stopped.every(r => r.status === 'rejected'), 'pending projection after dispose');
      await deny(() => mount.update('stale'),'retired handle');
      check(!active.size && received.length === 1,'retired callback');
    }
  });
  await page.evaluate(async () => {
    const mount = await window.harness.open(0,{onIntent:raw => received.push(raw)});
    await mount.update('x'.repeat(4096));
  });
  await page.getByRole('button',{name:'Reverse',exact:true}).press('Enter',{timeout:5000});
  await page.waitForFunction(() => !window.harness.active.size, null,{timeout:5000});
  assert.deepEqual(await page.evaluate(() => received), ['intent|reverse|2|<img>|世界']);
}
