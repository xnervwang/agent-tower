// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Plugins dialog that /plugin install opens, as Claude Code's panel opens it (media/claude-extras.js takeInstall(),
 * installAsked(), installStep()): once the plugins to install are listed, the Plugins tab with the plugin's name in the
 * search and that plugin's install step open, where it asks whom to install it for; with --marketplace and a source that
 * is not added, the step that asks to trust that source, whose answer adds it and goes on to the install step; and the
 * boxes that say why a plugin cannot be installed from there, with Refresh and try again where the marketplace may have
 * it. The names are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../media/claude-extras.js');

function makeDocument() {
  const docListeners = { capture: {}, bubble: {} };
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.childNodes = [];
      this.parentNode = null;
      this.attrs = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.hidden = false;
      this.title = '';
      this.disabled = false;
      this.value = '';
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    appendChild(n) { this.append(n); return n; }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    focus() { doc.activeElement = this; }
    setSelectionRange() {}
    all(test, out = []) { for (const c of this.childNodes) { if (test(c)) out.push(c); c.all(test, out); } return out; }
    matcher(sel) { return sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase(); }
    querySelectorAll(sel) { return this.all(this.matcher(sel)); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    /* Fires an event at this node: the document's capture listeners, then this node and its parents, then the
       document's bubbling ones, as a browser does. */
    fire(type, extra = {}) {
      const ev = Object.assign({ type, target: this, stopped: false, defaultPrevented: false, stopPropagation() { this.stopped = true; }, preventDefault() { this.defaultPrevented = true; } }, extra);
      for (const fn of docListeners.capture[type] || []) fn(ev);
      for (let n = this; n && !ev.stopped; n = n.parentNode) for (const fn of n.listeners[type] || []) fn(ev);
      if (!ev.stopped) for (const fn of docListeners.bubble[type] || []) fn(ev);
      return ev;
    }
  }
  const doc = {
    createElement: (t) => new Node(t),
    createElementNS: (ns, t) => new Node(t),
    createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; (m[k] = m[k] || []).push(fn); },
    removeEventListener: (k, fn, capture) => { const m = capture ? docListeners.capture : docListeners.bubble; m[k] = (m[k] || []).filter((x) => x !== fn); },
    activeElement: null,
  };
  doc.body = new Node('body');
  return doc;
}

/* The part on a page of its own, with what it posted. */
function page() {
  const doc = makeDocument();
  global.document = doc;
  global.requestAnimationFrame = (fn) => { fn(); return 0; };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  doc.body.dataset.cwd = '/w';
  const posted = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input: el('textarea'), modelBtn: el('button'), now: () => Date.now(),
    mode: () => 'default', openLink: () => {}, notice: () => {} });
  const cover = () => doc.body.querySelector('.cl-cover');
  const asks = () => posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'plugins');
  const ops = () => posted.filter((m) => m.type === 'claudeOp');
  /* Answers the dialog's last read with the installed plugins and marketplaces of `data`, then with its plugins to
     install, as the host answers in two. */
  const lists = (data, { again = false } = {}) => {
    const ask = asks().pop();
    cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: ask.seq, state: 'ready', ...(again ? { again: true } : {}), more: true,
      data: { installed: data.installed || [], available: [], marketplaces: data.marketplaces || [], can: {} } });
    cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: ask.seq, state: 'more', data: { available: data.available || [] } });
  };
  const answer = (op, fields) => cl.onMessage({ type: 'claudeOpDone', seq: op.seq, kind: op.kind, ...fields });
  return { doc, cl, posted, cover, lists, ops, answer };
}
const settle = () => new Promise((r) => setImmediate(r));
/* The words of `n`, its texts one after another with a space between, as the page shows them on lines of their own. */
const leaves = (n, out = []) => { if (n.tagName === '#TEXT') { if (n._text.trim()) out.push(n._text.trim()); } else { if (n._text && n._text.trim()) out.push(n._text.trim()); for (const c of n.childNodes) leaves(c, out); } return out; };
const flat = (n) => (n ? leaves(n).join(' ').replace(/\s+/g, ' ').trim() : null);
const tabOf = (p) => { const t = p.cover().querySelectorAll('.cl-tab').find((b) => b.classList.contains('active')); return t ? t.dataset.tab : ''; };
const search = (p) => { const s = p.cover().querySelector('.cl-search'); return s ? s.value : null; };
const rowOf = (p, id) => p.cover().querySelectorAll('.cl-plugin').find((li) => li.dataset.availableId === id);
const scopeStep = (p, id) => { const r = rowOf(p, id); const s = r && r.querySelector('.cl-scope-step'); return s ? s.querySelectorAll('.cl-option-label').map((x) => x.textContent) : null; };
const box = (p) => { const b = p.cover().querySelector('.cl-subbox'); return b ? { title: flat(b.querySelector('.cl-subtitle')), text: flat(b), buttons: b.querySelectorAll('button').map((x) => x.textContent) } : null; };
const press = (root, words) => { const b = root.querySelectorAll('button').find((x) => x.textContent === words); assert.ok(b, `a button "${words}"`); b.fire('click'); };

const MARKETS = [{ name: 'example-market', source: 'github', path: 'example-org/example-market' }];
const WIDGET = { id: 'demo-widget@example-market', name: 'demo-widget', description: 'A made-up widget', marketplace: 'example-market', installCount: 12 };
const OTHER = { id: 'other-tool@example-market', name: 'other-tool', description: 'Another one', marketplace: 'example-market' };
const SCOPES = ['Install for you', 'Install for this project', 'Install locally'];

test('<plugin>@<marketplace> opens that plugin\'s install step once the plugins to install are listed', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceName: 'example-market' } });
  const ask = p.posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'plugins').pop();
  p.cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: ask.seq, state: 'ready', more: true, data: { installed: [], available: [], marketplaces: MARKETS, can: {} } });
  assert.equal(flat(p.cover().querySelector('.cl-help')), 'Loading available plugins\u2026');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: ask.seq, state: 'more', data: { available: [WIDGET, OTHER] } });
  assert.equal(tabOf(p), 'plugins');
  assert.equal(search(p), 'demo-widget');
  assert.deepEqual(scopeStep(p, WIDGET.id), SCOPES);
  assert.equal(rowOf(p, OTHER.id), undefined, 'the search keeps the other plugin out');
  const forYou = rowOf(p, WIDGET.id).querySelector('.cl-scope-step').querySelectorAll('.cl-option').find((b) => b.querySelector('.cl-option-label').textContent === 'Install for you');
  forYou.fire('click');
  const op = p.ops().pop();
  assert.deepEqual([op.kind, op.id, op.scope], ['pluginInstall', WIDGET.id, 'user']);
});

test('--marketplace <source> of a marketplace added goes to the install step; of one not added asks to trust it first', async () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceSource: 'https://github.com/Example-Org/example-market.git' } });
  p.lists({ marketplaces: MARKETS, available: [WIDGET] });
  assert.deepEqual(scopeStep(p, WIDGET.id), SCOPES);

  const q = page();
  q.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceSource: 'example-org/example-market' } });
  q.lists({ marketplaces: [], available: [] });
  const step = q.cover().querySelector('.cl-market-trust');
  assert.equal(flat(step), 'Installing plugin demo-widget requires adding a new marketplace source: example-org/example-market Plugins from this source can run code on your computer, '
    + 'with access to your files and shell. Only continue if you trust it. Trust marketplace and continue Cancel');
  assert.equal(q.cover().querySelector('.cl-search'), null, 'the step takes the place of the search and the lists');
  press(step, 'Trust marketplace and continue');
  assert.equal(flat(q.cover().querySelector('.cl-help')), 'Adding marketplace\u2026');
  const add = q.ops().pop();
  assert.deepEqual([add.kind, add.source, add.fromLink], ['marketAdd', 'example-org/example-market', true]);
  q.answer(add, { ok: true, data: { installed: [], marketplaces: MARKETS } });
  await settle();
  q.lists({ marketplaces: MARKETS, available: [WIDGET] }, { again: true });
  assert.deepEqual(scopeStep(q, WIDGET.id), SCOPES);

  const r = page();
  r.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceSource: 'example-org/elsewhere' } });
  r.lists({ marketplaces: [], available: [] });
  press(r.cover().querySelector('.cl-market-trust'), 'Cancel');
  assert.equal(r.cover().querySelector('.cl-market-trust'), null);
  assert.ok(r.cover().querySelector('.cl-search'), 'Cancel leaves the Plugins tab as it is');
});

test('a plugin that cannot be installed from there says why', async () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceName: 'nowhere-market' } });
  p.lists({ marketplaces: MARKETS, available: [WIDGET] });
  assert.deepEqual(box(p), { title: "This marketplace isn't added.", text: "This marketplace isn't added. nowhere-market Add it on the Marketplaces tab, then install the plugin. Close", buttons: ['Close'] });

  const q = page();
  q.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget', marketplaceName: 'example-market' } });
  q.lists({ installed: [{ id: WIDGET.id, name: 'demo-widget', marketplace: 'example-market', scope: 'user', enabled: true }], marketplaces: MARKETS, available: [] });
  assert.deepEqual(box(q), { title: 'This plugin is already installed.', text: "This plugin is already installed. demo-widget It's in your Installed list. Show it Cancel", buttons: ['Show it', 'Cancel'] });

  const r = page();
  r.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'new-widget', marketplaceName: 'example-market' } });
  r.lists({ marketplaces: MARKETS, available: [WIDGET] });
  assert.deepEqual(box(r).buttons, ['Refresh and try again', 'Cancel']);
  assert.equal(box(r).title, 'This plugin isn\u2019t in your copy of "example-market".'.replace('\u2019', "'"));
  press(r.cover().querySelector('.cl-subbox'), 'Refresh and try again');
  assert.equal(flat(r.cover().querySelector('.cl-help')), 'Refreshing the marketplace\u2026');
  const refresh = r.ops().pop();
  assert.deepEqual([refresh.kind, refresh.name], ['marketRefresh', 'example-market']);
  r.answer(refresh, { ok: true, data: { installed: [], marketplaces: MARKETS } });
  await settle();
  r.lists({ marketplaces: MARKETS, available: [WIDGET, { ...WIDGET, id: 'new-widget@example-market', name: 'new-widget' }] }, { again: true });
  assert.deepEqual(scopeStep(r, 'new-widget@example-market'), SCOPES, 'once refreshed, the plugin found goes to its install step');

  const s = page();
  s.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'new-widget', marketplaceName: 'example-market' } });
  s.lists({ marketplaces: MARKETS, available: [WIDGET] });
  press(s.cover().querySelector('.cl-subbox'), 'Refresh and try again');
  s.answer(s.ops().pop(), { ok: true, data: { installed: [], marketplaces: MARKETS } });
  await settle();
  s.lists({ marketplaces: MARKETS, available: [WIDGET] }, { again: true });
  assert.deepEqual(box(s), { title: 'This plugin isn\'t in "example-market".', text: 'This plugin isn\'t in "example-market". new-widget The marketplace doesn\'t list a plugin by that name, even after a refresh. Close', buttons: ['Close'] });
});

test('a plugin named without a marketplace is looked for in the search, and nothing more', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins', install: { pluginName: 'demo-widget' } });
  p.lists({ marketplaces: MARKETS, available: [WIDGET, OTHER] });
  assert.equal(search(p), 'demo-widget');
  assert.equal(scopeStep(p, WIDGET.id), null);
  assert.equal(box(p), null);
});
