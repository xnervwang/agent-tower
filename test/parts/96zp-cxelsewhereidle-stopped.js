// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex rows a window gives again while the user has the conversation host stopped (Stop Background Conversations;
 * src/agent-host/remote.js, src/engines/codex/elsewhere.js stoppedPlaces). No host runs then, nor the Codex engine in it,
 * and the rows the window last heard are marked from the machine's lock list now: a conversation the terminal interface
 * has opened since is open in that terminal, with no turn running; one `codex exec` runs is open there and working;
 * Codex's panel in the window asking is that window's own; a place the last answer had that no process holds now goes;
 * a row of another engine is as it was. Once the host the user stopped says it is stopping and has gone, the lock folder
 * is watched and the list told to read again: a lock taken or let go of there tells the list at once, and one let go of
 * with its file left is found at the next look. Once a host runs again, the part is dropped and the rows are the host's.
 * Processes are stand-ins under a folder in place of /proc, as in 96h-codex-elsewhere.js.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, note, tmp, root, wait }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  const { dirs } = require(path.join(root, 'src', 'agent-host', 'dirs.js'));
  const H = require(path.join(root, 'src', 'engines', 'codex', 'holders.js'));
  const until = async (test, ms = 5000) => {
    const end = Date.now() + ms;
    for (;;) { const v = await test(); if (v || Date.now() > end) return v; await wait(10); }
  };
  const FP = fakePid;
  const proc = tmp('cxei-proc');
  const codexHome = tmp('cxei-codex');
  const work = tmp('cxei-work');
  const fakeProc = (pid, ppid, argv, { cwd = '', tty = '' } = {}) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'stat'), `${pid} (x y) S ${ppid} 0 0`);
    if (cwd) fs.symlinkSync(cwd, path.join(d, 'cwd'));
    if (tty) fs.symlinkSync(tty, path.join(d, 'fd', '0'));
  };
  const lockFile = (id) => path.join(codexHome, 'thread-writer-locks', `${id}.lock`);
  /* A lock file of `id`, and its line in a lock list as `pid` holding it. */
  const lockLine = (n, pid, id) => {
    const f = lockFile(id);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (!fs.existsSync(f)) fs.writeFileSync(f, '');
    const st = fs.statSync(f, { bigint: true });
    const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
    const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
    return `${n}: FLOCK  ADVISORY  WRITE ${pid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF`;
  };
  const locks = (...lines) => fs.writeFileSync(path.join(proc, 'locks'), lines.length ? `${lines.join('\n')}\n` : '');
  /* A terminal's place is read from /proc's links, which Windows reads back with \. */
  const linux = process.platform !== 'win32';

  /* FP(10) the extension host of the window asking; FP(4801) the terminal interface, FP(4802) `codex exec`, FP(4803)
     Codex's panel under FP(10). */
  const A = '01a2eeee-0000-7000-8000-00000000000a', B = '01a2eeee-0000-7000-8000-00000000000b';
  const C = '01a2eeee-0000-7000-8000-00000000000c', D = '01a2eeee-0000-7000-8000-00000000000d';
  fakeProc(FP(10), 1, ['/opt/code/code', '--type=extensionHost']);
  fakeProc(FP(4801), 1, ['/usr/bin/codex', 'resume', A], { cwd: work, tty: '/dev/pts/9' });
  fakeProc(FP(4802), 1, ['/usr/bin/codex', 'exec', 'resume', B], { cwd: work });
  fakeProc(FP(4803), FP(10), ['/usr/bin/codex', 'app-server'], { cwd: work });
  locks();

  /* What the host answered before it was stopped: D open in its background process then, with a turn running there. */
  const row = (id, more = {}) => ({ id, engine: 'codex', title: id.slice(-1), cwd: work, createdAt: 1, lastActiveAt: 1, status: 'idle', channel: 'Test', ...more });
  const answer = [row(A), row(B), row(C), row(D, { status: 'working', live: true, elsewhere: [{ kind: 'other', label: 'Agent Tower background process', detail: [], running: true }] }),
    { id: 'ses_1', engine: 'opencode', title: 'o', cwd: work, createdAt: 1, status: 'idle', elsewhere: [{ kind: 'terminal', label: 'opencode in ~/w', detail: [], running: false }] }];

  /* A window's connection to the host, with a stand-in client: it answers until `down`, then finds no host, as after
     the user stopped it; `deps.init` is what the client runs once it reaches a host again. */
  const windowOf = (ctx, made = []) => {
    const st = { down: false, deps: null, note: () => {} };
    const makeClient = (deps) => {
      st.deps = deps;
      return {
        connected: false,
        hello: {},
        request: async (method) => {
          if (st.down) throw Object.assign(new Error('no conversation host runs'), { code: 'notRunning' });
          return method === 'listSessions' ? answer.map((r) => JSON.parse(JSON.stringify(r))) : null;
        },
        ensure: async () => {},
        close() {},
        onNotification(fn) { st.note = fn; },
        onReconnect() {},
        onDisconnect() {},
        nudge() {},
      };
    };
    /* The Codex part as the window makes it, counting its disposals. */
    const stoppedPlaces = { codex: () => (deps) => {
      const real = require(path.join(root, 'src', 'engines', 'codex', 'elsewhere.js')).stoppedPlaces;
      if (typeof real !== 'function') return null;
      const part = real(deps);
      made.push({ disposed: 0 });
      const mine = made[made.length - 1];
      return { rows: (...a) => part.rows(...a), dispose: () => { mine.disposed++; part.dispose(); } };
    } };
    const engines = { codex: { channels: () => [{ name: 'Test', program: '', args: [], env: { CODEX_HOME: codexHome } }], storageDir: tmp('cxei-store'), env: {}, proc, ...ctx },
      opencode: { channels: () => [], storageDir: tmp('cxei-oc') } };
    const backend = remote.connectHost({ dirs: dirs(tmp('cxei-host')), version: 't', build: '', installed: 0, loadedAt: 1, notice: () => {}, start: () => {},
      makeClient, engines, stoppedPlaces });
    return { backend, st };
  };
  const opts = { folders: [work], hostPid: FP(10), engines: ['codex'] };
  const placesOf = (rows) => Object.fromEntries((rows || []).map((r) => [r.id, (r.elsewhere || []).map((p) => [p.kind, p.label, p.running === true, p.thisWindow === true])]));
  const pick = (rows, id) => (rows || []).find((r) => r.id === id) || {};

  /* ── the rows given again, marked now; a lock let go of tells the list ── */
  {
    const made = [];
    const { backend, st } = windowOf({ listScanMs: 1e9 }, made);
    const told = [];
    backend.onDidChangeSessions((ev) => told.push(ev));
    const before = await backend.listSessions(opts);
    eq(placesOf(before)[A], [], 'the window lists the conversations while the host runs; none is open elsewhere');
    /* Stop Background Conversations: the host says it is stopping because the user asked, and goes. */
    fs.mkdirSync(path.dirname(lockFile(A)), { recursive: true });
    st.down = true;
    st.note('stopping', { byUser: true });
    const reread = await until(() => told.some((ev) => !ev.sessionId));
    eq([reread, made.length], [true, 1], 'once the host the user stopped has gone, the Codex part is made from the rows the window last heard, and the list is told to read again');
    /* The terminal interface and the others take their locks: the lock folder tells the list, with no listing since. */
    const lineA = lockLine(1, FP(4801), A), lineB = lockLine(2, FP(4802), B), lineC = lockLine(3, FP(4803), C);
    locks(lineA, lineB, lineC);
    const took = await until(() => told.some((ev) => ev.sessionId === A));
    eq(took, true, 'a lock the terminal interface takes then tells the list at once, though the list has not read the rows since the host went');
    const rows = await backend.listSessions(opts);
    const p = placesOf(rows);
    eq([rows.length, p[A].length, p[B].length, p[C].length], [5, 1, 1, 1],
      'with the host stopped, the rows it last gave come again, each Codex one open elsewhere marked from the lock list now');
    if (linux) {
      eq(p[A], [['terminal', `terminal pts/9 in ${H.tilde(work)}`, false, false]], 'the one the terminal interface has opened since is open in that terminal, with no turn running there');
      eq([p[B], pick(rows, B).status], [[['exec', `codex exec in ${H.tilde(work)}`, true, false]], 'working'], 'the one `codex exec` runs is open there, a turn running, and is working');
    } else note('the places of a terminal and of codex exec: read from /proc\'s links, which Windows does not have');
    eq([p[C].length && p[C][0][3], pick(rows, C).elsewhere && pick(rows, C).elsewhere[0].official], [true, 'codex'], "the one Codex's panel holds in the window asking is that window's own");
    eq([p[D], pick(rows, D).status, 'live' in pick(rows, D)], [[], 'idle', false], 'a place the last answer had that no process holds now is gone, and the row is stopped');
    eq(pick(rows, 'ses_1').elsewhere, answer[4].elsewhere, "another engine's row is as the host last gave it");
    /* The terminal interface lets go of A: Codex removes its lock file. */
    locks(lineB, lineC);
    fs.unlinkSync(lockFile(A));
    const heard = await until(() => told.some((ev) => ev.sessionId === A));
    eq(heard, true, 'a lock let go of in the lock folder tells the list at once');
    const after = await backend.listSessions(opts);
    eq([placesOf(after)[A], placesOf(after)[B].length], [[], 1], 'read again, that row is no longer open elsewhere, and the others still are');
    /* What the user does starts a host again: the part is dropped, and the rows are the host's. */
    st.down = false;
    await st.deps.init({}, async () => ({}));
    const back = await backend.listSessions(opts);
    eq([made.length, made[0] && made[0].disposed, placesOf(back)[B], placesOf(back)[D].length], [1, 1, [], 1],
      'once a host runs again the part is dropped, and the rows are as the host gives them');
    await backend.dispose();
  }

  /* ── a lock let go of with its file left: found at the next look ── */
  {
    fs.writeFileSync(lockFile(A), '');
    const { backend, st } = windowOf({ listScanMs: 30 });
    const told = [];
    backend.onDidChangeSessions((ev) => told.push(ev));
    await backend.listSessions(opts);
    st.down = true;
    locks(lockLine(1, FP(4801), A));
    const rows = await backend.listSessions(opts);
    eq(placesOf(rows)[A].length, 1, 'with the host stopped, the conversation the terminal interface holds is open elsewhere');
    locks();
    const heard = await until(() => told.some((ev) => ev.sessionId === A));
    const again = await backend.listSessions(opts);
    eq([heard, placesOf(again)[A]], [true, []], 'once no process holds its lock, with its file still there, the list is told at the next look and the row is no longer open elsewhere');
    await backend.dispose();
  }
};
