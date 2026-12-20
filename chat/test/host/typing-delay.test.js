// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the extension does for the chat pages' key timing (src/host/typing-delay.js): the settings it reads, the log
 * line for a slow key, what it keeps of the page's answer, and the text the Show Typing Delay command shows. Then,
 * through extension.js with the window tests' fake backend: with no chat page open, the command says so; with one open,
 * it asks the page for its figures and shows them. The settings are sent to the page with the message box's other
 * settings, and again when they change.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const D = require('../../src/host/typing-delay');

test('the settings: on with a 50 ms threshold unless set otherwise', () => {
  const cfg = (o) => ({ get: (k, d) => (k in o ? o[k] : d) });
  assert.deepStrictEqual(D.settingsOf(cfg({})), { typingDelay: true, typingDelayLogAbove: 50 });
  assert.deepStrictEqual(D.settingsOf(cfg({ typingDelay: false, typingDelayLogAbove: 25 })), { typingDelay: false, typingDelayLogAbove: 25 });
  assert.deepStrictEqual(D.settingsOf(cfg({ typingDelayLogAbove: 'a lot' })), { typingDelay: true, typingDelayLogAbove: 50 });
  assert.deepStrictEqual(D.settingsOf(null), { typingDelay: true, typingDelayLogAbove: 50 });
});

test('a slow key\'s line names the conversation, the kind of key, its time and the log\'s rows, and not what was typed', () => {
  assert.strictEqual(D.slowLine({ kind: 'Backspace', ms: 61.6, rows: 2 }, 'ses_1'),
    'the chat page of ses_1: a key (Backspace) took 62 ms from key down to the end of the frame that showed it, with 2 rows in its log');
  assert.strictEqual(D.slowLine({ kind: 'letter', ms: 70 }, ''), 'the chat page: a key (letter) took 70 ms from key down to the end of the frame that showed it');
  for (const kind of ['my password', 'a', 'Ctrl+v+x+y+z+w', 42]) assert.match(D.slowLine({ kind, ms: 70 }, 'x'), /a key \(other\)/, String(kind));
  for (const msg of [null, {}, { ms: -1 }, { ms: 'slow' }, { ms: NaN }]) assert.strictEqual(D.slowLine(msg, 'x'), '', JSON.stringify(msg));
});

test('only the figures of the page\'s answer are kept', () => {
  assert.strictEqual(D.answerOf(null), null);
  const a = D.answerOf({ on: 'yes', slowMs: 0, total: -2, count: 3.5, median: 'x', p95: 9, slow: 1, slowest: [{ ms: 9, kind: 'Enter' }, { ms: 'x' }, ...Array(9).fill({ ms: 1, kind: 'letter' })], text: 'typed words' });
  assert.deepStrictEqual(a, { on: false, slowMs: 50, total: 0, size: 300, count: 0, median: null, p95: 9, slow: 1, slowest: [{ ms: 9, kind: 'Enter' }, { ms: 1, kind: 'letter' }, { ms: 1, kind: 'letter' }, { ms: 1, kind: 'letter' }] });
});

test('Show Typing Delay\'s words', () => {
  const figures = { on: true, slowMs: 50, total: 412, size: 300, count: 300, median: 6.2, p95: 14, slow: 2, slowest: [{ ms: 131, kind: 'Shift+Enter' }, { ms: 64.5, kind: 'letter' }] };
  assert.strictEqual(D.words(figures, { title: 'Fix  the\nbuild' }),
    'Typing delay in the message box of "Fix the build", key down to drawn, the latest 300 keys of 412: median 6.2 ms, 95th percentile 14 ms; slowest 131 ms (Shift+Enter), 64.5 ms (letter). 2 took longer than 50 ms and are in the Agent Tower Chat log.');
  assert.match(D.words({ ...figures, total: 3, count: 3, slow: 0, slowest: [{ ms: 9, kind: 'letter' }] }), /, 3 keys: median .* None took longer than 50 ms\.$/);
  assert.match(D.words({ ...figures, slow: 1 }), /1 took longer than 50 ms and is in the Agent Tower Chat log\.$/);
  assert.strictEqual(D.words({ ...figures, count: 0, median: null }), 'No key has been typed into the message box since its page opened.');
  assert.strictEqual(D.words({ ...figures, on: false }), 'Typing delay is not measured: agentTower.chat.typingDelay is off.');
  assert.strictEqual(D.words(null, { title: 'T' }), 'The chat page of "T" did not answer. Try again once it has loaded.');
});

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'na-typing-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
const extension = require('../../index');
/* A check that fails before calling deactivate() itself would leave OpenCode's stand-in and the timers running. */
test.after(() => extension.deactivate());
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  extension: { packageJSON: { version: '0.0.1' } },
};
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('through extension.js: Show Typing Delay with no page and with one, and the settings reaching the page', async () => {
  const api = extension.activate(context);
  await api.test.registered;
  const show = control.state.handlers['agentTower.chat.showTypingDelay'];
  assert.strictEqual(typeof show, 'function', 'registered');
  const none = await show();
  assert.deepStrictEqual(none, { text: 'No chat page is open. Open a conversation, type in its message box, and run Show Typing Delay again.', figures: null });
  assert.strictEqual(control.state.said.pop().message, none.text, 'and shown');

  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready', tz: 'UTC' });
  await settle();
  const composer = () => panel.webview.posted.filter((m) => m.type === 'composer').pop();
  assert.deepStrictEqual([composer().typingDelay, composer().typingDelayLogAbove], [true, 50], 'on, 50 ms, unless set');
  control.setConfig('agentTower.chat.typingDelayLogAbove', 120);
  await settle();
  assert.strictEqual(composer().typingDelayLogAbove, 120, 'the threshold follows the setting at once');
  control.setConfig('agentTower.chat.typingDelay', false);
  await settle();
  assert.strictEqual(composer().typingDelay, false, 'and so does turning it off');

  const asking = show();
  await settle();
  const q = panel.webview.posted.filter((m) => m.type === 'keyTimes').pop();
  assert.ok(q && /^k\d+$/.test(q.id), 'the page is asked');
  panel.fromPage({ type: 'keyTimes', id: q.id, on: true, slowMs: 120, total: 2, size: 300, count: 2, median: 5, p95: 7, slow: 0, slowest: [{ ms: 7, kind: 'letter' }, { ms: 5, kind: 'Enter' }] });
  const r = await asking;
  assert.match(r.text, /^Typing delay in the message box( of "[^"]*")?, key down to drawn, 2 keys: median 5 ms, 95th percentile 7 ms; slowest 7 ms \(letter\), 5 ms \(Enter\)\. None took longer than 120 ms\.$/);
  assert.strictEqual(r.figures.count, 2);
  assert.strictEqual(control.state.said.pop().message, r.text, 'and shown');
  /* A slow key the page reports goes into the Agent Tower Chat log. */
  panel.fromPage({ type: 'slowKey', kind: 'Shift+Enter', ms: 140, rows: 12 });
  assert.ok(control.state.log.some((l) => l === `the chat page of ${id}: a key (Shift+Enter) took 140 ms from key down to the end of the frame that showed it, with 12 rows in its log`), 'logged');
});
