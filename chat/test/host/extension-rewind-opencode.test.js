// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with the window tests' fake backend in OpenCode's place and OpenCode's engine around it
 * (src/engines/opencode/index.js): the page hears that OpenCode takes back the files and the conversation, or the
 * conversation alone. Rewind to here asks with Claude Code's choices, Code and conversation and Conversation only, the
 * files listed from what OpenCode recorded, with nothing staged and the files not written while it asks; Cancel
 * changes nothing, Conversation only stages with files false and keeps the files, and Code and conversation stages
 * with the files only once picked and puts them back. Rewind session to here asks nothing and keeps the files, as
 * OpenCode's Revert (keep files) does. The fake backend keeps each rewind call it gets in the session (rewindCalls).
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { answerPageAsks } = require('./page-asks');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-opencode-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
delete process.env.AGENT_TOWER_CHAT_FAKE_REWIND;
const extension = require('../../index');
test.after(() => extension.deactivate());

const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(process.env.AGENT_TOWER_CHAT_HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const DB = path.join(process.env.AGENT_TOWER_CHAT_HOME, 'fake-backend.json');
const readDb = () => JSON.parse(fs.readFileSync(DB, 'utf8'));
const listed = (...names) => path.join(...names).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('an OpenCode rewind: the choice with the files listed and left alone, Cancel, Conversation only, Code and conversation, and Rewind session to here', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context);
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const id = opened[0].slice('agenttowerchat-session:/'.length).split('/')[0];
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const panel = control.panel();
  await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${id}` })), panel);
  panel.fromPage({ type: 'ready' });
  const stopAsks = answerPageAsks(panel, control.state);
  test.after(stopAsks);
  const caps = () => panel.webview.posted.filter((m) => m.type === 'caps').pop() || {};
  await until(() => (caps().rewindModes || []).length === 2);
  assert.deepStrictEqual([caps().rewind, caps().rewindModes, caps().codeRewind], [true, ['both', 'conversation'], ''], 'the page hears both choices, and no Rewind code to here');

  const rowsOf = (p) => {
    const rows = [];
    for (const m of p.webview.posted) {
      if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
      else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
    }
    return rows;
  };
  const chatItems = () => rowsOf(panel).filter((r) => r.kind === 'user');
  const say = async (text) => {
    const before = chatItems().length;
    panel.fromPage({ type: 'send', text });
    await until(() => chatItems().length > before && api.test.snapshot(id).status === 'idle');
    await until(() => readDb().sessions[id].events.some((e) => e.type === 'userMessage' && e.text === text));
  };
  const work = path.join(api.test.snapshot(id).cwd, 'rewound');
  fs.mkdirSync(work, { recursive: true });
  const file = path.join(work, 'a.txt');
  /* What a turn wrote, as the fake backend keeps it for a rewind. */
  const wrote = (text) => {
    const db = readDb();
    const s = db.sessions[id];
    const msg = s.events.filter((e) => e.type === 'userMessage' && e.text === text).pop().messageId;
    s.writes = [{ msg, file, before: 'old\n' }];
    fs.writeFileSync(DB, JSON.stringify(db));
    fs.writeFileSync(file, 'new\n');
  };
  const read = () => fs.readFileSync(file, 'utf8');
  /* The file as it is and when it was last written, and the rewind calls the fake backend has had for the session. */
  const disk = () => [read(), fs.statSync(file).mtimeMs];
  const calls = () => readDb().sessions[id].rewindCalls || [];
  const said = () => control.state.said[control.state.said.length - 1];
  const drafted = () => panel.webview.posted.filter((m) => m.type === 'draft');
  const atAsk = [];
  control.state.atAsk = () => atAsk.push({ disk: disk(), calls: calls().slice() });
  await say('Say: first');
  await say('Say: second');
  wrote('Say: second');
  const item = (text) => chatItems().find((u) => u.text === text);

  /* The choice, cancelled. */
  control.state.answers = [];
  const written = disk();
  const asked = control.state.said.length;
  panel.fromPage({ type: 'rewind', itemId: item('Say: second').id });
  await until(() => control.state.said.length > asked && !readDb().sessions[id].staged);
  assert.deepStrictEqual([said().message, said().buttons, said().ask.choices.map((c) => [c.label, c.picked])], ['Rewind', ['Rewind'], [['Code and conversation', true], ['Conversation only', false]]],
    "Claude Code's choices that OpenCode can take, Code and conversation picked");
  assert.match(said().options.detail, new RegExp(`^1 file will go back to how it was before this message:\n {2}${listed('rewound', 'a.txt')}\n`), 'the files listed, with no count of lines');
  assert.deepStrictEqual(atAsk, [{ disk: written, calls: ['files'] }], 'while it asks nothing is staged and the file is not written');
  assert.deepStrictEqual([disk(), chatItems().length, calls()], [written, 2, ['files']], 'Cancel leaves the files and the messages, and tells OpenCode nothing');

  /* Conversation only. */
  control.state.answers = [['Rewind', 'Conversation only']];
  let drafts = drafted().length;
  let from = calls().length;
  panel.fromPage({ type: 'rewind', itemId: item('Say: second').id });
  await until(() => chatItems().length === 1 && drafted().length > drafts);
  assert.deepStrictEqual([disk(), chatItems().map((u) => u.text), drafted().pop().text, calls().slice(from)], [written, ['Say: first'], 'Say: second', ['files', 'keep', 'commit']],
    'the message is gone and back in the box, the file is as the turn left it and never written, and the staging was with files false');
  assert.deepStrictEqual(readDb().sessions[id].events.filter((e) => e.type === 'userMessage').map((e) => e.text), ['Say: first'], 'and gone from OpenCode\'s record');

  /* Code and conversation. */
  await say('Say: third');
  wrote('Say: third');
  control.state.answers = [['Rewind', 'Code and conversation']];
  drafts = drafted().length;
  atAsk.length = 0;
  from = calls().length;
  const third = disk();
  panel.fromPage({ type: 'rewind', itemId: item('Say: third').id });
  await until(() => chatItems().length === 1 && drafted().length > drafts);
  assert.deepStrictEqual([atAsk.map((a) => [a.disk, a.calls.slice(from)]), read(), chatItems().map((u) => u.text), drafted().pop().text, calls().slice(from)],
    [[[third, ['files']]], 'old\n', ['Say: first'], 'Say: third', ['files', 'stage', 'commit']],
    'the file stays untouched until Rewind, then is staged with the files and goes back with the message');

  /* Rewind session to here, on a message after the first. */
  await say('Say: fourth');
  wrote('Say: fourth');
  const asks = control.state.said.length;
  drafts = drafted().length;
  from = calls().length;
  const fourth = disk();
  panel.fromPage({ type: 'rewind', itemId: item('Say: fourth').id, mode: 'conversation' });
  await until(() => chatItems().length === 1 && drafted().length > drafts);
  assert.deepStrictEqual([control.state.said.length - asks, disk(), chatItems().map((u) => u.text), drafted().pop().text, calls().slice(from)], [0, fourth, ['Say: first'], 'Say: fourth', ['keep', 'commit']],
    'it asks nothing, the message goes back into the box, and the files are not written');
  extension.deactivate();
});
