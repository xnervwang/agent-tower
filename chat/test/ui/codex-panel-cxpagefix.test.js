// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sign in under a Codex turn refused for want of a sign-in goes once Codex is signed in: the page hears how Codex is
 * signed in from its host ('cxChromeAuth', sent as the page loads and whenever it changes), and a change to a reading
 * that says Codex is signed in takes the Sign in of the errors shown before it away. A sign-in in a terminal, which
 * Codex's app-server takes in without saying so, has the window read Codex's account again (the engine's
 * accountChanged()) once the terminal closes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CT = require('../../media/codex-timeline.js');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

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


/* The host's reading of how Codex is signed in (chat/src/host/codex-chrome.js authForPage). */
const reading = (over = {}) => ({ type: 'cxChromeAuth', read: true, kind: '', openAIAuth: false, required: true, email: null, userId: null, plan: null, workspace: null, ...over });
const SIGNED_OUT = reading();
const API_KEY = reading({ kind: 'apiKey', openAIAuth: true });
const shown = (entry) => { const n = findIn(entry.el, /\bcx-auth-note\b/); return !!n && !n.hidden; };

test('which readings say Codex is signed in', () => {
  const s = CT.signedInReading;
  assert.equal(s(null), false);
  assert.equal(s(reading({ read: false, kind: 'apiKey' })), false, 'not before Codex has answered');
  assert.equal(s(SIGNED_OUT), false, 'an OpenAI sign-in wanted and none kept');
  assert.equal(s(API_KEY), true);
  assert.equal(s(reading({ kind: 'chatgpt', openAIAuth: true, email: 'someone@example.com' })), true);
  assert.equal(s(reading({ kind: 'personalAccessToken' })), true);
  assert.equal(s(reading({ openAIAuth: true })), true, 'an OpenAI sign-in kept');
  assert.equal(s(reading({ required: false })), true, 'a model provider that takes no OpenAI sign-in');
  assert.equal(s(reading({ kind: 'amazonBedrock', required: false })), true);
});

test('signed in after the auth error, its Sign in goes; a later auth error has its own', () => {
  const auth = row('n1', 't1', { errorKind: 'auth' });
  const list = [auth];
  const { p } = page(() => list, { head: () => ({ status: 'idle' }) });
  assert.equal(p.setAuth(SIGNED_OUT), false, 'the first reading is where the page starts');
  p.paintTimeline();
  assert.equal(shown(auth), true);
  assert.equal(p.setAuth(SIGNED_OUT), false, 'the same reading again changes nothing');
  assert.equal(shown(auth), true);
  assert.equal(p.setAuth(API_KEY), true, 'Codex signed in');
  assert.equal(shown(auth), false, 'the Sign in under the error goes at once');
  p.paintTimeline();
  assert.equal(shown(auth), false, 'and stays away as the log is drawn again');
  /* Signed out again, the next message is refused again: its error has Sign in. */
  p.setAuth(SIGNED_OUT);
  list.push({ el: el('div', 'user'), item: { kind: 'user', id: 'u2', turn: 't2', text: 'again' } });
  const again = row('n2', 't2', { errorKind: 'auth' });
  list.push(again);
  p.paintTimeline();
  assert.equal(shown(again), true);
  p.setAuth(API_KEY);
  assert.equal(shown(again), false);
});

test('a first reading that says signed in, or a change that still says signed out, leaves Sign in', () => {
  const auth = row('n1', 't1', { errorKind: 'auth' });
  const { p } = page(() => [auth], { head: () => ({ status: 'idle' }) });
  p.paintTimeline();
  p.setAuth(API_KEY);
  assert.equal(shown(auth), true, 'a key Codex holds but the server refused: the page heard no sign-in');
  p.setAuth(reading({ kind: 'apiKey', openAIAuth: true, required: true, userId: null }));
  assert.equal(shown(auth), true, 'the same reading');
  const other = row('n2', 't1', { errorKind: 'auth' });
  const { p: q } = page(() => [other], { head: () => ({ status: 'idle' }) });
  q.setAuth(reading({ read: false, required: false }));
  q.paintTimeline();
  q.setAuth(SIGNED_OUT);
  assert.equal(shown(other), true, 'read for the first time, still signed out');
});

test("the page's messages from its host reach it", () => {
  const heard = [];
  const had = global.window;
  global.window = { addEventListener: (type, fn) => { if (type === 'message') heard.push(fn); } };
  try {
    const auth = row('n1', 't1', { errorKind: 'auth' });
    page(() => [auth], { head: () => ({ status: 'idle' }) }).p.paintTimeline();
    const say = (data) => { for (const fn of heard) fn({ data }); };
    say(SIGNED_OUT);
    assert.equal(shown(auth), true);
    say(API_KEY);
    assert.equal(shown(auth), false, "'cxChromeAuth' as the host posts it");
  } finally {
    if (had === undefined) delete global.window; else global.window = had;
  }
});

test("a Codex sign-in's terminal closing has Codex's engine read its account again", () => {
  assert.match(INDEX, /onClosed: \(engineId\) => \{\n\s*if \(engineId === 'claude'\) claudeAccountChanged\(\); else if \(engineId === 'codex'\) codexAccountChanged\(\);/);
  const at = INDEX.indexOf('const codexAccountChanged = () => {');
  assert.ok(at > 0, 'the window has codexAccountChanged');
  const fn = INDEX.slice(at, INDEX.indexOf('};', at));
  assert.match(fn, /backend\.engine\('codex'\)/);
  assert.match(fn, /typeof e\.accountChanged === 'function'\) Promise\.resolve\(\)\.then\(\(\) => e\.accountChanged\(\)\)/);
});
