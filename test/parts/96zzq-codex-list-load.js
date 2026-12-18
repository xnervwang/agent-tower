// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The load the Codex engine puts on its app-server while every window's session list asks for rows: listings asked for
 * at once share one, one that just ended is given again until the engine says something changed, windows of different
 * folders listing in turn do not make each other read their conversations' sub-agents and turns again, a goal Codex has
 * no thread for is not read at every listing, and the copy of the work plan plugin another extension staged in a folder of
 * its own in the home folder counts as kept only while that extension is installed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const goals = require(path.join(dir, 'goals.js'));
  const strays = require(path.join(dir, 'plugin-strays.js'));

  const logFile = path.join(tmp('codex-list-load'), 'requests.jsonl');
  const lists = () => readJsonLines(logFile).filter((r) => r.method === 'thread/list').length;
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile } }], env: process.env });
  try {
    const first = await engine.listSessions({ folders: ['/w'] });
    const once = lists();
    const together = await Promise.all([1, 2, 3, 4, 5].map(() => engine.listSessions({ folders: ['/w'] })));
    eq([together.every((r) => JSON.stringify(r) === JSON.stringify(first)), lists()], [true, once],
      'five windows asking right after a listing get its rows again, with no request to Codex');
    together[0].length && (together[0][0].title = 'changed by one caller');
    eq(JSON.stringify(await engine.listSessions({ folders: ['/w'] })), JSON.stringify(first), 'each caller gets its own copy of the rows');
    await engine.listSessions({ folders: ['/other'] });
    eq(lists() > once, true, 'other folders are a listing of their own');
    const before = lists();
    const fresh = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: logFile } }], env: process.env, listReuseMs: 0 });
    try {
      await fresh.listSessions({ folders: ['/w'] });
      const one = lists() - before;
      await fresh.listSessions({ folders: ['/w'] });
      eq([one > 0, lists() - before], [true, 2 * one], 'with nothing kept, each listing that starts after the last one ended asks Codex again');
    } finally { await fresh.dispose(); }
  } finally {
    await engine.dispose();
  }

  /* Two windows of different folders listing in turn: what one window's listing read is kept for its next listing. */
  const work = tmp('codex-list-load-folders');
  const dirA = path.join(work, 'a'), dirB = path.join(work, 'b');
  for (const d of [dirA, dirB]) fs.mkdirSync(d, { recursive: true });
  const A = '01a2ffff-0000-7000-8000-00000000a001', B = '01a2ffff-0000-7000-8000-00000000b001', KID = '01a2ffff-0000-7000-8000-00000000a002';
  const conv = (id, cwd) => ({ id, sessionId: id, preview: 'Fix the parser', name: null, cwd, createdAt: 1797000000, updatedAt: 1797000100,
    status: { type: 'idle' }, model: 'gpt-test', modelProvider: 'test', source: 'vscode', path: null });
  const threadsFile = path.join(work, 'threads.json');
  fs.writeFileSync(threadsFile, JSON.stringify({ threads: [conv(A, dirA), conv(B, dirB)], turns: { [A]: [], [B]: [] } }));
  const turnLog = path.join(work, 'requests.jsonl');
  const channel = { name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_LOG: turnLog, FAKE_CODEX_EXTRA: path.join(root, 'test', 'fake-codex', 'session-list.js'), FAKE_CODEX_THREADS: threadsFile, FAKE_CODEX_CHILD: `${A}:${KID}` } };
  const kidsReads = (id) => readJsonLines(turnLog).filter((r) => r.method === 'thread/list' && r.params && r.params.ancestorThreadId === id).length;
  const readsOf = (id) => kidsReads(id) + readJsonLines(turnLog).filter((r) => r.method === 'thread/turns/list' && r.params && r.params.threadId === id).length;
  const ids = (rows) => rows.map((r) => r.id).sort();
  const turnTaking = createEngine({ channels: () => [channel], env: process.env, listReuseMs: 0 });
  try {
    /* The stand-in lists A's sub-agent in /w (test/fake-codex-app-server.js), so the first window has /w too: the engine
       lists only the rows of a window's folders. */
    const a1 = await turnTaking.listSessions({ folders: [dirA, '/w'] });
    const readA = readsOf(A);
    const b1 = await turnTaking.listSessions({ folders: [dirB] });
    const a2 = await turnTaking.listSessions({ folders: [dirA, '/w'] });
    eq([readA > 0, readsOf(A), ids(a1), ids(a2)], [true, readA, [A, KID].sort(), [A, KID].sort()],
      'a window listing again after another window listed other folders reads neither the sub-agents nor the turns again, and lists only its own folder\'s rows');
    eq([ids(b1), ids(await turnTaking.listSessions({ folders: [dirB] }))], [[B], [B]],
      'a listing has only the sub-agents of its own folders\' conversations, though those of the other folders are kept');
  } finally { await turnTaking.dispose(); }
  const forgetting = createEngine({ channels: () => [channel], env: process.env, listReuseMs: 0, listCacheMs: 0 });
  try {
    const before = kidsReads(A);
    await forgetting.listSessions({ folders: [dirA] });
    const once = kidsReads(A) - before;
    await forgetting.listSessions({ folders: [dirB] });
    await forgetting.listSessions({ folders: [dirA] });
    eq([once > 0, kidsReads(A) - before], [true, 2 * once], 'with nothing kept, the sub-agents of a conversation a listing left out of its folders are read again');
  } finally { await forgetting.dispose(); }

  eq([goals.FRESH_MS >= 5 * 60 * 1000], [true], 'a listed goal is taken as current for minutes, not read again at every listing');

  /* A copy staged in <home>/.<name>/marketplace is kept only while an extension named <name> is installed. */
  const home = tmp('codex-list-load-home');
  const ext = path.join(home, '.vscode-server', 'extensions');
  fs.mkdirSync(path.join(ext, 'someone.old-thing-1.0.0'), { recursive: true });
  const market = path.join(home, '.old-thing', 'marketplace', 'codex');
  fs.mkdirSync(market, { recursive: true });
  eq([strays.homeOwnerOf(market, home), strays.homeOwnerOf(path.join(home, 'elsewhere', 'codex'), home), strays.homeOwnerOf(os.tmpdir(), home)],
    ['old-thing', '', ''], 'a marketplace in a folder of its own in the home folder is that extension\'s');
  eq(strays.idsNamed('old-thing', home), ['someone.old-thing'], 'the extensions of that name an editor has a folder for');
  fs.writeFileSync(path.join(ext, '.obsolete'), JSON.stringify({ 'someone.old-thing-1.0.0': true }));
  const uninstalled = strays.idsNamed('old-thing', home).some((id) => strays.installedHere(id, home));
  fs.writeFileSync(path.join(ext, '.obsolete'), '{}');
  const installed = strays.idsNamed('old-thing', home).some((id) => strays.installedHere(id, home));
  eq([uninstalled, installed], [false, true], 'one its editor marked for deletion is not installed, and the folder left behind keeps nothing loaded');
};
