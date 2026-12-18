// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat sidebar's home page says homeReady once every part of it listens (src/host/chat-sidebar.js emptyPage), and
 * the host posts it again the homeCodex it was given before then: VS Code hands a page that loads slowly the messages
 * posted to it before its script has run, which loses them, as Codex's sign-in page once was never shown.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const sidebarMod = require('../../src/host/chat-sidebar');

const settle = () => new Promise((r) => setTimeout(r, 20));
class Emitter {
  constructor() { this.fns = new Set(); this.event = (fn) => { this.fns.add(fn); return { dispose: () => this.fns.delete(fn) }; }; }
  fire(v) { for (const fn of [...this.fns]) fn(v); }
  dispose() { this.fns.clear(); }
}
const MODES = [{ value: 'ask', name: 'Ask for approval', description: 'Always ask' }];
const SIGN_IN = { modes: MODES, mode: 'ask', title: 'q', learn: '', signIn: true };
const SAID = { type: 'homeCodex', on: true, modes: MODES, mode: 'ask', title: 'q', learn: false, signIn: true };

/* A sidebar whose view is built at once; home() answers with what answer() gives. */
function make(answer) {
  const posts = [];
  const vscode = {
    version: '1.110.0', EventEmitter: Emitter,
    commands: { executeCommand: async () => {} },
    env: {}, Uri: { parse: (s) => s }, window: {},
    workspace: { workspaceFolders: [{ uri: { fsPath: '/w' } }], onDidChangeConfiguration: new Emitter().event },
  };
  const heard = new Set();
  const view = { visible: true, description: '', webview: { options: {}, html: '', postMessage: async (m) => { posts.push(m); return true; },
    onDidReceiveMessage: (fn) => { heard.add(fn); return { dispose: () => heard.delete(fn) }; } },
  onDidChangeVisibility: () => ({ dispose() {} }), onDidDispose: () => ({ dispose() {} }), show() {} };
  const s = sidebarMod.createChatSidebar({ vscode, editor: { resolveCustomEditor: async () => {} }, uriOf: (id) => ({ id }), tabOf: () => null,
    home: () => answer(), history: { parts: () => ({ roots: [], csp: 'x', head: '', tail: '' }), attach: () => ({ dispose() {} }) } });
  s.provider.resolveWebviewView(view);
  const say = (m) => { for (const fn of [...heard]) fn(m); };
  /* The page id the view's page says homeReady with. */
  const pageOf = () => Number((/type: 'homeReady', page: (\d+)/.exec(view.webview.html) || [])[1]);
  return { s, view, say, posts, pageOf };
}

test('the home page says homeReady with the page it is, once the page is parsed', () => {
  const html = sidebarMod.emptyPage('n0nce', { csp: 'x', head: '', tail: '' }, 7);
  assert.match(html, /const homeReady = \(\) => vscode\.postMessage\(\{ type: 'homeReady', page: 7 \}\);/);
  assert.match(html, /if \(document\.readyState === 'loading'\) document\.addEventListener\('DOMContentLoaded', homeReady, \{ once: true \}\); else homeReady\(\);<\/script>/,
    'after DOMContentLoaded, when Codex\'s sign-in page has joined the page\'s messages');
  assert.ok(html.indexOf('homeReady') > html.lastIndexOf('CodexSignIn'), 'the page says it after media/codex-signin.js is embedded');
});

test('a homeCodex posted before the page says homeReady is posted to it again then; one posted after is posted once', async () => {
  const early = make(async () => SIGN_IN);
  await settle();
  assert.deepEqual(early.posts, [SAID], 'the host posts it once home() answers');
  early.say({ type: 'homeReady', page: early.pageOf() });
  await settle();
  assert.deepEqual(early.posts, [SAID, SAID], 'and again when the page says it is ready, so that a page that lost the first has it');
  early.s.dispose();

  let answerNow = null;
  const late = make(() => new Promise((ok) => { answerNow = ok; }));
  await settle();
  late.say({ type: 'homeReady', page: late.pageOf() });
  await settle();
  assert.deepEqual(late.posts, [], 'a page ready before home() answers gets nothing yet');
  answerNow(SIGN_IN);
  await settle();
  assert.deepEqual(late.posts, [SAID], 'and the homeCodex once, when home() answers');
  late.s.dispose();
});

test('a homeReady of a home page drawn before the one shown posts nothing', async () => {
  const t = make(async () => SIGN_IN);
  await settle();
  const first = t.pageOf();
  t.s.signInWanted();
  await settle();
  const second = t.pageOf();
  assert.notEqual(second, first, 'the home page is drawn anew');
  const before = t.posts.length;
  t.say({ type: 'homeReady', page: first });
  await settle();
  assert.equal(t.posts.length, before, 'the earlier drawing\'s homeReady does not post to the page drawn after it');
  t.say({ type: 'homeReady', page: second });
  await settle();
  assert.deepEqual(t.posts.slice(before), [SAID], 'the page shown gets its homeCodex again');
  t.s.dispose();
});
