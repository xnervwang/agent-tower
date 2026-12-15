// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The folders the Claude engine reads for a list (src/engines/claude/sessions.js). Each row's program starts in the
 * folder its project folder is named after, found from that name by reading the folders down from the root
 * (fromProjectName) when the transcript's records do not name it (startFolderOf); every lookup of a transcript and every
 * conversation open reads the projects folder (rootFolders). The reads are counted here: a folder read for one row is
 * not read again for the other rows of the same listing; a project folder whose folder is gone is not walked for again
 * until the project folder changes, or START_RECHECK_MS later; the projects folder is read once for any number of
 * lookups. What makes a kept reading stale is checked too: a transcript added to a project folder, a gone folder made
 * again, a project folder added, a folder changed less than two seconds before it was read. Made-up ids and folders.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7777-4aaa-8bbb-${String(n).padStart(12, '0')}`;
  const U = (n) => `${String(n).padStart(8, '0')}-cccc-4ddd-8eee-${String(n).padStart(12, '0')}`;
  /* The next turn of the event loop, where a new listing begins. */
  const turn = () => new Promise((r) => setImmediate(r));
  const real = (d) => fs.realpathSync(d);
  /* An hour ago, in the seconds utimesSync takes: a time no change of the check's own is that close to. */
  const past = (Date.now() - 3600 * 1000) / 1000;
  const old = (d) => fs.utimesSync(d, past, past);
  /* fs.readdirSync's calls while `fn` runs: { value, of(folder), total }. */
  const counted = async (fn) => {
    const was = fs.readdirSync;
    const by = new Map();
    fs.readdirSync = function (p, ...a) { by.set(String(p), (by.get(String(p)) || 0) + 1); return was.call(this, p, ...a); };
    try {
      const value = await fn();
      return { value, of: (d) => by.get(d) || 0, total: [...by.values()].reduce((a, b) => a + b, 0) };
    } finally { fs.readdirSync = was; }
  };
  const later = (ms) => () => Date.now() + ms;

  const work = real(tmp('listdirs-work'));
  /* The folder the gone folders were in, with many others beside them, as a system's temporary folder has. */
  const big = path.join(work, 'big');
  fs.mkdirSync(big);
  for (let i = 0; i < 300; i++) fs.mkdirSync(path.join(big, `other-${i}`));
  const config = tmp('listdirs-config');
  const projects = path.join(config, 'projects');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  const put = (folder, id, text = '{}\n') => {
    const dir = path.join(projects, S.projectName(folder));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), text);
    return path.join(dir, `${id}.jsonl`);
  };
  const gone = (i) => path.join(big, `gone-${i}`);
  const files = [];
  for (let i = 0; i < 35; i++) files.push(put(gone(i), ID(i)));
  for (const f of files) old(path.dirname(f));

  /* The first listing of 5 rows and the first of 30: the folders above the gone ones are read once in each. */
  await turn();
  const five = await counted(() => files.slice(0, 5).map((f) => S.startFolderOf(f)));
  await turn();
  const thirty = await counted(() => files.slice(5, 35).map((f) => S.startFolderOf(f)));
  eq([five.of(big), thirty.of(big), thirty.total === five.total, [...five.value, ...thirty.value].every((d) => d === '')], [1, 1, true, true],
    'the rows of one listing whose folders are gone read the folder those were in once, for 5 rows as for 30, and find no folder');

  /* Five minutes on, nothing changed: no project folder is walked for again. */
  await turn();
  const again = await counted(() => files.map((f) => S.startFolderOf(f, { now: later(5 * 60 * 1000) })));
  eq([again.total, again.value.every((d) => d === '')], [0, true], 'a project folder whose folder is gone is not walked for again while it does not change');

  /* A transcript added to one project folder: that one is walked for again, the others are not. Its time is then less
     than two seconds old, which is not relied on: it is walked for again at the next listing too, until it is older. */
  fs.writeFileSync(path.join(path.dirname(files[0]), `${ID(100)}.jsonl`), '{}\n');
  await turn();
  const added = await counted(() => S.startFolderOf(files[0]));
  await turn();
  const beside = await counted(() => S.startFolderOf(files[1]));
  await turn();
  const fresh = await counted(() => S.startFolderOf(files[0]));
  old(path.dirname(files[0]));
  await turn();
  const settled = await counted(() => S.startFolderOf(files[0]));
  await turn();
  const after = await counted(() => S.startFolderOf(files[0]));
  eq([added.of(big), beside.total, fresh.of(big), settled.of(big), after.total], [1, 0, 1, 1, 0],
    'a project folder that changed is walked for again and the others are not; while its time is under two seconds old at the walk, again at each listing; once older, no more');

  /* A gone folder made again, which the transcript's records name (the hints): found at the next row, with no walk. */
  fs.mkdirSync(gone(2));
  await turn();
  const named = await counted(() => S.startFolderOf(files[2], { hints: [path.join(gone(2), 'src')] }));
  eq([named.value, named.total], [gone(2), 0], 'a gone folder made again that the records name, or a folder below it, is found at the next listing');

  /* One no record names: found once its project folder changes, or START_RECHECK_MS after the last walk. */
  fs.mkdirSync(gone(3));
  fs.mkdirSync(gone(4));
  await turn();
  const unnamed = S.startFolderOf(files[3]);
  await turn();
  const recheck = S.startFolderOf(files[3], { now: later(11 * 60 * 1000) });
  fs.writeFileSync(path.join(path.dirname(files[4]), `${ID(101)}.jsonl`), '{}\n');
  await turn();
  const changed = S.startFolderOf(files[4]);
  eq([unnamed, recheck, changed], ['', gone(3), gone(4)],
    'a gone folder made again that no record names is found once its project folder changes, or ten minutes after the last walk, and not before');

  /* Two folders whose paths make the same name (a-b and a/b): the first in name order is given, as a walk that reads
     every folder's name gives it. */
  const amb = path.join(work, 'amb');
  for (const d of [path.join(amb, 'a', 'b'), path.join(amb, 'a-b'), path.join(amb, 'a-c')]) fs.mkdirSync(d, { recursive: true });
  await turn();
  eq([S.fromProjectName(S.projectName(path.join(amb, 'a-b'))), S.fromProjectName(S.projectName(path.join(amb, 'a-c')))], [path.join(amb, 'a', 'b'), path.join(amb, 'a-c')],
    'of two folders a name stands for, the one first in name order is found; a name only one stands for finds that one');

  /* More project folders than START_KEPT (4096): every one is kept, and the next listing walks for none. */
  const many = [];
  for (let i = 0; i < 4200; i++) many.push(put(path.join(big, `many-${i}`), ID(1000 + i)));
  for (const f of many) old(path.dirname(f));
  S.projectFolders(path.join(big, 'many-0'), { env });
  await turn();
  const first = await counted(() => many.map((f) => S.startFolderOf(f)));
  await turn();
  const next = await counted(() => many.map((f) => S.startFolderOf(f)));
  eq([first.of(big), next.total], [1, 0], 'with 4200 project folders whose folders are gone, the first listing reads their folder once and the next walks for none');

  /* Lookups of transcripts read the projects folder once, whatever their number. */
  const ws = path.join(work, 'ws');
  fs.mkdirSync(ws);
  const ids = [...Array(30).keys()].map((i) => ID(9000 + i));
  for (const id of ids) put(ws, id);
  old(path.join(projects, S.projectName(ws)));
  old(projects);
  S.transcriptOf(ids[0], { cwd: ws, env });
  const one = await counted(() => ids.slice(0, 1).map((id) => S.transcriptOf(id, { cwd: ws, env })));
  const ten = await counted(() => ids.slice(0, 10).map((id) => S.transcriptOf(id, { cwd: ws, env })));
  const all = await counted(() => ids.map((id) => S.transcriptOf(id, { cwd: ws, env })));
  const copies = await counted(() => [1, 2, 3, 4, 5].map(() => S.transcriptCopies(ids[0], { env })));
  eq([one.of(projects), ten.of(projects), all.of(projects), copies.of(projects), all.value.every((f, i) => f === path.join(projects, S.projectName(ws), `${ids[i]}.jsonl`))],
    [0, 0, 0, 0, true], 'the projects folder, read once and unchanged since, is not read again for 1, 10 or 30 transcripts looked up, nor for their copies');

  /* A project folder added is seen at the next lookup, its projects folder's time having changed. */
  const ws2 = path.join(work, 'ws2');
  const added2 = put(ws2, ID(9100));
  eq([S.transcriptOf(ID(9100), { cwd: ws2, env }), S.projectFolders(ws2, { env })], [added2, [path.dirname(added2)]], 'a project folder added is found at once');

  /* A reading made less than two seconds after the projects folder changed is not relied on: a folder added within the
     same second, which a file system that keeps whole seconds gives the same time, is seen. */
  const second = Math.floor(Date.now() / 1000);
  fs.utimesSync(projects, second, second);
  S.projectFolders(ws2, { env });
  const ws3 = path.join(work, 'ws3');
  const added3 = put(ws3, ID(9200));
  fs.utimesSync(projects, second, second);
  eq(S.transcriptOf(ID(9200), { cwd: ws3, env }), added3, 'a project folder added within the second the projects folder was read in is found');

  /* A listing with open conversations reads the projects folder as often for 5 of them as for 1 (conversation.js
     catchUp looks up each one's transcript). */
  const line = (o) => JSON.stringify(o) + '\n';
  const convo = (id) => line({ parentUuid: null, isSidechain: false, cwd: ws, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user',
    message: { role: 'user', content: 'hello' }, uuid: U(1), timestamp: '2026-12-01T10:00:00.000Z', origin: { kind: 'human' } })
    + line({ parentUuid: U(1), isSidechain: false, cwd: ws, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
      message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Hi.' }], stop_reason: 'end_turn' }, uuid: U(2), timestamp: '2026-12-01T10:00:01.000Z' });
  const config2 = tmp('listdirs-config2');
  const projects2 = path.join(config2, 'projects');
  const open = [...Array(5).keys()].map((i) => ID(9300 + i));
  for (const id of open) {
    const dir = path.join(projects2, S.projectName(ws));
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${id}.jsonl`), convo(id));
  }
  for (let i = 0; i < 20; i++) fs.mkdirSync(path.join(projects2, S.projectName(path.join(big, `elsewhere-${i}`))));
  old(path.join(projects2, S.projectName(ws)));
  old(projects2);
  const reads = [];
  for (const n of [1, 5]) {
    const engine = createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config2 }, storageDir: tmp('listdirs-store'),
      channels: () => [{ name: 'Fake', program: process.execPath, args: [], env: {} }], log: () => {} });
    try {
      for (const id of open.slice(0, n)) { const c = await engine.session(id, { cwd: ws }); await c.history(); }
      await turn();
      await engine.listSessions({ folders: [ws] });
      await turn();
      const listed = await counted(() => engine.listSessions({ folders: [ws] }));
      reads.push([listed.of(projects2), listed.value.length]);
    } finally {
      await engine.dispose();
    }
  }
  eq(reads, [[0, 5], [0, 5]], 'a listing with 1 or 5 conversations open does not read the projects folder again while it is unchanged');
};
