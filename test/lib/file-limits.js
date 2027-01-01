// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A time limit for each test file a `node --test` runs, set by how long that file usually takes on this machine, and
 * what the file was doing when it ran out. Two modules load this one:
 *
 *   test/lib/file-limits-reporter.js   a --test-reporter: it starts each file's limit as the file starts, ends the
 *                                      file's process and what it started once the limit is up, writes what the file
 *                                      was stuck in, and records the time of each file that passed
 *   test/lib/file-limits-preload.js    a --require for the processes of the test files: it tells the reporter its pid,
 *                                      and just before its limit writes what keeps its event loop going
 *
 * A run loads both:
 *
 *   node --require ./test/lib/file-limits-preload.js --test --test-timeout=300000 \
 *     --test-reporter=tap --test-reporter-destination=stdout \
 *     --test-reporter=./test/lib/file-limits-reporter.js --test-reporter-destination=stderr <file>...
 *
 * from the repository's folder; a run given the reporter's whole path gives it as reporterUrl() has it.
 * --test-timeout stays as the last resort for a file whose process could not be ended (BACKSTOP_MS).
 *
 * The limit of a file is MULTIPLE times its usual time, at least FLOOR_MS and at most DEFAULT_MS; a file with no usual
 * time has DEFAULT_MS. Its usual time is the median of its last KEEP passes recorded on this machine, in
 * test/.unit-times.json (AGENT_TOWER_UNIT_TIMES names another file), which the reporter writes at the end of each run.
 * The record names the machine it was written on, and one written on another machine counts as none: a copy of the
 * tree taken to a slower machine would carry limits that are short for it. A file that ran out of its limit loses its
 * record, so its next run has DEFAULT_MS: a file made slower on purpose fails once, not on every run after.
 * AGENT_TOWER_UNIT_FILE_SECONDS sets one limit for every file, in place of the record.
 *
 * MULTIPLE leaves a file room for a run on a machine much busier than the runs that timed it. FLOOR_MS is for the many
 * files that take a fraction of a second: some of them now and then wait about half a minute for a child process or a
 * lock, and a limit of ten times their usual time would fail them for it. DEFAULT_MS is as long as any chat test file
 * had when one limit served them all, and no file is given longer.
 */
const cp = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const url = require('url');

const MULTIPLE = 10;
const FLOOR_MS = 60000;
const DEFAULT_MS = 240000;
const KEEP = 9;
/* How long before its limit a file's process writes its report, and how long after the limit the reporter waits for
   it: a process starts a moment after the reporter hears its file start, longer on a busy machine. */
const REPORT_LEAD_MS = 3000;
const REPORT_WAIT_MS = 5000;
/* --test-timeout, past any file's limit and the wait for its report. */
const BACKSTOP_MS = DEFAULT_MS + 60000;
const KIND = 'agent-tower-unit-times';
const ROOT = path.join(__dirname, '..', '..');

const real = (p) => { try { return fs.realpathSync(p); } catch (_) { return path.resolve(p); } };
const REAL_ROOT = real(ROOT);

/* A test file's name in the record: its path under the repository, with forward slashes. */
function keyOf(file) {
  const rel = path.relative(REAL_ROOT, real(file));
  return (rel.startsWith('..') || path.isAbsolute(rel) ? real(file) : rel).split(path.sep).join('/');
}

const recordFile = () => process.env.AGENT_TOWER_UNIT_TIMES || path.join(ROOT, 'test', '.unit-times.json');

/* The reporter of the repository at `root`, as --test-reporter takes it: node --test loads a reporter that is not one of
   its own with import(), which reads the drive letter of a Windows path as a URL scheme, so it gets a file: URL. */
const reporterUrl = (root = ROOT) => url.pathToFileURL(path.join(root, 'test', 'lib', 'file-limits-reporter.js')).href;

/* The record of this machine: { kind, machine, at, files: { key: [ms, ...] } }, or null when there is none, it cannot
   be read, or another machine wrote it. */
function readRecord(file = recordFile()) {
  try {
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    return r && r.kind === KIND && r.machine === os.hostname() && r.files && typeof r.files === 'object' ? r : null;
  } catch (_) { return null; }
}

function median(list) {
  const s = list.filter((n) => typeof n === 'number' && n >= 0).sort((a, b) => a - b);
  if (!s.length) return null;
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/* The usual time of `key` in `record`, in ms, or null. */
const usualOf = (record, key) => (record && Array.isArray(record.files[key]) ? median(record.files[key]) : null);

/* The limit of a file whose usual time is `usual` (ms or null): { ms, why }, `why` saying how it was set. */
function limitOf(usual, env = process.env) {
  const fixed = Number(env.AGENT_TOWER_UNIT_FILE_SECONDS);
  if (fixed > 0) return { ms: fixed * 1000, why: 'AGENT_TOWER_UNIT_FILE_SECONDS' };
  if (usual === null || usual === undefined) return { ms: DEFAULT_MS, why: `no usual time recorded on this machine, so the default of ${secs(DEFAULT_MS)}` };
  const ms = Math.min(DEFAULT_MS, Math.max(FLOOR_MS, MULTIPLE * usual));
  const bound = ms === FLOOR_MS ? `, held at the floor of ${secs(FLOOR_MS)}` : ms === DEFAULT_MS ? `, held at the most a file has, ${secs(DEFAULT_MS)}` : '';
  return { ms, why: `${MULTIPLE} times its usual ${secs(usual)}, the median of its last passes here${bound}` };
}

/* `record` with the times of `passed` ({ key: ms }) added, each file's last KEEP kept, and the files in `over` left out. */
function merged(record, passed, over) {
  const files = { ...(record ? record.files : {}) };
  for (const [k, ms] of Object.entries(passed)) files[k] = [...(Array.isArray(files[k]) ? files[k] : []), Math.round(ms)].slice(-KEEP);
  for (const k of over) delete files[k];
  return { kind: KIND, machine: os.hostname(), at: new Date().toISOString(), files };
}

/* Adds the times of one run to the record on disk. Runs of their own may write it at the same moment, each reading it
   and then replacing it whole; one of them can lose the other's times, which only leaves those files on their older
   times. Returns an error message, or ''. */
function writeRecord(passed, over, file = recordFile()) {
  if (!Object.keys(passed).length && !over.length) return '';
  const next = merged(readRecord(file), passed, over);
  const part = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(part, `${JSON.stringify(next)}\n`);
    fs.renameSync(part, file);
    return '';
  } catch (e) {
    try { fs.rmSync(part, { force: true }); } catch (_) { /* gone */ }
    return e.message;
  }
}

/* A time in seconds, with its tenths under ten. */
function secs(ms) { return `${ms >= 10000 ? Math.round(ms / 1000) : Math.round(ms / 100) / 10} s`; }

/* Where the reporter in the `node --test` process `pid` and the processes of its test files meet: each file's process
   writes its pid and its report there under a name made from its key. */
const meetingDir = (pid) => path.join(os.tmpdir(), `at-file-limits-${pid}`);
const slotOf = (dir, key) => path.join(dir, crypto.createHash('sha1').update(key).digest('hex').slice(0, 16));

/* What keeps this process's event loop going, as [[kind, count]], without what `baseline` (the same shape) counted. */
function resources(baseline = []) {
  const n = new Map();
  for (const r of process.getActiveResourcesInfo ? process.getActiveResourcesInfo() : []) n.set(r, (n.get(r) || 0) + 1);
  for (const [k, c] of baseline) if (n.has(k)) n.set(k, n.get(k) - c);
  return [...n].filter(([, c]) => c > 0);
}

/* The libuv handles that keep this process alive, each as its type and what it is on. */
function handles() {
  let report;
  try { report = process.report.getReport(); } catch (_) { return []; }
  return (report.libuv || []).filter((h) => h.is_active && h.is_referenced && h.type !== 'timer').map((h) => {
    const at = (e) => (e && (e.port !== undefined) ? `${e.ip4 || e.ip6 || e.host || ''}:${e.port}` : '');
    const on = h.pid ? `pid ${h.pid}` : h.remoteEndpoint ? `to ${at(h.remoteEndpoint)}` : h.localEndpoint ? `on ${at(h.localEndpoint)}` : h.filename || h.path || '';
    return on ? `${h.type} ${on}` : h.type;
  });
}

/* Linux system call numbers, of the calls a stuck main thread is usually in. */
const CALLS = {
  x64: { 0: 'read', 1: 'write', 2: 'open', 4: 'stat', 7: 'poll', 17: 'pread64', 35: 'nanosleep', 61: 'wait4', 202: 'futex',
    232: 'epoll_wait', 257: 'openat', 262: 'newfstatat', 271: 'ppoll', 281: 'epoll_pwait', 441: 'epoll_pwait2' },
  arm64: { 22: 'epoll_pwait', 56: 'openat', 63: 'read', 64: 'write', 67: 'pread64', 73: 'ppoll', 79: 'newfstatat', 98: 'futex',
    101: 'nanosleep', 260: 'wait4', 441: 'epoll_pwait2' },
};
const ON_FD = new Set(['read', 'write', 'pread64']);
const readText = (f) => { try { return fs.readFileSync(f, 'utf8').trim(); } catch (_) { return ''; } };

/* What the main thread of process `pid` is in, from Linux's /proc, or '' elsewhere or when it has gone. */
function mainThread(pid) {
  if (process.platform !== 'linux') return '';
  const task = `/proc/${pid}/task/${pid}`;
  const stat = readText(`${task}/stat`);
  if (!stat) return '';
  const state = stat.slice(stat.lastIndexOf(')') + 2).split(' ')[0];
  const words = readText(`${task}/syscall`).split(' ');
  const wchan = readText(`${task}/wchan`);
  const tail = `state ${state}${wchan && wchan !== '0' ? `, waiting in ${wchan}` : ''}`;
  if (!words[0]) return tail;
  if (words[0] === 'running') return `running, not in a system call, ${tail}`;
  const name = (CALLS[process.arch] || {})[Number(words[0])] || `system call ${words[0]}`;
  let on = '';
  if (ON_FD.has(name) && words[1]) {
    const fd = Number(BigInt(words[1]));
    let target = '';
    try { target = fs.readlinkSync(`/proc/${pid}/fd/${fd}`); } catch (_) { target = 'a descriptor that is gone'; }
    on = ` on ${target} (fd ${fd})`;
  }
  return `in ${name}${on}, ${tail}`;
}

/* The processes under `pid`, deepest last, each { pid, command }; [] where `ps` is not there (Windows). */
function descendants(pid) {
  if (process.platform === 'win32') return [];
  let out;
  try { out = cp.execFileSync('ps', ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'comm='], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_) { return []; }
  const kids = new Map();
  const names = new Map();
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!m) continue;
    const [p, pp] = [Number(m[1]), Number(m[2])];
    names.set(p, path.basename(m[3].trim()));
    if (!kids.has(pp)) kids.set(pp, []);
    kids.get(pp).push(p);
  }
  const found = [];
  const walk = (p) => { for (const k of kids.get(p) || []) { found.push({ pid: k, command: names.get(k) }); walk(k); } };
  walk(pid);
  return found;
}

/* The processes under this one whose command line names `file`, from `ps`: for a file whose process did not say its pid. */
function childFor(file) {
  if (process.platform === 'win32') return null;
  let out;
  try { out = cp.execFileSync('ps', ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'args='], { encoding: 'utf8', timeout: 10000, stdio: ['ignore', 'pipe', 'ignore'] }); } catch (_) { return null; }
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (m && Number(m[2]) === process.pid && (m[3].includes(file) || m[3].includes(path.basename(file)))) return Number(m[1]);
  }
  return null;
}

/* Ends process `pid` and the processes under it: on Windows its tree with taskkill, elsewhere each with SIGKILL, the
   ones it started first so that none of them is left under init. */
function endTree(pid, under) {
  if (process.platform === 'win32') {
    try { cp.spawnSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true, timeout: 20000 }); } catch (_) { /* gone */ }
    return;
  }
  for (const p of [...under].reverse()) { try { process.kill(p.pid, 'SIGKILL'); } catch (_) { /* gone */ } }
  try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ }
}

module.exports = {
  MULTIPLE, FLOOR_MS, DEFAULT_MS, KEEP, REPORT_LEAD_MS, REPORT_WAIT_MS, BACKSTOP_MS, KIND, ROOT,
  keyOf, recordFile, reporterUrl, readRecord, median, usualOf, limitOf, merged, writeRecord, secs, meetingDir, slotOf,
  resources, handles, mainThread, descendants, childFor, endTree,
};
