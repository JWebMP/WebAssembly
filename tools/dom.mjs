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
  ['focus', []],
  ['prop', ['name', 'value']]
]);
const inputEvents = new Map([['input', 'input'], ['submit', 'keydown']]);
const tags = new Set(['div', 'span', 'button', 'ul', 'li']);
const attributes = new Set(['title', 'aria-label']);
const buttons = new Set(['button', 'wa-button']);
const svgNS = 'http://www.w3.org/2000/svg';
const svgChildren = new Set(['g', 'circle', 'line', 'text']);
const coordinates = new Map([
  ['circle', ['cx', 'cy', 'r']],
  ['line', ['x1', 'x2', 'y1', 'y2', 'stroke-width']],
  ['text', ['x', 'y']]
]);
const hexColor = /^#[0-9a-fA-F]{6}$/;

// Null removes a permitted attribute. Never pass a free-form URL, CSS or transform to SVG.
function svgAttribute(tag, name, value) {
  if (name === 'fill' || name === 'stroke') {
    return value === null || value === 'none' || value === 'currentColor' || hexColor.test(value);
  }
  if (coordinates.get(tag)?.includes(name)) {
    return value === null || /^(?:0|[1-9][0-9]?|100)$/.test(value);
  }
  if (tag === 'svg') {
    if (name === 'viewBox') return value === null || value === '0 0 100 100';
    if (name === 'role') return value === null || value === 'img';
    return name === 'aria-label';
  }
  if (tag === 'g' && name === 'transform') {
    if (value === null) return true;
    const match = /^rotate\((0|[1-9][0-9]{0,2}) 50 50\)$/.exec(value);
    return match && Number(match[1]) <= 360;
  }
  return tag === 'text' && name === 'text-anchor' && (value === null || value === 'middle');
}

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
  check((abi === '1.1' || abi === '1.3') && !signal?.aborted);
  const operations = abi === '1.3' ? interactive : fields;
  check(typeof instance === 'string' && /^[a-f0-9]{32}$/.test(instance));
  check(root.isConnected && root.childNodes.length === 0);
  const document = root.ownerDocument;
  const mount = root.parentNode;
  let focusRequest;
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
      buttons.has(element.localName) && type === 'activate' ? 'click' : null;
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
      const parent = lookup(msg.parent);
      const container = parent.element;
      const insideSvg = container.namespaceURI === svgNS;
      if (insideSvg) {
        check(abi === '1.3' && ['svg', 'g'].includes(container.localName) && svgChildren.has(msg.tag));
      } else {
        check(!['span', 'button', 'wa-button', 'input'].includes(container.localName));
        check(tags.has(msg.tag) || (abi === '1.3' && ['input', 'wa-button', 'svg'].includes(msg.tag)));
      }
      check(![...container.childNodes].some(node => node.nodeType === 3));
      if (msg.tag === 'wa-button') check(document.defaultView.customElements.get('wa-button'));
      const element = insideSvg || msg.tag === 'svg' ?
        document.createElementNS(svgNS, msg.tag) : document.createElement(msg.tag);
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
      case 'prop':
        check(element.localName === 'wa-button' && name === 'variant');
        check(value === null || value === 'brand' || value === 'neutral');
        element.variant = value ?? 'neutral';
        break;
      case 'value':
        check(element.localName === 'input' && validValue(value));
        // Check scope, type and value before considering the browser's newer draft.
        if (hasPendingInput?.(target, record.listeners?.get('input')?.token)) break;
        record.acceptedValue = value;
        if (element.value !== value) element.value = value;
        break;
      case 'focus':
        check(element.localName === 'input' || buttons.has(element.localName));
        focusRequest = record;
        if (element.localName === 'wa-button') {
          // A newly connected Web Awesome button has no inner control until its first render.
          element.updateComplete.then(() => {
            if (focusRequest === record && mounted() && nodes.get(target) === record && attached(record)) {
              element.focus({preventScroll: true});
            }
          });
        } else element.focus({preventScroll: true});
        break;
      case 'text':
        check(element.localName !== 'input');
        check(element.namespaceURI !== svgNS || element.localName === 'text');
        checkText(value);
        check(!element.childElementCount);
        element.textContent = value;
        break;
      case 'attr':
        if (value !== null) checkText(value);
        if (element.namespaceURI === svgNS) {
          check(svgAttribute(element.localName, name, value));
        } else if (abi === '1.3' && element.localName === 'div' && name === 'dir') {
          check(value === null || value === 'rtl' || value === 'ltr');
        } else {
          check(attributes.has(name));
        }
        if (value === null) element.removeAttribute(name);
        else element.setAttribute(name, value);
        break;
      case 'style':
        check(element.namespaceURI !== svgNS && name === 'color');
        if (value === null) element.style.removeProperty(name);
        else {
          check(typeof value === 'string' && hexColor.test(value));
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
