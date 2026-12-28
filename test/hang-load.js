// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs test files many times side by side while busy loops keep every CPU taken, to find the tests that never end when
 * they are short of CPU (a wait whose signal came before anything listened for it, a child process whose end was not
 * heard, a promise nothing settles):
 *
 *   node test/hang-load.js [--copies N] [--burn N] [--limit SECONDS] [--rounds N] [--nice N] [--out DIR] [file...]
 *
 * Each round starts --burn busy loops (default: two per CPU), then --copies runs (default 24) of each file at once, each
 * `node --test --test-reporter=tap <file>` under `nice -n <--nice>` (default 10), with a home and a temporary folder of
 * its own, as test/parts/97-chat.js gives the chat tests. The files default to DEFAULT_FILES, chat tests whose waits
 * depend on how soon the chat pages start, their child processes answer and their timers run.
 *
 * A run still going after --limit seconds (default 300) is taken as hung: its process tree is listed (state, the
 * kernel's wait channel, command line), every Node process in it is asked for a diagnostic report (they run with
 * --report-on-signal; the report lists what keeps the process alive), and the tree is killed. Every run's output, the
 * lists and the reports go to --out (a new temporary folder by default). Then one line per file sums up its runs, and a
 * line for each run that failed or hung says why. Exit status 0 when every run of every round passed, 1 otherwise.
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const DEFAULT_FILES = [
  'chat/test/host/extension-plan-bar-awaits.test.js',
  'chat/test/ui/plan-preview.test.js',
  'chat/test/host/extension-restored-temp.test.js',
  'chat/test/host/extension-codex-models-wait.test.js',
  'chat/test/host/extension-dropped-note.test.js',
  'chat/test/host/extension-link-core.test.js',
];
/* How long a hung run's Node processes get to write their reports before the tree is killed. */
const REPORT_WAIT_MS = 5000;

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return dflt;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const num = (name, dflt) => {
  const v = Number(opt(name, dflt));
  if (!Number.isFinite(v) || v < 0) { console.error(`hang-load: --${name} takes a number`); process.exit(2); }
  return v;
};
const CPUS = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
const COPIES = num('copies', 24);
const BURN = num('burn', CPUS * 2);
const LIMIT_MS = num('limit', 300) * 1000;
const ROUNDS = Math.max(1, num('rounds', 1));
const NICE = num('nice', 10);
const OUT = path.resolve(opt('out', '') || fs.mkdtempSync(path.join(os.tmpdir(), 'hang-load-out-')));
const FILES = args.length ? args : DEFAULT_FILES;
for (const f of FILES) if (!fs.existsSync(path.resolve(ROOT, f))) { console.error(`hang-load: no such test file: ${f}`); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });

/* Each run's home and temporary folder: short paths, since a conversation host's socket lives in one of them. */
const SCRATCH = fs.mkdtempSync(path.join(os.tmpdir(), 'hl-'));
const slug = (f) => path.basename(f, '.test.js');

/* Every process whose parent chain reaches `top`, `top` first, from /proc. */
function tree(top) {
  const kids = new Map();
  for (const d of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(d)) continue;
    const s = stat(Number(d));
    if (!s) continue;
    if (!kids.has(s.ppid)) kids.set(s.ppid, []);
    kids.get(s.ppid).push(s.pid);
  }
  const out = [];
  const walk = (pid) => { out.push(pid); for (const k of kids.get(pid) || []) walk(k); };
  walk(top);
  return out;
}
function stat(pid) {
  try {
    const t = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    const close = t.lastIndexOf(')');
    const rest = t.slice(close + 2).split(' ');
    return { pid, comm: t.slice(t.indexOf('(') + 1, close), state: rest[0], ppid: Number(rest[1]) };
  } catch (_) { return null; }
}
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (_) { return ''; } };
/* One line per process of `pids`: pid, parent, state, wait channel, command line. */
function describe(pids) {
  return pids.map((pid) => {
    const s = stat(pid);
    if (!s) return `${pid} gone`;
    const cmd = read(`/proc/${pid}/cmdline`).split('\0').filter(Boolean).join(' ').slice(0, 300);
    return `${pid} parent ${s.ppid} state ${s.state} wchan ${read(`/proc/${pid}/wchan`) || '-'} ${cmd || `[${s.comm}]`}`;
  }).join('\n');
}
const kill = (pid, sig) => { try { process.kill(pid, sig); } catch (_) { /* gone */ } };

const burners = [];
const live = new Set();
function stopAll() {
  for (const r of live) { for (const pid of tree(r.child.pid).reverse()) kill(pid, 'SIGKILL'); kill(-r.child.pid, 'SIGKILL'); }
  for (const b of burners.splice(0)) kill(-b.pid, 'SIGKILL');
}
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { stopAll(); process.exit(1); });
process.on('exit', stopAll);

function burn() {
  for (let i = 0; i < BURN; i++) {
    burners.push(cp.spawn(process.execPath, ['-e', 'for (;;) {}'], { stdio: 'ignore', detached: true }));
  }
}

/* One run of `file`: resolves to { file, i, outcome: 'passed' | 'failed' | 'hung', ms, out }. */
function runOne(round, file, i) {
  const dir = path.join(OUT, `round-${round}`, slug(file));
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, `${i}.out`);
  const reports = path.join(dir, `${i}-reports`);
  const base = path.join(SCRATCH, `${round}-${slug(file).slice(0, 12)}-${i}`);
  const home = path.join(base, 'h'), temp = path.join(base, 't');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(temp, { recursive: true });
  fs.mkdirSync(reports, { recursive: true });
  const env = { ...process.env, HOME: home, USERPROFILE: home, TMPDIR: temp, TMP: temp, TEMP: temp,
    NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --report-on-signal --report-signal=SIGUSR2 --report-directory=${reports}`.trim() };
  for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_STATE_HOME', 'XDG_CACHE_HOME']) delete env[k];
  const fd = fs.openSync(out, 'w');
  const started = Date.now();
  const child = cp.spawn('nice', ['-n', String(NICE), process.execPath, '--test', '--test-reporter=tap', file],
    { cwd: ROOT, env, stdio: ['ignore', fd, fd], detached: true });
  fs.closeSync(fd);
  const run = { child };
  live.add(run);
  return new Promise((resolve) => {
    let hung = false;
    const timer = setTimeout(() => {
      hung = true;
      const pids = tree(child.pid);
      fs.writeFileSync(path.join(dir, `${i}.ps`), `${describe(pids)}\n`);
      for (const pid of pids) if ((stat(pid) || {}).comm === 'node') kill(pid, 'SIGUSR2');
      setTimeout(() => {
        fs.appendFileSync(path.join(dir, `${i}.ps`), `\nafter the reports:\n${describe(pids)}\n`);
        for (const pid of tree(child.pid).reverse()) kill(pid, 'SIGKILL');
        kill(-child.pid, 'SIGKILL');
      }, REPORT_WAIT_MS);
    }, LIMIT_MS);
    child.on('error', (e) => { clearTimeout(timer); live.delete(run); resolve({ file, i, outcome: 'failed', ms: Date.now() - started, out, why: `could not start: ${e.message}` }); });
    child.on('exit', (code) => {
      clearTimeout(timer);
      live.delete(run);
      /* What the run's own processes left behind goes with it. */
      kill(-child.pid, 'SIGKILL');
      resolve({ file, i, outcome: hung ? 'hung' : code === 0 ? 'passed' : 'failed', ms: Date.now() - started, out, dir });
    });
  });
}

/* Why a run did not pass, from its TAP: the first failing test and its error, or the last test that finished. */
function why(r) {
  if (r.why) return r.why;
  const text = read(r.out);
  const lines = text.split('\n');
  const bad = lines.findIndex((l) => /^\s*not ok \d+ - /.test(l));
  const done = lines.filter((l) => /^\s*ok \d+ - /.test(l));
  const last = done.length ? done[done.length - 1].trim() : 'no test finished';
  if (r.outcome === 'hung') {
    const ps = read(path.join(r.dir, `${r.i}.ps`)).split('\n\nafter the reports:')[0].split('\n').filter(Boolean);
    /* Each process as its pid, state, wait channel and the name of the script it runs (or its program's). */
    const brief = (l) => {
      const m = /^(\d+) parent \d+ state (\S) wchan (\S+) (.*)$/.exec(l);
      if (!m) return l;
      const words = m[4].split(' ');
      const script = words.slice(1).find((w) => /\.(js|py|sh)$/.test(w));
      return `${m[1]} ${m[2]} ${m[3]} ${path.basename(script || words[0])}`;
    };
    return `last finished: ${last}; processes: ${ps.map(brief).join(', ')}`;
  }
  if (bad < 0) return `no failing test in its output; last finished: ${last}`;
  const err = lines.slice(bad + 1, bad + 30).find((l) => /^\s*error: /.test(l)) || '';
  return `${lines[bad].trim()}${err ? ` - ${err.trim()}` : ''}`;
}

async function round(n) {
  burn();
  /* A moment for the busy loops to take the CPUs before the tests start. */
  await new Promise((r) => setTimeout(r, 1000));
  const results = await Promise.all(FILES.flatMap((f) => Array.from({ length: COPIES }, (_, i) => runOne(n, f, i + 1))));
  for (const b of burners.splice(0)) kill(-b.pid, 'SIGKILL');
  return results;
}

(async () => {
  console.log(`hang-load: ${FILES.length} files, ${COPIES} runs of each at once, ${BURN} busy loops on ${CPUS} CPUs, ${LIMIT_MS / 1000} s limit, ${ROUNDS} round(s), output in ${OUT}`);
  let all = true;
  for (let n = 1; n <= ROUNDS; n++) {
    const t0 = Date.now();
    const results = await round(n);
    console.log(`round ${n} ended in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    for (const f of FILES) {
      const mine = results.filter((r) => r.file === f);
      const count = (o) => mine.filter((r) => r.outcome === o).length;
      const slowest = Math.max(...mine.map((r) => r.ms)) / 1000;
      console.log(`  ${f}: ${mine.length} runs, ${count('passed')} passed, ${count('failed')} failed, ${count('hung')} hung; slowest ${slowest.toFixed(1)} s`);
      for (const r of mine.filter((x) => x.outcome !== 'passed')) console.log(`    run ${r.i} ${r.outcome} after ${(r.ms / 1000).toFixed(1)} s: ${why(r)}`);
      if (count('passed') !== mine.length) all = false;
    }
  }
  fs.rmSync(SCRATCH, { recursive: true, force: true });
  console.log(all ? 'hang-load: every run passed' : 'hang-load: some runs failed or hung');
  process.exitCode = all ? 0 : 1;
})();
