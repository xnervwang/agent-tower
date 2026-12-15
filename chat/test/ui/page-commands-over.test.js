// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the page's slash commands that stand in for the agent's command of their name: the host's carry `over`
 * and `args` into the menu, so that /copy, /export, /hooks and the like are the page's even when the program lists a
 * command of that name; on a Claude Code page bare /model, /effort and /context open the model list and the box over
 * the context ring, as the Claude Code panel takes them; and that box says when its breakdown is being read or could
 * not be.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
async function until(ok, what) {
  const end = Date.now() + 5000;
  while (!ok()) {
    if (Date.now() > end) throw new Error(`gave up waiting for ${what}`);
    await settle(5);
  }
}

test("the host's page commands keep `over` and `args` in the menu, so the page's stand in for the program's of their name", () => {
  assert.match(PAGE, /const list = hostCommands\.map\(\(c\) => \(\{ name: c\.name, description: c\.description, icon: c\.icon,\n\s*\.\.\.\(c\.over === true \? \{ over: true \} : \{\}\), \.\.\.\(c\.args === true \? \{ args: true \} : \{\}\),/);
  const agent = [{ name: 'copy', description: "the program's" }, { name: 'model', description: "the program's" }, { name: 'review', description: '' }];
  const page = [{ name: 'copy', description: 'Copy the latest reply', over: true, args: true }, { name: 'model', description: 'Choose the model', over: true }];
  const got = C.slashItems(agent, page, '', {});
  assert.deepEqual(got.filter((c) => c.name === 'copy' || c.name === 'model').map((c) => [c.name, c.page]), [['copy', true], ['model', true]],
    "the program's /copy and /model are not listed beside them");
  assert.ok(got.some((c) => c.name === 'review' && !c.page), 'the rest of the program\'s are');
});

test('on a Claude Code page /model, /effort and /context are the page\'s, each shown only where it can open', () => {
  assert.match(PAGE, /const cc = AGENT === 'Claude Code';\n\s*button\('model', 'Choose the model', 'sparkle', modelSel, cc\);/);
  assert.match(PAGE, /if \(cc && !modelSel\.hidden && !modelSel\.disabled && effortNow\(\)\) own\(\{ name: 'effort', description: 'Choose the effort', icon: 'dashboard', section: 'Model', over: true, run: \(\) => \{ if \(modelMenu\.hidden\) openModels\(\); \} \}\);/);
  assert.match(PAGE, /if \(cc\) own\(\{ name: 'context', description: 'Show what fills the context window', icon: 'pie-chart', over: true, run: \(\) => \{ ctxKeepUntil = performance\.now\(\) \+ 500; openCtxBox\(true\); \} \}\);/);
  assert.match(PAGE, /const own = \(c\) => \{ const i = list\.findIndex\(\(x\) => x\.name === c\.name\); if \(i >= 0\) list\.splice\(i, 1\); list\.push\(c\); \};/,
    "the page's own replaces a host command of its name");
  assert.match(PAGE, /if \(!ctxBox\.hidden && performance\.now\(\) > ctxKeepUntil && !ctxBox\.contains\(e\.target\) && !ring\.contains\(e\.target\)\) closeCtxBox\(\);/,
    'the click that picked /context from the menu does not close the box it opened');
});

test('a command that stands in for the program\'s, typed bare and sent, runs on the page; with words after it, it goes to the program', () => {
  const page = [{ name: 'model', over: true, run: () => {} }, { name: 'focus', run: () => {} }, { name: 'plugin:x', over: true }];
  assert.equal(P.bareOver('/model', page), page[0]);
  assert.equal(P.bareOver('  /model \n', page), page[0]);
  assert.equal(P.bareOver('/model claude-sonnet-5-5', page), null, 'a model named after it is for the program');
  assert.equal(P.bareOver('/focus', page), null, 'only one marked over');
  assert.equal(P.bareOver('/Model', page), null);
  assert.equal(P.bareOver('/plugin:x', page), page[2]);
  assert.equal(P.bareOver('model', page), null);
  assert.equal(P.bareOver('', page), null);
  assert.match(PAGE, /const bare = P\.bareOver\(text, pageCommands\(\)\);\n\s*if \(bare\) \{\n\s*input\.value = '';\n\s*closeMenu\(\);\n\s*saveDraft\(\);\n\s*paintSend\(\);\n\s*bare\.run\(\);\n\s*return;\n\s*\}/);
});

test("the box over the context ring says the breakdown is being read, or why it could not be, in the Claude Code panel's words", () => {
  assert.equal(P.ctxAskLine({ state: 'loading' }, false), 'Loading context usage…');
  assert.equal(P.ctxAskLine({ state: 'loading' }, true), '', 'the last breakdown stays while a new one is read');
  assert.equal(P.ctxAskLine({ state: 'failed', reason: 'the program stopped' }, true), 'Couldn’t load context usage: the program stopped');
  assert.equal(P.ctxAskLine({ state: 'failed', reason: '' }, false), 'Couldn’t load context usage: no answer came');
  assert.equal(P.ctxAskLine(null, false), '');
  assert.match(PAGE, /const asked = P\.ctxAskLine\(ctxAsk, !!\(head && head\.contextDetail\)\);\n\s*if \(asked\) out\.push\(el\('div', 'ctx-status', asked\)\);/);
  assert.match(PAGE, /\} else if \(m\.type === 'contextUsage'\) \{\n\s*ctxAsk = m\.state === 'loading' \|\| m\.state === 'failed' \? \{ state: m\.state, reason: typeof m\.reason === 'string' \? m\.reason\.slice\(0, 300\) : '' \} : null;/);
  assert.match(CSS, /\.ctx-status \{\n\s*margin-top: 4px;\n\s*color: var\(--muted\);/);
});

function setup(contextUsage) {
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.contextUsage = contextUsage;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {}, now: () => 1000 });
  panel.fromPage({ type: 'ready' });
  return { panel, chat };
}
const told = (panel) => panel.posted.filter((m) => m.type === 'contextUsage').map((m) => (m.reason ? `${m.state}: ${m.reason}` : m.state));

test('the panel tells the page when it asks for the breakdown, when the answer came, and why none did', async () => {
  const USAGE = { totalTokens: 10, maxTokens: 100, categories: [{ name: 'Messages', tokens: 10, kind: 'used' }] };
  let a = setup(async () => USAGE);
  try {
    a.panel.fromPage({ type: 'contextUsage' });
    await until(() => told(a.panel).length === 2, 'the answer');
    assert.deepEqual(told(a.panel), ['loading', 'done']);
  } finally { a.panel.dispose(); }
  a = setup(async () => { throw new Error('the program stopped'); });
  try {
    a.panel.fromPage({ type: 'contextUsage' });
    await until(() => told(a.panel).length === 2, 'the failure');
    assert.deepEqual(told(a.panel), ['loading', 'failed: the program stopped']);
  } finally { a.panel.dispose(); }
  a = setup(async () => null);
  try {
    a.panel.fromPage({ type: 'contextUsage' });
    await until(() => told(a.panel).length === 2, 'the empty answer');
    assert.deepEqual(told(a.panel), ['loading', 'failed: the agent gave no breakdown']);
  } finally { a.panel.dispose(); }
});
