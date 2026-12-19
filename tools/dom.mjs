const fields = new Map([
  ['create', ['parent', 'tag']],
  ['text', ['value']],
  ['attr', ['name', 'value']],
  ['style', ['name', 'value']],
  ['move', ['parent', 'before']],
  ['remove', []]
]);
const tags = new Set(['div', 'span', 'button', 'ul', 'li']);
const attributes = new Set(['title', 'aria-label']);

function check(condition) {
  if (!condition) throw new Error('Invalid render operation');
}

function checkText(value) {
  check(typeof value === 'string' && value.length <= 8192 &&
    value.isWellFormed() && [...value].length <= 4096);
}

/** Bind to one host-provided mount. Never resolve a guest key through a DOM selector. */
export function createRenderer(root, instance) {
  check(typeof instance === 'string' && /^[a-f0-9]{32}$/.test(instance));
  check(root.isConnected && root.childNodes.length === 0);
  const document = root.ownerDocument;
  const mount = root.parentNode;
  const nodes = new Map([['root', {element: root}]]);

  function lookup(key) {
    const record = nodes.get(key);
    check(record);
    // Check every edge, since another owner could have moved an entire branch.
    for (let r = record; r.parent; r = r.parent) {
      check(r.element.parentNode === r.parent.element);
    }
    return record;
  }

  return function apply(msg) {
    check(root.isConnected && root.ownerDocument === document && root.parentNode === mount);
    check(msg && Object.getPrototypeOf(msg) === Object.prototype);
    const extra = fields.get(msg.op);
    check(extra && Reflect.ownKeys(msg).length === 4 + extra.length);
    for (const key of ['abi', 'instance', 'op', 'target', ...extra]) {
      check(Object.hasOwn(msg, key));
    }
    const {op, target, value, name} = msg;
    check(msg.abi === '1.1' && msg.instance === instance);
    check(typeof target === 'string' && /^n[1-9][0-9]{0,5}$/.test(target));

    if (op === 'create') {
      check(!nodes.has(target) && tags.has(msg.tag) && nodes.size <= 1024);
      const parent = lookup(msg.parent);
      check(!['span', 'button'].includes(parent.element.localName));
      check(![...parent.element.childNodes].some(node => node.nodeType === 3));
      const element = document.createElement(msg.tag);
      if (msg.tag === 'button') element.type = 'button';
      element.dataset.key = target;
      parent.element.append(element);
      nodes.set(target, {element, parent});
      return;
    }

    const {element, parent} = lookup(target);
    switch (op) {
      case 'text':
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
          if (element.contains(child.element)) nodes.delete(id);
        }
        element.remove();
        break;
    }
  };
}
