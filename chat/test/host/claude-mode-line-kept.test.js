// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the auto mode lines closed on this computer, as the host keeps them (src/host/claude-mode-line-kept.js) and
 * tells a Claude Code page of them (src/host/claude-extras.js): a page's close is written to a file of the chat pages'
 * folder, and every page that opens after it, in this window or another, after a reload or after VS Code is quit and
 * opened again, hears which lines are closed with its auto mode message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const K = require('../../src/host/claude-mode-line-kept');
const X = require('../../src/host/claude-extras');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const temps = [];
const temp = (name) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), `mlk-${name}-`)); temps.push(d); return d; };
test.after(() => { for (const d of temps) fs.rmSync(d, { recursive: true, force: true }); });
/* Once the promises a message started have settled: the host's answer to the offer goes through a chain of them alone. */
const drained = () => new Promise((r) => setImmediate(r));

test('the file is in the chat pages\' folder, and a closed line is read back from it', () => {
  const was = process.env.AGENT_TOWER_CHAT_HOME;
  process.env.AGENT_TOWER_CHAT_HOME = '/some/chat-home';
  try { assert.equal(K.fileOf(), path.join('/some/chat-home', 'claude-mode-line.json')); } finally {
    if (was === undefined) delete process.env.AGENT_TOWER_CHAT_HOME; else process.env.AGENT_TOWER_CHAT_HOME = was;
  }
  assert.equal(K.fileOf('/r'), path.join('/r', 'claude-mode-line.json'));
  const file = path.join(temp('read'), 'deeper', K.FILE);
  assert.deepEqual(K.closedKinds(file), [], 'none while there is no file');
  assert.deepEqual(K.close('on', file, 100), ['on'], 'closing Auto mode is on, the folder made for it');
  assert.deepEqual(K.closedKinds(file), ['on']);
  assert.deepEqual(K.close('fromDefault', file, 200), ['fromDefault', 'on'], 'closing the default\'s line closes both');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { closed: { on: 100, fromDefault: 200 } }, 'each with the time it was first closed');
  assert.deepEqual(K.close('made-up', file, 300), ['fromDefault', 'on'], 'a name that is no line\'s changes nothing');
  const other = path.join(temp('both'), K.FILE);
  assert.deepEqual(K.close('fromDefault', other, 5), ['fromDefault', 'on']);
  assert.deepEqual(JSON.parse(fs.readFileSync(other, 'utf8')).closed, { fromDefault: 5, on: 5 });
});

test('a file not of its shape closes nothing, and what else it holds is kept', () => {
  const dir = temp('shape');
  const file = path.join(dir, K.FILE);
  for (const text of ['not json', '[1, 2]', '{"closed": ["on"]}', '{"closed": {"on": 0, "fromDefault": "x"}}', 'null']) {
    fs.writeFileSync(file, text);
    assert.deepEqual(K.closedKinds(file), [], `nothing from ${text}`);
  }
  fs.writeFileSync(file, JSON.stringify({ kept: { a: 1 }, closed: { on: 7, extra: 9 } }));
  assert.deepEqual(K.close('fromDefault', file, 8), ['fromDefault', 'on']);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { kept: { a: 1 }, closed: { on: 7, extra: 9, fromDefault: 8 } });
  const blocked = path.join(dir, 'a-file');
  fs.writeFileSync(blocked, '');
  assert.throws(() => K.close('on', path.join(blocked, K.FILE)), 'a file that cannot be written throws');
});

test('a reader reads the file again only once it has changed', () => {
  const file = path.join(temp('reader'), K.FILE);
  const read = K.createReader(file);
  assert.deepEqual(read(), []);
  K.close('on', file, 1);
  assert.deepEqual(read(), ['on'], 'another window wrote it');
  const got = read();
  got.push('changed');
  assert.deepEqual(read(), ['on'], 'what it gives is a copy');
  K.close('fromDefault', file, 2);
  assert.deepEqual(read(), ['fromDefault', 'on']);
  fs.rmSync(file);
  assert.deepEqual(read(), [], 'removed');
});

/* A Claude Code conversation, its page and the host's extras, the closed lines kept in `file`. */
function setup(file, { mode = 'auto' } = {}) {
  const vscode = createFakeVscode();
  vscode.workspace.textDocuments = [];
  vscode.window.tabGroups = { all: [], close: async () => {} };
  const panel = createFakePanel();
  const c = createFakeConversation();
  c.engine = 'claude';
  c.id = 'conv-1';
  c.cwd = '/w';
  c.sessionChanges = () => null;
  c.readSessionChanges = async () => ({ files: [], added: 0, removed: 0, at: 1 });
  c.promptCache = () => null;
  c.auto = { nudge: '', noticeSeen: false, fromDefaultFallback: true, available: 'available' };
  c.autoMode = () => c.auto;
  c.options = () => [{ id: 'mode', value: mode }];
  const logs = [];
  let chat = null;
  const extras = X.createClaudeExtras({ vscode, conversation: c, post: (m) => chat.post(m), log: (l) => logs.push(l), modeLineFile: file });
  chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: c, listModels: async () => [], respond() {}, claudeExtras: extras });
  const autos = () => panel.posted.filter((m) => m.type === 'claudeAuto').map(({ now, ...m }) => m);
  return { c, chat, extras, panel, autos, logs };
}

test('a page\'s close is kept, and the pages that open after it hear which lines are closed', async () => {
  const file = path.join(temp('wired'), K.FILE);
  const a = setup(file);
  a.chat.onMessage({ type: 'claudeReady' });
  assert.deepEqual(a.autos(), [{ type: 'claudeAuto', auto: a.c.auto, mode: 'auto' }], 'nothing closed yet: the message names none');
  a.chat.onMessage({ type: 'claudeAutoNoticeClosed', kind: 'fromDefault' });
  assert.deepEqual(K.closedKinds(file), ['fromDefault', 'on'], 'the close is kept in the file');
  a.c.emit({ type: 'turnEnd', turnId: 't', reason: 'endTurn' });
  assert.deepEqual(a.autos().slice(-1), [{ type: 'claudeAuto', auto: a.c.auto, mode: 'auto', closed: ['fromDefault', 'on'] }],
    'the page\'s next message says so, though the engine\'s auto mode is the same');
  /* Another page: in this window, in another, or after a reload or a new start of VS Code, the file is what it reads. */
  const b = setup(file);
  b.chat.onMessage({ type: 'claudeReady' });
  assert.deepEqual(b.autos(), [{ type: 'claudeAuto', auto: b.c.auto, mode: 'auto', closed: ['fromDefault', 'on'] }], 'a page that opens later hears it at once');
  const before = fs.readFileSync(file, 'utf8');
  b.chat.onMessage({ type: 'claudeAutoNoticeClosed', kind: 'nonsense' });
  b.chat.onMessage({ type: 'claudeAutoNoticeClosed' });
  b.chat.onMessage({ type: 'claudeAutoNoticeClosed', kind: 'on' });
  assert.equal(fs.readFileSync(file, 'utf8'), before, 'a message that names no line, or one closed already, writes nothing');
  a.extras.dispose();
  b.extras.dispose();
});

test('the answer to the offer carries the closed lines too, and a file that cannot be written is logged, not thrown', async () => {
  const dir = temp('answer');
  const file = path.join(dir, K.FILE);
  K.close('on', file, 3);
  const s = setup(file, { mode: 'default' });
  s.c.answerAutoDefault = async () => true;
  s.chat.onMessage({ type: 'claudeAutoAnswer', choice: 'decline' });
  await drained();
  assert.deepEqual(s.autos().slice(-1), [{ type: 'claudeAuto', auto: s.c.auto, mode: 'default', closed: ['on'], answered: true }]);
  s.extras.dispose();
  const blocked = path.join(dir, 'blocked');
  fs.writeFileSync(blocked, '');
  const t = setup(path.join(blocked, K.FILE));
  assert.doesNotThrow(() => t.chat.onMessage({ type: 'claudeAutoNoticeClosed', kind: 'on' }));
  assert.equal(t.logs.some((l) => /the closed auto mode line could not be kept/.test(l)), true, 'the failure is logged');
  t.extras.dispose();
});
