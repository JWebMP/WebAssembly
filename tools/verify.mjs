import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { delimiter, extname, join } from 'node:path';
import { chromium, firefox } from 'playwright';
import Ajv from 'ajv/dist/2020.js';
import { assemble, checkClasspath, checkImports, stage } from './package.mjs';

const out = 'compiler/target/package';
const contract = name => JSON.parse(readFileSync('contracts/v1/' + name + '.json'));
const validate = new Ajv().compile(contract('package.schema'));
const cp = process.argv[2];
assert(cp, 'Run the Maven verify lifecycle to supply the compiler classpath');
checkClasspath(cp);
const files = assemble();
const manifest = JSON.parse(files.get('package.json'));
assert(validate(manifest), JSON.stringify(validate.errors));
stage(files, out);

// Exercise the same admission checks on isolated copies, never mutate the staged package.
for (const jar of ['angular.jar', 'vertx-core.jar']) {
  assert.throws(() => checkClasspath((cp ?? '') + delimiter + jar), /Unexpected browser dependencies/);
}
const temp = mkdtempSync('compiler/target/negative-');
cpSync('src/plugin', temp, { recursive: true });
writeFileSync(join(temp, 'app.js'), 'throw 1');
assert.throws(() => assemble(temp), /negative-/);
const missing = mkdtempSync('compiler/target/missing-');
cpSync('src/plugin', missing, { recursive: true });
unlinkSync(join(missing, 'assets/en.json'));
assert.throws(() => assemble(missing), /assets/);
const wrong = mkdtempSync('compiler/target/runtime-');
cpSync('compiler/target/compiler', wrong, { recursive: true });
writeFileSync(join(wrong, 'plugin.wasm-runtime.js'), 'wrong');
assert.throws(() => assemble('src/plugin', wrong), /runtime mismatch/);
const altered = Buffer.from(files.get('plugin.wasm'));
const offset = altered.indexOf(Buffer.from('jwebmp'));
assert(offset >= 0);
altered.write('unsafe', offset);
assert.throws(() => checkImports(altered), /Unapproved Wasm imports/);
console.log('Denied Angular, server jar, application script, missing asset, mismatched runtime and foreign import');

const types = {'.wasm':'application/wasm', '.js':'text/javascript', '.json':'application/json'};
const server = createServer((request, response) => {
  const path = request.url.slice(1);
  if (!path) return response.writeHead(200, {'Content-Type':'text/html'}).end('<!doctype html><body></body>');
  if (!files.has(path)) return response.writeHead(404).end();
  response.writeHead(200, {'Content-Type':types[extname(path)]}).end(readFileSync(join(out, path)));
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
try {
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('http://127.0.0.1:' + server.address().port);
      await page.evaluate(async expected => {
        const get = async path => {
          const response = await fetch(path);
          if (!response.ok) throw Error(path);
          if (path.endsWith('.wasm') && response.headers.get('content-type') !== 'application/wasm') throw Error('MIME');
          return response.arrayBuffer();
        };
        const check = async (path, digest) => {
          const bytes = await get(path);
          const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          if (Array.from(hash, n => n.toString(16).padStart(2,'0')).join('') !== digest) throw Error(path);
          return bytes;
        };
        const descriptor = JSON.parse(new TextDecoder().decode(await check('package.json', expected)));
        const wasm = await check('plugin.wasm', descriptor.module);
        const runtime = await check('plugin.wasm-runtime.js', descriptor.runtime);
        for (const [file, digest] of Object.entries(descriptor.assets)) await check('assets/' + file, digest);
        // Only the pinned TeaVM adapter runs in this synthetic host.
        const script = document.createElement('script');
        script.textContent = new TextDecoder().decode(runtime);
        document.head.append(script);
        const instance = '00000000000000000000000000000001';
        const record = message => window.trace.push({ ...message, seq: window.trace.length + 1 });
        window.trace = [];
        const dispatch = (op, fields = {}) => {
          const message = {abi:'1.0', instance, op, ...fields};
          record(message);
          guest.exports.jwebmpDispatch(JSON.stringify(message));
        };
        const emit = json => {
          const msg = JSON.parse(json);
          record(msg);
          if (msg.instance !== instance || msg.target !== 'n1') throw Error('foreign target');
          if (msg.op === 'create' && msg.tag === 'button') {
            const button = document.createElement('button');
            button.onclick = () => dispatch('event', {target:'n1', type:'activate'});
            document.body.append(button);
          } else if (msg.op === 'text') document.querySelector('button').textContent = msg.value;
          else throw Error('unexpected operation');
        };
        const guest = await TeaVM.wasmGC.load(wasm, {installImports(i) { i.jwebmp = {emit}; }});
        guest.exports.main([]);
        dispatch('mount');
        window.finishTrace = () => {
          for (const op of ['suspend', 'resume', 'dispose']) dispatch(op);
          return window.trace;
        };
      }, createHash('sha256').update(files.get('package.json')).digest('hex'));
      await page.getByRole('button', {name:'Count 0'}).click({timeout:5000});
      assert.equal(await page.locator('button').textContent(), 'Count 1');
      assert.deepEqual(await page.evaluate(() => window.finishTrace()), contract('counter.transcript'));
      assert.deepEqual(errors, []);
      console.log(engine.name(), browser.version(), 'PASS HTTP, SHA-256, mount, click, suspend, resume, dispose');
    } finally {
      await browser.close();
    }
  }
} finally {
  server.close();
}
