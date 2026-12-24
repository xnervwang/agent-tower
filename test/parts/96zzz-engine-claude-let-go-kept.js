// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude Code engine keeps of a conversation the conversation host or a tab let go of (dispose()), and what
 * its listings read for it (src/engines/claude/index.js release(), catchUp(); sessions.js transcriptOf()). A
 * conversation let go of with no program of its own left running is no longer kept: not among the conversations open
 * here, its follower (follow.js) and its Account & usage entry's object let go too; the next that opens it gets a new
 * one, and a later dispose() of the old object leaves the new one alone. One let go of while its program finishes a
 * turn is kept until that program exits, and a tab that opens it meanwhile gets it back; one let go of while its
 * program is being stopped is not read by the listings' catch-up meanwhile. Deleting a conversation drops its follower.
 * A conversation still open whose transcript is gone is looked for in every project folder once while the projects
 * folder is watched, not at each listing, and found again once its transcript comes back in another project folder.
 * The engine runs the stand-in program of 96b-engine-claude.js; the projects folder's watch and timers are stand-ins
 * the check drives. Ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const until = async (f, ms = 10000, step = 50) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };
  const fake = path.join(tmp('let-go-kept-fake'), 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  const chan = { name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_CHANNEL: 'Fake' } };
  const config = tmp('let-go-kept-config');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const cwd = fs.realpathSync(tmp('let-go-kept-cwd'));
  const projects = path.join(config, 'projects');
  const proj = path.join(projects, S.projectName(cwd));
  /* Other project folders, as a Claude Code folder has many: a transcript none of them holds is looked for in each. */
  const OTHERS = 24;
  const other = (i) => path.join(projects, `-elsewhere-${i}`);
  for (let i = 0; i < OTHERS; i++) fs.mkdirSync(other(i), { recursive: true });
  fs.mkdirSync(proj, { recursive: true });
  const back = (p) => { const s = (Date.now() - 3600e3) / 1000; fs.utimesSync(p, s, s); };
  back(projects);
  const ID = (n) => `${String(n).padStart(8, '0')}-5e5e-4f4f-8a8a-${String(n).padStart(12, '0')}`;
  const U = (id, n) => `${id.slice(0, 8)}-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const line = (o) => JSON.stringify(o) + '\n';
  const turn = (id, n, words, parent) => line({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: words }] }, uuid: U(id, n), parentUuid: parent,
    timestamp: new Date(Date.now() - 600e3 + n * 1000).toISOString(), cwd, sessionId: id })
    + line({ type: 'assistant', message: { model: 'claude-fake-1', role: 'assistant', content: [{ type: 'text', text: `echo: ${words}` }] }, uuid: U(id, n + 1), parentUuid: U(id, n),
      timestamp: new Date(Date.now() - 600e3 + n * 1000 + 500).toISOString(), cwd, sessionId: id });
  const fileOf = (id, dir = proj) => path.join(dir, `${id}.jsonl`);
  const written = new Map();
  const transcript = (id) => { written.set(id, turn(id, 1, 'hello', null)); fs.writeFileSync(fileOf(id), written.get(id)); back(fileOf(id)); };

  /* How many times the transcript of each of `ids` is looked at in the project folders `where(dir)` picks while `fn`
     runs: by default those of other folders, which only a look for a transcript the folder's own does not hold reads. */
  const elsewhere = (d) => path.basename(d).startsWith('-elsewhere-');
  const looks = async (ids, fn, where = elsewhere) => {
    const got = Object.fromEntries(ids.map((id) => [id, 0]));
    const { statSync } = fs;
    fs.statSync = function (p, ...rest) {
      const s = String(p);
      if (s.startsWith(projects) && where(path.dirname(s))) for (const id of ids) if (s.endsWith(`${id}.jsonl`)) got[id]++;
      return statSync.call(fs, p, ...rest);
    };
    try { await fn(); } finally { fs.statSync = statSync; }
    return ids.map((id) => got[id]);
  };
  const watches = [];
  const watchFolder = (dir, h) => { watches.push(h); return { dispose() {} }; };
  const setTimer = () => ({}), clearTimer = () => {};
  const logs = [];
  const engine = createEngine({ env, storageDir: tmp('let-go-kept-store'), channels: () => [chan], log: (l) => logs.push(l), watchFolder,
    transcriptIndex: { setTimer, clearTimer, statfs: () => ({ type: 0xef53 }), platform: 'linux' } });
  const kept = () => engine.kept();
  const has = (id) => { const k = kept(); return [k.open.includes(id), k.followers.includes(id), k.account.includes(id)]; };
  /* As a tab or the conversation host opens one: the conversation, its history read. */
  const opened = async (id) => { const c = await engine.session(id, { cwd }); await c.history(); return c; };
  const HOST = { why: 'the conversation host let go of it' };
  const list = () => engine.listSessions({ folders: [cwd] });
  /* A listing of a folder with no conversations, which reads none of the transcripts of `cwd`'s. */
  const empty = fs.realpathSync(tmp('let-go-kept-empty'));
  const listEmpty = () => engine.listSessions({ folders: [empty] });
  const made = [];
  try {
    const [A, B, C, D, E, F] = [1, 2, 3, 4, 5, 6].map(ID);
    for (const id of [A, B, C, D, E, F]) transcript(id);
    const a = await opened(A), b = await opened(B), c = await opened(C);
    made.push(a, b, c);
    await list();
    eq([has(A), has(B), has(C), watches.length], [[true, true, true], [true, true, true], [true, true, true], 1],
      'each conversation opened is kept with its follower and its Account & usage entry, and the projects folder is watched once listed');

    a.dispose(HOST);
    b.dispose(HOST);
    eq([has(A), has(B), has(C)], [[false, false, false], [false, false, false], [true, true, true]],
      'once let go of with no program running, a conversation is no longer kept: nor its follower, nor its object in its Account & usage entry; one still open is');

    const a2 = await opened(A);
    made.push(a2);
    const reopened = [a2 !== a, (await a2.history()).filter((e) => e.type === 'userMessage').length, has(A)];
    a.dispose(HOST);
    const shownOpen = !JSON.stringify(engine.accountInfo(A) || null).includes('No conversation running');
    eq([...reopened, has(A), a2.letGo === true, shownOpen], [true, 1, [true, true, true], [true, true, true], false, true],
      'opened again, it is a new conversation read from its transcript, kept as before; a later dispose() of the old one leaves the new one kept, and open in Account & usage');
    a2.dispose(HOST);

    /* Claude Code's cleanup removes the transcripts; the listings go on. */
    for (const id of [A, B, C]) { fs.unlinkSync(fileOf(id)); watches[0].onEvent('delete', fileOf(id)); }
    const counts = await looks([A, B, C], async () => { for (let i = 0; i < 3; i++) await list(); });
    eq(counts, [0, 0, OTHERS],
      'three listings do not look for the transcripts of the conversations let go of; that of the one still open, gone, is looked for in the other project folders once');

    /* It goes on in another folder: its transcript, with a turn more, is in another project folder, and the watch hears of it. */
    const moved = fileOf(C, other(3));
    fs.writeFileSync(moved, written.get(C) + turn(C, 3, 'from elsewhere', U(C, 2)));
    watches[0].onEvent('create', moved);
    const again = await looks([C], () => list());
    const shown = await until(() => logs.some((l) => l === `1 turn(s) another process added to ${C} are shown`), 5000);
    eq([again[0] > 0, !!shown, S.transcriptOf(C, { cwd, env })], [true, true, moved],
      'once its transcript is heard of in another project folder it is looked for again and found, and the turn added there is shown');

    /* Let go of while its program finishes a turn: kept until that program exits; a tab that opens it meanwhile gets it back. */
    const d = await opened(D);
    made.push(d);
    const dEvents = [];
    d.on((ev) => dEvents.push(ev));
    d.send('pause long').catch(() => {});
    await until(() => dEvents.some((e) => e.type === 'turnStart'));
    d.dispose(HOST);
    const finishing = [d.running(), has(D)];
    const d2 = await opened(D);
    await until(() => !d.running(), 15000);
    eq([...finishing, d2 === d, d.running(), has(D)], [true, [true, true, true], true, false, [true, true, true]],
      'let go of while its program finishes a turn, a conversation is kept; a tab that opens it meanwhile gets it back, and it stays kept once that program exits');
    d.dispose(HOST);
    eq(has(D), [false, false, false], 'let go of again with no program running, it is no longer kept');

    /* Let go of while its program is stopped (it left work in the background): kept until it exits, and not caught up meanwhile. */
    const f = await opened(F);
    made.push(f);
    const fEvents = [];
    f.on((ev) => fEvents.push(ev));
    const kept1 = f.send('fgkeep');
    const fg = await until(() => fEvents.find((e) => e.type === 'foreground'));
    if (fg) await f.runInBackground(fg.toolId);
    await kept1;
    await until(() => fEvents.find((e) => e.type === 'background' && e.status === 'running'));
    f.dispose(HOST);
    const stopping = [f.running(), f.status, has(F)[0]];
    const caught = await looks([F], () => listEmpty(), (d) => d === proj);
    await until(() => !f.running(), 15000);
    eq([...stopping, caught[0], f.running(), has(F)], [true, 'idle', true, 0, false, [false, false, false]],
      'let go of while its program, idle with work in the background, is being stopped, it is kept until that program exits and the listings do not catch it up meanwhile');

    /* Deleted while open: nothing of it is kept. */
    const e = await opened(E);
    made.push(e);
    await engine.deleteSession(E);
    eq(has(E), [false, false, false], 'a conversation deleted while open is not kept, nor its follower');
  } catch (err) {
    bad(`what the engine keeps of a conversation let go of: ${(err && err.stack) || err}`);
  } finally {
    await engine.dispose();
    for (const c of made) { try { if (c.running()) await Promise.race([c.stopped(), wait(5000)]); } catch (_) { /* gone */ } }
  }
};
