// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the warm cache clock of a Claude Code page across the model's "[1m]": while a turn runs the program names
 * its model with the "[1m]" of its context window and the pill names it without it after, which is the same model, so
 * the clock a reply set stays; another model is still a change that hides it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../media/claude-extras.js');

function clockPage(now) {
  class Node {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = {}; this.dataset = {}; this.listeners = {};
      this.className = ''; this.hidden = false; this.title = ''; this.disabled = false; this.value = ''; this._text = '';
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
    all(t, out = []) { for (const c of this.childNodes) { if (t(c)) out.push(c); c.all(t, out); } return out; }
    querySelectorAll(sel) { return this.all(sel.startsWith('.') ? (n) => n.classList && n.classList.contains(sel.slice(1)) : (n) => n.tagName === sel.toUpperCase()); }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = { createElement: (t) => new Node(t), createElementNS: (ns, t) => new Node(t), createTextNode: (t) => { const n = new Node('#text'); n._text = String(t); return n; },
    addEventListener() {}, removeEventListener() {}, activeElement: null };
  doc.body = new Node('body');
  global.document = doc;
  const el = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const tools = el('div'), spacer = el('span', 'spacer'), info = el('button', 'tool-btn'), dock = el('div'), form = el('form');
  tools.append(spacer, info);
  dock.append(form);
  doc.body.append(dock);
  doc.body.dataset.cwd = '/w';
  const modelBtn = el('button');
  modelBtn.title = 'Model: opus';
  modelBtn.dataset.tip = 'Model: opus';
  const cl = X.create({ api: { postMessage() {} }, el, icon: (name) => el('i', `codicon codicon-${name}`), tools, spacer, dock, form, input: el('textarea'), modelBtn, now,
    mode: () => 'default', openLink() {}, notice() {} });
  return { cl, clock: tools.querySelector('.cl-cache') };
}

test('the warm clock stays when the model is named with its "[1m]" while the turn runs and without it after, as the panel\'s does', () => {
  let now = 60000;
  const { cl, clock } = clockPage(() => now);
  cl.paintModel({ key: 'claude/opus-x\nmedium\n', picked: false });
  now = 70000;
  cl.paintModel({ key: 'claude/opus-x[1m]\nmedium\n', picked: false });
  cl.onMessage({ type: 'claudeCache', record: { messageId: 'm1', anchorAt: 65000, ttl: '5m', ttlMs: 300000 } });
  now = 80000;
  cl.paintModel({ key: 'claude/opus-x\nmedium\n', picked: false });
  assert.equal(clock.hidden, false, 'the same model either way');
  assert.equal(clock.dataset.cacheWindow, 'warm');
  cl.paintModel({ key: 'claude/sonnet-x\nmedium\n', picked: false });
  assert.equal(clock.hidden, true, 'another model is still a change');
});
