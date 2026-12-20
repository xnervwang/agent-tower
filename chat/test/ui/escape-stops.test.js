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
  assert.match(HOST, /\['useCtrlEnterToSend', 'ctrlJInsertsNewline', 'escapeStops', 'contextUsageThreshold', 'attachOpenFile', 'attachSelection', 'hideOnboarding', 'replyWholeLines', 'codex\.followUpQueueMode'\]/, 'a change reaches the open pages');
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
  assert.match(PAGE, /else if \(act === 'deny'\) \{ e\.preventDefault\(\); answer\(waiting, 'deny', \{ byEscape: true \}\); \}/);
  assert.match(PAGE, /else if \(act === 'cancelAsk'\) \{ e\.preventDefault\(\); answerAsk\(asked, false\); \}/);
  assert.match(PAGE, /if \(no && \(NEW_LOOK \|\| AGENT === 'Codex'\)\) no\.dataset\.esc = 'Esc';/,
    'No names Esc on a Claude Code or OpenCode page, whose card takes Esc in its box and on its answers, and on a Codex page, whose Esc declines it');
  assert.match(PAGE, /\|\| \(AGENT === 'Codex' \? \(entry\.decide \|\| \[\]\)\.find\(\(b\) => b\.dataset\.decision === 'decline'\) : null\);/, "on a Codex page the answer that declines is Codex's own Deny");
  const props = Object.assign({}, ...[].concat(PKG.contributes.configuration).map((c) => c.properties || {}));
  assert.match(props['agentTower.chat.escapeStops'].description, /declines permission requests and questions/);
});

test('Esc twice within 800 ms in the empty box of an idle Claude Code conversation opens the list of /rewind, as in the Claude Code panel', () => {
  assert.deepEqual(C.escTwice({ last: 0, now: 1000, counts: true }), { open: false, last: 1000 }, 'the first Esc is kept');
  assert.deepEqual(C.escTwice({ last: 1000, now: 1800, counts: true }), { open: true, last: 0 }, 'the second within 800 ms opens the list');
  assert.deepEqual(C.escTwice({ last: 1000, now: 1801, counts: true }), { open: false, last: 1801 }, 'a later one counts as a first');
  assert.deepEqual(C.escTwice({ last: 1000, now: 1200, closes: true, counts: true }), { open: false, last: 0 }, 'an Esc that closes a list or a box starts again');
  assert.deepEqual(C.escTwice({ last: 1000, now: 1200, counts: false }), { open: false, last: 1000 }, 'one that may not count leaves the count as it is');
  const keys = /input\.addEventListener\('keydown', \(e\) => \{([\s\S]*?)\n  \}\);\n/.exec(PAGE)[1];
  assert.match(keys, /if \(e\.key !== 'Escape'\) escAt = 0;/, 'any other key starts again');
  assert.match(keys, /!e\.repeat && !goalMode\) \{\n\s*const twice = C\.escTwice\(\{ last: escAt, now: Date\.now\(\), closes: !nothingOpen\(\), counts: rewindsOnEsc\(\) \}\);/, 'a held Esc does not count');
  assert.match(keys, /\n\s*if \(e\.key === 'Escape' && !composing && !e\.ctrlKey && !e\.metaKey && !e\.altKey && !e\.shiftKey && !e\.repeat && !goalMode\) \{\n\s*const twice = C\.escTwice\(/,
    'only Esc counts: after another key in the empty box, such as Enter or an arrow, one Esc does not open the list');
  assert.match(keys, /if \(twice\.open\) \{\n\s*e\.preventDefault\(\);\n\s*e\.stopPropagation\(\);\n\s*CL\.openRewind\(\);/);
  assert.match(PAGE, /const rewindsOnEsc = \(\) => AGENT === 'Claude Code' && !!CL && typeof CL\.openRewind === 'function' && caps\.rewind === true && !input\.value\n\s*&& !!head && head\.status === 'idle' && !pageAsk && !CL\.dialogOpen\(\) && !openPermission\(\) && !dockedAsk\(\);/,
    'only on a Claude Code page that can rewind, with the box empty, the conversation idle and nothing asked');
  const EXTRAS = fs.readFileSync(path.join(ROOT, 'media', 'claude-extras.js'), 'utf8');
  assert.match(EXTRAS, /openRewind: \(\) => openDialog\('rewind'\),/, 'the same list as /rewind');
});
