import {createRenderer} from '../tools/dom.mjs';

const runtimeDigest = '4fa1e0e0d686cc6e0a0d111e606cb876f7168bd695d9e3d639e7d5684453089b';
const mounts = new WeakMap();
const decoder = new TextDecoder('utf-8', {fatal:true});
const encoder = new TextEncoder();
const maxBytes = 16 * 1024 * 1024;

function requireValid(ok) {
  if (!ok) throw new Error('Plugin admission or protocol failed');
}

async function verifiedBytes(url, expected, mime, limit, signal) {
  requireValid(typeof expected === 'string' && /^[a-f0-9]{64}$/.test(expected));
  const response = await fetch(url, {signal, credentials:'omit', mode:'same-origin', redirect:'error'});
  const type = response.headers.get('Content-Type')?.split(';')[0].trim();
  requireValid(response.status === 200 && response.body && mime.includes(type));
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.length;
      requireValid(size <= limit);
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  requireValid(Array.from(hash, b => b.toString(16).padStart(2,'0')).join('') === expected);
  return bytes;
}

// Approval is a trusted host input. A package cannot supply its own trust root.
async function load(approval, signal) {
  const {id, version, manifest, module, runtime} = approval;
  requireValid(typeof id === 'string' && id.length <= 96 && /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/.test(id));
  requireValid(typeof version === 'string' && version.length <= 48 &&
    /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(version));
  requireValid(runtime === runtimeDigest);
  const base = '/packages/' + id + '/';
  const bytes = await verifiedBytes(base + 'package.json', manifest, ['application/json'], 32768, signal);
  const source = decoder.decode(bytes);
  const descriptor = JSON.parse(source);
  // Only the two encoder forms used by the build and conformance fixtures are valid.
  requireValid(source === JSON.stringify(descriptor) || source === JSON.stringify(descriptor, null, 2) + '\n');
  requireValid(Object.keys(descriptor).length === 8 && descriptor.id === id && descriptor.version === version &&
    descriptor.abi === '1.3' && descriptor.module === module && descriptor.runtime === runtime &&
    JSON.stringify(descriptor.imports) === '["jwebmp.emit"]' &&
    JSON.stringify(descriptor.capabilities) === '["ui.render","ui.events"]' &&
    descriptor.assets && Object.getPrototypeOf(descriptor.assets) === Object.prototype);
  const assets = Object.entries(descriptor.assets);
  requireValid(assets.length <= 64);
  let remaining = maxBytes - bytes.length;
  const wasm = await verifiedBytes(base + 'plugin.wasm', module, ['application/wasm'], remaining, signal);
  remaining -= wasm.length;
  for (const [name, hash] of assets) {
    requireValid(/^[a-z0-9][a-z0-9_-]{0,63}\.(json|png|woff2)$/.test(name));
    const mime = {json:'application/json', png:'image/png', woff2:'font/woff2'}[name.split('.')[1]];
    const asset = await verifiedBytes(base + 'assets/' + name, hash, [mime], remaining, signal);
    remaining -= asset.length;
  }
  return {wasm};
}

/** The returned object is the capability. Neither instance IDs nor DOM keys confer access. */
export async function mount(root, approval, {signal, timeoutMs = 10000, onIntent} = {}) {
  requireValid(root?.isConnected && !root.childNodes.length && !mounts.has(root));
  requireValid(Number.isInteger(timeoutMs) && timeoutMs > 0 && timeoutMs <= 30000);
  requireValid(onIntent === undefined || typeof onIntent === 'function');
  signal?.throwIfAborted();
  // A module declaring one empty struct type requires the Wasm GC type system.
  const probe = new Uint8Array([0,97,115,109,1,0,0,0,1,3,1,95,0]);
  requireValid(globalThis.WebAssembly?.validate?.(probe) && typeof Worker === 'function');
  const instance = crypto.randomUUID().replaceAll('-', '');
  const controller = new AbortController();
  const parent = root.parentNode;
  const container = root.ownerDocument.createElement('div');
  let apply;
  function ownsRoot() {
    return root.isConnected && root.parentNode === parent &&
      root.childNodes.length === 1 && root.firstChild === container;
  }
  const queue = [];
  let queuedBytes = 0;
  const observer = new MutationObserver(() => {
    if (!ownsRoot()) close();
  });
  let worker, pending, timer, sequence = 0, closed = false;

  const origin = performance.now();
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let requested = false, suspended = false, frameId = null;

  function cancelFrame() {
    if (frameId !== null) cancelAnimationFrame(frameId);
    frameId = null;
  }

  function schedule() {
    if (closed || suspended || pending || frameId !== null || !requested) return;
    frameId = requestAnimationFrame(timestamp => {
      frameId = null;
      if (closed || suspended || pending || !requested) return;
      send('frame', {}, [], timestamp).catch(close);
    });
  }

  function close() {
    if (closed) return;
    closed = true;
    cancelFrame();
    clearTimeout(timer);
    signal?.removeEventListener('abort', close);
    observer.disconnect();
    for (const item of queue) item.reject?.(new Error('Plugin instance terminated'));
    queue.length = 0;
    controller.abort();
    worker?.terminate();
    worker = undefined;
    mounts.delete(root);
    container.remove();
    pending?.reject(new Error('Plugin instance terminated'));
    pending = undefined;
  }

  function send(op, payload = {}, transfer = [], timestamp = performance.now()) {
    if (!ownsRoot()) close();
    requireValid(!closed && !pending);
    cancelFrame();
    return new Promise((resolve, reject) => {
      pending = {resolve, reject, op};
      timer = setTimeout(close, timeoutMs);
      try {
        const elapsed = Math.max(0, Math.floor(timestamp - origin));
        requireValid(elapsed <= 2147483647);
        const direction = getComputedStyle(root).direction;
        worker.postMessage({instance, seq:++sequence, op, elapsed, direction,
          reduced:motion.matches, ...payload}, transfer);
      } catch {
        close();
      }
    });
  }

  // One outstanding dispatch. Queue input while the worker is applying the previous gesture.
  function drain() {
    if (closed || suspended || pending || !queue.length) return;
    const item = queue.shift();
    if (item.projection !== undefined) {
      queuedBytes -= item.bytes;
      send('update', {projection:item.projection}).then(item.resolve, item.reject);
    } else {
      send('event', {event:item}).catch(close);
    }
  }

  function onEvent(event) {
    if (closed || suspended) return;
    if (!ownsRoot()) return close();
    const last = queue[queue.length - 1];
    // Only adjacent, unsent edits to the very same registration can supersede each other.
    if (event.type === 'input' && last?.type === 'input' &&
        last.target === event.target && last.token === event.token) {
      queue[queue.length - 1] = event;
    } else {
      if (queue.length >= 64) return close();
      queue.push(event);
    }
    drain();
  }

  const handle = Object.freeze({
    async update(projection) {
      requireValid(this === handle && !closed && !suspended && ownsRoot());
      if (projection === undefined) {
        requireValid(!pending);
        return send('update');
      }
      requireValid(onIntent && typeof projection === 'string' && projection.length > 0 &&
        projection.length <= 262144 && projection.isWellFormed() && !/[\x00-\x1f]/.test(projection));
      const bytes = encoder.encode(projection).length;
      requireValid(bytes <= 262144);
      if (queue.length >= 64 || queuedBytes + bytes > 1048576) {
        close();
        throw new Error('Projection queue full');
      }
      return new Promise((resolve, reject) => {
        queuedBytes += bytes;
        queue.push({projection, bytes, resolve, reject});
        drain();
      });
    },
    suspend() {
      requireValid(this === handle && !closed);
      suspended = true;
      cancelFrame();
      container.inert = true;
    },
    resume() {
      requireValid(this === handle && !closed);
      suspended = false;
      container.inert = false;
      drain();
      schedule();
    },
    dispose() {
      requireValid(this === handle);
      close();
    }
  });
  mounts.set(root, handle);
  signal?.addEventListener('abort', close, {once:true});
  try {
    timer = setTimeout(close, timeoutMs);
    const payload = await load(structuredClone(approval), controller.signal);
    clearTimeout(timer);
    requireValid(!closed && root.isConnected && root.parentNode === parent && !root.childNodes.length);
    root.append(container);
    // Watch only the mount and its ancestors, never the rendered subtree.
    for (let node = root; node; node = node.parentNode ?? node.host) {
      observer.observe(node, {childList:true});
    }
    apply = createRenderer(container, instance, {
      abi:'1.3', onEvent, signal:controller.signal,
      hasPendingInput: (target, token) => queue.some(e =>
        e.type === 'input' && e.target === target && e.token === token)
    });
    worker = new Worker(new URL('./worker.js', import.meta.url));
    worker.onerror = event => {
      event.preventDefault();
      close();
    };
    worker.onmessageerror = close;
    worker.onmessage = ({data}) => {
      try {
        requireValid(ownsRoot() && pending && data?.instance === instance && data.seq === sequence &&
          Object.keys(data).length === 4 && typeof data.frame === 'boolean' && Array.isArray(data.batch) && data.batch.length <= 256);
        let size = 0, intent;
        for (const raw of data.batch) {
          requireValid(typeof raw === 'string' && raw.length <= 32768);
          const length = encoder.encode(raw).length;
          size += length;
          requireValid(length <= 32768 && size <= 1024 * 1024);
          requireValid(!intent);
          if (raw.startsWith('intent|')) {
            requireValid(onIntent && pending.op === 'event' && !suspended && raw.length > 7 &&
              length <= 4096 && raw.isWellFormed() && !/[\x00-\x1f]/.test(raw));
            intent = raw;
          } else {
            apply(JSON.parse(raw));
          }
        }
        requireValid(sequence !== 1 || container.childElementCount > 0);
        // Dispatch only after all operations validate. The trusted host owns authorization.
        if (intent) {
          requireValid(ownsRoot() && !closed && !suspended);
          Promise.resolve(onIntent(intent)).catch(close);
          if (closed) return;
        }
        clearTimeout(timer);
        const {resolve} = pending;
        pending = undefined;
        requested = data.frame;
        resolve();
        drain();
        schedule();
      } catch {
        close();
      }
    };
    await send('mount', {...payload, transport:!!onIntent}, [payload.wasm.buffer]);
    return handle;
  } catch (error) {
    close();
    throw error;
  }
}
