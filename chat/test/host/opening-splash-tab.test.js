// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat tab shows the opening block (src/ui/opening-splash.js) from the moment it is resolved until its chat page is
 * made (src/host/chat-editor.js): the agent's logo, its name with the conversation's title, and Opening…. Once the
 * opening has taken SLOW_OPEN_MS, a line under the block says what it waits for, and the block is drawn again as that
 * changes, or as the window learns the conversation's agent or title. A page that will be taken over as it is never
 * gets the block; a restored tab that gives way to a tab under its title shows none, its stub page that reads its saved
 * state blank, unless it is kept where it is; Retry shows it again.
 * VS Code's resolve (resolveShown) ends once the block is in place, and settled() once the conversation has opened.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const { ChatEditorProvider } = require('../../src/host/chat-editor');
const { createSessionManager } = require('../../src/host/session-manager');
const { createLocks } = require('../../src/host/locks');
const { uriOf } = require('../../src/host/agenttower-source');
const splash = require('../../src/ui/opening-splash');

const A = '3f2b6c1e-0000-4000-8000-0000000000b1';

function setup({ look = { engine: 'claude', title: 'Fix the parser' }, stage = () => 'its history', fail = null, deps = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'na-splash-'));
  let release;
  const gate = new Promise((r) => { release = r; });
  const lines = [];
  const manager = createSessionManager({
    locks: createLocks({ dir, pid: 1000, alive: () => false }),
    info: async (id) => ({ id, title: 'Fix the parser', cwd: '/w', status: 'idle' }),
    makeConversation: async () => {
      await gate;
      if (fail) throw new Error(fail);
      return { on: () => () => {}, send() {}, abort() {}, dispose() {} };
    },
  });
  const shown = [];
  const provider = new ChatEditorProvider({
    manager,
    show: (panel, entry) => { shown.push({ panel, entry }); return { dispose() {} }; },
    focus: () => {},
    openingStage: () => stage(),
    openingLook: () => (typeof look === 'function' ? look() : look),
    log: (l) => lines.push(l),
    ...deps,
  });
  return { provider, shown, lines, release: () => release() };
}

/* The visible words of the block in `html`, in their order. */
const words = (html) => [...String(html).matchAll(/<div class="at-splash-(name|state|why)"[^>]*>([^<]*)<\/div>/g)].map((m) => m[2]);
const flush = () => new Promise((r) => setImmediate(r));

test('a tab shows the opening block from the moment it is resolved until its page is made', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = setup();
  const panel = control.panel();
  const done = s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  const html = panel.webview.html;
  assert.match(html, new RegExp(`<div id="atSplash" role="status"[^>]* data-engine="claude" data-conversation="${A}">`), 'the block is the page, naming its conversation');
  assert.deepStrictEqual(words(html), ['Claude Code · Fix the parser', 'Opening…'], 'the agent with the title, then Opening…');
  assert.match(html, /<svg class="at-splash-logo"/, "Claude Code's logo is drawn in the page");
  assert.match(html, /default-src 'none'; style-src 'nonce-[^']+';"/, 'its style is allowed by a nonce, and nothing else loads');
  assert.doesNotMatch(html, /<script/, 'it runs no script');
  s.release();
  await done;
  assert.strictEqual(s.shown.length, 1, 'the chat page is made once the conversation opens');
});

test('after a few seconds the block says what the opening waits for, and is drawn again as that changes', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  let stage = "the conversation host's answer";
  let look = { engine: '', title: '' };
  const s = setup({ stage: () => stage, look: () => look });
  const panel = control.panel();
  const done = s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.deepStrictEqual(words(panel.webview.html), ['Agent Tower', 'Opening…'], "an agent not known yet: Agent Tower's name");
  assert.match(panel.webview.html, /data-engine=""/);
  look = { engine: 'codex', title: '' };
  t.mock.timers.tick(1000);
  assert.match(panel.webview.html, /data-engine="codex"/, 'the agent once known, before the opening is slow');
  assert.deepStrictEqual(words(panel.webview.html), ['Codex', 'Opening…'], 'a new conversation: the agent alone');
  const before = panel.webview.html;
  t.mock.timers.tick(1000);
  assert.strictEqual(panel.webview.html, before, 'nothing changed, nothing drawn again');
  t.mock.timers.tick(1000);
  assert.deepStrictEqual(words(panel.webview.html), ['Codex', 'Opening…', "Waiting for the conversation host's answer"]);
  assert.ok(s.lines.some((l) => /nothing yet after 3 s, waiting for the conversation host's answer/.test(l)), 'the log names the stage');
  stage = 'its history';
  t.mock.timers.tick(1000);
  assert.deepStrictEqual(words(panel.webview.html), ['Codex', 'Opening…', 'Waiting for its history']);
  stage = '';
  t.mock.timers.tick(1000);
  assert.deepStrictEqual(words(panel.webview.html), ['Codex', 'Opening…', 'Taking longer than usual'], 'with no stage, only that it is slow');
  s.release();
  await done;
  const last = panel.webview.html;
  stage = 'the model list';
  t.mock.timers.tick(5000);
  assert.strictEqual(panel.webview.html, last, 'once the page is made, the block is not drawn again');
  assert.ok(s.lines.some((l) => /opening .* in its tab took \d+ ms/.test(l)));
});

test('a page another one replaced is not drawn over by the block, and a page taken over as it is never gets the block', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = setup();
  const panel = control.panel();
  const done = s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  panel.webview.html = '<p>another page</p>';
  t.mock.timers.tick(1000);
  assert.strictEqual(panel.webview.html, '<p>another page</p>', 'the tick draws the block only over its own page');
  s.release();
  await done;

  const s2 = setup();
  const kept = Object.assign(control.panel(), { adoptsPage: { text: 'Hi' } });
  kept.webview.html = '<p>the page it takes over</p>';
  const d2 = s2.provider.resolveCustomEditor(s2.provider.openCustomDocument(uriOf(A)), kept);
  t.mock.timers.tick(4000);
  assert.strictEqual(kept.webview.html, '<p>the page it takes over</p>');
  s2.release();
  await d2;
});

test("the block in the sidebar takes the side bar's background; one that failed opens again under the block", async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  const s = setup({ fail: 'no such conversation' });
  const side = Object.assign(control.panel(), { inSidebar: true });
  const done = s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), side);
  assert.match(side.webview.html, /<html lang="en" data-place="sidebar">/);
  s.release();
  await done;
  assert.match(side.webview.html, /could not be opened: no such conversation/);
  const again = s.provider.retry(A, [...s.provider.failed.get(A)][0]);
  assert.match(side.webview.html, /id="atSplash"/, 'Retry shows the block while it opens again');
  await again;
});

test("a restored tab that gives way to a tab under its title shows no block, so that the block shows once, in the tab that gets the page", async () => {
  let readState = null, keepIt = null;
  const s = setup({ deps: { renameRestored: (uri, keep, read) => { readState = read; keepIt = keep; return true; } } });
  const panel = control.panel();
  const sets = [];
  let html = '';
  Object.defineProperty(panel.webview, 'html', { get: () => html, set: (v) => { html = v; sets.push(v); } });
  await s.provider.resolveCustomEditor(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.deepStrictEqual(sets, [], 'nothing is put in the tab before the stub reads its state');
  const reading = readState();
  assert.match(html, /restoredState/, 'the stub reads the saved state');
  assert.doesNotMatch(html, /atSplash/, 'and draws no block');
  assert.match(html, /background: var\(--vscode-editor-background\)/, "on the editor's background");
  assert.match(html, /style-src 'nonce-([^']+)'; script-src 'nonce-\1';/, 'its style and its script use the same nonce');
  panel.fromPage({ type: 'restoredState', state: { draft: 'x' } });
  assert.deepStrictEqual(await reading, { draft: 'x' });
  /* Where the tab under the title does not open, the restored tab opens the conversation where it is, with the block. */
  keepIt();
  assert.match(html, /id="atSplash"/, 'a tab kept where it was shows the block while it opens');
  assert.deepStrictEqual(words(html), ['Claude Code · Fix the parser', 'Opening…']);
  s.release();
  await flush();
});

test('the resolve VS Code waits on ends as soon as the tab has the block; settled() ends once the conversation has opened', async () => {
  const s = setup();
  const panel = control.panel();
  const r = s.provider.resolveShown(s.provider.openCustomDocument(uriOf(A)), panel);
  assert.strictEqual(r, undefined, 'nothing for VS Code to wait for');
  assert.match(panel.webview.html, /id="atSplash"/, 'the block is in place already');
  let over = false;
  const settled = s.provider.settled(A).then(() => { over = true; });
  await flush();
  assert.strictEqual(over, false, 'the opening is still held');
  assert.strictEqual(s.shown.length, 0);
  s.release();
  await settled;
  assert.strictEqual(s.shown.length, 1, 'settled once the conversation opened and its page was made');
  let none = false;
  await s.provider.settled('3f2b6c1e-0000-4000-8000-0000000000b9').then(() => { none = true; });
  assert.strictEqual(none, true, 'a conversation no tab is opening is settled at once');
});

test('the line names what each stage waits for in the words the log uses', () => {
  assert.strictEqual(splash.whyOf('its history'), 'Waiting for its history');
  assert.strictEqual(splash.whyOf(''), 'Taking longer than usual');
});
