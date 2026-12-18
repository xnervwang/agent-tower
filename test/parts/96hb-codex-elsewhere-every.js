// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation that more than one other process holds (src/engines/codex/holders.js holdersOfThread,
 * src/engines/codex/elsewhere.js): its listed row has a place for each of them (up to PLACES_MAX), with `processes` and
 * `procs` as Claude Code's engine gives them, so that the session list draws "2 processes" and names each one in the
 * hover; with only one holder there is one place and one process, and no count. The same holds for rows reused without
 * an app-server read, and for rows a window gives while the conversation host is stopped. A process of Codex's panel in
 * the asking window counts as that window's own panel, in `procs` as in `elsewhere`. Processes are stand-ins under a
 * folder in place of /proc, as in 96h-codex-elsewhere.js.
 */
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, bad, note, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const H = require(path.join(dir, 'holders.js'));
  const { stoppedPlaces } = require(path.join(dir, 'elsewhere.js'));
  const { createEngine } = require(path.join(dir, 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'elsewhere.js');
  const FP = fakePid;
  /* A place's folder and terminal are read from /proc's links, which Windows reads back with \. */
  if (process.platform === 'win32') { note('holders of a Codex conversation: read from /proc\'s links, which Windows does not have'); return; }
  if (typeof H.holdersOfThread !== 'function') { bad('holders.js has holdersOfThread()'); return; }

  const proc = tmp('ehe-proc');
  const home = tmp('ehe-codex-home');
  const userHome = tmp('ehe-user-home');
  const work = path.join(userHome, 'proj');
  fs.mkdirSync(work);
  const store = tmp('ehe-store');
  const hosts = path.join(store, 'hosts');
  const log = path.join(tmp('ehe-fake'), 'requests.jsonl');
  /* A stand-in process, started `ticks` clock ticks after the boot time below (0: its start cannot be read). */
  const BOOT = 1797000000;
  const fakeProc = (pid, ppid, argv, { env = null, cwd = '', tty = '', ticks = 0 } = {}) => {
    const d = path.join(proc, String(pid));
    fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
    fs.writeFileSync(path.join(d, 'cmdline'), `${argv.join('\0')}\0`);
    fs.writeFileSync(path.join(d, 'stat'), ticks ? `${pid} (x y) S ${ppid} ${Array(17).fill('0').join(' ')} ${ticks} 0` : `${pid} (x y) S ${ppid} 0 0`);
    if (env) fs.writeFileSync(path.join(d, 'environ'), `${env.join('\0')}\0`);
    if (cwd) fs.symlinkSync(cwd, path.join(d, 'cwd'));
    if (tty) fs.symlinkSync(tty, path.join(d, 'fd', '0'));
  };
  fs.writeFileSync(path.join(proc, 'stat'), `cpu 0 0 0 0\nbtime ${BOOT}\n`);
  const at = (ticks) => BOOT * 1000 + ticks * 10;
  const HOST = ['/opt/code/code', '--type=extensionHost'];
  const lockLine = (n, pid, id) => {
    const f = path.join(home, 'thread-writer-locks', `${id}.lock`);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    if (!fs.existsSync(f)) fs.writeFileSync(f, '');
    const st = fs.statSync(f, { bigint: true });
    const major = ((st.dev >> 8n) & 0xfffn) | ((st.dev >> 32n) & ~0xfffn);
    const minor = (st.dev & 0xffn) | ((st.dev >> 12n) & ~0xffn);
    return `${n}: FLOCK  ADVISORY  WRITE ${pid} ${major.toString(16)}:${minor.toString(16).padStart(2, '0')}:${st.ino} 0 EOF`;
  };
  const locks = (...lines) => fs.writeFileSync(path.join(proc, 'locks'), lines.length ? `${lines.join('\n')}\n` : '');

  /* FP(10) this window's extension host; FP(4700) another live window, whose Agent Tower app-server FP(4701) started at
     tick 6000; FP(4801) the terminal interface, started at tick 9000; FP(4900) a third window, whose Codex panel runs
     app-server FP(4901), started at tick 7000. The stand-in app-server lists one conversation, L. */
  fakeProc(FP(10), 1, HOST);
  fakeProc(FP(4700), 1, HOST);
  fakeProc(FP(4701), FP(4700), ['/usr/bin/codex', 'app-server'], { env: [`${H.HOST_ENV}=${FP(4700)}`], cwd: work, ticks: 6000 });
  fakeProc(FP(4800), 1, ['bash']);
  fakeProc(FP(4801), FP(4800), ['/usr/bin/codex'], { tty: '/dev/pts/9', cwd: work, ticks: 9000 });
  fakeProc(FP(4900), 1, HOST);
  fakeProc(FP(4901), FP(4900), ['/usr/bin/codex', 'app-server'], { cwd: work, ticks: 7000 });
  const L = '01a2ffff-0000-7000-8000-000000000001';
  const TERM = 'terminal pts/9 in ~/proj', OTHER = 'another VS Code window in ~/proj', PANEL = 'Codex\'s panel in this window';

  /* ── holdersOfThread ── */
  try {
    const text = `${[lockLine(1, FP(4801), L), lockLine(2, FP(4701), L)].join('\n')}\n`;
    const hs = H.holdersOfThread(L, { codexHome: home, proc, hostPid: FP(10), hosts, home: userHome, text });
    eq(hs.map((h) => [h.pid, h.kind, h.leaving, h.place && h.place.label, h.startedAt, h.host, h.record]),
      [[FP(4801), '', false, TERM, at(9000), 0, false], [FP(4701), 'agentTower', false, OTHER, at(6000), FP(4700), false]],
      'every process holding a conversation\'s lock is named, in the lock list\'s order, with its start, and with the extension host of the window whose app-server it is');
    const first = H.holderOfThread(L, { codexHome: home, proc, hostPid: FP(10), hosts, home: userHome, text });
    eq([first && first.pid, first && first.kind], [FP(4801), ''], 'the first of them is the one holderOfThread() returns');
    eq(H.holdersOfThread(L, { codexHome: home, proc, hostPid: FP(10), hosts, home: userHome, text: '' }), [], 'a conversation no process holds has no holders');
    /* No lock list: two live windows' records have it open, a third let it go a moment ago. */
    const offHosts = tmp('ehe-hosts-off');
    const X = '01a2abcd-0000-7000-8000-0000000000f1';
    H.writeHostRecord(offHosts, { pid: 701, open: [X] });
    H.writeHostRecord(offHosts, { pid: 702, open: [X] });
    H.writeHostRecord(offHosts, { pid: 703, open: [], closed: { [X]: Date.now() - 1000 } });
    const off = H.holdersOfThread(X, { proc: tmp('ehe-proc-off'), hostPid: 10, hosts: offHosts, alive: () => true });
    eq(off.map((h) => [h.pid, h.kind, h.leaving, h.record, h.host]).sort((a, b) => a[0] - b[0]),
      [[701, 'agentTower', false, true, 701], [702, 'agentTower', false, true, 702], [703, 'agentTowerLeaving', true, true, 0]],
      'with no lock list, every window whose record has the conversation open is named, including one that is letting it go');
  } catch (e) { bad(`holdersOfThread: ${(e && e.stack) || e}`); }

  /* ── forWindow ── */
  try {
    const row = { id: L,
      elsewhere: [{ kind: 'vscode', label: OTHER, detail: [], running: false, official: 'codex', pid: FP(4901), extensionHost: FP(4900) }],
      procs: [{ pid: FP(4901), startedAt: at(7000), kind: 'vscode', label: OTHER, host: FP(4900), extensionHost: FP(4900) }] };
    const there = H.forWindow([row], FP(10))[0];
    const here = H.forWindow([row], FP(4900))[0];
    eq([there.procs, here.procs],
      [[{ pid: FP(4901), startedAt: at(7000), kind: 'vscode', label: OTHER, host: FP(4900) }],
        [{ pid: FP(4901), startedAt: at(7000), kind: 'other', label: PANEL }]],
      'seen from another window, a process of Codex\'s panel keeps its window\'s extension host; seen from the window it runs under, it is that window\'s own panel, as in `elsewhere`');
  } catch (e) { bad(`forWindow: ${(e && e.stack) || e}`); }

  /* ── the engine's rows ── */
  const engines = [];
  const make = (more = {}) => {
    const e = createEngine({
      log: () => {},
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_LOG: log, CODEX_HOME: home, FAKE_CODEX_EXTRA: extra } }],
      env: { ...process.env, CODEX_HOME: home }, storageDir: store, proc, hostPid: FP(10), home: userHome, version: '9.9.9',
      openWaitMs: 300, leavingWaitMs: 4000, watchMs: 30, listScanMs: 30, ...more,
    });
    engines.push(e);
    return e;
  };
  const until = async (fn, ms = 8000) => { for (let t = 0; t < ms && !fn(); t += 20) await wait(20); return fn(); };
  const shape = (r) => r && { places: (r.elsewhere || []).map((p) => [p.kind, p.label]), processes: r.processes, procs: (r.procs || []).map((p) => [p.pid, p.kind, p.label, p.startedAt, p.host]) };
  try {
    /* Two other processes: the terminal interface and Agent Tower in another window. */
    locks(lockLine(1, FP(4801), L), lockLine(2, FP(4701), L));
    /* Each listing reads Codex and the lock list afresh rather than reusing the previous listing's result. */
    const e = make({ listReuseMs: 0, quietListMs: 0, snapshotMs: 0 });
    const two = (await e.listSessions({ hostPid: FP(10) })).find((r) => r.id === L);
    eq(shape(two), { places: [['terminal', TERM], ['vscode', OTHER]], processes: 2,
      procs: [[FP(4701), 'vscode', OTHER, at(6000), FP(4700)], [FP(4801), 'terminal', TERM, at(9000), undefined]] },
    'a conversation held by two other processes has a place for each, "2 processes", and each process with its start, the oldest first, another window\'s with that window\'s extension host');
    /* One of them lets go. */
    locks(lockLine(1, FP(4801), L));
    const one = (await e.listSessions({ hostPid: FP(10) })).find((r) => r.id === L);
    eq(shape(one), { places: [['terminal', TERM]], processes: undefined, procs: [[FP(4801), 'terminal', TERM, at(9000), undefined]] },
      'with only one holder the row has one place and one process and no count, as Claude Code\'s engine gives such a row');
    /* Codex's panel in the asking window, with the terminal interface. */
    locks(lockLine(1, FP(4801), L), lockLine(2, FP(4901), L));
    const panel = (await e.listSessions({ hostPid: FP(4900) })).find((r) => r.id === L);
    eq(shape(panel), { places: [['terminal', TERM], ['other', PANEL]], processes: 2,
      procs: [[FP(4901), 'other', PANEL, at(7000), undefined], [FP(4801), 'terminal', TERM, at(9000), undefined]] },
    'Codex\'s panel in the asking window is that window\'s own panel, in both the places and the processes');
    locks();
    const none = (await e.listSessions({ hostPid: FP(10) })).find((r) => r.id === L);
    eq(shape(none), { places: [], processes: undefined, procs: [] }, 'once nothing else holds it, the row has no place, count or process');
  } catch (e) { bad(`listed rows: ${(e && e.stack) || e}`); }

  try {
    /* Reused by a background listing with no app-server running (keptRows). */
    locks();
    const e = make({ serverIdleMs: 200, listReuseMs: 0 });
    await e.listSessions();
    const idle = await until(() => e.appServers().length === 0);
    locks(lockLine(1, FP(4801), L), lockLine(2, FP(4701), L));
    const kept = (await e.listSessions({ background: true })).find((r) => r.id === L);
    eq([idle, shape(kept), e.appServers().length], [true, { places: [['terminal', TERM], ['vscode', OTHER]], processes: 2,
      procs: [[FP(4701), 'vscode', OTHER, at(6000), FP(4700)], [FP(4801), 'terminal', TERM, at(9000), undefined]] }, 0],
    'a row reused with no app-server running still has a place for each holder, the count and the processes');
    locks();
  } catch (e) { bad(`reused rows: ${(e && e.stack) || e}`); }

  try {
    /* A window's rows while the conversation host is stopped. */
    locks(lockLine(1, FP(4801), L), lockLine(2, FP(4701), L));
    const part = stoppedPlaces({ ctx: { proc, home: userHome, storageDir: store, channels: () => [{ name: 'Test', env: { CODEX_HOME: home } }] }, fire: () => {} });
    const row = part.rows([{ id: L, title: 'Parser fix', status: 'idle', elsewhere: [{ kind: 'terminal', label: TERM, detail: [], running: false }], processes: 5 }], { hostPid: FP(10) })[0];
    eq(shape(row), { places: [['terminal', TERM], ['vscode', OTHER]], processes: 2,
      procs: [[FP(4701), 'vscode', OTHER, at(6000), FP(4700)], [FP(4801), 'terminal', TERM, at(9000), undefined]] },
    'while the conversation host is stopped, a window gives each holder\'s place, the count and the processes from the lock list now');
    locks();
    const gone = part.rows([row], { hostPid: FP(10) })[0];
    eq(shape(gone), { places: [], processes: undefined, procs: [] }, 'and none of them once nothing holds it');
    part.dispose();
  } catch (e) { bad(`rows while the host is stopped: ${(e && e.stack) || e}`); }

  for (const e of engines) { try { await e.dispose(); } catch (_) { /* gone */ } }
};
