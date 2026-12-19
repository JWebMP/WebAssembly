import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';

// Build independently of any plugin package. Only the reviewed compiler output is eligible.
export function buildHost() {
  const lock = JSON.parse(readFileSync('tools/teavm-0.16.0.json'));
  const runtime = readFileSync('compiler/target/compiler/plugin.wasm-runtime.js');
  assert.equal(createHash('sha256').update(runtime).digest('hex'), lock.runtime);
  const bootstrap = readFileSync('host/worker.js', 'utf8');
  const policy = 'const approvedImports = ' + JSON.stringify(lock.imports) + ';';
  mkdirSync('compiler/target/host', {recursive:true});
  writeFileSync('compiler/target/host/worker.js', [runtime.toString(), policy, bootstrap].join('\n;\n'));
}
