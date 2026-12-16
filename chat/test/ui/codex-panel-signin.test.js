// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sidebar's Codex sign-in page (media/codex-signin.js) is the sign-in page the kinds of conversation share
 * (media/signin-page.js), laid out as the Claude Code panel's new look lays out its own: the name over every step; the
 * question "How do you want to sign in?" over the ways in, each a card with its name and a line beneath it that says
 * what it does, the first filled in the primary colour and the others one framed list; "Signing in…" with Back while
 * the browser has the sign-in; "Continue in browser" with the sign-in URL and, for a device code, the code. The ways in
 * are Codex's own.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const signIn = require('../../media/codex-signin.js');

/* The shared page's look, then Codex's, in the order the home page embeds them. */
const CSS = ['signin-page.css', 'codex-signin.css'].map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'media', f), 'utf8')).join('\n');

/* ---- a stand-in DOM ---- */

class Node {
  constructor(tag, text) {
    this.tagName = String(tag).toUpperCase(); this.className = ''; this.children = []; this.parentNode = null; this.dataset = {};
    this.hidden = false; this.disabled = false; this.title = ''; this.type = ''; this.id = ''; this.attrs = {}; this.listeners = {};
    this.ownText = text == null ? '' : String(text); this.value = ''; this.placeholder = ''; this.readOnly = false; this.html = '';
    const self = this;
    const has = (c) => self.className.split(/\s+/).includes(c);
    this.classList = {
      add: (c) => { if (!has(c)) self.className = `${self.className} ${c}`.trim(); },
      remove: (c) => { self.className = self.className.split(/\s+/).filter((x) => x && x !== c).join(' '); },
      toggle: (c, on) => { const want = on === undefined ? !has(c) : !!on; if (want) self.classList.add(c); else self.classList.remove(c); },
      contains: has,
    };
  }
  set textContent(t) { this.children = []; this.ownText = String(t); }
  get textContent() { return this.ownText + this.children.map((c) => c.textContent).join(''); }
  set innerHTML(h) { this.children = []; this.html = String(h); }
  get innerHTML() { return this.html; }
  insertAdjacentHTML(_w, h) { this.html += String(h); }
  append(...n) { for (const c of n) { if (c.parentNode) c.parentNode.children = c.parentNode.children.filter((x) => x !== c); c.parentNode = this; this.children.push(c); } }
  replaceChildren(...n) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...n); }
  remove() { if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  focus() { if (this.doc) this.doc.activeElement = this; }
  select() {}
  click() { if (this.disabled) return; for (const fn of this.listeners.click || []) fn({ stopPropagation() {}, preventDefault() {}, target: this }); }
  fire(type, extra = {}) { for (const fn of this.listeners[type] || []) fn({ preventDefault() {}, stopPropagation() {}, target: this, ...extra }); }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n.tagName === 'BODY'; }
  all(t, out = []) { if (t(this)) out.push(this); for (const c of this.children) c.all(t, out); return out; }
  find(t) { return this.all(t)[0] || null; }
}
function domOf() {
  const doc = { body: new Node('body'), activeElement: null, createTextNode: (t) => new Node('#text', t) };
  doc.createElement = (tag) => { const n = new Node(tag); n.doc = doc; return n; };
  return doc;
}
const texts = (root) => root.all((n) => !!n.ownText).map((n) => n.ownText);
const button = (root, words) => root.find((n) => n.tagName === 'BUTTON' && n.textContent === words);
const cls = (n, c) => n.className.split(/\s+/).includes(c);

function page() {
  const doc = domOf();
  const sent = [];
  const later = [];
  const part = signIn.create({ api: { postMessage: (m) => sent.push(m) }, doc, setTimeout: (fn, ms) => later.push([fn, ms]) });
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  return { part, sent, later, box: () => doc.body.find((n) => n.id === 'cxSignIn') };
}

/* ---- the ways in ---- */

test('the page model: the question, then Codex\'s three ways in, each with a line beneath it, the first in the primary colour', () => {
  assert.equal(typeof signIn.page, 'function', 'the page exports its model');
  const m = signIn.page();
  assert.equal(m.question, 'How do you want to sign in?');
  assert.deepEqual(m.methods.map((x) => x.label), ['Sign in with ChatGPT', 'Use API Key', 'Use device code']);
  assert.deepEqual(m.methods.map((x) => x.id), ['chatgpt', 'apiKey', 'deviceCode']);
  assert.ok(m.methods.every((x) => typeof x.note === 'string' && x.note.length > 0), 'every way in has its line');
  assert.deepEqual(m.methods.map((x) => !!x.primary), [true, false, false]);
});

test('the page: the name, the question, and a card for each way in with its line beneath, the first the main one, nothing folded away', () => {
  const { box } = page();
  const m = signIn.page();
  assert.equal(box().hidden, false);
  assert.deepEqual(texts(box()), ['Codex', 'How do you want to sign in?',
    'Sign in with ChatGPT', m.methods[0].note, 'Use API Key', m.methods[1].note, 'Use device code', m.methods[2].note]);
  assert.equal(texts(box()).includes('More options'), false, 'no More options: every way in is listed');
  const logo = box().find((n) => cls(n, 'signin-logo'));
  assert.equal(logo.getAttribute('role'), 'heading');
  assert.equal(logo.getAttribute('aria-label'), 'Sign in to Codex');
  const list = box().find((n) => cls(n, 'signin-methods'));
  assert.ok(list, 'the ways in are one column');
  const cards = list.children;
  assert.deepEqual(cards.map((n) => n.className), ['signin-method main', 'signin-method', 'signin-method'], 'the first card is the main one');
  for (const card of cards) {
    assert.deepEqual(card.children.map((n) => n.tagName), ['BUTTON', 'P'], 'a card is its button, then the line beneath it');
    const [b, note] = card.children;
    assert.ok(cls(note, 'signin-note'));
    assert.equal(b.getAttribute('aria-describedby'), note.id, 'the button is described by its line');
  }
  const q = box().find((n) => n.ownText === 'How do you want to sign in?');
  assert.equal(q.dataset.question, '', 'the question is marked as the page\'s question');
});

test('the look: a column at most 31em wide; cards framed by hairlines, the main one filled in the primary colour; the question and names bold; Back as wide as its words', () => {
  const rule = (sel) => { const m = CSS.match(new RegExp(`(?:^|\\n|\\})\\s*${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`)); return m ? m[1] : ''; };
  assert.match(rule('.signin-root'), /justify-content:\s*safe center/);
  assert.match(rule('.signin-head, .signin-page'), /max-width:\s*31em/);
  assert.match(rule('.signin-question'), /font-weight:\s*600/);
  assert.match(rule('.signin-method'), /padding:\s*9px 11px 10px/);
  assert.match(rule('.signin-method'), /border:\s*1px solid var\(--signin-hairline\)/);
  assert.match(rule('.signin-method + .signin-method'), /margin-top:\s*-1px/);
  assert.match(rule('.signin-method.main'), /background-color:\s*var\(--vscode-button-background\)/);
  assert.match(rule('.signin-method.main + .signin-method'), /margin-top:\s*8px/);
  assert.match(rule('.signin-way'), /font-weight:\s*600/);
  assert.match(rule('.signin-note'), /color:\s*var\(--signin-quiet\)/);
  assert.match(rule('.signin-button'), /display:\s*inline-block/);
  assert.match(rule('.signin-button'), /border-radius:\s*6px/);
  assert.doesNotMatch(rule('.signin-button'), /width:\s*100%/);
  assert.match(rule('.signin-button'), /min-height:\s*28px/);
  assert.match(rule('.signin-button'), /line-height:\s*normal/, 'the page\'s line height would make it taller than 28px');
});

/* ---- after a way in is picked ---- */

test('Sign in with ChatGPT shows "Signing in…" with Back at once; Back cancels the sign-in Codex started, even one that had not started yet', () => {
  const { part, box, sent } = page();
  button(box(), 'Sign in with ChatGPT').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'chatgpt' });
  assert.deepEqual(texts(box()), ['Codex', 'Signing in…', 'Back']);
  part.onMessage({ type: 'homeSignInState', state: 'pending', loginId: 'l2' });
  assert.deepEqual(texts(box()), ['Codex', 'Signing in…', 'Back']);
  button(box(), 'Back').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'cancel', loginId: 'l2' });
  part.onMessage({ type: 'homeSignInState', state: 'idle' });
  assert.ok(button(box(), 'Sign in with ChatGPT'), 'the ways in again');

  const early = page();
  button(early.box(), 'Sign in with ChatGPT').click();
  button(early.box(), 'Back').click();
  assert.deepEqual(early.sent.pop(), { type: 'homeSignIn', how: 'cancel', loginId: '' });
  assert.ok(button(early.box(), 'Sign in with ChatGPT'), 'Back goes back at once');
  early.part.onMessage({ type: 'homeSignInState', state: 'pending', loginId: 'l3' });
  assert.deepEqual(early.sent.pop(), { type: 'homeSignIn', how: 'cancel', loginId: 'l3' }, 'the sign-in that started after Back is cancelled too');
  assert.ok(button(early.box(), 'Sign in with ChatGPT'), 'and the page stays on the ways in');
});

test('a sign-in whose page is known shows "Continue in browser" with the sign-in URL to copy, and Back', () => {
  const { part, box } = page();
  button(box(), 'Sign in with ChatGPT').click();
  part.onMessage({ type: 'homeSignInState', state: 'pending', loginId: 'l4', url: 'https://auth.openai.com/oauth/authorize?x=1' });
  const t = texts(box());
  assert.deepEqual(t.slice(0, 2), ['Codex', 'Continue in browser']);
  assert.ok(t.includes('Back'));
  const url = box().find((n) => n.tagName === 'INPUT');
  assert.equal(url.getAttribute('aria-label'), 'Sign-in URL');
  assert.equal(url.value, 'https://auth.openai.com/oauth/authorize?x=1');
  assert.equal(url.readOnly, true);
  assert.ok(box().find((n) => n.tagName === 'BUTTON' && n.getAttribute('aria-label') === 'Copy' && n.dataset.copy === 'url'), 'a Copy button by the URL');
});

test('Use device code shows "Continue in browser" with the code, which Copy copies, the URL, and Back', () => {
  const { part, box, sent, later } = page();
  button(box(), 'Use device code').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'deviceCode' });
  assert.deepEqual(texts(box()), ['Codex', 'Signing in…', 'Back'], 'until Codex gives the code');
  part.onMessage({ type: 'homeSignInState', state: 'device', loginId: 'l1', userCode: 'ABCD-1234', url: 'https://auth.openai.com/codex/device' });
  const t = texts(box());
  assert.deepEqual(t.slice(0, 2), ['Codex', 'Continue in browser']);
  assert.ok(t.includes('ABCD-1234'));
  assert.ok(t.includes('Back'));
  const copy = box().find((n) => n.tagName === 'BUTTON' && n.getAttribute('aria-label') === 'Copy' && n.dataset.copy === 'code');
  assert.ok(copy, 'a Copy button by the code');
  copy.click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'copy', text: 'ABCD-1234' });
  assert.ok(box().find((n) => n.tagName === 'BUTTON' && n.getAttribute('aria-label') === 'Copied'), 'Copy says Copied for a while');
  assert.equal(later.pop()[1], 2000);
  assert.equal(box().find((n) => n.tagName === 'INPUT').value, 'https://auth.openai.com/codex/device');
  button(box(), 'Back').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'cancel', loginId: 'l1' });
});

test('Use API Key asks for the key in the page\'s own step: Continue gives it to Codex only when there is one, Back goes back', () => {
  const { part, box, sent } = page();
  button(box(), 'Use API Key').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'envKey' });
  const t = texts(box());
  assert.ok(t.includes('Enter your OpenAI API key'));
  assert.ok(t.includes('Get API Key'));
  assert.equal(t.includes('OK'), false, 'the step goes on with Continue, as the shared page does');
  const go = button(box(), 'Continue');
  assert.ok(cls(go, 'signin-button') && cls(go, 'primary'), 'Continue is the primary button');
  assert.equal(go.disabled, true, 'Continue waits for a key');
  part.onMessage({ type: 'homeSignInKey', value: 'sk-from-env' });
  assert.equal(box().find((n) => n.tagName === 'INPUT').value, 'sk-from-env');
  const input = box().find((n) => n.tagName === 'INPUT');
  input.value = ' sk-typed ';
  input.fire('input');
  assert.equal(button(box(), 'Continue').disabled, false);
  button(box(), 'Continue').click();
  assert.deepEqual(sent.pop(), { type: 'homeSignIn', how: 'apiKey', apiKey: 'sk-typed' });
  part.onMessage({ type: 'homeSignInState', state: 'idle' });
  button(box(), 'Back').click();
  assert.ok(button(box(), 'Sign in with ChatGPT'));
});

test('a sign-in that failed says why on the page, over the question, until the next way in is picked', () => {
  const { part, box } = page();
  part.onMessage({ type: 'homeSignInState', state: 'idle', error: 'The sign-in timed out.' });
  const alert = box().find((n) => n.getAttribute('role') === 'alert');
  assert.ok(alert);
  assert.equal(alert.textContent, 'The sign-in timed out.');
  const t = texts(box());
  assert.ok(t.indexOf('The sign-in timed out.') < t.indexOf('How do you want to sign in?'));
  button(box(), 'Use device code').click();
  part.onMessage({ type: 'homeSignInState', state: 'idle' });
  assert.equal(box().find((n) => n.getAttribute('role') === 'alert'), null);
});

test('a sign-in that ends well shows Codex\'s step after it once, kept until Continue, and a way whose step was seen goes to the home page at once', () => {
  const { part, box, sent } = page();
  button(box(), 'Sign in with ChatGPT').click();
  part.onMessage({ type: 'homeSignInState', state: 'pending', loginId: 'l5' });
  part.onMessage({ type: 'homeSignInState', state: 'done', kind: 'chatgpt', accepted: [] });
  assert.equal(part.state().view, 'legal');
  assert.deepEqual(texts(box()).filter((t) => !/^\s*$/.test(t)), ['Decide how much autonomy you want to grant', 'For more details, see the ', 'Codex docs', 'Codex can make mistakes',
    'Review the code it writes and commands it runs', 'Powered by your ChatGPT account', 'Uses your plan’s rate limits and ', 'training data preferences', 'Continue']);
  part.onMessage({ type: 'homeCodex', on: true });
  assert.equal(part.state().view, 'legal', 'the home page drawn anew under it keeps the step until Continue');
  button(box(), 'Continue').click();
  assert.deepEqual(sent.slice(-2), [{ type: 'homeSignIn', how: 'accepted', kind: 'chatgpt' }, { type: 'homeSignIn', how: 'refresh' }]);
  assert.equal(box().hidden, true);
  const again = page();
  again.part.onMessage({ type: 'homeSignInState', state: 'done', kind: 'apiKey', accepted: ['apiKey'] });
  assert.deepEqual(again.sent.pop(), { type: 'homeSignIn', how: 'refresh' });
});

test('the page shows only while the host says Codex wants a sign-in', () => {
  const doc = domOf();
  const part = signIn.create({ api: { postMessage() {} }, doc, setTimeout() {} });
  const box = () => doc.body.find((n) => n.id === 'cxSignIn');
  assert.equal(box().hidden, true, 'nothing before the host says');
  part.onMessage({ type: 'homeCodex', on: true });
  assert.equal(box().hidden, true, 'a Codex home page that is signed in has none');
  part.onMessage({ type: 'homeCodex', on: true, signIn: true });
  assert.equal(box().hidden, false);
  assert.ok(cls(doc.body, 'cx-signing-in'), 'the home page under it is out of the way');
  part.onMessage({ type: 'homeCodex', on: false });
  assert.equal(box().hidden, true, 'another agent\'s home page has none');
});

/* ---- the host's side (src/host/codex-cmds.js homeAsk's homeSignIn) ---- */

const cmds = require('../../src/host/codex-cmds');
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
/* A Codex engine that wants a sign-in; `startFails` makes its sign-in fail to start. */
function engineFor({ startFails = '' } = {}) {
  const ends = new Emitter();
  return {
    ends,
    newConversationMode: async () => ({ mode: 'ask', modes: [{ value: 'ask', name: 'Ask for approval', description: '' }] }),
    signInState: async () => ({ needed: true, channel: 'Codex' }),
    signInStart: async (o) => {
      if (startFails) throw new Error(startFails);
      return o.how === 'chatgpt' ? { loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' } : { loginId: 'l2', url: 'https://auth.openai.com/codex/device', userCode: 'ABCD-1234' };
    },
    signInCancel: async () => true,
    signInApiKey: async (o) => { if (o.apiKey === 'sk-bad') throw new Error('invalid key'); return {}; },
    onDidChangeSignIn: ends.event,
  };
}
function hostWith(engine) {
  const told = [];
  const vscode = {
    EventEmitter: Emitter, Uri: { file: (p) => ({ fsPath: p }), parse: (s) => s },
    env: { openExternal: async () => true, clipboard: { writeText: async () => {} } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async () => {} },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: () => ({ dispose() {} }) } },
    workspace: { isTrusted: true, workspaceFolders: [{ uri: { fsPath: '/w' } }], getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: () => ({ dispose() {} }) },
  };
  const memo = new Map();
  const c = cmds.createCodexCmds({
    vscode, log: () => {}, sidebar: { current: () => '', onDidChangeLook: () => ({ dispose() {} }), tellHomePage: (m) => { told.push(m); return true; }, refreshHome: () => {} },
    newConversationId: async () => 'cx-1', manager: { has: () => false, onDidChange: new Emitter().event },
    deliver: () => {}, toFrontChat: async () => true, refsOfFiles: () => ({ refs: [], note: '' }),
    isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true,
    newEngine: () => 'codex', codexEngine: () => engine, conversationOf: () => null,
    memo: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  });
  return { c, told };
}

test('the host gives the page the ChatGPT sign-in\'s URL with its pending state, so the page shows "Continue in browser"', async () => {
  const h = hostWith(engineFor());
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'chatgpt' }),
    { type: 'homeSignInState', state: 'pending', loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' });
  h.c.dispose();
});

test('a sign-in begun on the page that fails tells the page why in its state, and no note says it again', async () => {
  const e = engineFor();
  const h = hostWith(e);
  await h.c.home();
  await h.c.homeAsk({ type: 'homeSignIn', how: 'chatgpt' });
  const before = h.told.length;
  e.ends.fire({ channel: 'Codex', loginId: 'l1', success: false, error: 'access_denied' });
  assert.deepEqual(h.told.slice(before), [{ type: 'homeSignInState', state: 'idle', error: 'Sign-in failed: access_denied' }], 'Codex ending it unsuccessfully');
  await h.c.homeAsk({ type: 'homeSignIn', how: 'chatgpt' });
  const again = h.told.length;
  e.ends.fire({ channel: 'Codex', loginId: 'l1', success: false, error: '' });
  assert.deepEqual(h.told.slice(again), [{ type: 'homeSignInState', state: 'idle' }], 'no reason, nothing to say');
  const told = h.told.length;
  assert.deepEqual(await h.c.homeAsk({ type: 'homeSignIn', how: 'apiKey', apiKey: 'sk-bad' }),
    { type: 'homeSignInState', state: 'idle', error: 'Sign-in failed: invalid key' }, 'a key Codex turns down');
  assert.deepEqual(h.told.slice(told), [], 'and nothing else told');
  h.c.dispose();

  const stuck = hostWith(engineFor({ startFails: 'port 1455 is in use' }));
  for (const how of ['chatgpt', 'deviceCode']) {
    assert.deepEqual(await stuck.c.homeAsk({ type: 'homeSignIn', how }),
      { type: 'homeSignInState', state: 'idle', error: 'Sign-in failed: port 1455 is in use' }, `${how} that cannot start`);
  }
  assert.deepEqual(stuck.told, [], 'and nothing else told');
  stuck.c.dispose();
});
