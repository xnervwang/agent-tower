// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Through extension.js, with the window tests' fake backend playing an engine whose rewind offers Code and
 * conversation, Conversation only and Code only (AGENT_TOWER_CHAT_FAKE_REWIND): the page is told the modes, Rewind code
 * to here puts the files back and keeps the messages, the choice of what goes back confirms with the files listed and
 * carries out the one picked, Cancel changes nothing, Fork session and rewind code opens a copy with the files back,
 * and a message with nothing to put back is offered the conversation alone. The engine's line once the code went back
 * is a row of the conversation, and a file it leaves alone (a link) is listed as such and said in a warning.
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
process.env.AGENT_TOWER_CHAT_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-rewind-modes-'));
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(ROOT, 'test', 'vscode', 'fake-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
process.env.AGENT_TOWER_CHAT_FAKE_REWIND = 'both,conversation,code';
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
/* A file of the conversation's folder as a confirmation lists it, for a regular expression: relative to the folder and
   with the system's separator, as Claude Code's panel lists it. */
const listed = (...names) => path.join(...names).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

test('a rewind with Claude Code\'s choices: code alone, the choice confirmed with its files, Cancel, a fork with the files back, and the conversation alone', async () => {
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
  /* The page in view asks the rewind's questions itself, as the Claude Code panel's new look does. */
  const stopAsks = answerPageAsks(panel, control.state);
  test.after(stopAsks);
  const caps = () => panel.webview.posted.filter((m) => m.type === 'caps').pop() || {};
  await until(() => (caps().rewindModes || []).length === 3);
  assert.deepStrictEqual([caps().rewind, caps().rewindModes, caps().codeRewind], [true, ['both', 'conversation', 'code'], 'menu'], 'the page hears what the engine can take back');

  /* The rows the page shows, from what it was sent: a reset replaces them, an update adds or changes rows. */
  const rowsOf = (p) => {
    const rows = [];
    for (const m of p.webview.posted) {
      if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
      else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
    }
    return rows;
  };
  const chatItems = () => rowsOf(panel).filter((r) => r.kind === 'user');
  /* The engine's lines on code that went back. */
  const codeLines = () => rowsOf(panel).filter((r) => r.kind === 'other' && r.otherKind === 'codeRewind').map((r) => r.title);
  const say = async (text) => {
    const before = chatItems().length;
    panel.fromPage({ type: 'send', text });
    await until(() => chatItems().length > before && api.test.snapshot(id).status === 'idle');
    await until(() => readDb().sessions[id].events.some((e) => e.type === 'userMessage' && e.text === text));
  };
  await say('Say: first');
  await say('Say: second');
  /* A file in the conversation's folder, listed by its path in that folder. */
  const work = path.join(api.test.snapshot(id).cwd, 'rewound');
  fs.mkdirSync(work, { recursive: true });
  const file = path.join(work, 'a.txt');
  /* What the second turn wrote, as the fake backend keeps it for a rewind. */
  const wrote = (text) => {
    const db = readDb();
    const s = db.sessions[id];
    const msg = s.events.filter((e) => e.type === 'userMessage' && e.text === text).pop().messageId;
    s.writes = [{ msg, file, before: 'old\n' }];
    fs.writeFileSync(DB, JSON.stringify(db));
    fs.writeFileSync(file, 'new\n');
  };
  wrote('Say: second');
  const second = () => chatItems().find((u) => u.text === 'Say: second');
  const said = () => control.state.said[control.state.said.length - 1];

  /* Rewind code to here. */
  control.state.answers = [['Rewind code', 'Rewind']];
  panel.fromPage({ type: 'rewind', itemId: second().id, mode: 'code' });
  await until(() => fs.readFileSync(file, 'utf8') === 'old\n');
  assert.deepStrictEqual([said().message, said().buttons], ['Rewind code', ['Rewind']]);
  assert.match(said().options.detail, new RegExp(`across 1 file:\n {2}${listed('rewound', 'a.txt')}\nThis file is replaced or deleted`));
  await until(() => codeLines().length === 1);
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), chatItems().map((u) => u.text), codeLines()], ['old\n', ['Say: first', 'Say: second'], ['Code rewind successful']],
    'the file is back, the conversation keeps both messages, and has the engine\'s line on it');
  assert.ok(!panel.webview.posted.some((m) => m.type === 'note' && /Code rewind/.test(m.text)), 'which the page does not say again');

  /* The choice, cancelled. */
  fs.writeFileSync(file, 'new\n');
  control.state.answers = [];
  const asked = control.state.said.length;
  panel.fromPage({ type: 'rewind', itemId: second().id });
  await until(() => control.state.said.length > asked && !readDb().sessions[id].staged);
  assert.deepStrictEqual([said().message, said().buttons, said().ask.choices.map((c) => c.label)], ['Rewind', ['Rewind'], ['Code and conversation', 'Conversation only', 'Code only']],
    'on the page the choices are a list to pick from, then Rewind');
  assert.deepStrictEqual(said().ask.choices.map((c) => c.description), ['This message and the later ones will be removed.',
    'This message and the later ones will be removed. The code will be unchanged.', 'The conversation will be unchanged.'], "each choice's words under it");
  assert.match(said().options.detail, new RegExp(`^1 line will be removed and 1 line will be added across 1 file:\n {2}${listed('rewound', 'a.txt')}\n`));
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), chatItems().length, readDb().sessions[id].staged], ['new\n', 2, undefined], 'Cancel leaves the files and the messages, and drops the staging');

  /* Code and conversation. */
  control.state.answers = [['Rewind', 'Code and conversation']];
  const drafts = panel.webview.posted.filter((m) => m.type === 'draft').length;
  panel.fromPage({ type: 'rewind', itemId: second().id });
  await until(() => chatItems().length === 1);
  await until(() => panel.webview.posted.filter((m) => m.type === 'draft').length > drafts);
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), chatItems().map((u) => u.text), panel.webview.posted.filter((m) => m.type === 'draft').pop().text],
    ['old\n', ['Say: first'], 'Say: second'], 'the file is back, the message is gone from the page and back in the box');
  assert.deepStrictEqual(readDb().sessions[id].events.filter((e) => e.type === 'userMessage').map((e) => e.text), ['Say: first'], 'and gone from the engine\'s record');

  /* Fork session and rewind code. */
  await say('Say: third');
  wrote('Say: third');
  control.state.answers = [['Fork and rewind', 'Fork and rewind']];
  const tabs = opened.length;
  panel.fromPage({ type: 'forkFrom', itemId: chatItems().find((u) => u.text === 'Say: third').id, code: true });
  await until(() => opened.length > tabs);
  assert.deepStrictEqual([said().message, said().buttons], ['Fork and rewind', ['Fork and rewind']]);
  assert.match(said().options.detail, /^A new forked session will be created after rewinding\.\n\n/);
  const copy = opened[opened.length - 1].slice('agenttowerchat-session:/'.length).split('/')[0];
  assert.notStrictEqual(copy, id);
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), readDb().sessions[copy].events.filter((e) => e.type === 'userMessage').map((e) => e.text), chatItems().length],
    ['old\n', ['Say: first'], 2], 'the copy has the messages before it, the files are back, and this conversation keeps its own');

  /* Nothing to put back: the conversation alone, with one Rewind. */
  await say('Say: fourth');
  control.state.answers = [['Rewind', 'Rewind']];
  panel.fromPage({ type: 'rewind', itemId: chatItems().find((u) => u.text === 'Say: fourth').id });
  await until(() => chatItems().length === 2);
  assert.deepStrictEqual([said().buttons, said().ask.choices.map((c) => [c.label, c.description]), said().options.detail], [['Rewind'],
    [['Conversation only', 'This message and the later ones will be removed. The code will be unchanged.']], ''], 'the one choice, and no files');
  assert.deepStrictEqual(chatItems().map((u) => u.text), ['Say: first', 'Say: third']);

  /* A link among the files: listed as left as it is, left alone, and said in the engine's words. */
  await say('Say: fifth');
  const link = path.join(work, 'link.txt');
  fs.symlinkSync(file, link);
  const db = readDb();
  const fifth = db.sessions[id].events.filter((e) => e.type === 'userMessage' && e.text === 'Say: fifth').pop().messageId;
  db.sessions[id].writes = [{ msg: fifth, file, before: 'old\n' }, { msg: fifth, file: link, before: null }];
  fs.writeFileSync(DB, JSON.stringify(db));
  fs.writeFileSync(file, 'new\n');
  control.state.answers = [['Fork and rewind', 'Fork and rewind']];
  const before = opened.length;
  panel.fromPage({ type: 'forkFrom', itemId: chatItems().find((u) => u.text === 'Say: fifth').id, code: true });
  await until(() => opened.length > before && control.state.said.some((x) => x.kind === 'warning' && /^Code rewind completed, but 1 file was skipped: /.test(x.message)));
  assert.match(control.state.said.filter((x) => x.message === 'Fork and rewind').pop().options.detail,
    new RegExp(`across 2 files:\n {2}${listed('rewound', 'a.txt')}\n {2}${listed('rewound', 'link.txt')} \\(left as it is\\)\n`));
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), fs.lstatSync(link).isSymbolicLink()], ['old\n', true], 'the file is back and the link left alone');
  assert.ok(control.state.said.some((x) => x.kind === 'warning' && /^Code rewind completed, but 1 file was skipped: the tracked path is \(or became\) a link/.test(x.message)),
    'the engine\'s line on the file it left alone is a warning');
  await until(() => /skipped/.test(codeLines().pop() || ''));
  assert.match(codeLines().pop(), /^Code rewind completed, but 1 file was skipped/, 'and the line this conversation gets');

  /* A file whose backup failed: said before the counts, neither listed nor put back. */
  await say('Say: sixth');
  const kept = path.join(work, 'kept.txt');
  const db6 = readDb();
  const sixth = db6.sessions[id].events.filter((e) => e.type === 'userMessage' && e.text === 'Say: sixth').pop().messageId;
  db6.sessions[id].writes = [{ msg: sixth, file, before: 'old\n' }, { msg: sixth, file: kept, before: null, backupFailed: true }];
  fs.writeFileSync(DB, JSON.stringify(db6));
  fs.writeFileSync(file, 'new\n');
  fs.writeFileSync(kept, 'kept\n');
  control.state.answers = [['Rewind code', 'Rewind']];
  const lines6 = codeLines().length;
  panel.fromPage({ type: 'rewind', itemId: chatItems().find((u) => u.text === 'Say: sixth').id, mode: 'code' });
  await until(() => codeLines().length > lines6);
  assert.match(said().options.detail, new RegExp(`^1 file won’t be restored or deleted, because a backup failed\\.\n1 line will be removed and 1 line will be added across 1 file:\n {2}${listed('rewound', 'a.txt')}\n`),
    "the file whose backup failed is said first, in the Claude Code panel's words, and not listed");
  assert.deepStrictEqual([fs.readFileSync(file, 'utf8'), fs.readFileSync(kept, 'utf8')], ['old\n', 'kept\n'], 'the other file is back and that one left as it is');
  extension.deactivate();
});
