// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a copy brings along from the conversation it was made of, as Claude Code's panel finishes a fork, through
 * extension.js with a fake engine whose copies say what they were made of (fork-copy-backend.js): the copy's word on a
 * plan it could not copy is a warning, the bookmarks of the original's page go to the copy's page by the records the
 * copy names, and a rewind's copy takes the original's place in the session list before the original is archived.
 * Fork Conversation of a conversation with nothing in it, or whose engine says a turn still runs, says so by a line in
 * the conversation, as Claude Code's /fork does; any other failure is still an error. /fork with words typed after it
 * puts them in the copy's message box without sending them, as Claude Code's panel does.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const { vscode, control } = fake.create();
fake.install(vscode);
const HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'at-fork-copy-'));
process.env.AGENT_TOWER_CHAT_HOME = HOME;
process.env.AGENT_TOWER_CHAT_TEST_BACKEND = path.join(__dirname, 'fork-copy-backend.js');
process.env.AGENT_TOWER_CHAT_TEST_CONTROL = '1';
process.env.AGENT_TOWER_CHAT_FAKE_DEMO = '1';
process.env.AGENT_TOWER_CHAT_FAKE_PLAIN = '1';
process.env.AGENT_TOWER_CHAT_FAKE_REWIND = 'both,conversation,code,forks';
const { BUSY } = require('./fork-copy-backend');
const extension = require('../../index');
test.after(() => extension.deactivate());

/* What the session list and Agent Tower were told, in order. */
const told = [];
const core = {
  version: '1.27.0',
  features: ['archive'],
  sources: [],
  registerSource(s) { core.sources.push(s); return { accepted: true, code: '', reason: '', registration: { dispose() {} } }; },
  async takePlace({ sourceId, fromId, toId }) { told.push(['takePlace', sourceId, fromId, toId]); return true; },
  async archive({ sourceId, sessionIds }) { told.push(['archive', sourceId, ...sessionIds]); return sessionIds.map((sessionId) => ({ sessionId, outcome: 'archived' })); },
};
const memo = new Map();
const context = {
  subscriptions: [],
  secrets: control.secrets,
  extensionPath: ROOT,
  extensionUri: vscode.Uri.file(ROOT),
  globalStorageUri: vscode.Uri.file(path.join(HOME, 'storage')),
  globalState: { get: (k, d) => (memo.has(k) ? memo.get(k) : d), update: async (k, v) => { memo.set(k, v); } },
  extension: { packageJSON: { version: '0.0.1' } },
};
const until = async (f, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 20)); } };
const DB = path.join(HOME, 'fake-backend.json');
const readDb = () => { try { return JSON.parse(fs.readFileSync(DB, 'utf8')); } catch (_) { return { sessions: {} }; } };
const NO_PLAN = 'Plan not copied: The new session starts without a plan file.';

/* The rows a page was given, as it holds them after the resets and updates posted to it. */
const rowsOf = (panel) => {
  const rows = [];
  for (const m of panel.webview.posted) {
    if (m.type === 'reset') rows.splice(0, rows.length, ...m.items);
    else if (m.type === 'update') for (const it of m.items) { const i = rows.findIndex((r) => r.id === it.id); if (i >= 0) rows[i] = it; else rows.push(it); }
  }
  return rows;
};
/* The id of the reply that follows the user message `text` among `rows`, the one the page draws a Bookmark under. */
const replyAfter = (rows, text) => {
  const at = rows.findIndex((r) => r.kind === 'user' && r.text === text);
  const turn = at >= 0 ? rows[at].turn : null;
  const texts = rows.filter((r, i) => i > at && r.kind === 'text' && r.turn === turn);
  return texts.length ? texts[texts.length - 1].id : '';
};
const lines = (panel) => rowsOf(panel).filter((r) => r.kind === 'other' && r.otherKind === 'localCommand').map((r) => r.title);

test('a copy warns of what it could not copy, takes the bookmarks over, and a rewind\'s copy takes the original\'s place', async () => {
  control.state.config['agentTower.chat.openCodeNewConversationModel'] = 'fake/fake-small';
  const api = extension.activate(context, { core });
  const opened = [];
  control.state.handlers['vscode.openWith'] = (uri) => opened.push(uri.toString());
  await control.state.handlers['agentTower.chat.newConversation']();
  const idOf = (uri) => uri.slice('agenttowerchat-session:/'.length).split('/')[0];
  const id = idOf(opened[0]);
  const provider = control.state.editors['agentTower.chat.chat'].provider;
  const open = async (sid) => {
    const p = control.panel();
    await provider.resolveCustomEditor(provider.openCustomDocument(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: `/${sid}` })), p);
    p.fromPage({ type: 'ready' });
    return p;
  };
  const panel = await open(id);
  const fork = () => control.state.handlers['agentTower.chat.forkConversation'](id);
  const sessions = () => Object.keys(readDb().sessions).length;

  /* Nothing to fork yet */
  const before = sessions();
  assert.strictEqual(await fork(), false);
  await until(() => lines(panel).length > 0);
  assert.deepStrictEqual([lines(panel), sessions(), control.state.said.filter((s) => s.kind === 'error').length], [['There is nothing to fork yet.'], before, 0],
    'a conversation with nothing in it says so in a line of its own, and nothing is copied');

  for (const text of ['Say: first', 'Say: second']) {
    panel.fromPage({ type: 'send', text });
    await until(() => replyAfter(rowsOf(panel), text) && api.test.snapshot(id).status === 'idle');
    await until(() => (readDb().sessions[id] || { events: [] }).events.some((e) => e.type === 'userMessage' && e.text === text));
  }
  const marked = replyAfter(rowsOf(panel), 'Say: first');
  assert.ok(marked, 'the first message has a reply');
  panel.fromPage({ type: 'bookmarks', ids: [marked] });

  /* The whole conversation, with the plan not copied */
  process.env.FORK_COPY_NOTICE = NO_PLAN;
  const said = control.state.said.length;
  assert.strictEqual(await fork(), true);
  delete process.env.FORK_COPY_NOTICE;
  const copy = idOf(opened[opened.length - 1]);
  assert.notStrictEqual(copy, id);
  assert.deepStrictEqual(control.state.said.slice(said).map((s) => [s.kind, s.message]), [['warning', NO_PLAN]], 'what the copy could not copy is a warning, as in Claude Code\'s panel');
  const next = await open(copy);
  await until(() => next.webview.posted.some((m) => m.type === 'marks') && replyAfter(rowsOf(next), 'Say: first'));
  const marks = next.webview.posted.filter((m) => m.type === 'marks');
  const copiedFirst = rowsOf(next).find((r) => r.kind === 'user' && r.text === 'Say: first');
  const original = rowsOf(panel).find((r) => r.kind === 'user' && r.text === 'Say: first');
  assert.deepStrictEqual([marks.map((m) => m.add), copiedFirst.messageId === `${original.messageId}c`], [[[replyAfter(rowsOf(next), 'Say: first')]], true],
    'the copy\'s page gets the bookmark on the reply that follows the copy\'s own record of the message');

  /* /fork with words, from the page's menu: as Claude Code's panel, the words wait in the copy's message box, not sent */
  const shownBefore = opened.length;
  panel.fromPage({ type: 'pageCommand', name: 'fork', text: '  Say: third ' });
  await until(() => opened.length > shownBefore);
  const worded = idOf(opened[opened.length - 1]);
  assert.ok(worded !== id && worded !== copy, 'the /fork words make a copy of their own');
  const wordedPage = await open(worded);
  await until(() => wordedPage.webview.posted.some((m) => m.type === 'compose'));
  await new Promise((r) => setTimeout(r, 600));
  const sentInCopy = () => (readDb().sessions[worded] || { events: [] }).events.some((e) => e.type === 'userMessage' && e.text === 'Say: third')
    || rowsOf(wordedPage).some((r) => r.kind === 'user' && r.text === 'Say: third');
  assert.deepStrictEqual([wordedPage.webview.posted.filter((m) => m.type === 'compose').map((m) => m.draft), sentInCopy()], [['Say: third'], false],
    'the copy\'s page gets the words in its box, and no turn of the copy is run with them');

  /* A turn still running */
  process.env.FORK_COPY_BUSY = '1';
  const count = sessions();
  assert.strictEqual(await fork(), false);
  delete process.env.FORK_COPY_BUSY;
  await until(() => lines(panel).includes(BUSY));
  assert.deepStrictEqual([lines(panel).slice(-1), sessions(), control.state.said.filter((s) => s.kind === 'error').length], [[BUSY], count, 0],
    'the engine\'s refusal while a turn runs is a line in the conversation, not an error');

  /* Any other failure */
  process.env.FORK_COPY_FAIL = '1';
  assert.strictEqual(await fork(), false);
  delete process.env.FORK_COPY_FAIL;
  const failed = control.state.said.filter((s) => s.kind === 'error').map((s) => s.message);
  assert.ok(failed.some((m) => /^The conversation could not be forked: the transcript could not be read/.test(m)), `another failure stays an error: ${JSON.stringify(failed)}`);

  /* Rewind session to here, which goes on in a copy */
  process.env.FORK_COPY_NOTICE = NO_PLAN;
  const second = rowsOf(panel).find((r) => r.kind === 'user' && r.text === 'Say: second');
  const shown = opened.length;
  const warned = control.state.said.length;
  panel.fromPage({ type: 'rewind', itemId: second.id, mode: 'conversation' });
  await until(() => opened.length > shown && told.some((t) => t[0] === 'archive'));
  delete process.env.FORK_COPY_NOTICE;
  const goesOn = idOf(opened[opened.length - 1]);
  assert.deepStrictEqual(told, [['takePlace', told[0][1], id, goesOn], ['archive', told[0][1], id]],
    'the copy takes the original\'s place in the session list, and then the original is archived');
  assert.deepStrictEqual(control.state.said.slice(warned).filter((s) => s.kind === 'warning').map((s) => s.message), [NO_PLAN], 'a rewind\'s copy warns as a fork\'s does');
  const after = await open(goesOn);
  await until(() => after.webview.posted.some((m) => m.type === 'marks'));
  assert.deepStrictEqual(after.webview.posted.filter((m) => m.type === 'marks').map((m) => m.add), [[replyAfter(rowsOf(after), 'Say: first')]],
    'and its page takes the bookmark of the reply it kept');
  extension.deactivate();
});

test('a Codex conversation\'s copy says Branching chat… while it is made and Failed to branch chat when it fails, as Codex\'s panel', () => {
  const { forkWords } = require('../../src/host/fork-words');
  assert.deepStrictEqual(forkWords('codex'), { during: 'Branching chat…', failed: 'Failed to branch chat' });
  assert.deepStrictEqual(forkWords('claude'), { during: '', failed: 'The conversation could not be forked' }, 'the others keep their words');
  assert.deepStrictEqual(forkWords('opencode'), { during: '', failed: 'The conversation could not be forked' });
  const index = fs.readFileSync(path.join(__dirname, '..', '..', 'index.js'), 'utf8');
  assert.match(index, /const words = require\('\.\/src\/host\/fork-words'\)\.forkWords\(backend\.engineOf\(id\)\);/);
  assert.match(index, /vscode\.window\.withProgress\(\{ location: vscode\.ProgressLocation\.Notification, title: words\.during \}, \(\) => quiet\)/, 'shown while the copy is made');
  assert.match(index, /fail\(words\.failed, e\);/);
});
