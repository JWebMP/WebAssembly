import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Serve only the native button entry, its browser ESM chunks and Web Awesome CSS.
export function webAwesomeRoute(url) {
  if (!/^\/wa\/(components\/button\/button\.js|chunks\/[\w.-]+\.js|styles\/(?:[\w-]+\/)*[\w-]+\.css)$/.test(url)) return;
  const mime = url.endsWith('.css') ? 'text/css' : 'text/javascript';
  return [mime, readFileSync('node_modules/@awesome.me/webawesome/dist-cdn/' + url.slice(4))];
}

export async function checkVisuals(page) {
  await page.evaluate(denyUnsafeSvg);
  const surfaces = [];
  for (const [mode, dir, motion] of [['light','ltr','no-preference'], ['dark','rtl','reduce']]) {
    await page.emulateMedia({colorScheme:mode, reducedMotion:motion});
    const palette = await page.evaluate(mountDial, {mode, dir});
    console.log(mode, dir, motion, 'Web Awesome', palette);
    surfaces.push(palette.surface);
    const root = page.locator('main');
    const spin = root.getByRole('button', {name:'Spin', exact:true});
    const dial = root.getByRole('img', {name:'Direction dial', exact:true});
    await dial.waitFor({state:'visible', timeout:8000});
    await root.getByRole('button', {name:'Reverse', exact:true}).focus({timeout:8000});
    await page.keyboard.press('Tab');
    assert.ok(await spin.evaluate(node => {
      const button = node.closest('wa-button') ?? node.getRootNode().host;
      return document.activeElement === button && button.shadowRoot.activeElement?.localName === 'button';
    }), 'Tab did not reach the native button');
    await page.evaluate(gateFrames);
    await spin.press('Enter', {timeout:8000});
    if (motion === 'no-preference') {
      await page.waitForFunction(() => window.clock.pending.size, null, {polling:25,timeout:8000});
      await page.evaluate(() => window.clock.step(120));
      await page.waitForFunction(() => window.clock.pending.size && window.clock.angle() !== 0,
        null, {polling:25,timeout:8000});
      await page.evaluate(() => {
        const {check, dial} = window.harness;
        const {angle, pending, step} = window.clock;
        const partial = angle();
        check(partial > 0 && partial < 270, 'no intermediate frame');
        dial.suspend();
        check(!pending.size, 'suspended animation retained a callback');
        step(800);
        check(angle() === partial, 'suspended geometry drifted');
        dial.resume();
      });
      await page.waitForFunction(() => window.clock.pending.size, null, {polling:25,timeout:8000});
      await page.evaluate(() => window.clock.step(1500));
    }
    await page.waitForFunction(() => window.clock.angle() === 270, null, {polling:25,timeout:8000});
    await page.evaluate(reduced => {
      const {check, dial, roots, active} = window.harness;
      const {pending, restore, group, frames} = window.clock;
      check(!pending.size && (!reduced || frames === 0), 'unexpected animation callback');
      const svg = group.ownerSVGElement;
      const matrix = group.transform.baseVal.getItem(0).matrix;
      const line = group.querySelector('line');
      const tip = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(matrix);
      check(Math.abs(tip.x - 17) < 0.001 && Math.abs(tip.y - 50) < 0.001, 'wrong final rotation');
      check(svg.querySelector('text').textContent === '270°' && line.getTotalLength() === 33, 'dial label or length');
      dial.dispose();
      check(!roots[0].hasChildNodes() && !active.size && !pending.size, 'dial cleanup');
      restore();
    }, motion === 'reduce');
  }
  assert.notEqual(...surfaces, 'light and dark surfaces must differ');
  console.log('PASS native wa-button, theme colors, SVG, RTL, keyboard, reduced motion, pause and long frame');
}

async function mountDial({mode, dir}) {
  const h = window.harness;
  const root = h.roots[0];
  root.dir = dir;
  root.className = 'wa-' + mode;
  root.style.backgroundColor = 'var(--wa-color-surface-default)';
  h.dial = await h.open(0);
  const panel = root.querySelector('[data-key="n200"]');
  const button = panel.querySelector('wa-button');
  await button.updateComplete;
  const native = button.shadowRoot.querySelector('button');
  h.check(button.variant === 'brand' && native, 'missing native brand button');
  h.check(panel.dir === dir && getComputedStyle(button).direction === dir, 'direction');
  const svg = panel.querySelector('svg');
  h.check(svg.namespaceURI === 'http://www.w3.org/2000/svg' && svg.getBBox().width > 0 &&
    svg.querySelector('circle').r.baseVal.value > 0 && svg.querySelector('text').textContent.trim() &&
    svg.querySelector('g').getAttribute('transform') === 'rotate(0 50 50)', 'dial mount');
  const probe = document.createElement('div');
  probe.style.backgroundColor = 'var(--wa-color-brand-fill-loud)';
  panel.append(probe);
  const expected = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const {color, backgroundColor} = getComputedStyle(native);
  h.check(backgroundColor === expected && backgroundColor !== 'rgba(0, 0, 0, 0)' &&
    color !== backgroundColor, 'brand fill mismatch: ' + backgroundColor + ' vs ' + expected);
  return {surface:getComputedStyle(root).backgroundColor, color, backgroundColor};
}

// Drive the host clock without waiting for wall time or replacing worker dispatch.
function gateFrames() {
  const raf = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
  const group = document.querySelector('main svg g');
  const pending = new Map();
  const start = performance.now();
  const clock = window.clock = {
    group, pending, frames:0,
    angle:() => Number(group.getAttribute('transform').match(/^rotate\((\d+) 50 50\)$/)[1]),
    step(ms) {
      const callbacks = [...pending.values()];
      pending.clear();
      for (const callback of callbacks) callback(start + ms);
    },
    restore() {
      window.requestAnimationFrame = raf;
      window.cancelAnimationFrame = cancel;
      delete performance.now;
    }
  };
  Object.defineProperty(performance, 'now', {configurable:true, value:() => start});
  window.requestAnimationFrame = callback => {
    pending.set(++clock.frames, callback);
    return clock.frames;
  };
  window.cancelAnimationFrame = id => pending.delete(id);
}

async function denyUnsafeSvg() {
  const {createRenderer} = await import('/tools/dom.mjs');
  const instance = 'a'.repeat(32);
  const root = document.body.appendChild(document.createElement('div'));
  const apply = createRenderer(root, instance, {abi:'1.3'});
  const send = fields => apply({abi:'1.3', instance, target:'n1', ...fields});
  send({op:'create', tag:'svg', parent:'root'});
  for (const operation of [
    {op:'create', target:'n2', tag:'use', parent:'n1'},
    {op:'attr', name:'href', value:'https://invalid.example/a.svg'},
    {op:'attr', name:'fill', value:'url(https://invalid.example/a.svg)'},
    {op:'attr', name:'style', value:'position:fixed'},
    {op:'style', name:'color', value:'url(https://invalid.example/a.svg)'}
  ]) {
    const before = root.innerHTML;
    let rejected = false;
    try { send(operation); } catch { rejected = true; }
    window.harness.check(rejected && root.innerHTML === before, 'unsafe SVG accepted');
  }
  root.remove();
}
