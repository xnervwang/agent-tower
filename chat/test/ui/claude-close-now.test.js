// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's Report a problem box and the Plugins dialog's Restart as Claude Code's panel has them
 * (media/claude-extras.js): pressed, each hands its request to the host and closes at once, with no "Sending…" or
 * "Restarting…" left in the dialog. A report that does not go leaves its words for the next time the box opens (the
 * host says why in a notification); Cancel, and Esc on an empty box, forget the words the box opened with; Esc keeps
 * what was typed in a box opened without words after /feedback. A restart that does not happen is said under the
 * message box.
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

/* ---------- Report a problem ---------- */

const FEEDBACK = { offered: true, savesLocally: false, title: 'Feedback', placeholder: 'Describe a problem or an idea (optional)',
  hint: 'Submitting this report will send the entire current conversation to Anthropic.', button: 'Send feedback' };
/* Opens the box: with `words` as typed after /feedback, or bare. */
const openBox = (p, words = '') => p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'feedback', text: words, feedback: FEEDBACK });
const area = (p) => byClass(p.cover(), 'cl-feedback-text');
const type = (p, words) => { const a = area(p); a.value = words; a.fire('input'); };
const sendBtn = (p) => p.cover().querySelectorAll('.cl-action').find((b) => b.textContent === 'Send feedback');
const cancelBtn = (p) => p.cover().querySelectorAll('.cl-action').find((b) => b.textContent === 'Cancel');

test('Send feedback hands the words to the host and closes the box at once, before the host answers', () => {
  const p = page();
  openBox(p);
  type(p, '  the diff stays empty  ');
  sendBtn(p).fire('click');
  assert.equal(p.cover(), null, 'the box is gone as soon as Send feedback is pressed');
  assert.deepEqual(p.ops().map(({ seq, ...m }) => m), [{ type: 'claudeOp', kind: 'feedbackSubmit', text: 'the diff stays empty' }], 'the words, trimmed, as the panel sends them');
  assert.equal(p.doc.body.querySelectorAll('.cl-action').some((b) => /Sending|Saving/.test(b.textContent)), false, 'no Sending… left anywhere');
});

test('Ctrl+Enter in the box does the same', () => {
  const p = page();
  openBox(p, 'it broke');
  area(p).fire('keydown', { key: 'Enter', ctrlKey: true });
  assert.equal(p.cover(), null);
  assert.equal(p.ops().slice(-1)[0].text, 'it broke');
});

test('a report that did not go puts its words back for the next time the box opens, and opens nothing by itself', async () => {
  const p = page();
  openBox(p);
  type(p, 'first try');
  sendBtn(p).fire('click');
  p.answer(p.ops().slice(-1)[0], { ok: false, error: { message: "Couldn't send feedback: offline", code: 'failed' } });
  await settle();
  assert.equal(p.cover(), null, 'the failure opens no box: the host says it in a notification');
  openBox(p);
  assert.equal(area(p).value, 'first try');
  sendBtn(p).fire('click');
  p.answer(p.ops().slice(-1)[0], { ok: true, data: { error: "Couldn't send feedback: offline" } });
  await settle();
  openBox(p);
  assert.equal(area(p).value, 'first try', 'an answer that carries an error is a report that did not go too');
});

test('a report that went leaves no words behind', async () => {
  const p = page();
  openBox(p);
  type(p, 'sent once');
  sendBtn(p).fire('click');
  p.answer(p.ops().slice(-1)[0], { ok: true, data: { feedbackId: 'fb-1', notice: 'Thank you for your report! Feedback ID: fb-1' } });
  await settle();
  openBox(p);
  assert.equal(area(p).value, '');
});

test('Cancel forgets the words the box opened with; Esc keeps what was typed, and on an empty box forgets them too', () => {
  const p = page();
  openBox(p);
  type(p, 'keep me');
  p.input.fire('keydown', { key: 'Escape' });
  assert.equal(p.cover(), null);
  openBox(p);
  assert.equal(area(p).value, 'keep me', 'Esc keeps the words');
  cancelBtn(p).fire('click');
  assert.equal(p.cover(), null);
  openBox(p);
  assert.equal(area(p).value, '', 'Cancel forgot them');
  type(p, 'again');
  p.input.fire('keydown', { key: 'Escape' });
  openBox(p);
  type(p, '');
  p.input.fire('keydown', { key: 'Escape' });
  openBox(p);
  assert.equal(area(p).value, '', 'Esc on an emptied box forgets them');
});

test('a box opened with words typed after /feedback keeps nothing when closed with Esc, and leaves the kept words as they were', () => {
  const p = page();
  openBox(p);
  type(p, 'kept before');
  p.input.fire('keydown', { key: 'Escape' });
  openBox(p, 'typed after the command');
  assert.equal(area(p).value, 'typed after the command');
  p.input.fire('keydown', { key: 'Escape' });
  openBox(p);
  assert.equal(area(p).value, 'kept before');
});

test('the words of a report that did not go stay kept when the box was opened again and closed meanwhile', async () => {
  const p = page();
  openBox(p);
  type(p, 'slow report');
  sendBtn(p).fire('click');
  const op = p.ops().slice(-1)[0];
  openBox(p);
  assert.equal(area(p).value, '', 'nothing kept while the report is on its way');
  p.answer(op, { ok: false, error: { message: "Couldn't send feedback: timed out", code: 'failed' } });
  await settle();
  p.input.fire('keydown', { key: 'Escape' });
  openBox(p);
  assert.equal(area(p).value, 'slow report');
});

/* ---------- the Plugins dialog's Restart ---------- */

const PLUGINS = { installed: [{ id: 'wp@cc', name: 'wp', marketplace: 'cc', version: '1.0.0', scope: 'user', enabled: true }], available: [], marketplaces: [{ name: 'cc', source: 'directory', path: '/m' }] };
/* The Plugins dialog after a switch the session could not load again: the Reload plugins box and the restart line. */
async function pluginsToRestart() {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'plugins' });
  p.cl.onMessage({ type: 'claudeDialog', kind: 'plugins', seq: 1, state: 'ready', data: PLUGINS });
  const row = p.cover().querySelectorAll('.cl-plugin').find((li) => li.dataset.installedId === 'wp@cc');
  byClass(row, 'cl-switch').fire('click');
  p.answer(p.ops().slice(-1)[0], { ok: true, data: { ...PLUGINS, installed: [{ ...PLUGINS.installed[0], enabled: false }], reload: { told: 1, failed: 1 } } });
  await settle();
  assert.equal(byClass(p.cover(), 'cl-restart-text').textContent, 'Restart Claude to apply plugin changes');
  return p;
}

test('Restart on the restart line asks the host to restart Claude and closes the Plugins dialog at once', async () => {
  const p = await pluginsToRestart();
  const sub = p.cover().querySelectorAll('.cl-subbutton').find((b) => b.textContent === 'Cancel');
  sub.fire('click');
  byClass(byClass(p.cover(), 'cl-restart'), 'cl-action').fire('click');
  assert.equal(p.cover(), null, 'the dialog is gone as soon as Restart is pressed');
  assert.equal(p.ops().slice(-1)[0].kind, 'restart');
  assert.equal(p.doc.body.querySelectorAll('.cl-action').some((b) => /Restarting/.test(b.textContent)), false, 'no Restarting… left anywhere');
  p.answer(p.ops().slice(-1)[0], { ok: true, data: true });
  await settle();
  assert.deepEqual([p.cover(), p.notes], [null, []], 'a restart that happened opens nothing and says nothing');
});

test('Restart Claude in the Reload plugins box does the same', async () => {
  const p = await pluginsToRestart();
  p.cover().querySelectorAll('.cl-subbutton').find((b) => b.textContent === 'Restart Claude').fire('click');
  assert.equal(p.cover(), null);
  assert.equal(p.ops().slice(-1)[0].kind, 'restart');
});

test('a restart that does not happen says why under the message box', async () => {
  const p = await pluginsToRestart();
  p.cover().querySelectorAll('.cl-subbutton').find((b) => b.textContent === 'Restart Claude').fire('click');
  p.answer(p.ops().slice(-1)[0], { ok: false, error: { message: 'Claude Code still runs work in the background in this conversation. Restart it once that has ended, or stop it first.\nmore', code: 'busy' } });
  await settle();
  assert.equal(p.cover(), null, 'no dialog opens for it');
  assert.deepEqual(p.notes, ['Couldn’t restart Claude: Claude Code still runs work in the background in this conversation. Restart it once that has ended, or stop it first.']);
});
