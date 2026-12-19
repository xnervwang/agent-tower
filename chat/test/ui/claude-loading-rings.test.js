// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The words a Claude Code page's dialogs show while what they wait for is on its way, marked for the turning ring
 * (data-working, media/claude-look.css) where Claude Code 2.1.352's new look draws one before them: Status, Sandbox,
 * Plugins, Hooks, Permission rules, Memory and MCP servers as they open, MCP servers' Trying again…, a memory file's
 * Loading…, Loading available plugins…, Claude in Chrome's Loading…, the Slash commands dialog's Loading skills… and the
 * Context usage dialog's Loading context usage…; not the tags dialog's Loading tags…, which the panel writes alone.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/claude-extras.js');
const R = require('../../media/claude-chrome.js');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const read = (f) => fs.readFileSync(path.join(MEDIA, f), 'utf8');

/* ---------- a document just large enough for the dialogs ---------- */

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
      this.style = {};
      this._text = '';
      const self = this;
      this.classList = {
        contains: (c) => self.className.split(/\s+/).includes(c),
        add: (c) => { if (!self.classList.contains(c)) self.className = `${self.className} ${c}`.trim(); },
        remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
        toggle: (c, on) => { const want = on === undefined ? !self.classList.contains(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); return want; },
      };
    }
    get children() { return this.childNodes.filter((c) => c.tagName !== '#TEXT'); }
    get textContent() { return this.tagName === '#TEXT' ? this._text : this._text + this.childNodes.map((c) => c.textContent).join(''); }
    set textContent(v) { this.childNodes = []; this._text = String(v); }
    append(...nodes) { for (const n of nodes) { const c = typeof n === 'string' ? doc.createTextNode(n) : n; if (c.parentNode) c.remove(); c.parentNode = this; this.childNodes.push(c); } }
    insertBefore(n, ref) { if (n.parentNode) n.remove(); const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
    after(...nodes) { const p = this.parentNode; let i = p.childNodes.indexOf(this) + 1; for (const n of nodes) { if (n.parentNode) n.remove(); n.parentNode = p; p.childNodes.splice(i++, 0, n); } }
    removeChild(n) { n.remove(); return n; }
    remove() { if (!this.parentNode) return; const p = this.parentNode; p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; }
    replaceChildren(...nodes) { for (const c of this.childNodes) c.parentNode = null; this.childNodes = []; this._text = ''; this.append(...nodes); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(k, fn) { (this.listeners[k] = this.listeners[k] || []).push(fn); }
    removeEventListener() {}
    focus() { doc.activeElement = this; }
    contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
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

function page() {
  const doc = makeDocument();
  global.document = doc;
  global.Event = class { constructor(type) { this.type = type; } };
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const icon = (name) => el('i', `codicon codicon-${name}`);
  const tools = el('div');
  const spacer = el('span', 'spacer');
  tools.append(spacer);
  const dock = el('div');
  const form = el('form');
  dock.append(form);
  doc.body.append(dock);
  const input = el('textarea');
  const posted = [];
  const cl = X.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, tools, spacer, dock, form, input, modelBtn: el('button'), now: () => Date.now(),
    mode: () => 'default', openLink: () => {}, notice: () => {} });
  const cr = R.create({ api: { postMessage: (x) => posted.push(x) }, el, icon, dock, form, input });
  return { doc, cl, cr, posted };
}
/* The dialog's words while it waits: [text, whether it is marked for the ring]. */
const waiting = (doc) => {
  const cover = doc.body.querySelector('.cl-cover');
  const m = cover ? cover.querySelector('.cl-dialog-message') : null;
  return m ? [m.textContent, m.getAttribute('data-working') === ''] : null;
};

test('each dialog of a Claude Code page writes its loading words after the panel\'s ring as it opens, the tags dialog alone without one', () => {
  const p = page();
  const seen = [];
  for (const [kind, pageName] of [['status'], ['status', 'mcp'], ['sandbox'], ['plugins'], ['hooks'], ['permissions'], ['memory'], ['memory', 'instructions'], ['tags']]) {
    p.cl.onMessage({ type: 'claudeOpenDialog', kind, ...(pageName ? { page: pageName } : {}) });
    seen.push([kind + (pageName ? `/${pageName}` : ''), ...(waiting(p.doc) || [])]);
  }
  assert.deepEqual(seen, [
    ['status', 'Loading status…', true],
    ['status/mcp', 'Loading MCP servers…', true],
    ['sandbox', 'Loading…', true],
    ['plugins', 'Loading plugins…', true],
    ['hooks', 'Waiting for settings from Claude Code…', true],
    ['permissions', 'Loading permission rules…', true],
    ['memory', 'Loading…', true],
    ['memory/instructions', 'Loading…', true],
    ['tags', 'Loading tags…', false],
  ]);
});

test('drawn again before the answer, the dialog keeps the ring on its loading words', () => {
  const p = page();
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'status' });
  const ask = p.posted.find((m) => m.type === 'claudeDialog' && m.kind === 'status');
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', seq: ask.seq, state: 'loading' });
  assert.deepEqual(waiting(p.doc), ['Loading status…', true]);
  p.cl.onMessage({ type: 'claudeOpenDialog', kind: 'status', page: 'mcp' });
  const mcp = p.posted.filter((m) => m.type === 'claudeDialog' && m.kind === 'status').pop();
  p.cl.onMessage({ type: 'claudeDialog', kind: 'status', page: 'mcp', seq: mcp.seq, state: 'loading' });
  assert.deepEqual(waiting(p.doc), ['Loading MCP servers…', true]);
});

test('Claude in Chrome\'s dialog writes Loading… after the ring until its state comes', () => {
  const p = page();
  p.cr.onMessage({ type: 'claudeChromeOpen' });
  assert.deepEqual(waiting(p.doc), ['Loading…', true]);
  const ask = p.posted.filter((m) => m.type === 'claudeChromeDialog').pop();
  p.cr.onMessage({ type: 'claudeChromeDialog', seq: ask.seq, data: {} });
  assert.deepEqual(waiting(p.doc), ['Loading…', true], 'and each time it is drawn again before then');
});

test('the other loading words of those dialogs, and of the Slash commands dialog, are marked for the ring where the panel draws one', () => {
  const extras = read('claude-extras.js');
  const slash = read('claude-slash-dialog.js');
  assert.match(extras, /out\.push\(working\(el\('p', 'cl-dialog-message', 'Trying again…'\)\)\)/, 'MCP servers\' Trying again…');
  assert.match(extras, /out\.push\(working\(el\('p', 'cl-help', 'Loading…'\)\)\)/, 'a memory file\'s Loading…');
  assert.match(extras, /avail\.append\(working\(el\('p', 'cl-help', 'Loading available plugins…'\)\)\)/, 'Loading available plugins…');
  assert.match(slash, /else if \(!d\.foot\) \{ d\.foot = working\(el\('p', 'cl-help', LOADING\)\);/, 'the Slash commands dialog\'s Loading skills…');
});
