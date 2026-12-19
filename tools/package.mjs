import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, lstatSync } from 'node:fs';
import { join, basename, delimiter } from 'node:path';
import assert from 'node:assert/strict';

const read = path => readFileSync(path);
const json = path => JSON.parse(read(path));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const lock = json('tools/teavm-0.16.0.json');

export function checkClasspath(classpath) {
  for (const [file, expected] of Object.entries(lock.componentClasses)) {
    assert.equal(digest(read(join('renderer/target/classes', file))), expected, file);
  }
  const jars = classpath.split(delimiter).filter(path => path.endsWith('.jar')
    && !['wasm-counter-1.0.0-SNAPSHOT.jar', 'wasm-renderer-1.0.0-SNAPSHOT.jar'].includes(basename(path)));
  const actual = jars.map(path => basename(path)).sort();
  assert.deepEqual(actual, Object.keys(lock.dependencies), 'Unexpected browser dependencies');
  for (const path of jars) {
    assert.equal(digest(read(path)), lock.dependencies[basename(path)], basename(path));
  }
}

export function checkImports(bytes) {
  const module = new WebAssembly.Module(bytes);
  const imports = WebAssembly.Module.imports(module).map(({module, name, kind}) =>
    [module, name, kind]).sort();
  assert.deepEqual(imports, lock.imports, 'Unapproved Wasm imports');
  // TeaVM exposes the callable JavaScript wrappers via Wasm globals.
  for (const name of ['main', 'jwebmpDispatch', 'jwebmpEvent', 'jwebmpEnvironment', 'jwebmpNeedsFrame']) {
    assert(WebAssembly.Module.exports(module).some(e => e.kind === 'global' && e.name === name), name);
  }
}

function exact(directory, expected) {
  assert.deepEqual(readdirSync(directory).sort(), [...expected].sort(), directory);
  for (const name of expected) assert(!lstatSync(join(directory, name)).isSymbolicLink());
}

export function assemble(root = 'src/plugin', compiler = 'compiler/target/compiler') {
  exact(root, ['descriptor.json', 'assets']);
  exact(compiler, ['plugin.wasm', 'plugin.wasm-runtime.js']);
  const descriptor = json(join(root, 'descriptor.json'));
  const {id, version, assets} = descriptor;
  exact(join(root, 'assets'), assets);
  const files = new Map();
  const add = (name, directory) => {
    const bytes = read(join(directory, name));
    files.set(name, bytes);
    return digest(bytes);
  };
  const manifest = {
    abi: '1.3', id, version,
    module: add('plugin.wasm', compiler),
    runtime: add('plugin.wasm-runtime.js', compiler),
    assets: {}, imports: ['jwebmp.emit'], capabilities: ['ui.render', 'ui.events']
  };
  assert.equal(manifest.runtime, lock.runtime, 'TeaVM runtime mismatch');
  checkImports(files.get('plugin.wasm'));
  for (const asset of assets.sort()) {
    assert(/^[a-z0-9][a-z0-9_-]{0,63}\.(json|png|woff2)$/.test(asset), asset);
    manifest.assets[asset] = add('assets/' + asset, root);
  }
  const bytes = Buffer.from(JSON.stringify(manifest, null, 2) + '\n');
  assert(bytes.length <= 32768);
  files.set('package.json', bytes);
  assert([...files.values()].reduce((n, f) => n + f.length, 0) <= 16 * 1024 * 1024);
  return files;
}

export function stage(files, dir) {
  mkdirSync(join(dir, 'assets'), {recursive: true});
  for (const [name, bytes] of files) writeFileSync(join(dir, name), bytes);
  exact(dir, ['package.json', 'plugin.wasm', 'plugin.wasm-runtime.js', 'assets']);
  exact(join(dir, 'assets'), Object.keys(json(join(dir, 'package.json')).assets));
  console.log('Package SHA-256', digest(files.get('package.json')));
}
