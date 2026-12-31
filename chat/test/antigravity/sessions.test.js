// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Antigravity engine's conversations (src/antigravity/index.js): listed with session/list a page at a time, started
 * with session/new and the window's other folders, opened with session/load and its replay, taken up again with
 * session/resume by an agy started after the page showed them, forked and closed; which ids are its (owns()); and what
 * it cannot do. The stand-in agy (test/fake-agy.js) runs in this process; ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { EngineError } = require('../../../src/engines/contract');
const { idOf } = require('../../../test/fake-agy');
const { CWD, setup, until, record, types } = require('./helpers');

test('session/list is read a page at a time by its cursor, into rows of the session list, newest first', async (t) => {
  const { ag, agents } = setup(t, { env: { FAKE_AGY_SESSIONS: '5', FAKE_AGY_PAGE: '2' } });
  const rows = await ag.listSessions({ cwd: CWD });
  assert.deepEqual(agents[0].sent('session/list').map((m) => m.params), [{ cwd: CWD }, { cwd: CWD, cursor: '2' }, { cwd: CWD, cursor: '4' }]);
  assert.deepEqual(rows.map((r) => r.id), [5, 4, 3, 2, 1].map(idOf));
  assert.deepEqual(rows[0], {
    id: idOf(5), title: 'Saved conversation 5', cwd: CWD, lastActiveAt: Date.parse('2026-01-01T00:05:00.000Z'), status: 'idle',
    lastUserAt: 0, lastReplyAt: 0, open: false, channel: 'Antigravity',
  });
  const three = await ag.listSessions({ cwd: CWD, limit: 3 });
  assert.deepEqual(three.map((r) => r.id), [5, 4, 3].map(idOf));
  assert.equal(agents[0].sent('session/list').length, 5, 'no page past the limit');
});

test("a listing for the conversation host's own parts starts no agy, and gives the last listing's rows", async (t) => {
  const { ag, agents } = setup(t, { env: { FAKE_AGY_SESSIONS: '2' } });
  assert.deepEqual(await ag.listSessions({ cwd: CWD, background: true }), []);
  assert.equal(agents.length, 0);
  await ag.listSessions({ cwd: CWD });
  await ag.restart();
  const kept = await ag.listSessions({ cwd: CWD, background: true });
  assert.deepEqual(kept.map((r) => r.id), [2, 1].map(idOf));
  assert.equal(agents.length, 1);
  const { NOT_ASKED } = require('../../../src/list-wanted');
  assert.equal(kept[NOT_ASKED], true, 'the kept rows are marked as not asked of agy, so that a listing failure stays logged once');
});

test("a new conversation is started in its folder, with the window's other folders as additional directories", async (t) => {
  const { ag, agents } = setup(t);
  const changes = [];
  ag.onDidChangeSessions((e) => changes.push(e.sessionId));
  const conv = await ag.createSession('/work/a', { folders: ['/work/a', '/work/b', '/work/c'] });
  assert.deepEqual(agents[0].sent('session/new')[0].params, { cwd: '/work/a', mcpServers: [], additionalDirectories: ['/work/b', '/work/c'] });
  assert.equal(conv.id, idOf(1));
  assert.equal(conv.cwd, '/work/a');
  assert.equal(conv.status, 'idle');
  assert.equal(conv.takenSignal, true);
  assert.equal(conv.steerSignal, true);
  assert.ok(changes.includes(conv.id));
  await ag.createSession('/work/d');
  assert.deepEqual(agents[0].sent('session/new')[1].params, { cwd: '/work/d', mcpServers: [] }, 'none when the window has one folder');
  const rows = await ag.listSessions();
  assert.equal(rows.find((r) => r.id === conv.id).open, true);
  assert.equal(rows.find((r) => r.id === conv.id).live, true);
});

test('opening a saved conversation replays it with session/load into its history, with its title and commands', async (t) => {
  const { ag, agents } = setup(t, { env: { FAKE_AGY_SESSIONS: '1' } });
  const conv = await ag.openSession(idOf(1));
  assert.deepEqual(agents[0].sent('session/load')[0].params, { sessionId: idOf(1), cwd: CWD, mcpServers: [] });
  assert.equal(conv.cwd, CWD, 'the folder session/list gives, when the page names none');
  assert.equal(conv.title, 'Saved conversation 1');
  const history = await conv.history();
  assert.deepEqual(types(history), ['turnStart', 'userMessage', 'reasoning', 'toolCall', 'toolResult', 'text', 'turnEnd', 'title']);
  assert.equal(history[1].text, 'question 1');
  assert.equal(history[1].messageId, `${idOf(1)}:u1`);
  assert.equal(history[5].delta, 'answer 1');
  assert.deepEqual(conv.commands(), [{ name: 'help', description: 'Show what agy can do' }]);
  assert.equal(await ag.openSession(idOf(1)), conv, 'opened once');
  await assert.rejects(ag.openSession(idOf(9)), (e) => e instanceof EngineError && e.code === 'noConversation');
});

test('an agy started after the page showed the conversation takes it up with session/resume, replaying nothing', async (t) => {
  const { ag, agents } = setup(t, { env: { FAKE_AGY_SESSIONS: '1' } });
  const conv = await ag.openSession(idOf(1), { cwd: CWD });
  const events = record(conv);
  agents[0].exit(143);
  await until(() => agents.length === 2 && agents[1].initialized(), 'agy started again');
  const end = await conv.send('hello');
  assert.equal(end.reason, 'endTurn');
  assert.deepEqual(agents[1].methods().filter((m) => m.startsWith('session/')), ['session/resume', 'session/prompt']);
  assert.deepEqual(agents[1].sent('session/resume')[0].params, { sessionId: idOf(1), cwd: CWD, mcpServers: [] });
  assert.deepEqual(types(events).filter((x) => x === 'turnStart' || x === 'userMessage'), ['turnStart', 'userMessage'], 'only the new turn');
});

test("an id is the engine's when its list or agy's folder has it, never for its shape", async (t) => {
  const { ag, root } = setup(t, { env: { FAKE_AGY_SESSIONS: '1' } });
  const claudeLike = 'ab06cdc4-2af4-44c8-aed7-2633a6b897a3';
  assert.equal(await ag.owns(claudeLike), false);
  assert.equal(await ag.owns(idOf(1)), false, 'not listed yet, and no agy is started to ask');
  await ag.listSessions({ cwd: CWD });
  assert.equal(await ag.owns(idOf(1)), true);
  const data = path.join(root, '.gemini', 'antigravity-cli');
  fs.mkdirSync(path.join(data, 'conversations'), { recursive: true });
  fs.writeFileSync(path.join(data, 'conversations', `${claudeLike}.pb`), '');
  assert.equal(await ag.owns(claudeLike), true, 'a conversation agy keeps on disk');
  const other = 'cd06cdc4-2af4-44c8-aed7-2633a6b897a4';
  fs.mkdirSync(path.join(data, 'brain', other), { recursive: true });
  assert.equal(await ag.owns(other), true);
  assert.equal(await ag.owns('../conversations'), false);
  const made = await ag.createSession(CWD);
  assert.equal(await ag.owns(made.id), true);
});

test('forking copies the conversation with session/fork; closing it sends session/close', async (t) => {
  const { ag, agents } = setup(t);
  const conv = await ag.createSession(CWD);
  await conv.send('hello');
  const fork = await ag.forkSession(conv.id);
  assert.deepEqual(agents[0].sent('session/fork')[0].params, { sessionId: conv.id, cwd: CWD, mcpServers: [] });
  assert.equal(fork.cwd, CWD);
  assert.notEqual(fork.id, conv.id);
  assert.equal(await ag.owns(fork.id), true);
  const opened = await ag.openSession(fork.id, { cwd: CWD });
  assert.deepEqual(types(await opened.history()).slice(0, 3), ['turnStart', 'userMessage', 'text']);
  conv.dispose();
  await until(() => agents[0].sent('session/close').length === 1, 'session/close');
  assert.deepEqual(agents[0].sent('session/close')[0].params, { sessionId: conv.id });
});

test('renaming and rewinding are not offered; deleting goes by what agy saved (delete.test.js)', async (t) => {
  const { ag } = setup(t);
  const conv = await ag.createSession(CWD);
  assert.equal(ag.canRename(), false);
  assert.equal(ag.canRewind(), false);
  assert.equal(ag.canForkBefore(), false);
  await assert.rejects(ag.renameSession(conv.id, 'A name'), (e) => e instanceof EngineError && e.code === 'unsupported');
  /* The stand-in here saves no file in agy's data folder: there is nothing of it for `agy conversations clean`. */
  await assert.rejects(ag.deleteSession(conv.id), (e) => e instanceof EngineError && e.code === 'noConversation');
  assert.equal(conv.status, 'idle', 'the conversation is left as it was');
});

test("a title agy gives in a session update of a conversation open here marks its row as agy's naming; one read from its list does not", async (t) => {
  const { ag } = setup(t, { env: { FAKE_AGY_SESSIONS: '1' } });
  const saved = await ag.openSession(idOf(1));
  const made = await ag.createSession(CWD);
  await made.send('Name this conversation');
  const rows = await ag.listSessions({ cwd: CWD });
  const row = (id) => rows.find((r) => r.id === id) || {};
  assert.deepEqual([row(made.id).title, row(made.id).namedHere, row(saved.id).title, row(saved.id).namedHere],
    ['Name this conversation', true, 'Saved conversation 1', undefined]);
});
