// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Claude Code engine's list of every conversation (listSessions without folders) and what spans the whole projects
 * folder come from what the engine knows of that folder (src/engines/claude/transcript-index.js), kept by watching it
 * (ctx.watchFolder) rather than read again at each listing: a listing reads no project folder when nothing changed, a
 * transcript heard to change is looked at again alone, and new or deleted transcripts heard of at once make the engine
 * say its list changed once they settle. A full read every few minutes finds what the watch did not report, puts its
 * own list in place and logs how many, without a path, a title or an id; after two such reads in a row, or where the
 * folder cannot be watched (no room for another watch, a file system such as NFS that sends no events), each listing
 * reads the folder as before. The rows are the same as an engine's that reads everything. The watch and the timers are
 * stand-ins the checks drive; the transcripts are real files with made-up ids.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-3c3c-4d4d-8e8e-${String(n).padStart(12, '0')}`;
  const U = (id, n) => `${id.slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const HOUR = 3600e3;
  const t0 = Date.now() - 48 * HOUR;
  const iso = (ms) => new Date(ms).toISOString();
  const line = (o) => JSON.stringify(o) + '\n';
  const transcript = (id, cwd, at, words) => line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: words }, uuid: U(id, 1), timestamp: iso(at), origin: { kind: 'human' } })
    + line({ parentUuid: U(id, 1), isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
      message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: U(id, 2), timestamp: iso(at + 1000) });
  const work = fs.realpathSync(tmp('list-watch-work'));
  const alpha = path.join(work, 'alpha'), beta = path.join(work, 'beta');
  const tree = path.join(alpha, '.claude', 'worktrees', 'wt');
  for (const d of [alpha, beta, tree]) fs.mkdirSync(d, { recursive: true });
  const config = tmp('list-watch-config');
  const projects = path.join(config, 'projects');
  const projectOf = (dir) => path.join(projects, S.projectName(dir));
  const fileOf = (dir, n) => path.join(projectOf(dir), `${ID(n)}.jsonl`);
  const back = (p, ms) => { const s = (Date.now() - ms) / 1000; fs.utimesSync(p, s, s); };
  const put = (dir, n, words, at) => {
    fs.mkdirSync(projectOf(dir), { recursive: true });
    fs.writeFileSync(fileOf(dir, n), transcript(ID(n), dir, at, words));
    const s = (at + 2000) / 1000;
    fs.utimesSync(fileOf(dir, n), s, s);
    return fileOf(dir, n);
  };
  put(alpha, 1, 'first', t0);
  put(alpha, 2, 'second', t0 + HOUR);
  put(beta, 3, 'third', t0 + 2 * HOUR);
  for (const d of [projectOf(alpha), projectOf(beta), projects]) back(d, HOUR);

  /* What a listing reads under the projects folder: folders read, and transcripts looked at. */
  const counting = () => {
    const got = { readdir: 0, stat: 0 };
    const { readdirSync, statSync } = fs;
    const under = (p) => String(p).startsWith(projects);
    fs.readdirSync = function (p, ...rest) { if (under(p)) got.readdir++; return readdirSync.call(fs, p, ...rest); };
    fs.statSync = function (p, ...rest) { if (under(p) && String(p).endsWith('.jsonl')) got.stat++; return statSync.call(fs, p, ...rest); };
    return { got, stop() { fs.readdirSync = readdirSync; fs.statSync = statSync; } };
  };
  const watches = [];
  const watchFolder = (dir, h) => { const w = { dir, h, disposed: false }; watches.push(w); return { dispose() { w.disposed = true; } }; };
  const timers = [];
  const setTimer = (fn, ms) => { const t = { fn, ms, done: false }; timers.push(t); return t; };
  const clearTimer = (t) => { if (t) t.done = true; };
  const waiting = (ms) => timers.filter((t) => !t.done && t.ms === ms).length;
  const run = async (ms) => { for (const t of timers.filter((x) => !x.done && x.ms === ms)) { t.done = true; await t.fn(); } };
  const FULL = 300000, SOON = 60000, SETTLE = 1000;
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const make = (extra, logs) => createEngine({ env, storageDir: tmp('list-watch-store'), channels: () => [{ name: 'Watch', program: process.execPath, args: ['-e', ''], env: {} }],
    log: (l) => logs.push(l), leftRunning: { scan: async () => ({ jobs: [], workers: [] }) }, ...extra });
  const index = (extra = {}) => ({ setTimer, clearTimer, fullMs: FULL, checkSoonMs: SOON, settleMs: SETTLE, statfs: () => ({ type: 0xef53 }), platform: 'linux', ...extra });
  const ids = (rows) => rows.map((r) => r.id).sort();
  const shape = (rows) => rows.map((r) => [r.id, r.title, r.cwd, r.worktree || '', r.lastActiveAt, r.kind || 'user']).sort((a, b) => (a[0] < b[0] ? -1 : 1));

  const logs = [];
  const engine = make({ watchFolder, transcriptIndex: index() }, logs);
  let changes = 0;
  engine.onDidChangeSessions(() => { changes++; });
  try {
    eq(ids(await engine.listSessions({ folders: [alpha] })), [ID(1), ID(2)], 'the folder lists its two conversations');
    eq(watches.map((w) => w.dir), [projects], 'the engine watches the projects folder of its Claude Code folder, once');
    eq(ids(await engine.listSessions({ folders: [] })), [ID(1), ID(2), ID(3)], 'the list without folders has all three');
    let c = counting();
    const again = await engine.listSessions({ folders: [] });
    c.stop();
    eq([ids(again), c.got.readdir, c.got.stat <= 3], [[ID(1), ID(2), ID(3)], 0, true], 'listed again with nothing changed, it reads no project folder and looks at no more transcripts than it lists');

    fs.appendFileSync(fileOf(alpha, 1), line({ type: 'custom-title', customTitle: 'Renamed one', sessionId: ID(1) }));
    watches[0].h.onEvent('change', fileOf(alpha, 1));
    c = counting();
    const renamed = await engine.listSessions({ folders: [] });
    c.stop();
    eq([(renamed.find((r) => r.id === ID(1)) || {}).title, c.got.readdir], ['Renamed one', 0], 'a transcript another process appended to is read again once its change is heard, without reading a project folder');
    eq([changes, waiting(SETTLE)], [0, 0], 'an append alone does not say the list changed: the next listing reads it');

    watches[0].h.onEvent('create', put(alpha, 4, 'fourth', t0 + 3 * HOUR));
    watches[0].h.onEvent('create', put(beta, 5, 'fifth', t0 + 4 * HOUR));
    eq([changes, waiting(SETTLE)], [0, 1], 'two new transcripts heard of together wait for one settling time');
    await run(SETTLE);
    eq(changes, 1, 'then the engine says its list changed, once');
    eq(ids(await engine.listSessions({ folders: [] })), [ID(1), ID(2), ID(3), ID(4), ID(5)], 'the list without folders has both');
    eq(ids(await engine.listSessions({ folders: [alpha] })), [ID(1), ID(2), ID(4)], 'the folder has its own');

    fs.unlinkSync(fileOf(alpha, 2));
    watches[0].h.onEvent('delete', fileOf(alpha, 2));
    eq(ids(await engine.listSessions({ folders: [] })), [ID(1), ID(3), ID(4), ID(5)], 'a transcript deleted elsewhere is gone once its deletion is heard');

    put(tree, 6, 'in the worktree', t0 + 5 * HOUR);
    watches[0].h.onEvent('create', projectOf(tree));
    const inTree = await engine.listSessions({ folders: [alpha] });
    eq([ids(inTree).includes(ID(6)), (inTree.find((r) => r.id === ID(6)) || {}).worktree], [true, 'wt'], 'a project folder made for a worktree of the folder is read as it is heard of, its transcript with it');
    eq(ids(await engine.listSessions({ folders: [] })).includes(ID(6)), true, 'the list without folders has it too');

    put(beta, 7, 'never reported', t0 + 6 * HOUR);
    const before = changes;
    eq(waiting(FULL), 1, 'a full read of the projects folder waits a few minutes');
    await run(FULL);
    eq(changes - before, 1, 'it finds the transcript the watch did not report, and the engine says its list changed');
    eq(ids(await engine.listSessions({ folders: [] })).includes(ID(7)), true, 'the full read\'s list is the one used');
    const found = logs.filter((l) => /full read/.test(l));
    eq([found.length, /1 added/.test(found[0] || ''), /not report/.test(found[0] || '')], [1, true, true], 'logged once, with how many the watch did not report');
    eq(found.some((l) => l.includes(config) || l.includes('reported') && l.includes('never') || l.includes(ID(7))), false, 'without a path, a title or an id');

    const plainLogs = [];
    const plain = make({ watchFolder: () => { throw Object.assign(new Error('no room for another watch'), { code: 'ENOSPC' }); }, transcriptIndex: index() }, plainLogs);
    try {
      eq(shape(await engine.listSessions({ folders: [] })), shape(await plain.listSessions({ folders: [] })), 'the list without folders is the same as that of an engine that reads the folder at each listing');
      eq(shape(await engine.listSessions({ folders: [alpha] })), shape(await plain.listSessions({ folders: [alpha] })), 'and so is the folder\'s list');
      eq(plainLogs.some((l) => /ENOSPC/.test(l) && /in full at each listing/.test(l)), true, 'an engine whose watch cannot be set up says why in its log, and reads the folder at each listing');
    } finally { await plain.dispose(); }

    fs.appendFileSync(fileOf(beta, 5), line({ type: 'custom-title', customTitle: 'Renamed five', sessionId: ID(5) }));
    back(fileOf(beta, 5), 10 * 60e3);
    eq(waiting(SOON), 1, 'after a full read that found what the watch missed, the next one comes within a minute');
    await run(SOON);
    eq(watches[0].disposed, true, 'two full reads in a row that find what the watch did not report stop the watch');
    eq(logs.some((l) => /in full at each listing/.test(l) && /missed/.test(l)), true, 'and the log says the folder is read in full from then on, and why');
    put(beta, 8, 'eighth', t0 + 7 * HOUR);
    const read = await engine.listSessions({ folders: [] });
    eq([ids(read).includes(ID(8)), (read.find((r) => r.id === ID(5)) || {}).title], [true, 'Renamed five'], 'from then on each listing reads the folder, and finds a new transcript at once');
  } finally { await engine.dispose(); }

  const nfsLogs = [];
  const asked = [];
  const nfs = make({ watchFolder: (d) => { asked.push(d); return { dispose() {} }; }, transcriptIndex: index({ statfs: () => ({ type: 0x6969 }) }) }, nfsLogs);
  try {
    eq(ids(await nfs.listSessions({ folders: [] })).length, 7, 'on NFS the list without folders has every conversation');
    eq([asked.length, nfsLogs.some((l) => /nfs/.test(l) && /in full at each listing/.test(l))], [0, true], 'its projects folder is not watched, as NFS sends no change events, and the log says so');
  } finally { await nfs.dispose(); }
};
