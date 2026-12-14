// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation whose first turn has not started is asked nothing about its thread (src/engines/codex/
 * unstarted.js), as Codex's page asks nothing for a new tab: neither one started with no folder, which has no thread,
 * nor one sent no message yet sends thread/backgroundTerminals/list (its pending list, checkBackground()) or
 * thread/goal/get (when it opens, readGoal(), goalOf()), and the titles of its MCP servers' tools are read with no thread
 * as it opens. Once the first message starts a turn those are read with the thread again. The settings' mcpServers()
 * reads the servers a conversation runs with, with its thread, which Codex loads as it starts one. A thread the
 * app-server has not loaded is answered "thread not found", which is taken as nothing there, the MCP servers then
 * listed with no thread, and not logged. Against
 * the stand-in app-server with test/fake-codex/unstarted.js, which answers as Codex 0.177.4 does.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const { waitMcpNames } = require(path.join(dir, 'items.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'unstarted.js');
  const log = path.join(tmp('codex-unstarted'), 'requests.jsonl');
  const notLoaded = '01a2bbbb-0000-7000-8000-000000000003';
  const lines = [];
  const engine = createEngine({
    log: (l) => lines.push(l),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_NOT_LOADED: notLoaded } }],
    env: process.env, home: tmp('codex-unstarted-home'), storageDir: tmp('codex-unstarted-storage'),
    /* The pending list is read here by pendingItems(), the call its timer makes. */
    pendingCheckMs: 3600000,
  });
  const READS = ['thread/backgroundTerminals/list', 'thread/goal/get', 'mcpServerStatus/list'];
  const requests = () => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
  let mark = 0;
  /* The reads sent since the last call, each kind once, as [method, threadId or ''] in the order first sent. A turn's
     end and a reopened conversation's history also read the background terminals, at a moment of their own. */
  const readsSince = () => {
    const all = requests();
    const out = all.slice(mark).filter((q) => READS.includes(q.method)).map((q) => [q.method, String((q.params && q.params.threadId) || '')]);
    mark = all.length;
    return out.filter((x, i) => out.findIndex((y) => y[0] === x[0] && y[1] === x[1]) === i);
  };
  /* Everything the engine has sent on `conv`'s app-server has reached the stand-in and been answered: the stand-in
     answers in order, and the answers' handlers run before an immediate does. */
  const settled = async (conv) => {
    await conv._server.request('config/read', {});
    await waitMcpNames(conv._server, 3000);
    await new Promise((r) => setImmediate(r));
  };
  const notFoundLines = () => lines.filter((l) => /thread not found/i.test(l));
  /* A call's answer, or what it was refused with. */
  const got = (p) => Promise.resolve().then(() => p).then((v) => v, (e) => `refused: ${(e && e.message) || e}`);
  try {
    /* A conversation started with no folder: no thread at all. */
    const bare = await engine.createSession('');
    await settled(bare);
    const atOpen = readsSince();
    const pend = [await bare.pendingItems(), await bare.pendingItems()];
    await bare.checkBackground();
    const goals = [bare.goal(), await got(bare.readGoal()), await got(engine.goalOf(bare.id))];
    await got(engine.mcpServers({ sessionId: bare.id }));
    await settled(bare);
    eq([bare.hasThread(), atOpen, pend, goals, readsSince(), notFoundLines()],
      [false, [['mcpServerStatus/list', '']], [[], []], [null, null, null], [['mcpServerStatus/list', bare.id], ['mcpServerStatus/list', '']], []],
      'a conversation started with no folder asks Codex nothing about its thread: no background terminals for its pending list or checkBackground(), no goal when it opens or is read, its MCP servers listed with no thread, the settings\' too once Codex says it has no such thread, and nothing logged');

    /* A conversation in a folder, sent no message yet: Codex has its thread, and is asked nothing about it either. */
    const fresh = await engine.createSession('/w');
    await settled(fresh);
    const before = readsSince();
    const pendBefore = await fresh.pendingItems();
    await fresh.checkBackground();
    const goalBefore = await got(fresh.readGoal());
    await got(engine.mcpServers({ sessionId: fresh.id }));
    await settled(fresh);
    eq([fresh.hasThread(), before, pendBefore, goalBefore, readsSince()],
      [false, [['mcpServerStatus/list', '']], [], null, [['mcpServerStatus/list', fresh.id]]],
      'a conversation sent no message yet is not asked about its background terminals or goal, and its MCP servers\' tools are read with no thread as it opens, as Codex\'s page does for a new tab; the settings read the servers its thread runs');

    /* Its first message starts a turn: from then on it is read as any other. */
    const end = await fresh.send('hello');
    await settled(fresh);
    const atTurn = readsSince().filter(([m]) => m === 'mcpServerStatus/list');
    const pendAfter = await fresh.pendingItems();
    await fresh.checkBackground();
    const goalAfter = await got(fresh.readGoal());
    await got(engine.mcpServers({ sessionId: fresh.id }));
    await settled(fresh);
    const after = readsSince().filter(([, t]) => t === fresh.id).map(([m]) => m).sort();
    eq([end && end.type, fresh.hasThread(), atTurn, pendAfter, goalAfter, after],
      ['turnEnd', true, [['mcpServerStatus/list', fresh.id]], [], null,
        ['mcpServerStatus/list', 'thread/backgroundTerminals/list', 'thread/goal/get']],
      'once its first turn starts, its MCP servers are listed with its thread, and its pending list, checkBackground(), readGoal() and the settings read with its thread');

    /* A conversation Codex has a record of whose thread the app-server has not loaded. */
    lines.length = 0;
    const away = await engine.session(notLoaded);
    await away.history();
    await settled(away);
    const awayOpen = readsSince();
    const awayPend = await away.pendingItems();
    await away.checkBackground();
    await settled(away);
    eq([away.hasThread(), awayOpen.filter(([m]) => m === 'mcpServerStatus/list'), awayOpen.some(([m, t]) => m === 'thread/goal/get' && t === notLoaded), awayPend,
      awayOpen.concat(readsSince()).some(([m, t]) => m === 'thread/backgroundTerminals/list' && t === notLoaded), notFoundLines()],
    [true, [['mcpServerStatus/list', notLoaded], ['mcpServerStatus/list', '']], true, [], true, []],
    'for a thread the app-server answers it has not loaded, the goal and terminals read as nothing there and its MCP servers are listed with no thread, none of it logged');
    for (const c of [bare, fresh, away]) c.dispose();
  } finally {
    await engine.dispose();
  }
};
