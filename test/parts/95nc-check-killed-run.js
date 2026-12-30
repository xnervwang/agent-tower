// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a run of test/check.js leaves running. A conversation host's runners (src/agent-host/runner.js) are made to
 * outlive the process that starts them: each starts detached, the program it holds leads a process group and session
 * of its own, and a runner ignores SIGHUP. A run that is killed while a part has such a program running, as when the
 * terminal it runs in closes, must still leave none of them behind, nor its scratch folder; and a part that ends with
 * one still running fails under its own name, the program stopped, so that it does not run on into the parts after it.
 *
 * Checked with test/check.js copied into stand-in repositories whose parts start a program in a real runner: a run of
 * one part killed with SIGKILL, a whole run whose first process is killed with SIGKILL while its shards go on, and a
 * whole run whose process group is killed with SIGKILL; and a run whose parts end with the runner and its program
 * running, with them stopped, with a process of their own that ends a moment after them, and with a child of the run's
 * process kept for the parts after, as esbuild keeps its service process. Linux only: the processes are read from
 * /proc.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

/* How long the processes of a killed run have to be gone. */
const GONE_MS = 30000;

module.exports = async ({ eq, note, tmp, root, wait }) => {
  if (process.platform !== 'linux') { note('what a killed run leaves running is read from /proc, on Linux'); return; }
  const until = async (f, ms) => { const end = Date.now() + ms; for (;;) { const v = f(); if (v) return v; if (Date.now() > end) return v; await wait(50); } };
  /* The start time of process `pid` in /proc/<pid>/stat, null once it is gone or a zombie. */
  const startOf = (pid) => {
    try {
      const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1');
      const f = s.slice(s.lastIndexOf(')') + 2).split(' ');
      return f[0] === 'Z' || f[0] === 'X' ? null : f[19];
    } catch (_) { return null; }
  };
  const running = (p) => startOf(p.pid) === p.start;
  const repoWith = (label, parts) => {
    const repo = tmp(label);
    for (const d of ['test/parts', 'test/lib', 'shared/plugin/hooks']) fs.mkdirSync(path.join(repo, d), { recursive: true });
    fs.copyFileSync(path.join(root, 'test', 'check.js'), path.join(repo, 'test', 'check.js'));
    for (const f of fs.readdirSync(path.join(root, 'test', 'lib'))) {
      if (f.endsWith('.js')) fs.copyFileSync(path.join(root, 'test', 'lib', f), path.join(repo, 'test', 'lib', f));
    }
    fs.copyFileSync(path.join(root, 'shared', 'plugin', 'hooks', 'claude_data.js'), path.join(repo, 'shared', 'plugin', 'hooks', 'claude_data.js'));
    for (const [name, body] of Object.entries(parts)) fs.writeFileSync(path.join(repo, 'test', 'parts', `${name}.js`), `'use strict';\n${body}\n`);
    return repo;
  };
  /* A part that starts `sh` looping in a runner of this repository's host code and writes to $STARTED_<name> the
     run's scratch folder and the processes it then has: its own, the runner's and the program's, each with its start
     time. `then` is what it does after that. */
  const inRunner = (name, then) => `const fs = require('fs');
const path = require('path');
const host = (f) => require(path.join(${JSON.stringify(root)}, 'src', 'agent-host', f));
module.exports = async ({ ok, tmp }) => {
  const { dirs, runnerDirs } = host('dirs.js');
  const { createRunners } = host('runners.js');
  const base = tmp('${name}');
  const rd = dirs(base);
  const runners = createRunners({ d: rd });
  const child = runners.spawn('sh', ['-c', 'while :; do sleep 0.1; done'], { cwd: rd.base, env: process.env });
  await new Promise((r) => child.on('spawn', r));
  const runner = JSON.parse(fs.readFileSync(path.join(runnerDirs(rd, child.runnerId).dir, 'runner.json'), 'utf8'));
  const startOf = (pid) => { const s = fs.readFileSync('/proc/' + pid + '/stat', 'latin1'); return s.slice(s.lastIndexOf(')') + 2).split(' ')[19]; };
  const procs = [process.pid, runner.pid, runner.childPid].map((pid) => ({ pid, start: startOf(pid) }));
  const file = process.env['STARTED_${name.replace(/-/g, '_')}'];
  fs.writeFileSync(file + '.part', JSON.stringify({ scratch: path.dirname(base), procs }));
  fs.renameSync(file + '.part', file);
  ok('${name}: a program runs in a runner');
  ${then}
};`;
  const files = tmp('check-killed-files');
  const started = (name) => path.join(files, `${name}.json`);
  const envFor = (names) => {
    const env = { ...process.env };
    delete env.AGENT_TOWER_CHECK_SHARDS;
    for (const n of names) env[`STARTED_${n.replace(/-/g, '_')}`] = started(n);
    return env;
  };
  const readStarted = (name) => { try { return JSON.parse(fs.readFileSync(started(name), 'utf8')); } catch (_) { return null; } };
  /* Every process a check here recorded, stopped at the end whatever the run did. */
  const recorded = [];
  const tops = [];
  /* The scratch folders of the killed runs, removed at the end where the run left them. */
  const scratches = [];

  try {
    /* ── Killed runs ── */
    const killRepo = repoWith('check-killed-repo', {
      'a-runs': inRunner('a-runs', 'await new Promise(() => {});'),
      'z-quick': "module.exports = ({ ok }) => { ok('z ran'); };",
    });
    const killed = async (label, args, kill) => {
      fs.rmSync(started('a-runs'), { force: true });
      const top = cp.spawn(process.execPath, [path.join(killRepo, 'test', 'check.js'), ...args], { env: envFor(['a-runs']), detached: true, stdio: 'ignore' });
      tops.push(top);
      const at = await until(() => readStarted('a-runs'), GONE_MS);
      if (!at) { eq(false, true, `${label}: its part started a program in a runner`); return; }
      recorded.push(...at.procs);
      scratches.push(at.scratch);
      kill(top);
      const t0 = Date.now();
      await until(() => !at.procs.some(running) && !fs.existsSync(at.scratch), GONE_MS);
      eq([at.procs.filter(running).map((p) => p.pid), fs.existsSync(at.scratch)], [[], false],
        `${label}: within ${GONE_MS / 1000} s its part's process, the runner and the runner's program are gone (${Date.now() - t0} ms), and so is the run's scratch folder`);
    };
    await killed('a run of one part killed with SIGKILL', ['--parts', 'a-runs'], (top) => process.kill(top.pid, 'SIGKILL'));
    await killed('a whole run whose first process is killed with SIGKILL, its shards going on', [], (top) => process.kill(top.pid, 'SIGKILL'));
    await killed('a whole run whose process group is killed with SIGKILL', [], (top) => process.kill(-top.pid, 'SIGKILL'));

    /* ── Parts that end with processes running ── */
    const leaveRepo = repoWith('check-left-repo', {
      'b-leaves': inRunner('b-leaves', ''),
      'c-after': "module.exports = ({ ok }) => { ok('c ran'); };",
      'd-tidies': inRunner('d-tidies', 'await runners.stopAll({ waitMs: 10000 });'),
      'e-brief': "module.exports = ({ ok }) => { require('child_process').spawn('sh', ['-c', 'sleep 1'], { detached: true, stdio: 'ignore' }).unref(); ok('e started a command that ends in a second'); };",
      /* As esbuild's JavaScript API keeps its service process for later calls: a child of the run's process, which
         ends once its standard input, a pipe from that process, closes. */
      'f-keeps': `module.exports = ({ ok }) => {
  const fs = require('fs');
  const c = require('child_process').spawn(process.execPath, ['-e', "process.stdin.on('end', () => process.exit(0)); process.stdin.resume();"], { stdio: ['pipe', 'ignore', 'ignore'] });
  c.unref();
  c.stdin.unref();
  global.keptService = c;
  const s = fs.readFileSync('/proc/' + c.pid + '/stat', 'latin1');
  fs.writeFileSync(process.env.STARTED_f_keeps, JSON.stringify({ procs: [{ pid: c.pid, start: s.slice(s.lastIndexOf(')') + 2).split(' ')[19] }] }));
  ok('f started a service it keeps for the parts after it');
};`,
      'g-uses': "module.exports = ({ ok, bad }) => { const c = global.keptService; if (c && c.exitCode === null && !c.signalCode) ok('g finds that service running'); else bad('g finds that service gone'); };",
    });
    const names = ['b-leaves', 'c-after', 'd-tidies', 'e-brief', 'f-keeps', 'g-uses'];
    for (const n of names) fs.rmSync(started(n), { force: true });
    const r = cp.spawnSync(process.execPath, [path.join(leaveRepo, 'test', 'check.js'), '--parts', names.join(',')], { encoding: 'utf8', env: envFor(names), timeout: 120000, killSignal: 'SIGKILL' });
    const b = readStarted('b-leaves');
    const d = readStarted('d-tidies');
    const f = readStarted('f-keeps');
    for (const x of [b, d]) if (x) recorded.push(...x.procs.slice(1));
    if (f) recorded.push(...f.procs);
    const blocks = {};
    let at = null;
    for (const line of String(r.stdout).split('\n')) {
      const h = /^── (.+)$/.exec(line);
      if (h) { at = h[1]; blocks[at] = []; } else if (at && /^ {2}(ok|FAIL) /.test(line)) blocks[at].push(line.trim());
    }
    const fails = (n) => (blocks[n] || []).filter((l) => l.startsWith('FAIL')).map((l) => l.replace(/^FAIL\s+/, ''));
    const leftLine = fails('b-leaves')[0] || '';
    const named = b ? b.procs.slice(1).every((p) => new RegExp(`\\bpid ${p.pid} \\(`).test(leftLine)) : false;
    eq([fails('b-leaves').length, /^b-leaves left \d+ process(?:es)? running when it ended, which the run stopped: /.test(leftLine), named], [1, true, true],
      `a part that ends with a program running in a runner fails under its own name, which names the runner and the program (${leftLine.slice(0, 300) || 'no FAIL line'})`);
    eq([fails('c-after'), fails('d-tidies'), fails('e-brief'), /^6 passed, 1 failed, 0 could not run here$/m.test(String(r.stdout))], [[], [], [], true],
      'the part after it is not blamed for them, nor a part that stops its program, nor one whose own process ends a moment after it');
    eq([fails('f-keeps'), fails('g-uses')], [[], []], 'a child of the run\'s process that it keeps for the parts after, as esbuild\'s service process, is neither taken as left running nor stopped');
    eq(b ? b.procs.slice(1).filter(running).map((p) => p.pid) : ['not started'], [], 'the processes the part left are stopped by the time the run ends');
    eq(f && (await until(() => !f.procs.some(running), 10000)), true, 'and that kept child ends with the run');
  } finally {
    for (const p of recorded) if (running(p)) { try { process.kill(p.pid, 'SIGKILL'); } catch (_) { /* gone */ } }
    for (const top of tops) { try { process.kill(-top.pid, 'SIGKILL'); } catch (_) { /* gone */ } }
    await until(() => !recorded.some(running), 10000);
    for (const s of scratches) fs.rmSync(s, { recursive: true, force: true });
  }
};
