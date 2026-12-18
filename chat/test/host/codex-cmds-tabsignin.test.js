// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's sign-in page on a new Codex conversation's page in a tab (src/host/codex-cmds.js page(), media/codex-signin.js
 * on the page), as Codex's own page in a tab shows its sign-in page: while the conversation waits for its first message
 * and Codex wants a sign-in, the page hears homeCodex { signIn: true } once loaded, its homeSignIn asks reach Codex's
 * sign-in as the home page's do and their answers come back to it, a sign-in Codex says ended reaches it, and once Codex
 * is signed in the page is told to show the conversation. A page in the side bar, a conversation with messages, and a
 * page not showing the sign-in page are left alone. The view's title bar has no Session History and no New Session
 * while the view shows Codex's sign-in page. The engine is made up in the shapes src/engines/codex/sign-in.js gives.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const cmds = require('../../src/host/codex-cmds');
const { SCRIPTS, STYLES } = require('../../src/ui/page-files');

const ROOT = path.join(__dirname, '..', '..');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));
const settle = (ms = 10) => new Promise((r) => setTimeout(r, ms));
async function until(ok) { for (let i = 0; i < 100 && !ok(); i++) await settle(); }

class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}

function fakeVscode() {
  const st = { context: {}, opened: [], conf: new Emitter() };
  const vscode = {
    EventEmitter: Emitter,
    Uri: { file: (p) => ({ fsPath: p }), parse: (u) => ({ toString: () => u }) },
    CodeLens: class {},
    Range: class {},
    env: { openExternal: async (u) => { st.opened.push(String(u)); return true; }, clipboard: { writeText: async () => {} } },
    commands: { registerCommand: () => ({ dispose() {} }), executeCommand: async (id, ...a) => { if (id === 'setContext') st.context[a[0]] = a[1]; } },
    languages: { registerCodeLensProvider: () => ({ dispose() {} }) },
    window: { tabGroups: { activeTabGroup: { activeTab: undefined }, onDidChangeTabs: new Emitter().event }, activeTextEditor: undefined },
    workspace: { isTrusted: true, getConfiguration: () => ({ get: (k, d) => d }), onDidChangeConfiguration: st.conf.event, onDidGrantWorkspaceTrust: new Emitter().event },
  };
  return { vscode, st };
}

/* Codex's engine with no credentials until `signIn.needed` is set false: signInStart's sign-in ends when the test fires
   onDidChangeSignIn. */
function fakeEngine() {
  const signed = new Emitter();
  const account = new Emitter();
  const e = {
    asked: [],
    signIn: { needed: true },
    signInState: async () => ({ needed: e.signIn.needed }),
    signInStart: async ({ how }) => { e.asked.push(how); return { loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' }; },
    signInCancel: async () => true,
    signInApiKey: async () => true,
    onDidChangeSignIn: signed.event,
    onDidChangeAccountInfo: account.event,
    signed,
  };
  return e;
}

function make(engine) {
  const { vscode, st } = fakeVscode();
  const home = [];
  const sidebar = { current: () => '', show: async () => {}, onDidChangeLook: new Emitter().event, refreshHome: () => home.push('refresh'), tellHomePage: (m) => home.push(m) };
  const c = cmds.createCodexCmds({ vscode, log: () => {}, sidebar, codexEngine: () => engine, newConversationId: async () => 'x', manager: { has: () => false, onDidChange: new Emitter().event },
    deliver: () => {}, toFrontChat: async () => false, refsOfFiles: () => ({ refs: [], note: '' }), isChatTab: () => false, sessionOfUri: () => '', engineOf: () => 'codex', codexFound: () => true });
  return { c, st, home };
}

test('a new Codex conversation\'s page in a tab shows Codex\'s sign-in page while Codex wants a sign-in, and the conversation once it is signed in', async () => {
  const engine = fakeEngine();
  const { c, st, home } = make(engine);
  const posted = [];
  const p = c.page(null, { panel: { inSidebar: false, active: true }, post: (m) => posted.push(m), waiting: () => true });
  p.onMessage({ type: 'codexCmdsReady' });
  await until(() => posted.some((m) => m.type === 'homeCodex'));
  assert.deepEqual(posted.filter((m) => m.type === 'homeCodex'), [{ type: 'homeCodex', on: true, signIn: true }], 'the sign-in page over the page');
  assert.equal(p.onMessage({ type: 'homeSignIn', how: 'chatgpt' }), true, 'the page\'s ask is taken here');
  await until(() => posted.some((m) => m.type === 'homeSignInState'));
  assert.deepEqual(engine.asked, ['chatgpt'], 'Codex\'s own sign-in with ChatGPT');
  assert.deepEqual(posted.filter((m) => m.type === 'homeSignInState').pop(), { type: 'homeSignInState', state: 'pending', loginId: 'l1', url: 'https://auth.openai.com/oauth/authorize?x=1' });
  assert.deepEqual(st.opened, ['https://auth.openai.com/oauth/authorize?x=1'], 'its page opened in the browser');
  engine.signIn.needed = false;
  engine.signed.fire({ loginId: 'l1', success: true });
  await settle();
  assert.deepEqual(posted.filter((m) => m.type === 'homeSignInState').pop(), { type: 'homeSignInState', state: 'done', kind: 'chatgpt', accepted: [] }, 'the sign-in Codex says ended reaches the page');
  assert.ok(home.some((m) => m && m.type === 'homeSignInState' && m.state === 'done'), 'and the home page, as before');
  p.onMessage({ type: 'homeSignIn', how: 'accepted', kind: 'chatgpt' });
  p.onMessage({ type: 'homeSignIn', how: 'refresh' });
  await until(() => posted.filter((m) => m.type === 'homeCodex').length === 2);
  assert.deepEqual(posted.filter((m) => m.type === 'homeCodex').pop(), { type: 'homeCodex', on: true, signIn: false }, 'signed in, the conversation\'s page');
  const before = engine.asked.length;
  p.onMessage({ type: 'homeSignIn', how: 'chatgpt' });
  await settle();
  assert.equal(engine.asked.length, before, 'no sign-in from a page that no longer shows the sign-in page');
  p.dispose();
  c.dispose();
});

test('the sign-in page comes neither on the side bar\'s page, which has the home page\'s, nor on a conversation with messages, nor while Codex is signed in', async () => {
  for (const [what, panel, waiting, needed] of [['the side bar', { inSidebar: true, active: true }, true, true], ['a conversation with messages', { inSidebar: false, active: true }, false, true],
    ['Codex signed in', { inSidebar: false, active: true }, true, false]]) {
    const engine = fakeEngine();
    engine.signIn.needed = needed;
    const { c } = make(engine);
    const posted = [];
    const p = c.page(null, { panel, post: (m) => posted.push(m), waiting: () => waiting });
    p.onMessage({ type: 'codexCmdsReady' });
    await settle(30);
    assert.ok(!posted.some((m) => m.type === 'homeCodex' && m.signIn === true), what);
    p.onMessage({ type: 'homeSignIn', how: 'chatgpt' });
    await settle();
    assert.deepEqual(engine.asked, [], `${what}: no sign-in from it`);
    p.dispose();
    c.dispose();
  }
});

test('the chat page loads Codex\'s sign-in page, and chat.js gives it the sign-in\'s messages on a Codex page', () => {
  const names = (list) => list.map((x) => x[1]);
  assert.ok(names(SCRIPTS).indexOf('codex-signin.js') > names(SCRIPTS).indexOf('signin-page.js'), 'after the shared sign-in page it is built on');
  assert.ok(names(STYLES).indexOf('codex-signin.css') > names(STYLES).indexOf('signin-page.css'));
  const page = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(page, /const CSI = AGENT === 'Codex' && window\.CodexSignIn \? window\.CodexSignIn\.create\(\{ api \}\) : null;/);
  assert.match(page, /if \(CSI && \(m\.type === 'homeCodex' \|\| m\.type === 'homeSignInState' \|\| m\.type === 'homeSignInKey'\)\) \{ CSI\.onMessage\(m\); return; \}/);
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /codexCmds\.page\(cxComposer, \{ panel, post: \(m\) => chat\.post\(m\), waiting: \(\) => typeof conv\.standsBy === 'function' && conv\.standsBy\(\) === true \}\);/,
    'a conversation waits for its first message while it stands by with no thread');
});

test('the view\'s title bar has no Session History and no New Session while it shows Codex\'s sign-in page', () => {
  const titled = PKG.contributes.menus['view/title'];
  for (const id of ['agentTower.chat.showHistory', 'agentTower.chat.sidebarNewSession']) {
    const it = titled.find((x) => x.command === id);
    assert.ok(it && /&& !agentTower\.chat\.sidebarSignIn$/.test(it.when), id);
  }
  const side = fs.readFileSync(path.join(ROOT, 'src', 'host', 'chat-sidebar.js'), 'utf8');
  assert.match(side, /const SIGN_IN = 'agentTower\.chat\.sidebarSignIn';/);
  assert.match(side, /const on = !!view && !holder && !!homeInfo && homeInfo\.signIn === true;/, 'only while the view shows the home page and it is the sign-in page');
  assert.match(side, /homeInfo = info && Array\.isArray\(info\.modes\) \? info : null;\n\s*markSignIn\(\);/, 'set as the home page is told what it shows');
  assert.match(side, /const flag = \(\) => \{\n\s*lookChanged\.fire\(\);\n\s*markSignIn\(\);/, 'and again as the view takes a conversation or lets it go');
});
