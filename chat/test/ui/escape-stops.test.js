// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for agentTower.chat.escapeStops: on, Esc stops a running turn; off, as Claude Code's panel with
 * claudeCode.escapeStopsClaude off, Esc only closes menus and boxes and a request's hint no longer names it.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const C = require('../../media/composer.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const HOST = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const PKG = JSON.parse(fs.readFileSync(path.join(ROOT, '..', 'package.json'), 'utf8'));

test('Esc stops a running turn unless the setting is off; it closes what is open either way', () => {
  assert.equal(C.escapeAction({ status: 'running' }), 'abort');
  assert.equal(C.escapeAction({ status: 'running', stops: false }), null);
  assert.equal(C.escapeAction({ status: 'running', stops: false, menu: true }), 'closeMenu');
  assert.equal(C.escapeAction({ status: 'running', stops: false, box: true }), 'closeBox');
  assert.equal(C.escapeAction({ status: 'idle' }), null);
});

test('the setting goes from package.json through the panel to the page\'s Esc and a request\'s hint', () => {
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  assert.equal(props['agentTower.chat.escapeStops'].default, true);
  assert.match(HOST, /escapeStops: cfg\(\)\.get\('escapeStops'\) !== false/);
  assert.match(HOST, /\['useCtrlEnterToSend', 'escapeStops', 'contextUsageThreshold', 'attachOpenFile', 'attachSelection', 'hideOnboarding', 'codex\.followUpQueueMode'\]/, 'a change reaches the open pages');
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: createFakeConversation({ turns: [] }),
    listModels: async () => [], respond() {}, composer: () => ({ escapeStops: false }) });
  try {
    chat.postComposer();
    assert.equal(panel.posted.filter((m) => m.type === 'composer').pop().escapeStops, false);
  } finally { chat.dispose(); }
  assert.match(PAGE, /stops: composerSet\.escapeStops !== false,\n\s+request: /);
  assert.match(PAGE, /const escHint = \(\) => \(composerSet\.escapeStops !== false \? ' · Esc stops the turn' : ''\);/);
  const hints = PAGE.match(/to answer[^`'\n]*`/g) || [];
  assert.ok(hints.length >= 2 && hints.every((h) => h === 'to answer${escHint()}`'), `every hint: ${hints.join(' | ')}`);
});

test('the context ring stays hidden until more of the window than agentTower.chat.contextUsageThreshold is in use', () => {
  assert.equal(C.belowThreshold(30, 50), true);
  assert.equal(C.belowThreshold(50, 50), true, 'more than the threshold, as Claude Code words it');
  assert.equal(C.belowThreshold(51, 50), false);
  assert.equal(C.belowThreshold(null, 50), true, 'nothing known yet');
  assert.equal(C.belowThreshold(null, 0), false, 'a threshold of 0 shows it from the start');
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  assert.equal(props['agentTower.chat.contextUsageThreshold'].default, 0);
  assert.match(HOST, /contextThreshold: Math\.max\(0, Math\.min\(100, Number\(cfg\(\)\.get\('contextUsageThreshold'\)\) \|\| 0\)\)/);
  assert.match(PAGE, /ring\.classList\.toggle\('below-threshold', C\.belowThreshold\(ringPct, composerSet\.contextThreshold\)\);/);
});

test('Esc declines a waiting permission request and cancels a waiting question whether or not it stops the turn', () => {
  assert.equal(C.escapeAction({ status: 'running', stops: false, request: true }), 'deny');
  assert.equal(C.escapeAction({ status: 'running', stops: false, ask: true }), 'cancelAsk');
  assert.equal(C.escapeAction({ status: 'idle', request: true }), 'deny', 'a background agent\'s request after the turn ended');
  assert.equal(C.escapeAction({ status: 'idle', stops: false, ask: true }), 'cancelAsk');
  assert.equal(C.escapeAction({ status: 'running', request: true }), 'abort', 'stopping the turn answers it the same way');
  assert.equal(C.escapeAction({ status: 'running', stops: false, request: true, menu: true }), 'closeMenu', 'an open list first');
  assert.match(PAGE, /request: !!waiting, ask: !!asked \}\);/);
  assert.match(PAGE, /else if \(act === 'deny'\) \{ e\.preventDefault\(\); answer\(waiting, 'deny'\); \}/);
  assert.match(PAGE, /else if \(act === 'cancelAsk'\) \{ e\.preventDefault\(\); answerAsk\(asked, false\); \}/);
  assert.match(PAGE, /if \(no && \(NEW_LOOK \|\| AGENT === 'Codex'\)\) no\.dataset\.esc = AGENT === 'Claude Code' \|\| AGENT === 'Codex' \|\| composerSet\.escapeStops === false \? 'Esc' : '';/,
    'No names Esc on a Claude Code page, where stopping the turn declines it too, on a Codex page, whose Esc declines it, and on the others only while Esc does not stop the turn');
  assert.match(PAGE, /\|\| \(AGENT === 'Codex' \? \(entry\.decide \|\| \[\]\)\.find\(\(b\) => b\.dataset\.decision === 'decline'\) : null\);/, "on a Codex page the answer that declines is Codex's own Deny");
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  assert.match(props['agentTower.chat.escapeStops'].description, /declines permission requests and questions/);
});
