'use strict';

// Dedicated classic worker. Only the host can send the initial verified buffers.
const encoder = new TextEncoder();
let guest, instance, transport, seq = 0, busy = false, batch, size;

function check(ok) {
  if (!ok) throw new Error('Worker protocol violation');
}

function emit(raw) {
  check(batch && batch.length < 256 && typeof raw === 'string' && raw.length <= 32768);
  const bytes = encoder.encode(raw).length;
  size += bytes;
  check(bytes <= 32768 && size <= 1024 * 1024);
  batch.push(raw);
}

function installImports(imports) {
  // The reviewed ABI only needs a string identity converter and array length.
  // Never compile guest-provided function bodies or resolve arbitrary properties.
  const jso = imports.teavmJso;
  const identity = value => value;
  jso.createFunction1 = (name, body) => {
    check(name === 'str' && body === 'return str;');
    return identity;
  };
  jso.callFunction1 = (fn, value) => {
    check(fn === identity && typeof value === 'string');
    return value;
  };
  jso.getProperty = (object, name) => {
    check(name === 'length' && Array.isArray(object));
    return object.length;
  };
  const createClass = jso.createClass;
  jso.createClass = (name, ...args) => {
    check(name === null || (typeof name === 'string' && /^[A-Z][A-Za-z0-9]{0,63}$/.test(name)));
    // Do not pass guest-selected identifiers to the runtime's class factory.
    return createClass(name === null ? null : 'Plugin', ...args);
  };
  const defineStaticMethod = jso.defineStaticMethod;
  jso.defineStaticMethod = (target, name, ...args) => {
    check(name === 'main' || name === 'jwebmpDispatch' || name === 'jwebmpEvent' ||
      name === 'jwebmpEnvironment' || name === 'jwebmpNeedsFrame');
    return defineStaticMethod(target, name, ...args);
  };
  imports.jwebmp = {emit};
}

async function start({wasm}) {
  const module = await WebAssembly.compile(wasm);
  const actual = WebAssembly.Module.imports(module).map(({module, name, kind}) => [module, name, kind]).sort();
  check(JSON.stringify(actual) === JSON.stringify(approvedImports));
  guest = await TeaVM.wasmGC.load(wasm, {installImports, noAutoImports:true});
  guest.exports.main([]);
}

self.onmessage = async ({data}) => {
  try {
    check(!busy && data.seq === seq + 1);
    busy = true;
    if (seq === 0) {
      check(data.op === 'mount' && /^[a-f0-9]{32}$/.test(data.instance));
      check(typeof data.transport === 'boolean');
      transport = data.transport;
      instance = data.instance;
      await start(data);
    } else {
      check((data.op === 'update' || data.op === 'event' || data.op === 'frame') && data.instance === instance);
    }
    check(Number.isInteger(data.elapsed) && data.elapsed >= 0 && data.elapsed <= 2147483647);
    check(typeof data.reduced === 'boolean' && ['ltr','rtl'].includes(data.direction));
    guest.exports.jwebmpEnvironment(data.elapsed, data.reduced ? 1 : 0, data.direction);
    batch = [];
    size = 0;
    if (data.projection !== undefined) {
      const value = data.projection;
      check(transport && data.op === 'update' && typeof value === 'string' && value.length > 0 &&
        value.length <= 262144 && value.isWellFormed() && !/[\x00-\x1f]/.test(value) &&
        encoder.encode(value).length <= 262144);
      guest.exports.jwebmpDispatch('projection|' + instance + '|' + value);
    } else if (data.op === 'event') {
      const {target, type, token, value} = data.event;
      check(typeof target === 'string' && /^n[1-9][0-9]{0,5}$/.test(target));
      check(typeof token === 'string' && /^[1-9][0-9]{0,8}$/.test(token));
      check(['input','submit','activate'].includes(type) && typeof value === 'string' &&
        value.length <= 256 && value.isWellFormed() && !/[\r\n]/.test(value));
      guest.exports.jwebmpEvent(instance, target, type, token, value);
    } else {
      guest.exports.jwebmpDispatch(JSON.stringify({abi:'1.3', instance, op:data.op}));
    }
    for (const [index, raw] of batch.entries()) {
      if (raw.startsWith('intent|')) {
        check(transport && data.op === 'event' && index === batch.length - 1 && raw.length > 7 &&
          raw.isWellFormed() && !/[\x00-\x1f]/.test(raw) && encoder.encode(raw).length <= 4096);
      }
    }
    self.postMessage({instance, seq:++seq, batch, frame:guest.exports.jwebmpNeedsFrame() === 1});
    batch = undefined;
    busy = false;
  } catch {
    self.postMessage({error:'failed'});
    self.close();
  }
};
