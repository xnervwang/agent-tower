// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Reads of other processes' command lines and environments, against made-up /proc folders: the reader that runs them in
 * a child process with a time limit (src/proc-scan.js), and the engines' scans that go through it or read one process
 * (src/engines/claude/left-running.js, process-stop.js, account.js; src/engines/codex/background.js, holders.js). Only
 * this user's processes are read, and a read that never returns holds its caller up no longer than the time limit,
 * while the caller's thread, and its pool of threads for file reads, go on.
 *
 * A read that never returns is a command line or environment that is a FIFO no one writes. Such a scan runs in a
 * process of its own (alone()), which ends within seconds when the scan returns as it should and is killed when it does
 * not. Linux and macOS only: Windows has no FIFOs, and its scans of /proc do not run.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const { fakePid } = require('../lib/fake-pids');

module.exports = async ({ eq, ok, bad, note, tmp, root }) => {
  const check = (cond, what) => (cond ? ok(what) : bad(what));
  if (process.platform === 'win32') { note('Windows has no FIFOs, and its scans of /proc do not run'); return; }
  const P = require(path.join(root, 'src', 'proc-scan.js'));
  const UID = typeof process.geteuid === 'function' ? process.geteuid() : 0;
  const OTHER = UID + 4242;
  const SESSION = '0b7a5e1c-1111-4aaa-8bbb-ccccdddd0001';
  const THREAD = '0b7a5e1c-2222-4aaa-8bbb-ccccdddd0002';
  const MINE = fakePid(1), THEIRS = fakePid(2), STUCK = fakePid(3), CLAUDE = fakePid(4);
  const STUCKS = [fakePid(5), fakePid(6), fakePid(7), fakePid(8)];
  /* A folder standing in for /proc: each process with its parent, session, start, name, environment and command line;
     one whose `fifo` names 'cmdline' or 'environ' has that file as a FIFO. */
  const fakeProc = (dir, procs) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'stat'), 'cpu  1 2 3\nbtime 1795590000\nprocesses 9\n');
    for (const p of procs) {
      const d = path.join(dir, String(p.pid));
      fs.mkdirSync(path.join(d, 'fd'), { recursive: true });
      fs.writeFileSync(path.join(d, 'stat'), `${p.pid} (${p.comm || 'x'}) ${p.state || 'S'} ${p.ppid || 1} ${p.pid} ${p.sid || p.pid} 0 -1 4194560 0 0 0 0 0 0 0 0 20 0 1 0 ${p.start || 100} 0 0`);
      for (const [f, text] of [['environ', `${(p.env || []).join('\0')}\0`], ['cmdline', `${(p.cmd || []).join('\0')}\0`]]) {
        if (p.fifo === f) cp.execFileSync('mkfifo', [path.join(d, f)]);
        else fs.writeFileSync(path.join(d, f), text);
      }
    }
    return dir;
  };
  const ownerOf = (dir) => (path.basename(dir) === String(THEIRS) ? OTHER : UID);
  /* The files under `proc` that fs.readFileSync and fs.promises.readFile read while fn() runs, and its answer. */
  const readsDuring = async (proc, fn) => {
    const sync = fs.readFileSync, later = fs.promises.readFile;
    const seen = [];
    const note1 = (file) => { if (String(file).startsWith(proc)) seen.push(path.relative(proc, String(file))); };
    fs.readFileSync = function spy(file, ...rest) { note1(file); return sync.call(this, file, ...rest); };
    fs.promises.readFile = function spy(file, ...rest) { note1(file); return later.call(this, file, ...rest); };
    try { return { value: await fn(), seen }; } finally { fs.readFileSync = sync; fs.promises.readFile = later; }
  };
  const theirReads = (seen) => seen.filter((f) => f.startsWith(String(THEIRS)) && !f.endsWith('stat'));
  let runs = 0;
  /* Runs `code` in a process of its own with `args`, killing it after `limitMs`: { ended, out } with the last line it
     printed, as JSON. */
  const alone = (code, args, limitMs = 8000) => {
    const file = path.join(tmp(`proc-scan-alone-${++runs}`), 'run.js');
    fs.writeFileSync(file, code);
    const r = cp.spawnSync(process.execPath, [file, ...args], { encoding: 'utf8', timeout: limitMs, killSignal: 'SIGKILL' });
    let out = null;
    try { out = JSON.parse(String(r.stdout || '').trim().split('\n').pop()); } catch (_) { out = null; }
    return { ended: r.status === 0 && !!out, out, said: String(r.stderr || '').slice(0, 1500) };
  };
  /* A script's start for alone(): `runner` a reader with a time limit of 300 ms, or null where src/proc-scan.js is
     missing; `beats` counts the main thread's 20 ms timer. */
  const PROLOGUE = `
let runner = null;
try { runner = require(${JSON.stringify(path.join(root, 'src', 'proc-scan.js'))}).createRunner({ timeoutMs: 300 }); } catch (_) { runner = null; }
let beats = 0;
const beat = setInterval(() => { beats++; }, 20);
`;
  const fast = (r, what) => {
    check(r.ended, `${what}: it returned${r.ended ? '' : ` (it did not: ${r.said})`}`);
    if (!r.ended) return;
    check(r.out.ms < 3000, `${what}: it returned within the time limit and a little (${r.out.ms} ms)`);
    check(r.out.beats >= 5, `${what}: the main thread went on meanwhile (its 20 ms timer ran ${r.out.beats} times)`);
  };

  /* ── the reader ── */
  {
    const proc = fakeProc(tmp('proc-scan-reader'), [
      { pid: MINE, cmd: ['/opt/opencode', 'run', 'hi'] },
      { pid: STUCK, start: 77, cmd: [], fifo: 'cmdline' },
    ]);
    const good = fakeProc(tmp('proc-scan-reader-good'), [{ pid: MINE, cmd: ['/opt/opencode', 'run', 'hi'] }]);
    const answered = await P.createRunner().run('opencode', { proc: good });
    eq([answered.ok, (answered.value || []).map((p) => p.pid)], [true, [MINE]], 'the reader runs a job in a child process and gives its answer');
    eq((await P.createRunner().run('no such job', {})).ok, false, 'a job it does not know is no answer');
    let found = [];
    const logged = [];
    const runner = P.createRunner({ timeoutMs: 300, stuck: () => { found = [{ pid: STUCK, start: '77' }]; return found; }, log: (l) => logged.push(l) });
    const t0 = Date.now();
    const first = await runner.run('opencode', { proc });
    eq([first.ok, first.timedOut, first.stuck], [false, true, [STUCK]], 'a child that has not answered by the time limit is killed, and the process it was stuck on is named');
    check(Date.now() - t0 < 3000, `and that is known at the time limit (${Date.now() - t0} ms)`);
    eq(runner.skipped(), [{ pid: STUCK, start: '77' }], 'the process it was stuck on is left out');
    const second = await runner.run('opencode', { proc });
    eq([second.ok, (second.value || []).map((p) => p.pid)], [true, [MINE]], 'the next run does not read it, and finishes');
    check(logged.some((l) => l.includes(`stuck on process ${STUCK}`)), `the log says so: ${logged.join(' | ')}`);
    const twice = P.createRunner();
    const [a, b] = [twice.run('opencode', { proc: good }), twice.run('opencode', { proc: good })];
    eq(a === b, true, 'one run of a job serves every caller that asks while it runs');
    await a;
  }
  {
    const child = tmp('proc-scan-stuck-child');
    const procOf = fakeProc(tmp('proc-scan-stuck-proc'), [{ pid: STUCK, start: 77, cmd: ['x'] }]);
    const me = path.join(child, '4242');
    fs.mkdirSync(path.join(me, 'task', '4242'), { recursive: true });
    fs.mkdirSync(path.join(me, 'task', '4243'), { recursive: true });
    fs.mkdirSync(path.join(me, 'fd'), { recursive: true });
    fs.writeFileSync(path.join(me, 'task', '4242', 'stat'), '4242 (node) S 1 1 1 0');
    fs.writeFileSync(path.join(me, 'task', '4243', 'stat'), '4243 (node (x)) D 1 1 1 0');
    fs.symlinkSync(path.join(procOf, String(STUCK), 'cmdline'), path.join(me, 'fd', '21'));
    fs.symlinkSync('/dev/null', path.join(me, 'fd', '1'));
    eq(P.stuckReads(4242, { procRoot: child, procOf }), [{ pid: STUCK, start: '77' }], 'a child with a thread asleep uninterruptibly is stuck on the command line it has open');
    fs.writeFileSync(path.join(me, 'task', '4243', 'stat'), '4243 (node) S 1 1 1 0');
    eq(P.stuckReads(4242, { procRoot: child, procOf }), [], 'one with none asleep so is only slow, and nothing is left out');
  }
  eq([P.readable('/p', 7, { uid: 5, ownerOf: () => 5 }), P.readable('/p', 7, { uid: 5, ownerOf: () => 6 }), P.readable('/p', 7, { uid: 5, ownerOf: () => 5, skip: new Set([7]) })],
    [true, false, false], 'a process is read when it is this user\'s and was not found stuck');
  /* A read on this process's own thread, with no `skip` from its caller: the processes the shared runner found stuck. */
  {
    const proc = fakeProc(tmp('proc-scan-own-thread'), [
      { pid: MINE, comm: 'claude', start: 300, env: ['TERM_PROGRAM=vscode'], cmd: ['/opt/claude', '--resume'] },
      { pid: THEIRS, comm: 'code', start: 301, cmd: ['/usr/share/code/code', '--type=extensionHost'] },
    ]);
    const C = require(path.join(root, 'src', 'engines', 'claude', 'processes.js'));
    const SS = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
    const HH = require(path.join(root, 'src', 'engines', 'codex', 'holders.js'));
    const shared = P.runner();
    const before = shared.skipped;
    const o = { platform: 'linux', proc, uid: UID, ownerOf: () => UID };
    const reads = () => [C.argsOf(MINE, o).trim(), (SS.terminalEnvOf(MINE, o) || {}).TERM_PROGRAM || '', HH.hostOf(MINE, { proc, uid: UID, ownerOf: () => UID })];
    try {
      shared.skipped = () => [];
      const plain = reads();
      eq(plain.slice(0, 2), ['/opt/claude --resume', 'vscode'], 'a process the shared runner did not find stuck is read on this thread');
      shared.skipped = () => [{ pid: MINE, start: '300' }];
      const stuck = await readsDuring(proc, () => reads());
      eq([stuck.value.slice(0, 2), stuck.seen.filter((f) => f.startsWith(`${MINE}/`) && !f.endsWith('stat'))], [['', ''], []],
        'without a skip from the caller, a process the shared runner found stuck is not read on this thread: Claude Code\'s command line and terminal, Codex\'s host');
      shared.skipped = () => [{ pid: MINE, start: '299' }];
      eq(reads().slice(0, 2), ['/opt/claude --resume', 'vscode'], 'one whose pid now has another start time is another process, and is read');
      shared.skipped = () => [{ pid: MINE, start: '300' }];
      eq(C.argsOf(MINE, { ...o, skip: null }).trim(), '/opt/claude --resume', 'a caller that gives skip: null reads every process');
      eq(C.argsOf(MINE, { ...o, skip: new Set() }).trim(), '/opt/claude --resume', 'and one that gives its own list reads by that list');
    } finally { shared.skipped = before; }
  }

  /* ── Claude Code: what conversations left running, the shells under a process, a variable of a process ── */
  const L = require(path.join(root, 'src', 'engines', 'claude', 'left-running.js'));
  const PS = require(path.join(root, 'src', 'engines', 'claude', 'process-stop.js'));
  const A = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));
  const home = path.join(tmp('proc-scan-claude-home'), '.claude');
  fs.mkdirSync(home, { recursive: true });
  const claudeEnv = [`CLAUDE_CODE_SESSION_ID=${SESSION}`, `CLAUDE_CONFIG_DIR=${home}`];
  {
    const proc = fakeProc(tmp('proc-scan-claude'), [
      { pid: MINE, comm: 'bash', env: claudeEnv, cmd: ['bash', '-c', 'sleep 75'] },
      { pid: THEIRS, comm: 'bash', env: claudeEnv, cmd: ['bash', '-c', 'sleep 76'] },
    ]);
    const { value, seen } = await readsDuring(proc, () => L.snapshot({ proc, home, uid: UID, ownerOf }));
    eq([value.jobs.map((j) => j.pid), theirReads(seen)], [[MINE], []], 'Claude Code\'s scan reads no environment or command line of another user\'s process');
  }
  {
    const proc = fakeProc(tmp('proc-scan-shells'), [
      { pid: CLAUDE, comm: 'claude', cmd: ['claude'] },
      { pid: MINE, ppid: CLAUDE, comm: 'bash', cmd: ['/bin/bash', '-c', "source /h/.claude/shell-snapshots/s.sh && eval 'sleep 9' < /dev/null"] },
      { pid: THEIRS, ppid: CLAUDE, comm: 'bash', cmd: ['/bin/bash', '-c', "source /h/.claude/shell-snapshots/s.sh && eval 'sleep 8' < /dev/null"] },
    ]);
    const { value, seen } = await readsDuring(proc, () => PS.shellsUnder(CLAUDE, PS.processTable(proc), proc, { uid: UID, ownerOf }));
    eq([value.map((s) => s.pid), theirReads(seen)], [[MINE], []], 'the Bash shells under a claude process: another user\'s command line is not read');
    const { value: has, seen: seen2 } = await readsDuring(proc, () => [A.environHas(MINE, 'PATH', { proc, uid: UID, ownerOf }), A.environHas(THEIRS, 'PATH', { proc, uid: UID, ownerOf })]);
    eq([has, theirReads(seen2)], [[false, null], []], 'a variable of a process: another user\'s environment is not read, and is not known');
  }
  {
    const stuckProcs = STUCKS.map((pid, i) => ({ pid, comm: 'bash', start: 200 + i, cmd: ['bash'], fifo: 'environ' }));
    const proc = fakeProc(tmp('proc-scan-claude-stuck'), [{ pid: MINE, comm: 'bash', env: claudeEnv, cmd: ['bash', '-c', 'sleep 75'] }, ...stuckProcs]);
    const plain = path.join(tmp('proc-scan-claude-plain'), 'a.txt');
    fs.writeFileSync(plain, 'plain');
    const r = alone(`${PROLOGUE}
const fs = require('fs');
const L = require(${JSON.stringify(path.join(root, 'src', 'engines', 'claude', 'left-running.js'))});
const [proc, home, plain] = process.argv.slice(2);
const scanner = L.createScanner({ proc, platform: 'linux', keepMs: 0, ...(runner ? { runner } : {}) });
(async () => {
  const t0 = Date.now();
  const snap = await scanner.scan(home);
  const ms = Date.now() - t0;
  const text = await fs.promises.readFile(plain, 'utf8');
  clearInterval(beat);
  console.log(JSON.stringify({ jobs: snap.jobs.length, text, ms, beats }));
})();
`, [proc, home, plain]);
    fast(r, 'Claude Code\'s scan with four environments that never read');
    if (r.ended) eq([r.out.jobs, r.out.text], [0, 'plain'], 'it finds none, and a file read after it is not left waiting for a thread of the pool');
  }

  /* ── Codex: what conversations left running, and a process's host ── */
  const B = require(path.join(root, 'src', 'engines', 'codex', 'background.js'));
  const H = require(path.join(root, 'src', 'engines', 'codex', 'holders.js'));
  {
    const env = [`CODEX_THREAD_ID=${THREAD}`];
    const proc = fakeProc(tmp('proc-scan-codex'), [
      { pid: MINE, comm: 'python3', env, cmd: ['python3', 'job.py'] },
      { pid: THEIRS, comm: 'python3', env, cmd: ['python3', 'theirs.py'] },
    ]);
    const { value, seen } = await readsDuring(proc, () => B.scanThreads({ proc, uid: UID, ownerOf }));
    const found = value && value.found.get(THREAD);
    eq([(found ? found.detached : []).map((d) => d.pid), theirReads(seen)], [[MINE], []], 'Codex\'s scan reads no environment or command line of another user\'s process');
    const host = fakeProc(tmp('proc-scan-holders'), [
      { pid: THEIRS, comm: 'code', cmd: ['/usr/share/code/code', '--type=extensionHost'] },
      { pid: MINE, ppid: THEIRS, comm: 'codex', env: ['VSCODE_CRASH_REPORTER_PROCESS_TYPE=extensionHost'], cmd: ['codex', 'app-server'] },
    ]);
    const { seen: seen3 } = await readsDuring(host, () => H.hostOf(MINE, { proc: host, uid: UID, ownerOf }));
    eq(theirReads(seen3), [], 'finding a Codex process\'s extension host: another user\'s command line and environment are not read');
  }
  {
    const proc = fakeProc(tmp('proc-scan-codex-stuck'), [{ pid: MINE, comm: 'python3', env: [`CODEX_THREAD_ID=${THREAD}`], cmd: ['python3', 'job.py'] },
      { pid: STUCK, comm: 'python3', start: 90, cmd: ['python3'], fifo: 'environ' }]);
    const r = alone(`${PROLOGUE}
const B = require(${JSON.stringify(path.join(root, 'src', 'engines', 'codex', 'background.js'))});
const [proc] = process.argv.slice(2);
(async () => {
  const t0 = Date.now();
  const reading = typeof B.createReader === 'function' ? await B.createReader(proc, () => {}, { runner }).read({}) : B.scanThreads({ proc });
  const ms = Date.now() - t0;
  clearInterval(beat);
  console.log(JSON.stringify({ found: reading ? [...reading.found.keys()] : null, ms, beats }));
  process.exit(0);
})();
`, [proc]);
    fast(r, 'Codex\'s scan with an environment that never reads');
    if (r.ended) eq(r.out.found, null, 'it gives no reading');
  }
};

/* What this part checks is the reader of src/proc-scan.js itself, the runner() it shares among them included: test/check.js
   leaves that runner() as it is while this part runs. */
module.exports.realScans = true;
