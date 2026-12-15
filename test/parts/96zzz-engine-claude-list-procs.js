// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Claude Code engine list asks of the processes (src/engines/claude/processes.js processSnapshot() and
 * snapshot(), index.js listSessions): each process is looked at once in a list, however many conversations have a
 * program, on Linux from /proc and on macOS from one ps run for every process; a pid that run did not list is asked
 * about alone; a later snapshot reads again, so that a later process given a pid is told from the one before; on
 * Windows a list still asks PowerShell about a process it knows nothing of. Stand-in /proc folders and ps, the
 * stand-in program of 96b-engine-claude.js, made-up ids and Claude Code folders of the check's own.
 */
const fs = require('fs');
const path = require('path');
const childProcess = require('child_process');

const HERE = 'linux:00112233445566778899aabbccddeeff:pid:[4026531836]';
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/* A time in seconds since the epoch as macOS's ps gives it with -o lstart in UTC and the C locale. */
const lstart = (sec) => {
  const d = new Date(sec * 1000), two = (n) => String(n).padStart(2, '0');
  return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCDate()).padStart(2, ' ')} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCFullYear()}`;
};
/* A line of /proc/<pid>/stat with parent `ppid` and start time `start` (field 22). */
const statLine = (pid, ppid, start) => `${pid} (claude (x)) S ${ppid} ${Array(17).fill('0').join(' ')} ${start} 0 0\n`;

module.exports = async ({ eq, note, tmp, wait, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const P = require(path.join(C, 'processes.js'));
  const S = require(path.join(C, 'sessions.js'));
  const W = require(path.join(C, 'winprocs.js'));
  const { createEngine } = require(path.join(C, 'index.js'));
  const { fakeProgram } = require('./96b-engine-claude.js');
  const ID = (n) => `${String(n).padStart(8, '0')}-3c3c-4d4d-8e8e-${String(n).padStart(12, '0')}`;
  /* `fn()` and the files under `dir` it read, in the order read. */
  const reading = (dir, fn) => {
    const real = fs.readFileSync;
    const seen = [];
    fs.readFileSync = function (f, ...rest) {
      if (typeof f === 'string' && f.startsWith(dir + path.sep)) seen.push(path.relative(dir, f).split(path.sep).join('/'));
      return real.call(this, f, ...rest);
    };
    try { return [fn(), seen]; } finally { fs.readFileSync = real; }
  };
  const readingAsync = async (dir, fn) => {
    const real = fs.readFileSync;
    const seen = [];
    fs.readFileSync = function (f, ...rest) {
      if (typeof f === 'string' && f.startsWith(dir + path.sep)) seen.push(path.relative(dir, f).split(path.sep).join('/'));
      return real.call(this, f, ...rest);
    };
    try { return [await fn(), seen]; } finally { fs.readFileSync = real; }
  };
  const repeats = (list) => [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];

  /* ---------- Linux: each process's stat read once in a snapshot ---------- */
  {
    const proc = tmp('snap-proc');
    const write = (pid, ppid, start) => { fs.mkdirSync(path.join(proc, String(pid)), { recursive: true }); fs.writeFileSync(path.join(proc, String(pid), 'stat'), statLine(pid, ppid, start)); };
    /* Three programs, each run by a launcher the engine started (pids 100, 101, 102), through a second launcher. */
    for (let i = 0; i < 3; i++) { write(100 + i, 1, 500 + i); write(200 + i, 100 + i, 600 + i); write(300 + i, 200 + i, 700 + i); }
    const snap = P.processSnapshot({ platform: 'linux', proc });
    const [got, seen] = reading(proc, () => {
      const out = [];
      for (let round = 0; round < 4; round++) {
        for (let i = 0; i < 3; i++) out.push([snap.descendsFrom(300 + i, [100, 101, 102]), snap.startOf(300 + i), snap.parentOf(300 + i), snap.startOf(100 + i)]);
      }
      return out.slice(0, 3);
    });
    eq([got, seen.length, repeats(seen)], [[[true, '700', 200, '500'], [true, '701', 201, '501'], [true, '702', 202, '502']], 9, []],
      'on Linux a snapshot reads each process\'s stat once, for its start time and its parent both, however often a pass asks: nine processes, nine reads');
    eq([snap.startOf(300), P.startOf(300, { platform: 'linux', proc }), snap.parentOf(300), P.parentOf(300, { platform: 'linux', proc })], ['700', '700', 200, 200],
      'what a snapshot gives is what startOf() and parentOf() read');
    /* The program ends and a later process is given its pid. */
    write(300, 1, 900);
    const later = P.processSnapshot({ platform: 'linux', proc });
    eq([snap.startOf(300), snap.parentOf(300), later.startOf(300), later.parentOf(300)], ['700', 200, '900', 1],
      'a snapshot keeps what it read for the rest of its pass; the next one reads again and sees the later process under the pid, with its own start time and parent');
    const [gone, missed] = reading(proc, () => [snap.startOf(999), snap.parentOf(999), snap.startOf(999)]);
    eq([gone, missed], [['', 0, ''], ['999/stat']], 'a process that is not there has no start time and no parent, and is looked for once');
  }

  /* ---------- macOS: one ps for every process ---------- */
  {
    const T0 = Date.UTC(2026, 11, 13, 21, 25, 44) / 1000;
    const table = new Map();
    for (let i = 0; i < 17; i++) { table.set(100 + i, { ppid: 1, start: T0 + i }); table.set(200 + i, { ppid: 100 + i, start: T0 + 100 + i }); table.set(300 + i, { ppid: 200 + i, start: T0 + 200 + i }); }
    const macPs = (calls, { failAll = false } = {}) => (args) => {
      calls.push(args.join(' '));
      if (args[0] === '-axo') {
        if (failAll) throw new Error('ps: timed out');
        return [...table].map(([pid, p]) => `${String(pid).padStart(5)} ${String(p.ppid).padStart(5)} ${lstart(p.start)}`).join('\n') + '\n';
      }
      const p = table.get(Number(args[args.indexOf('-p') + 1]));
      if (!p) throw new Error('ps exited with 1');
      if (args[1] === 'lstart=') return `${lstart(p.start)}\n`;
      if (args[1] === 'ppid=') return `${String(p.ppid).padStart(5)}\n`;
      throw new Error(`not asked: ${args.join(' ')}`);
    };
    const calls = [], alone = [];
    const runs = new Set([...table.keys()]);
    const snap = P.processSnapshot({ platform: 'darwin', exec: macPs(calls), alive: (pid) => runs.has(pid) });
    const own = [...Array(17).keys()].map((i) => 100 + i);
    const got = [];
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 17; i++) got.push([snap.descendsFrom(300 + i, own), snap.startOf(300 + i), snap.parentOf(300 + i), snap.startOf(100 + i)]);
    }
    const one = (pid) => [true, P.startOf(pid, { platform: 'darwin', exec: macPs(alone) }), P.parentOf(pid, { platform: 'darwin', exec: macPs(alone) }), P.startOf(pid - 200, { platform: 'darwin', exec: macPs(alone) })];
    eq([calls, got.slice(0, 17).every((g, i) => JSON.stringify(g) === JSON.stringify(one(300 + i))), got.slice(17).every((g, i) => JSON.stringify(g) === JSON.stringify(got[i % 17]))],
      [['-axo pid=,ppid=,lstart='], true, true],
      'on macOS a snapshot runs ps once for every process, and gives each process\'s start time and parent as asking ps about that pid alone does: 17 programs and their launchers, one run');
    /* A program started after that run. */
    table.set(400, { ppid: 300, start: T0 + 400 });
    runs.add(400);
    const before = calls.length;
    const late = [snap.startOf(400), snap.parentOf(400), snap.startOf(400), snap.parentOf(400)];
    eq([late, calls.slice(before)], [[String(T0 + 400), 300, String(T0 + 400), 300], ['-o lstart= -p 400', '-o ppid= -p 400']],
      'a pid the run did not list, of a process that runs, is asked about alone, once for each answer');
    const quiet = calls.length;
    eq([snap.startOf(555), snap.parentOf(555), calls.length - quiet], ['', 0, 0], 'a pid the run did not list, of a process that does not run, is not asked about');
    /* The program ends, and a later one is given its pid. */
    table.set(300, { ppid: 1, start: T0 + 900 });
    const next = [];
    const later = P.processSnapshot({ platform: 'darwin', exec: macPs(next), alive: (pid) => runs.has(pid) });
    eq([snap.startOf(300), later.startOf(300), later.parentOf(300), next], [String(T0 + 200), String(T0 + 900), 1, ['-axo pid=,ppid=,lstart=']],
      'a later snapshot runs ps again and sees the later process under the pid');
    const failed = [];
    const each = P.processSnapshot({ platform: 'darwin', exec: macPs(failed, { failAll: true }), alive: (pid) => runs.has(pid) });
    eq([each.startOf(301), each.startOf(301), each.parentOf(301), each.startOf(302), failed],
      [String(T0 + 201), String(T0 + 201), 201, String(T0 + 202), ['-axo pid=,ppid=,lstart=', '-o lstart= -p 301', '-o ppid= -p 301', '-o lstart= -p 302']],
      'when the run for every process fails, each pid is asked about alone, once for each answer, and the run is not tried again');
  }

  /* ---------- the processes file, read once for a list ---------- */
  for (const n of [3, 17]) {
    const dir = tmp(`snap-file-${n}`);
    const gone = 2 ** 22 + 3, other = 2 ** 22 + 5;
    const pids = Array.from({ length: n }, (_, i) => 6000 + i);
    const runs = new Set([...pids, other]);
    let starts = 0, reads = 0;
    const kept = new Map();
    const opts = { dir, domain: HERE, alive: (p) => runs.has(p) || p === process.pid,
      start: (pid) => { starts++; return kept.get(pid) || `t${pid}`; }, args: (pid) => { reads++; return `claude --resume ${ID(pid)}`; } };
    /* Every second one an earlier window left finishing a turn; the others another window drives. */
    pids.forEach((pid, i) => P.createProcesses({ ...opts, host: i % 2 ? gone : other }).started(pid, ID(pid)));
    const procs = P.createProcesses({ ...opts, host: process.pid });
    const ask = (q) => {
      const all = q.leftAll();
      return [[...all.entries()], pids.map((pid) => q.left(ID(pid))), [...q.drivenElsewhere()].sort(), pids.map((pid) => q.entryOf(pid))];
    };
    starts = 0; reads = 0;
    const plain = ask(procs);
    const plainCounts = [starts, reads];
    starts = 0; reads = 0;
    const snap = procs.snapshot();
    const once = ask(snap);
    const leftOnes = pids.filter((_, i) => i % 2).length;
    eq([once, [starts, reads]], [plain, [n, leftOnes]],
      `a snapshot answers as the methods do, from one look at each process: ${n} programs, ${n} start times and ${leftOnes} command lines read`);
    eq(plainCounts, [2 * n * n + 2 * n, leftOnes + leftOnes], `each call of the methods themselves reads everything again (${n} programs)`);
    if (n !== 3) continue;
    /* After the snapshot: the first program ends, a later process is given the second's pid, and a new one starts. */
    runs.delete(pids[0]);
    kept.set(pids[1], 'later');
    runs.add(7000);
    P.createProcesses({ ...opts, host: other }).started(7000, ID(7000));
    eq([!!snap.entryOf(pids[0]), !!snap.entryOf(pids[1]), snap.entryOf(7000)], [true, true, null], 'a snapshot keeps the answers of its pass');
    const next = procs.snapshot();
    eq([next.entryOf(pids[0]), next.entryOf(pids[1]), !!next.entryOf(7000), [...next.drivenElsewhere()].sort()], [null, null, true, [pids[2], 7000]],
      'the next snapshot reads the file and the processes again: a process that ended and one whose pid has another start time are gone, a new one is there');
  }

  /* ---------- Windows: a snapshot asks PowerShell as left() does ---------- */
  {
    const SID = ID(41);
    const ft = (ms) => String(BigInt(ms) * 10000n + 116444736000000000n);
    const runs = [];
    const table = W.createWindowsTable({ run: async (s) => { runs.push(s); return JSON.stringify({ ok: true, list: [{ p: 5100, c: `claude.exe -p --resume ${SID}`, s: ft(Date.UTC(2026, 11, 13)) }] }); } });
    const opts = { dir: tmp('snap-win'), alive: (p) => p === process.pid || p === 5100, start: () => '', platform: 'win32', table, domain: HERE };
    P.createProcesses({ ...opts, host: 2 ** 22 + 7 }).started(5100, SID);
    const procs = P.createProcesses({ ...opts, host: process.pid });
    const first = procs.snapshot().left(SID);
    const ran = runs.length;
    await wait(20);
    eq([first, ran, runs.length, procs.snapshot().left(SID), procs.snapshot().leftAll().get(SID), runs.length], [[], 0, 1, [5100], [5100], 1],
      'on Windows a snapshot\'s left() asks PowerShell about a process the last run told nothing of, for the next list, as left() does');
  }

  /* ---------- a list of the engine ---------- */
  const kids = [];
  const engines = [];
  const plainEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['TERM_PROGRAM', 'TMUX', 'TMUX_PANE', 'STY', 'CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT'].includes(k)));
  const until = async (f, ms = 20000, step = 25) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await wait(step); } };
  const line = (o) => JSON.stringify(o) + '\n';
  const transcript = (dir, id, cwd, at) => fs.writeFileSync(path.join(dir, `${id}.jsonl`),
    line({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'user', message: { role: 'user', content: 'Hello' },
      uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, timestamp: at, origin: { kind: 'human' } })
    + line({ parentUuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000001`, isSidechain: false, cwd, sessionId: id, version: '2.1.346', entrypoint: 'cli', type: 'assistant',
      message: { role: 'assistant', model: 'claude-fake-1', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: `${id.slice(0, 8)}-aaaa-4aaa-8aaa-000000000002`, timestamp: at }));
  const fakeDir = tmp('snap-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${fakeProgram.toString()})();\n`);
  /* A launcher in front of the program, as a wrapper script is: the record of the open session is the program's. */
  const launcher = path.join(fakeDir, 'launcher.js');
  fs.writeFileSync(launcher, `'use strict';\nconst c = require('child_process').spawn(process.execPath, [${JSON.stringify(fake)}, ...process.argv.slice(2)], { stdio: 'inherit' });\n`
    + `c.on('exit', (code) => process.exit(code === null ? 1 : code));\nfor (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => c.kill(s));\n`);
  const setup = (name) => {
    const config = tmp(`snap-config-${name}`);
    fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
    const cwd = tmp(`snap-cwd-${name}`);
    const pdir = path.join(config, 'projects', S.projectName(cwd));
    fs.mkdirSync(pdir, { recursive: true });
    return { config, cwd, pdir, store: tmp(`snap-store-${name}`), env: { ...plainEnv, CLAUDE_CONFIG_DIR: config } };
  };
  const procDir = '/proc';
  try {
    /* The programs this engine runs, behind a launcher, in a list: 2 and 5 of them. */
    for (const n of [2, 5]) {
      const t = setup(`own-${n}`);
      let starts = 0;
      const start = (pid) => { starts++; return `s${pid}`; };
      const processes = P.createProcesses({ dir: t.store, start });
      /* Windows gives no parents here, so a launcher's program would not count as this engine's: it runs alone there. */
      const chan = { name: 'Fake', program: process.execPath, args: [process.platform === 'win32' ? fake : launcher], env: { FAKE_SESSIONS_DIR: path.join(t.config, 'sessions') } };
      const e = createEngine({ env: t.env, storageDir: t.store, channels: () => [chan], log: () => {}, processes, leftRunning: { scan: async () => ({ jobs: [], workers: [] }) } });
      engines.push(e);
      const ids = Array.from({ length: n }, (_, i) => ID(100 * n + i));
      ids.forEach((id, i) => transcript(t.pdir, id, t.cwd, new Date(Date.UTC(2026, 11, 10, 10, i)).toISOString()));
      const convs = [];
      for (const id of ids) { const c = await e.session(id, { cwd: t.cwd }); convs.push(c); await c.send('hi'); }
      const up = await until(() => convs.every((c) => c.running() && c.status === 'idle') && fs.readdirSync(path.join(t.config, 'sessions')).length >= n);
      starts = 0;
      const [rows, seen] = await readingAsync(procDir, () => e.listSessions({ folders: [t.cwd] }));
      const mine = ids.map((id) => ((rows.find((r) => r.id === id) || {}).procs || []).map((p) => [p.kind, p.pid === convs[ids.indexOf(id)].pid(), p.host === process.pid]));
      eq([up, starts, mine], [true, n, ids.map(() => [['here', true, true]])],
        `a list of ${n} conversations whose programs run here reads each program's start time once, and each row has its own process`);
      if (process.platform === 'linux') {
        const stats = seen.filter((f) => /^\d+\/stat$/.test(f));
        eq([repeats(stats), stats.length], [[], n], `on Linux it reads the stat of each program once, to find its launcher (${n} programs)`);
      } else {
        note(`reads of /proc are counted on Linux only (here ${process.platform})`);
      }
      for (const c of convs) c.dispose();
    }

    /* Programs another window drives, in a list: 2 and 5 of them. */
    for (const n of [2, 5]) {
      const t = setup(`driven-${n}`);
      const kid = (id) => { const k = childProcess.spawn(process.execPath, ['-e', 'setTimeout(() => {}, 120000)', id], { stdio: 'ignore', env: plainEnv }); kids.push(k); return k.pid; };
      const host = kid('host');
      let starts = 0;
      const start = (pid) => { starts++; return `s${pid}`; };
      const args = (pid) => (kids.find((k) => k.pid === pid) || { spawnargs: [] }).spawnargs.join(' ');
      const processes = P.createProcesses({ dir: t.store, start, args });
      const e = createEngine({ env: t.env, storageDir: t.store, channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: {} }], log: () => {}, processes,
        leftRunning: { scan: async () => ({ jobs: [], workers: [] }) } });
      engines.push(e);
      const ids = Array.from({ length: n }, (_, i) => ID(1000 + 100 * n + i));
      for (const [i, id] of ids.entries()) {
        transcript(t.pdir, id, t.cwd, new Date(Date.UTC(2026, 11, 10, 11, i)).toISOString());
        const pid = kid(id);
        P.createProcesses({ dir: t.store, start, args, host }).started(pid, id);
        fs.writeFileSync(path.join(t.config, 'sessions', `${pid}.json`), JSON.stringify({ pid, sessionId: id, kind: 'interactive', entrypoint: 'sdk-cli', cwd: t.cwd, status: 'idle', startedAt: Date.now() - 60000 }));
      }
      starts = 0;
      const rows = await e.listSessions({ folders: [t.cwd] });
      const shown = ids.map((id) => ((rows.find((r) => r.id === id) || {}).procs || []).map((p) => [p.kind, p.label, p.host === host]));
      eq([starts, shown], [n, ids.map(() => [['vscode', 'another VS Code window', true]])],
        `a list of ${n} conversations another window drives reads each program's start time once, and names that window's extension host on each row`);
    }
  } finally {
    for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
    for (const k of kids) { try { k.kill(); } catch (_) { /* gone */ } }
  }
};
