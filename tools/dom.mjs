const fields = new Map([
  ['create', ['parent', 'tag']],
  ['text', ['value']],
  ['attr', ['name', 'value']],
  ['style', ['name', 'value']],
  ['move', ['parent', 'before']],
  ['remove', []]
]);
const interactive = new Map([...fields,
  ['listen', ['type', 'token']],
  ['value', ['value']],
  ['focus', []]
]);
const inputEvents = new Map([['input', 'input'], ['submit', 'keydown']]);
const tags = new Set(['div', 'span', 'button', 'ul', 'li']);
const attributes = new Set(['title', 'aria-label']);

function check(condition) {
  if (!condition) throw new Error('Invalid render operation');
}

function checkText(value) {
  check(typeof value === 'string' && value.length <= 8192 &&
    value.isWellFormed() && [...value].length <= 4096);
}

function validValue(value) {
  return typeof value === 'string' && value.length <= 256 && value.isWellFormed() && !/[\r\n]/.test(value);
}

/** Bind to one host-provided mount. Never resolve a guest key through a DOM selector. */
export function createRenderer(root, instance, {abi = '1.1', onEvent, signal, hasPendingInput} = {}) {
  check((abi === '1.1' || abi === '1.2') && !signal?.aborted);
  const operations = abi === '1.2' ? interactive : fields;
  check(typeof instance === 'string' && /^[a-f0-9]{32}$/.test(instance));
  check(root.isConnected && root.childNodes.length === 0);
  const document = root.ownerDocument;
  const mount = root.parentNode;
  const nodes = new Map([['root', {element: root}]]);

  function mounted() {
    return !signal?.aborted && root.isConnected && root.ownerDocument === document && root.parentNode === mount;
  }

  function attached(record) {
    // Check every edge, since another owner could have moved an entire branch.
    for (let r = record; r.parent; r = r.parent) {
      if (r.element.parentNode !== r.parent.element) return false;
    }
    return true;
  }

  function lookup(key) {
    const record = nodes.get(key);
    check(record && attached(record));
    return record;
  }

  function release(key, record) {
    for (const [event, fn] of record.listeners ?? []) record.element.removeEventListener(event, fn);
    nodes.delete(key);
  }

  signal?.addEventListener('abort', () => {
    for (const [key, record] of nodes) release(key, record);
  }, {once: true});

  function listen(record, {target, type, token}) {
    const {element} = record;
    const event = element.localName === 'input' ? inputEvents.get(type) :
      element.localName === 'button' && type === 'activate' ? 'click' : null;
    check(event && typeof onEvent === 'function');
    check(token === null || (typeof token === 'string' && /^[1-9][0-9]{0,8}$/.test(token)));
    const listeners = record.listeners ??= new Map();
    const previous = listeners.get(event);
    if (previous) {
      element.removeEventListener(event, previous);
      listeners.delete(event);
    }
    if (token === null) return;

    // A native button click covers pointer, Enter and Space exactly once.
    const handler = e => {
      if (!e.isTrusted || e.target !== element || !mounted() || !attached(record) ||
          nodes.get(target) !== record || listeners.get(event) !== handler) return;
      if (type === 'submit') {
        if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        if (e.repeat) return;
      }
      const value = type === 'activate' ? '' : element.value;
      if (!validValue(value)) {
        element.value = record.acceptedValue ?? '';
        return;
      }
      if (type === 'input') record.acceptedValue = value;
      onEvent({target, type, value, token});
    };
    handler.token = token;
    listeners.set(event, handler);
    element.addEventListener(event, handler);
  }

  return function apply(msg) {
    check(mounted());
    check(msg && Object.getPrototypeOf(msg) === Object.prototype);
    const extra = operations.get(msg.op);
    check(extra && Reflect.ownKeys(msg).length === 4 + extra.length);
    for (const key of ['abi', 'instance', 'op', 'target', ...extra]) {
      check(Object.hasOwn(msg, key));
    }
    const {op, target, value, name} = msg;
    check(msg.abi === abi && msg.instance === instance);
    check(typeof target === 'string' && /^n[1-9][0-9]{0,5}$/.test(target));

    if (op === 'create') {
      check(!nodes.has(target) && nodes.size <= 1024);
      check(tags.has(msg.tag) || (abi === '1.2' && msg.tag === 'input'));
      const parent = lookup(msg.parent);
      check(!['span', 'button', 'input'].includes(parent.element.localName));
      check(![...parent.element.childNodes].some(node => node.nodeType === 3));
      const element = document.createElement(msg.tag);
      if (msg.tag === 'button') element.type = 'button';
      if (msg.tag === 'input') element.type = 'text';
      element.dataset.key = target;
      parent.element.append(element);
      nodes.set(target, {element, parent});
      return;
    }

    const record = lookup(target);
    const {element, parent} = record;
    switch (op) {
      case 'listen':
        listen(record, msg);
        break;
      case 'value':
        check(element.localName === 'input' && validValue(value));
        // Check scope, type and value before considering the browser's newer draft.
        if (hasPendingInput?.(target, record.listeners?.get('input')?.token)) break;
        record.acceptedValue = value;
        if (element.value !== value) element.value = value;
        break;
      case 'focus':
        check(element.localName === 'input' || element.localName === 'button');
        element.focus({preventScroll: true});
        break;
      case 'text':
        check(element.localName !== 'input');
        checkText(value);
        check(!element.childElementCount);
        element.textContent = value;
        break;
      case 'attr':
        check(attributes.has(name));
        if (value === null) element.removeAttribute(name);
        else {
          checkText(value);
          element.setAttribute(name, value);
        }
        break;
      case 'style':
        check(name === 'color');
        if (value === null) element.style.removeProperty(name);
        else {
          check(typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value));
          element.style.setProperty(name, value);
        }
        break;
      case 'move': {
        check(lookup(msg.parent) === parent && msg.before !== target);
        const sibling = msg.before === null ? null : lookup(msg.before);
        check(!sibling || sibling.parent === parent);
        const container = parent.element;
        const before = sibling?.element ?? null;
        if (element.nextSibling === before) return;
        if (container.moveBefore) container.moveBefore(element, before);
        else {
          const focused = element.getRootNode().activeElement;
          container.insertBefore(element, before);
          if (focused && element.contains(focused)) focused.focus({preventScroll: true});
        }
        break;
      }
      case 'remove':
        for (const [id, child] of nodes) {
          // Follow registered ownership even if a descendant was detached by the host.
          for (let r = child; r; r = r.parent) {
            if (r === record) {
              release(id, child);
              break;
            }
          }
        }
        element.remove();
        break;
    }
  };
}
