// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's side of Codex's approvals, questions and stopping (media/codex-composer.js, src/host/codex-composer.js):
 * the Open link of a server's Action required card, and how chat.js hands them to the part.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CX = require('../../media/codex-composer.js');
const X = require('../../src/host/codex-composer');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');

/* A small stand-in for the elements the part makes: children, classes, attributes, listeners and the text in them. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, disabled: false,
    title: '', type: '', _text: '', style: {},
    get textContent() { return this._text + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want && !has) self.classList.add(c); if (!want && has) self.classList.remove(c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    append(...kids) { for (const k of kids) { if (k && typeof k === 'object') { if (k.parent) k.remove(); k.parent = this; } this.children.push(k); } },
    replaceChildren(...kids) { for (const k of this.children) if (k && typeof k === 'object') k.parent = null; this.children = []; this.append(...kids); },
    insertBefore(k, ref) { if (k.parent) k.remove(); k.parent = this; const i = this.children.indexOf(ref); if (i < 0) this.children.push(k); else this.children.splice(i, 0, k); },
    before(k) { if (this.parent) this.parent.insertBefore(k, this); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    get isConnected() { return !!this.parent; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
    click() { if (!this.disabled) for (const fn of this.listeners.click || []) fn({ target: this, preventDefault() {}, stopPropagation() {} }); },
    focus() {},
    find(pred) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) return c; const f = c.find(pred); if (f) return f; } return null; },
    all(pred, out = []) { for (const c of this.children) { if (!c || typeof c !== 'object') continue; if (pred(c)) out.push(c); c.all(pred, out); } return out; },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (name) => el('span', `codicon codicon-${name}`);
const byText = (root, t) => root.find((c) => c._text === t);

/* The part as chat.js makes it, with what it posts and the notes it shows. */
function makePart(more = {}) {
  const posted = [];
  const notes = [];
  let state = {};
  const dock = el('div', 'dock');
  const form = el('form', 'form');
  dock.append(form);
  const api = { postMessage: (m) => posted.push(m), getState: () => state, setState: (s) => { state = s; } };
  const part = CX.create({ api, input: el('textarea'), dock, form, el, icon, matchName: (lead, n) => el('span', 'menu-name', `${lead}${n}`), showNote: (t) => notes.push(t),
    stamp: () => '12:00:00', images: () => false, attachImages() {}, refresh() {}, ...more });
  return { part, posted, notes, dock, form, api };
}

test('only an https address is opened from a server\'s card', () => {
  assert.equal(CX.httpsUrl(' https://ledger.example.com/login?session=demo '), 'https://ledger.example.com/login?session=demo');
  for (const bad of ['http://ledger.example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'https://a b', '', null, `https://x/${'a'.repeat(5000)}`]) {
    assert.equal(CX.httpsUrl(bad), '', String(bad).slice(0, 40));
  }
});

test('Open link opens the page first and becomes Continue, whose press answers', () => {
  const { part, posted } = makePart();
  const open = el('button', 'primary', 'Open link');
  open.dataset.decision = 'open';
  const later = el('button', '', 'Not now');
  later.dataset.decision = 'decline';
  const entry = { item: { requestId: 'r1', request: { url: 'https://ledger.example.com/login', choices: [{ id: 'open' }, { id: 'decline' }] } }, decide: [open, later] };
  assert.equal(part.openFirst(entry, 'decline'), false, 'Not now answers at once');
  assert.equal(part.openFirst(entry, 'open'), true, 'the first press opens the page');
  assert.deepEqual(posted.filter((m) => m.type === 'codexOpenUrl'), [{ type: 'codexOpenUrl', url: 'https://ledger.example.com/login' }]);
  assert.equal(open.textContent, 'Continue');
  assert.equal(part.openFirst(entry, 'open'), false, 'Continue answers');
  assert.equal(posted.filter((m) => m.type === 'codexOpenUrl').length, 1, 'and opens nothing more');
  assert.equal(part.openFirst({ item: { request: { choices: [{ id: 'open' }] } }, decide: [] }, 'open'), false, 'a card without a page to open answers at once');
});

test('an address that is not https is not opened, and the page says so', () => {
  const { part, posted, notes } = makePart();
  const open = el('button', 'primary', 'Open link');
  open.dataset.decision = 'open';
  assert.equal(part.openFirst({ item: { request: { url: 'http://ledger.example.com' } }, decide: [open] }, 'open'), true);
  assert.equal(posted.filter((m) => m.type === 'codexOpenUrl').length, 0);
  assert.match(notes[0], /not https/);
  assert.equal(open.textContent, 'Continue');
});

test('the host opens only an https page in the browser', async () => {
  const opened = [];
  const vscode = { env: { openExternal: async (u) => { opened.push(String(u)); return true; } }, Uri: { parse: (s) => ({ toString: () => s }) }, window: {} };
  const part = X.createCodexComposer({ conversation: { id: 'c1', on: () => () => {} }, engine: () => null, post: () => {}, vscode });
  assert.equal(part.onMessage({ type: 'codexOpenUrl', url: 'https://ledger.example.com/login' }), true);
  part.onMessage({ type: 'codexOpenUrl', url: 'http://ledger.example.com/login' });
  part.onMessage({ type: 'codexOpenUrl', url: 'file:///etc/passwd' });
  await new Promise((r) => setTimeout(r, 10));
  assert.deepEqual(opened, ['https://ledger.example.com/login']);
  part.dispose();
});

test('chat.js lets the part open a card\'s page before it answers', () => {
  assert.match(PAGE, /function answer\(entry, decision\) \{\n {4}if \(entry\.approvalCard\) \{ answerApproval\(entry, decision\); return; \}\n.*\n {4}if \(CX && CX\.openFirst\(entry, decision\)\) return;/);
});

const NUDGE = { id: 'o1', kind: 'other', otherKind: 'autoReviewNudge', at: 1, title: 'Want fewer approval prompts?',
  text: 'Codex can automatically approve eligible actions while it works. This may use more credits. Approve for me is in the approval mode menu.' };

test('the suggestion of Approve for me has its two buttons, without the sentence about the mode menu', () => {
  assert.equal(CX.nudgeText(NUDGE.text), 'Codex can automatically approve eligible actions while it works. This may use more credits.');
  const { part, posted } = makePart();
  assert.equal(part.ownsOther(NUDGE), true);
  assert.equal(part.ownsOther({ kind: 'other', otherKind: 'autoReviewApproval' }), false);
  const entry = {};
  part.createOther(entry, NUDGE);
  assert.equal(entry.cxOwn, true);
  assert.equal(byText(entry.el, 'Want fewer approval prompts?') != null, true);
  const keep = byText(entry.el, 'Keep manual approvals');
  const approve = byText(entry.el, 'Approve for me');
  assert.ok(keep && approve, 'Keep manual approvals and Approve for me');
  approve.click();
  assert.deepEqual(posted.filter((m) => m.type === 'setOption'), [{ type: 'setOption', id: 'mode', value: 'auto-review' }], 'Approve for me puts the conversation in that mode');
  assert.equal(entry.actions.hidden, true);
  assert.equal(entry.result.textContent, 'Approve for me');
});

test('Keep manual approvals is kept by the host, and the suggestion is not shown again', () => {
  const { part, posted } = makePart();
  const a = {};
  part.createOther(a, NUDGE);
  byText(a.el, 'Keep manual approvals').click();
  assert.deepEqual(posted.filter((m) => m.type === 'codexNudgeOff'), [{ type: 'codexNudgeOff' }]);
  part.onMessage({ type: 'codexNudge', off: true });
  assert.equal(a.el.hidden, false, 'the row it was chosen on says so');
  assert.equal(a.result.textContent, 'Keep manual approvals');
  const b = {};
  part.createOther(b, { ...NUDGE, id: 'o2' });
  assert.equal(b.el.hidden, true, 'another one is not shown');
});

test('a conversation already in Approve for me mode shows the suggestion as taken', () => {
  const { part } = makePart();
  const entry = {};
  part.createOther(entry, NUDGE);
  assert.equal(entry.actions.hidden, false);
  part.namedOptions([{ id: 'mode', value: 'auto-review', values: [] }]);
  assert.equal(entry.actions.hidden, true);
  part.namedOptions([{ id: 'mode', value: 'ask', values: [] }]);
  assert.equal(entry.actions.hidden, false);
});

test('the host keeps Keep manual approvals for every conversation and tells each page', async () => {
  const kept = new Map();
  const memo = { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: async (k, v) => { kept.set(k, v); } };
  const said = [];
  const part = X.createCodexComposer({ conversation: { id: 'c1', on: () => () => {} }, engine: () => null, post: (m) => said.push(m), vscode: { env: {}, window: {} }, memo });
  part.onMessage({ type: 'codexReady' });
  assert.deepEqual(said.filter((m) => m.type === 'codexNudge'), [{ type: 'codexNudge', off: false }]);
  part.onMessage({ type: 'codexNudgeOff' });
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(kept.get(X.NUDGE_OFF_KEY), true);
  const other = [];
  const second = X.createCodexComposer({ conversation: { id: 'c2', on: () => () => {} }, engine: () => null, post: (m) => other.push(m), vscode: { env: {}, window: {} }, memo });
  second.onMessage({ type: 'codexReady' });
  assert.deepEqual(other.filter((m) => m.type === 'codexNudge'), [{ type: 'codexNudge', off: true }]);
  assert.match(X.NUDGE_OFF_KEY, /^agentTower\.chat\./);
  part.dispose();
  second.dispose();
});

test('chat.js gives the part its own rows, and the extension gives the host its global state', () => {
  assert.match(PAGE, /if \(CX && CX\.ownsOther\(item\)\) \{ CX\.createOther\(entry, item\); return; \}/);
  assert.match(PAGE, /if \(entry\.cxOwn\) \{ CX\.fillOther\(entry, item\); return; \}/);
  assert.match(fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8'), /onCommands: \(\) => chat\.postCommands\(\), memo \}\) : null;/);
});
