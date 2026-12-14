// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A chat page that shows a history only, of a conversation another program has open: the banner the panel sends the
 * page, its Retry, the message box that sends nothing, and the page's and style sheet's side of it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');

function setup(extra = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const sent = [];
  const conversation = { id: '01a27200-0000-7000-8000-00000000c0de', engine: 'codex', cwd: '/w', on: () => () => {},
    send: (text) => { sent.push(text); return Promise.resolve(); }, abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, ...extra });
  return { vscode, panel, chat, sent };
}
const banners = (panel) => panel.posted.filter((m) => m.type === 'readOnly').map(({ text, retry, busy }) => ({ text, retry, busy }));

test('a read-only page gets its banner each time it loads, and a new one when it changes', async () => {
  const retried = [];
  const { panel, chat } = setup({ readOnly: { text: 'Open in the terminal interface on pts/3 in ~/proj. This tab opens it here once it is closed there.', retry: true },
    retry: () => retried.push(1) });
  chat.setReadOnly({ text: 'Opening this conversation here…', retry: true, busy: true });
  assert.deepEqual(banners(panel), [], 'nothing before the page is ready');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(banners(panel), [{ text: 'Opening this conversation here…', retry: true, busy: true }], 'the latest banner, after the page has loaded');
  chat.setReadOnly({ text: 'Open in another Codex process.', retry: true });
  await settle();
  assert.deepEqual(banners(panel).pop(), { text: 'Open in another Codex process.', retry: true, busy: false });
  chat.setReadOnly({ text: '  ' });
  assert.equal(banners(panel).length, 2, 'a banner without text is not sent');
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(banners(panel).pop(), { text: 'Open in another Codex process.', retry: true, busy: false }, 'a page loaded again gets it again');
  panel.fromPage({ type: 'retry' });
  await settle();
  assert.deepEqual(retried, [1], "the banner's Retry");
  chat.dispose();
});

test('a read-only page sends no message, and a page that is not read-only gets no banner and ignores Retry', async () => {
  const ro = setup({ readOnly: { text: 'Open in Agent Tower in another window. This tab opens it here once it is closed there.' } });
  ro.panel.fromPage({ type: 'ready' });
  ro.panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(ro.sent, []);
  assert.equal(banners(ro.panel)[0].retry, false, 'Retry only when asked for');

  const retried = [];
  const plain = setup({ retry: () => retried.push(1) });
  plain.panel.fromPage({ type: 'ready' });
  plain.chat.setReadOnly({ text: 'Open elsewhere.', retry: true });
  plain.panel.fromPage({ type: 'retry' });
  plain.panel.fromPage({ type: 'send', text: 'hello' });
  await settle();
  assert.deepEqual(banners(plain.panel), []);
  assert.deepEqual(retried, []);
  assert.deepEqual(plain.sent, ['hello']);
  ro.chat.dispose();
  plain.chat.dispose();
});

test("the page draws the banner above the log, puts the message box out of use, and its Retry asks the extension and waits while busy", () => {
  assert.match(PAGE, /\} else if \(m\.type === 'readOnly'\) \{\n\s*applyReadOnly\(m\);/);
  const fn = PAGE.slice(PAGE.indexOf('function applyReadOnly(m)'), PAGE.indexOf('/* ---------- messages from the extension ---------- */'));
  assert.match(fn, /document\.body\.insertBefore\(heldBar, \$\('middle'\)\)/, 'above the log, as the first thing in the page');
  assert.match(fn, /api\.postMessage\(\{ type: 'retry' \}\)/);
  assert.match(fn, /retry\.hidden = m\.retry !== true;/);
  assert.match(fn, /retry\.disabled = m\.busy === true;/);
  assert.match(fn, /form\.inert = true;/, 'the message box takes no input');
  assert.match(fn, /classList\.add\('read-only'\)/);
  assert.doesNotMatch(fn, /innerHTML/, 'the text is set as text');
});

test("the banner's colours are the theme's, its spacing and corners the page's own", () => {
  const block = CSS.slice(CSS.indexOf('.held-bar {'), CSS.indexOf('body.read-only #welcome'));
  assert.ok(block.length > 0);
  assert.doesNotMatch(block, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no colour of its own');
  assert.match(block, /background: var\(--vscode-inputValidation-warningBackground/);
  assert.match(block, /border-left: 3px solid var\(--vscode-inputValidation-warningBorder/);
  assert.match(block, /border-radius: 6px;/);
  for (const m of block.matchAll(/(?:margin|padding|gap): ([^;]+);/g)) {
    for (const v of m[1].split(/\s+/)) assert.ok(['0', '4px', '8px', '12px', '16px', '24px'].includes(v), `spacing ${v}`);
  }
  assert.match(CSS, /body\.read-only #composer \{\s*opacity: 0\.5;/);
  assert.match(CSS, /body\.read-only #welcome \{\s*display: none;/);
});
