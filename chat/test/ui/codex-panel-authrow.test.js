// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex turn refused because Codex is not signed in (Codex's `unauthorized`, the engine's error kind auth): the view
 * model gives its notice errorKind auth on a Codex conversation only; Codex's page draws under it a line that says
 * Codex is not signed in and Sign in, which asks the host to sign in ('cxSignIn'); the host runs the sign-in Codex's
 * Account & usage offers (agentTower.chat.signIn with 'codex').
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');
const CT = require('../../media/codex-timeline.js');
const H = require('../../src/host/codex-timeline');
const { errorOf } = require('../../../src/engines/codex/mapper');

const notice = (engine, error) => {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
  s = vm.reduce(s, { type: 'turnStart', turnId: 't', at: 1000 }, 1000);
  s = vm.reduce(s, { type: 'turnEnd', turnId: 't', reason: 'error', at: 2000, error }, 2000);
  return s.items.find((i) => i.kind === 'notice');
};

test("Codex's unauthorized is the engine's error kind auth, and its turn's notice is of errorKind auth on Codex only", () => {
  const err = errorOf({ message: 'unexpected status 401 Unauthorized', codexErrorInfo: 'unauthorized' });
  assert.equal(err.kind, 'auth');
  const cx = notice('codex', err);
  assert.equal(cx.errorKind, 'auth');
  assert.equal(cx.turnError, true, 'it keeps the actions of an error');
  assert.equal(cx.level, 'error');
  for (const engine of ['claude', 'opencode']) {
    const n = notice(engine, { kind: 'auth', message: 'Invalid API key' });
    assert.equal('errorKind' in n, false, `${engine}: no errorKind`);
    assert.equal(n.cause, 'auth', `${engine}: its cause as before`);
  }
  assert.equal('errorKind' in notice('codex', { kind: 'badRequest', message: 'bad' }), false, 'not for another Codex error');
  assert.equal(notice('codex', { kind: 'auth', message: 'x', busy: true }).errorKind, 'serverBusy', 'a busy server stays one');
});

/* A small stand-in for the elements the page draws. */
function fakeEl(tag = 'div') {
  const e = {
    tagName: String(tag).toUpperCase(), children: [], parent: null, className: '', dataset: {}, attrs: {}, listeners: {}, hidden: false, title: '', _text: '', tabIndex: -1,
    get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); },
    set textContent(t) { this._text = String(t); this.children = []; },
    get parentNode() { return this.parent; },
    get isConnected() { let n = this; while (n.parent) n = n.parent; return n.root === true; },
    get classList() {
      const self = this;
      const list = () => self.className.split(/\s+/).filter(Boolean);
      return {
        add: (...c) => { self.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { self.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on) => { const has = list().includes(c); const want = on === undefined ? !has : !!on; if (want !== has) self.classList[want ? 'add' : 'remove'](c); return want; },
        contains: (c) => list().includes(c),
      };
    },
    get nextElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return this.parent.children[i + 1] || null; },
    get previousElementSibling() { if (!this.parent) return null; const i = this.parent.children.indexOf(this); return i > 0 ? this.parent.children[i - 1] : null; },
    append(...kids) { for (const k of kids) { if (k.parent) k.remove(); k.parent = this; this.children.push(k); } },
    prepend(k) { if (k.parent) k.remove(); k.parent = this; this.children.unshift(k); },
    replaceChildren(...kids) { for (const k of this.children) k.parent = null; this.children = []; this.append(...kids); },
    before(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this), 0, k); },
    after(k) { if (!this.parent) return; if (k.parent) k.remove(); k.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, k); },
    remove() { if (this.parent) { this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null; } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    removeAttribute(k) { delete this.attrs[k]; },
    addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
  };
  return e;
}
const el = (tag, cls, text) => { const e = fakeEl(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const icon = (n) => el('span', `codicon codicon-${n}`);
const findIn = (node, re) => { if (re.test(node.className)) return node; for (const c of node.children) { const f = findIn(c, re); if (f) return f; } return null; };
const fire = (node, type) => { for (const fn of node.listeners[type] || []) fn({ type, target: node, stopPropagation() {}, preventDefault() {} }); };
const page = (entries, more = {}) => {
  const posted = [];
  const log = el('div', 'log');
  log.root = true;
  for (const e of entries()) log.append(e.el);
  const p = CT.create({ el, icon, entries, head: () => null, now: () => 5000, api: { postMessage: (m) => posted.push(m) }, ...more });
  return { p, posted };
};
const row = (id, turn, extra = {}) => ({ el: el('div', 'notice level-error', 'unexpected status 401 Unauthorized'),
  item: { kind: 'notice', id, turn, level: 'error', turnError: true, text: 'unexpected status 401 Unauthorized', ...extra } });

test('under an auth error of the last turn the page says Codex is not signed in and offers Sign in, which asks the host to sign in', () => {
  const auth = row('n1', 't1', { errorKind: 'auth' });
  const other = row('n2', 't1');
  const { p, posted } = page(() => [auth, other], { head: () => ({ status: 'idle' }) });
  p.paintTimeline();
  const note = findIn(auth.el, /\bcx-auth-note\b/);
  assert.ok(note && !note.hidden, 'a line under it');
  assert.equal(findIn(note, /\bcx-auth-words\b/).textContent, 'Codex is not signed in.');
  const b = findIn(note, /\bcx-auth-signin\b/);
  assert.equal(b.tagName, 'BUTTON');
  assert.equal(b.textContent, 'Sign in');
  assert.equal(findIn(other.el, /\bcx-auth-note\b/), null, 'not under any other error');
  fire(b, 'click');
  assert.deepEqual(posted.at(-1), { type: 'cxSignIn' });
});

test('the line goes once a later message of yours follows the auth error', () => {
  const auth = row('n1', 't1', { errorKind: 'auth' });
  const list = [auth];
  const { p } = page(() => list, { head: () => ({ status: 'idle' }) });
  p.paintTimeline();
  assert.equal(findIn(auth.el, /\bcx-auth-note\b/).hidden, false);
  list.push({ el: el('div', 'user'), item: { kind: 'user', id: 'u2', turn: 't2', text: 'again' } });
  p.paintTimeline();
  assert.equal(findIn(auth.el, /\bcx-auth-note\b/).hidden, true);
});

test("the host runs Sign In to Claude Code or Codex for Codex when the page asks to sign in", async () => {
  const ran = [];
  const vscode = { workspace: { getConfiguration: () => ({ get: () => undefined }), onDidChangeConfiguration: () => ({ dispose() {} }) },
    commands: { executeCommand: (...a) => { ran.push(a); return Promise.resolve(true); } } };
  let passed = 0;
  const part = { onMessage: () => { passed += 1; return false; } };
  H.detailPage(part, { vscode });
  assert.equal(part.onMessage({ type: 'cxSignIn' }), true);
  await Promise.resolve();
  assert.deepEqual(ran, [['agentTower.chat.signIn', 'codex']]);
  assert.equal(passed, 0, 'the message stops there');
  part.onMessage({ type: 'other' });
  assert.equal(passed, 1, 'other messages go on');
});
