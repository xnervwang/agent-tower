// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The warning about an agy older than 1.5.20 (src/host/agy-prune-notice.js): before 1.5.15 it deletes all but its 500
 * most recent saved conversations each time it starts; from 1.5.15 to 1.5.19 it lists the Antigravity app's
 * conversations, which fail when sent a message. Told once for each such version in a notification that holds nothing
 * up, kept in the global state every window shares, and not for 1.5.20 or later or a version that cannot be read. And
 * the window's opening of an Antigravity conversation watches it without waiting (chat/index.js makeConversation).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createAgyPruneNotice, KEY, BUTTON, DOC } = require('../../src/host/agy-prune-notice');

const INDEX = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');

/* The extension's global state, shared by the windows given it. */
function memoOf() {
  const kept = new Map();
  return { get: (k, d) => (kept.has(k) ? kept.get(k) : d), update: (k, v) => { kept.set(k, v); return Promise.resolve(); }, kept };
}

/* A VS Code whose warnings are recorded; `answer(call)` gives what each resolves with. */
function vscodeOf(answer = () => Promise.resolve(undefined)) {
  const warnings = [];
  const opened = [];
  return {
    warnings,
    opened,
    window: { showWarningMessage: (...args) => { warnings.push(args); return answer(args); } },
    env: { openExternal: (uri) => { opened.push(String(uri)); return Promise.resolve(true); } },
    Uri: { parse: (s) => ({ toString: () => s }) },
  };
}

/* An Antigravity conversation as the window holds it: its program's version and its events. */
function conversationOf(version, engine = 'antigravity') {
  const listeners = new Set();
  const c = {
    engine,
    version,
    programVersion: () => c.version,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const fn of [...listeners]) fn(ev); },
    listeners,
  };
  return c;
}

const tick = () => new Promise((r) => setImmediate(r));

test('an agy older than 1.5.15 is told about once, in a warning notification that is not modal, with How to Update', () => {
  const vscode = vscodeOf();
  const memo = memoOf();
  const n = createAgyPruneNotice({ vscode, memo });
  assert.equal(n.check('1.4.2'), 'shown');
  assert.equal(vscode.warnings.length, 1);
  const [text, ...rest] = vscode.warnings[0];
  assert.match(text, /Antigravity CLI \(agy\) 1\.4\.2 deletes all but your 500 most recent saved conversations each time it starts/);
  assert.match(text, /pinned or archived in Agent Tower/);
  assert.match(text, /Update agy to 1\.5\.20 or later\.$/);
  assert.doesNotMatch(text, /trajectory not found/);
  assert.ok(!rest.some((x) => x && typeof x === 'object' && x.modal === true), 'not a modal dialog');
  assert.deepEqual(rest, [BUTTON]);
  assert.deepEqual(memo.kept.get(KEY), ['1.4.2']);
});

test('the same version is not told about again, in this window or another that shares the global state', () => {
  const memo = memoOf();
  const one = vscodeOf();
  const first = createAgyPruneNotice({ vscode: one, memo });
  assert.equal(first.check('1.4.2'), 'shown');
  assert.equal(first.check('1.4.2'), 'told');
  assert.equal(first.check({ text: '1.4.2' }), 'told');
  const two = vscodeOf();
  assert.equal(createAgyPruneNotice({ vscode: two, memo }).check('1.4.2'), 'told');
  assert.equal(one.warnings.length, 1);
  assert.equal(two.warnings.length, 0);
});

test('another version still too old is told about once more, and both stay kept', () => {
  const vscode = vscodeOf();
  const memo = memoOf();
  const n = createAgyPruneNotice({ vscode, memo });
  assert.equal(n.check('1.4.2'), 'shown');
  assert.equal(n.check('1.5.14'), 'shown');
  assert.equal(vscode.warnings.length, 2);
  assert.match(vscode.warnings[1][0], /agy\) 1\.5\.14 deletes/);
  assert.deepEqual(memo.kept.get(KEY), ['1.4.2', '1.5.14']);
  assert.equal(n.check('1.5.14'), 'told');
  assert.equal(vscode.warnings.length, 2);
});

test("an agy from 1.5.15 to 1.5.19 is told once that it lists the Antigravity app's conversations, which fail when sent a message", () => {
  const vscode = vscodeOf();
  const memo = memoOf();
  const n = createAgyPruneNotice({ vscode, memo });
  assert.equal(n.check('1.5.15'), 'shown');
  assert.equal(n.check('1.5.15'), 'told');
  assert.equal(vscode.warnings.length, 1);
  const [text, ...rest] = vscode.warnings[0];
  assert.match(text, /Antigravity CLI \(agy\) 1\.5\.15 lists the Antigravity app's conversations along with its own/);
  assert.match(text, /appear in Agent Tower but fail with "trajectory not found" when you send a message/);
  assert.match(text, /Update agy to 1\.5\.20 or later\.$/);
  assert.doesNotMatch(text, /500 most recent/);
  assert.deepEqual(rest, [BUTTON]);
  assert.equal(n.check({ text: '1.5.19' }), 'shown');
  assert.match(vscode.warnings[1][0], /agy\) 1\.5\.19 lists the Antigravity app's conversations/);
  assert.equal(createAgyPruneNotice({ vscode: vscodeOf(), memo }).check('1.5.19'), 'told', 'another window');
  assert.equal(vscode.warnings.length, 2);
  assert.deepEqual(memo.kept.get(KEY), ['1.5.15', '1.5.19']);
});

test('1.5.20 and later are not told about, nor a version that cannot be read', () => {
  const vscode = vscodeOf();
  const memo = memoOf();
  const n = createAgyPruneNotice({ vscode, memo });
  for (const v of ['1.5.20', '1.5.21', '1.6.6', '2.0.0', { text: '1.5.32' }]) assert.equal(n.check(v), 'current', JSON.stringify(v));
  for (const v of ['', null, undefined, 'unknown', '1.4', { text: '' }, {}]) assert.equal(n.check(v), 'unknown', JSON.stringify(v));
  assert.equal(vscode.warnings.length, 0);
  assert.equal(memo.kept.has(KEY), false);
});

test('How to Update opens the section on updating agy', async () => {
  const vscode = vscodeOf(() => Promise.resolve(BUTTON));
  createAgyPruneNotice({ vscode, memo: memoOf() }).check('1.2.0');
  await tick();
  assert.deepEqual(vscode.opened, [DOC]);
  assert.match(DOC, /docs\/antigravity-setup\.md#update-antigravity-cli$/);
});

test('the notice holds nothing up: check() and watch() return while the notification is still open', () => {
  const vscode = vscodeOf(() => new Promise(() => {}));
  const n = createAgyPruneNotice({ vscode, memo: memoOf() });
  assert.equal(n.check('1.4.2'), 'shown');
  const conv = conversationOf('1.3.0');
  const stop = n.watch(conv);
  assert.equal(typeof stop, 'function');
  assert.equal(vscode.warnings.length, 2);
  assert.deepEqual(vscode.opened, []);
});

test("watch() reads an Antigravity conversation's version now and at each turn's start, and only an Antigravity one's", () => {
  const vscode = vscodeOf();
  const n = createAgyPruneNotice({ vscode, memo: memoOf() });
  const conv = conversationOf('');
  const stop = n.watch(conv);
  assert.equal(vscode.warnings.length, 0, 'no version read yet');
  conv.version = '1.3.0';
  conv.emit({ type: 'text', text: 'x' });
  assert.equal(vscode.warnings.length, 0, 'not at other events');
  conv.emit({ type: 'turnStart', turnId: 't1' });
  assert.equal(vscode.warnings.length, 1);
  conv.emit({ type: 'turnStart', turnId: 't2' });
  assert.equal(vscode.warnings.length, 1, 'the same version once');
  stop();
  assert.equal(conv.listeners.size, 0);
  const codex = conversationOf('0.1.0', 'codex');
  n.watch(codex);
  assert.equal(codex.listeners.size, 0);
  assert.equal(vscode.warnings.length, 1);
});

test('the window watches each Antigravity conversation it opens, with the global state, and waits for nothing', () => {
  assert.match(INDEX, /require\('\.\/src\/host\/agy-prune-notice'\)\.createAgyPruneNotice\(\{ vscode, memo: context\.globalState, log \}\)/);
  const at = INDEX.indexOf('makeConversation: async');
  const end = INDEX.indexOf('return conv;', at);
  assert.ok(at > 0 && end > at, 'makeConversation is there');
  const body = INDEX.slice(at, end);
  assert.match(body, /\n\s*if \(inner\.engine === 'antigravity'\) agyPrune\.watch\(conv\);\n/);
  assert.doesNotMatch(body, /await[^;\n]*agyPrune/);
});
