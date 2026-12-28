// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Plugins dialog's "Restart Claude to apply plugin changes" as Claude Code's panel keeps it: for the session, not
 * for the dialog (media/claude-extras.js). It shows while the last reload of the session's plugins failed or did not
 * answer, or after a plugin's options were saved that the program reads only as it starts; closing the dialog and
 * opening it again leaves it. A reload that went takes the first away, a restart (and a new program, 'claudeProgram')
 * takes both away, a refused restart leaves them, and a page loaded again starts without them, as the panel's session
 * does. An Update that changed a plugin shows the line only when the reload after it failed, as the panel reloads
 * then; the engine's answer has what the program said of the update under `update`. Saved options that need a
 * restart have the session's plugins loaded again, as the panel does.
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

/* The part on a page of its own, with what it posted and what it said under the message box. */
function page() {
  const doc = makeDocument();
  global.document = doc;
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
  const input = el('textarea');
  const posted = [];
  const notes = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input, modelBtn: el('button'), now: () => Date.now(),
    mode: () => 'default', openLink: () => {}, notice: (t) => notes.push(t) });
  const ops = () => posted.filter((m) => m.type === 'claudeOp');
  const answer = (op, fields) => cl.onMessage({ type: 'claudeOpDone', seq: op.seq, kind: op.kind, ...fields });
  const cover = () => doc.body.querySelector('.cl-cover');
  return { doc, cl, input, posted, notes, ops, answer, cover };
}
const byClass = (root, cls) => root.querySelector(`.${cls}`);
const settle = () => new Promise((r) => setImmediate(r));

const WP = { id: 'wp@cc', name: 'wp', marketplace: 'cc', version: '1.0.0', scope: 'user', enabled: true, hasUserConfig: true };
const PLUGINS = { installed: [WP], available: [], marketplaces: [{ name: 'cc', source: 'directory', path: '/m' }], can: { update: true, options: true } };
const LINE = 'Restart Claude to apply plugin changes';

/* Opens the Plugins dialog and answers its read with the plugins. */
function openPlugins(p) {
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins' });
  const ask = p.posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'plugins').pop();
  p.cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: ask.seq, state: 'ready', data: PLUGINS });
}
const closeBox = (p) => byClass(p.cover(), 'cl-dialog-head').querySelectorAll('.cl-icon-btn').find((b) => b.title === 'Close').fire('click');
const line = (p) => { const n = p.cover() && byClass(p.cover(), 'cl-restart-text'); return n ? n.textContent : null; };
const rowOf = (p, id) => p.cover().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === id);
const menuPick = (p, label) => {
  rowOf(p, 'wp@cc').querySelectorAll('.cl-icon-btn').find((b) => b.title === 'More actions').fire('click');
  rowOf(p, 'wp@cc').querySelectorAll('.cl-menu-item').find((b) => b.textContent === label).fire('click');
};
const last = (p) => p.ops().slice(-1)[0];
/* A switch the session could not load again: the Reload plugins box over the dialog, and the line. */
async function failedReload(p) {
  openPlugins(p);
  byClass(rowOf(p, 'wp@cc'), 'cl-switch').fire('click');
  p.answer(last(p), { ok: true, data: { ...PLUGINS, installed: [{ ...WP, enabled: false }], reload: { told: 1, failed: 1 } } });
  await settle();
  assert.equal(line(p), LINE);
}
const reopen = (p) => { closeBox(p); assert.equal(p.cover(), null); openPlugins(p); };

test('the line stays with the conversation when the Plugins dialog is closed and opened again', async () => {
  const p = page();
  await failedReload(p);
  reopen(p);
  assert.equal(line(p), LINE, 'still there when the dialog opens again');
  assert.equal(p.cover().querySelectorAll('.cl-subbutton').some((b) => b.textContent === 'Try again'), false, 'the Reload plugins box is the dialog\'s own, gone with it');
});

test('a reload that went takes the line away, and one that failed or did not answer brings it', async () => {
  const p = page();
  await failedReload(p);
  p.cover().querySelectorAll('.cl-subbutton').find((b) => b.textContent === 'Try again').fire('click');
  assert.equal(last(p).kind, 'pluginReload');
  p.answer(last(p), { ok: true, data: { told: 1, failed: 0 } });
  await settle();
  assert.equal(line(p), null, 'gone once the plugins loaded');
  reopen(p);
  assert.equal(line(p), null, 'and not back when the dialog opens again');
  byClass(rowOf(p, 'wp@cc'), 'cl-switch').fire('click');
  p.answer(last(p), { ok: true, data: { ...PLUGINS, reload: { told: 1, failed: 1 } } });
  await settle();
  p.cover().querySelectorAll('.cl-subbutton').find((b) => b.textContent === 'Try again').fire('click');
  p.answer(last(p), { ok: false, error: { message: 'timed out', code: 'timeout' } });
  await settle();
  reopen(p);
  assert.equal(line(p), LINE, 'a reload that did not answer leaves it, as the panel counts it failed');
});

test('options saved that the program reads only as it starts show the line, have the plugins loaded again, and keep the line', async () => {
  const p = page();
  openPlugins(p);
  menuPick(p, 'Configure options');
  assert.equal(last(p).kind, 'pluginOptions');
  p.answer(last(p), { ok: true, data: { schema: { region: { title: 'Region' } }, configured: [], unconfigured: [], inputs: { region: 'eu' } } });
  await settle();
  const region = p.cover().querySelectorAll('.cl-option-input').find((i) => i.dataset.option === 'region');
  region.value = 'us';
  region.fire('input');
  p.cover().querySelectorAll('.cl-action').find((b) => b.textContent === 'Save configuration').fire('click');
  p.answer(last(p), { ok: true, data: { saved: ['region'], needsRestart: true } });
  await settle();
  assert.equal(line(p), LINE);
  const reload = p.ops().find((m) => m.kind === 'pluginReload');
  assert.ok(reload, 'the session\'s plugins are loaded again, as the panel does after such a save');
  p.answer(reload, { ok: true, data: { told: 1, failed: 0 } });
  await settle();
  reopen(p);
  assert.equal(line(p), LINE, 'a reload that went leaves it: the options wait for a new program');
});

test('Update that changed a plugin shows the line only when the reload after it failed, and reads the update from the engine\'s answer', async () => {
  const p = page();
  openPlugins(p);
  menuPick(p, 'Update');
  assert.equal(last(p).kind, 'pluginUpdate');
  p.answer(last(p), { ok: true, data: { ...PLUGINS, reload: { told: 1, failed: 0 }, update: { needsRestart: true, updateOutcome: 'updated' } } });
  await settle();
  assert.deepEqual([line(p), byClass(rowOf(p, 'wp@cc'), 'cl-load-note')], [null, null], 'loaded again, it needs no restart and says nothing under its row');
  menuPick(p, 'Update');
  p.answer(last(p), { ok: true, data: { ...PLUGINS, reload: { told: 1, failed: 1 }, update: { needsRestart: true, updateOutcome: 'updated' } } });
  await settle();
  assert.equal(line(p), LINE, 'not loaded again, it shows the line');
  assert.equal(p.cover().querySelectorAll('.cl-subbutton').some((b) => b.textContent === 'Restart Claude'), true, 'with the Reload plugins box');
  const q = page();
  openPlugins(q);
  menuPick(q, 'Update');
  q.answer(last(q), { ok: true, data: { ...PLUGINS, reload: { told: 1, failed: 0 }, update: { needsRestart: false, updateOutcome: 'skipped', skippedBecause: 'pinned' } } });
  await settle();
  assert.equal(byClass(rowOf(q, 'wp@cc'), 'cl-load-note').textContent, 'wp was not updated because the plugins that use it limit which version it can have.', 'one not updated says why under its row');
});

test('a restart takes the line away; one refused leaves it', async () => {
  const p = page();
  await failedReload(p);
  closeBox(p);
  openPlugins(p);
  assert.equal(line(p), LINE, 'the line is there when the dialog opens again');
  byClass(byClass(p.cover(), 'cl-restart'), 'cl-action').fire('click');
  assert.equal(p.cover(), null, 'the dialog closes at once');
  p.answer(last(p), { ok: false, error: { message: 'Claude Code still runs work in the background in this conversation. Restart it once that has ended, or stop it first.', code: 'busy' } });
  await settle();
  assert.deepEqual(p.notes, ['Couldn’t restart Claude: Claude Code still runs work in the background in this conversation. Restart it once that has ended, or stop it first.']);
  openPlugins(p);
  assert.equal(line(p), LINE, 'a refused restart leaves the line');
  byClass(byClass(p.cover(), 'cl-restart'), 'cl-action').fire('click');
  p.answer(last(p), { ok: true, data: true });
  await settle();
  openPlugins(p);
  assert.equal(line(p), null, 'a restart that happened takes it away');
});

test('a new program for the conversation takes the line away, and a page loaded again starts without it', async () => {
  const p = page();
  await failedReload(p);
  closeBox(p);
  assert.equal(p.cl.handles('claudeProgram'), true);
  p.cl.onMessage({ type: 'claudeProgram' });
  openPlugins(p);
  assert.equal(line(p), null, 'gone once a new program runs the conversation');
  const q = page();
  await failedReload(q);
  const again = page();
  openPlugins(again);
  assert.equal(line(again), null, 'a page loaded again has none, as the panel\'s session after its webview loads again');
});
