// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * agentTower.chat.transcriptWidth: how wide messages and the message box can get, as Claude Code's panel takes
 * claudeCode.transcriptWidth (narrow 768, medium 960, wide 1280 pixels, the default, and full 100000, as wide as the
 * page). The panel sends the width with the page's view ('width' { px }), and the page lays its column out in it
 * (chat.css --dock), and once the column is wider than 1280 its message box and requests in --box-dock, 680 pixels.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PKG = require(path.join(ROOT, '..', 'package.json'));
const chatText = require('./page-text');
const PAGE = chatText.script();
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const css = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');

test('the setting is the same as Claude Code\'s', () => {
  const p = PKG.contributes.configuration.properties['agentTower.chat.transcriptWidth'];
  assert.deepEqual([p.type, p.enum, p.default, p.scope], ['string', ['narrow', 'medium', 'wide', 'full'], 'wide', 'application']);
  assert.deepEqual(p.enumDescriptions, ['Up to 768 pixels.', 'Up to 960 pixels.', 'Up to 1280 pixels, with diffs side by side when there is room.',
    'As wide as the panel or tab, with diffs side by side when there is room. The message box gets up to 680 pixels.']);
  assert.match(INDEX, /width: \(\) => \(\{ narrow: 768, medium: 960, full: 100000 \}\)\[vscode\.workspace\.getConfiguration\(brand\.prefix\)\.get\('transcriptWidth', 'wide'\)\] \|\| 1280,/);
  assert.match(INDEX, /\[\.\.\.PAGE_PARTS, 'spinnerVerbs', 'transcriptWidth'\]\.some\(/, 'a change goes to every page at once');
});

test('the panel sends the page its width', () => {
  const run = (view) => {
    const panel = createFakePanel();
    const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }), listModels: async () => [], respond() {}, view });
    try { panel.fromPage({ type: 'ready' }); return panel.posted.filter((m) => m.type === 'width').map((m) => m.px); } finally { chat.dispose(); }
  };
  const view = (w) => ({ focus: () => false, pin: () => true, width: () => w });
  assert.deepEqual(run(view(768)), [768]);
  assert.deepEqual(run(view(960)), [960]);
  assert.deepEqual(run(view(100000)), [100000]);
  assert.deepEqual(run(view(5000)), [1280]);
  assert.deepEqual(run({ focus: () => false }), []);
});

test('the page lays its column out in a width it is sent only when that is 768, 960, 1280 or 100000', () => {
  assert.match(PAGE, /\} else if \(m\.type === 'width'\) \{[\s\S]{0,500}if \(\[768, 960, 1280, 100000\]\.includes\(m\.px\)\) \{\n\s*document\.body\.style\.setProperty\('--dock', `\$\{m\.px\}px`\);\n\s*if \(m\.px > 1280\) document\.body\.style\.setProperty\('--box-dock', '680px'\);\n\s*else document\.body\.style\.removeProperty\('--box-dock'\);/);
});

test('at full the message box and its requests keep 680 pixels, centred, while the log takes the page\'s width', () => {
  const BOX = 'var(--box-dock, var(--dock))';
  /* The message box, an open request and the cards over the message box are as wide as the message box. */
  assert.match(css('chat-composer.css'), /#dock \{\n  position: relative;\n  max-width: var\(--box-dock, var\(--dock\)\);\n  margin: 0 auto;/);
  assert.match(css('chat-log.css'), /\.permission:not\(\.settled\), \.question:not\(\.settled\) \{[^}]*max-width: var\(--box-dock, var\(--dock\)\);/);
  assert.equal(css('claude-extras.css').split(`max-width: ${BOX};`).length - 1, 2, 'the offer card and the always-deliver line');
  for (const [f, rule] of [['chat-look.css', 'body {'], ['claude-row-look.css', 'body[data-look="panel"] {'], ['codex-chrome.css', 'body[data-look="codex"] {']]) {
    const rules = css(f).split(`\n${rule}\n`).slice(1).map((r) => r.slice(0, r.indexOf('}')));
    assert.ok(rules.some((r) => r.includes(`--ask-w: min(${BOX}, `)), `${f}: an open request is as wide as the message box`);
  }
  /* An open request stands over the centred message box: --ask-l in from the log's left edge, none while the box is as
     wide as the column, and its right margin gives that back. */
  const look = css('chat-look.css');
  assert.match(look, /--ask-l: max\(0px, calc\(\(100vw - var\(--box-dock, var\(--dock\)\)\) \/ 2 - max\(var\(--chat-edge, var\(--page-side\)\), calc\(\(100vw - var\(--dock\)\) \/ 2\)\)\)\);/);
  assert.match(look, /body \.permission:not\(\.settled\),\nbody \.question:not\(\.settled\) \{\n  align-self: flex-start;\n  width: var\(--ask-w\);\n  max-width: none;\n  margin-left: var\(--ask-l\);\n  margin-right: calc\(100% - var\(--ask-w\) - var\(--ask-l\)\);\n\}/);
  /* The log's column, its pinned message, the header, the find bar and a program's exit box keep --dock, the column. */
  for (const f of ['chat-box.css', 'chat-look.css', 'claude-row-look.css', 'claude-page-head.css', 'claude-pin-place.css', 'claude-find.css', 'codex-chrome.css']) {
    const rules = css(f).split('\n').filter((l) => !l.trimStart().startsWith('--ask-l:')).join('\n');
    const seen = [...rules.matchAll(/\(100(?:%|vw) - var\(--([a-z-]+)(?:, \d+px)?\)\) \/ 2/g)].map((m) => m[1]);
    assert.ok(seen.length > 0 && seen.every((v) => v === 'dock'), `${f}: its side margins are half of what the column leaves (${seen})`);
  }
  assert.doesNotMatch(css('claude-row-look.css') + css('chat-look.css'), /#log \{[^}]*box-dock/);
});
