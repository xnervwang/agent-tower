// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the time limits of the chat window test (lib/run-deadline.js) against a stand-in for its window: a process
   group that, like a VS Code window a dialog holds open, never answers the request to close and does not end on
   SIGTERM, with a process of the run that has left that group. The window that does not close is ended with all of
   them, a run whose time limit is over says the step under way, ends them and exits with 1, and a process kept alive
   after the run ends exits with the run's status. */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const deadline = require('./lib/run-deadline');

const DEADLINE = path.join(__dirname, 'lib', 'run-deadline.js');
const GROUPS = process.platform !== 'win32';
const LINUX = process.platform === 'linux';

/* A run's temporary folder with a stand-in window in it: its process group's leader and a child that both shrug off
   SIGTERM, and a process with the run's home in its environment that has left the group. Resolves to { root, window,
   pids: { leader, child, away } }, `window` closing never and killing the group. */
async function standIn() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'at-run-deadline-')));
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const pidsFile = path.join(root, 'pids.json');
  const stay = "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);";
  const script = `const cp = require('child_process');
${stay}
const child = cp.spawn(process.execPath, ['-e', ${JSON.stringify(stay)}], { stdio: 'ignore' });
const away = cp.spawn(process.execPath, ['-e', ${JSON.stringify(stay)}], { stdio: 'ignore', detached: true });
away.unref();
require('fs').writeFileSync(${JSON.stringify(pidsFile)}, JSON.stringify({ leader: process.pid, child: child.pid, away: away.pid }));`;
  const leader = cp.spawn(process.execPath, ['-e', script], { env: { ...process.env, HOME: home }, stdio: 'ignore', detached: true });
  leader.unref();
  for (let i = 0; i < 200 && !fs.existsSync(pidsFile); i++) await new Promise((r) => setTimeout(r, 50));
  const pids = JSON.parse(fs.readFileSync(pidsFile, 'utf8'));
  const window = { close: () => new Promise(() => {}), kill: () => { try { process.kill(-pids.leader, 'SIGKILL'); } catch (_) { /* gone */ } } };
  return { root, window, pids };
}
const alive = (pid) => { try { process.kill(pid, 0); } catch (_) { return false; } try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return true; } };
const until = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end && !fn();) await new Promise((r) => setTimeout(r, 50)); return fn(); };
const cleanUp = (s) => { for (const pid of Object.values(s.pids)) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } } };

test('the whole run\'s time limit is 90 minutes and 5 for each step by default, minutes as given, or none', () => {
  assert.strictEqual(deadline.timeLimitMs('', 1), 95 * 60000);
  assert.strictEqual(deadline.timeLimitMs(undefined, 694), (90 + 5 * 694) * 60000, 'more steps, more time');
  assert.strictEqual(deadline.timeLimitMs('30', 694), 30 * 60000);
  assert.strictEqual(deadline.timeLimitMs('off', 3), null);
  assert.strictEqual(deadline.timeLimitMs('0', 3), null);
  assert.throws(() => deadline.timeLimitMs('soon', 3), /takes a number of minutes, or off, not "soon"/);
  assert.throws(() => deadline.timeLimitMs('-5', 3), /takes a number of minutes/);
  assert.strictEqual(deadline.CLOSE_MS, 60000);
});

test('a closing that ends in time is waited for, its error passed on; one that never ends is not waited for longer than its limit', async () => {
  assert.strictEqual(await deadline.closeWithin(Promise.resolve(), 1000), true);
  const t0 = Date.now();
  assert.strictEqual(await deadline.closeWithin(new Promise(() => {}), 300), false);
  assert.ok(Date.now() - t0 < 3000);
  await assert.rejects(deadline.closeOrStop({ closing: Promise.reject(new Error('could not copy')), ms: 1000 }), /could not copy/);
});

test('a window that never answers the request to close is ended, with the processes the run started, and the run is told in one line', { skip: !GROUPS && 'stands in with process groups' }, async () => {
  const s = await standIn();
  try {
    if (LINUX) assert.deepStrictEqual(deadline.runProcesses(s.root).sort(), [s.pids.leader, s.pids.child, s.pids.away].sort(), 'the run\'s processes, by its folder in their environment');
    const said = [];
    const t0 = Date.now();
    const closed = await deadline.closeOrStop({ closing: s.window.close(), window: s.window, root: s.root, ms: 500, wait: 500, say: (l) => said.push(l) });
    assert.strictEqual(closed, false);
    assert.ok(Date.now() - t0 < 10000, `ended in ${Date.now() - t0} ms`);
    assert.ok(await until(() => !alive(s.pids.leader) && !alive(s.pids.child), 5000), 'the window\'s process group is gone');
    if (LINUX) assert.ok(await until(() => !alive(s.pids.away), 5000), 'and so is the process that left it');
    assert.strictEqual(said.length, 1);
    assert.match(said[0], /^ {2}note {2}the window did not close within 1 s \(a dialog in it may hold it open\); its process group was ended/);
  } finally { cleanUp(s); }
});

/* Runs `body` in a node process of its own, with the stand-in's root and window in `s` and `root`: { code, out, ms }. */
function runScript(body, { ms = 30000 } = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const child = cp.spawn(process.execPath, ['-e', `const deadline = require(${JSON.stringify(DEADLINE)});\n${body}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), ms);
    child.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out, ms: Date.now() - t0 }); });
  });
}

test('a run whose time limit is over while a step never ends says the step, ends its window and its processes, and exits with 1', { skip: !GROUPS && 'stands in with process groups' }, async () => {
  const s = await standIn();
  try {
    const r = await runScript(`const window = { kill: () => { try { process.kill(-${s.pids.leader}, 'SIGKILL'); } catch (_) {} } };
deadline.armTimeLimit({ ms: 800, onExpire: () => deadline.timeIsUp({ ms: 800, step: 'a-step-that-never-ends', window, root: ${JSON.stringify(s.root)}, wait: 500,
  say: (l) => console.log(l), keep: (at) => console.log('kept ' + at) }) });
setInterval(() => {}, 1000);
new Promise(() => {});`);
    assert.strictEqual(r.code, 1, r.out);
    assert.ok(r.ms < 20000, `in ${r.ms} ms`);
    assert.match(r.out, /FAIL {2}the run did not end within its time limit of 1 s \(--time-limit or AGENT_TOWER_CHAT_UI_TIME_LIMIT\): step a-step-that-never-ends was under way/);
    assert.match(r.out, /kept a-step-that-never-ends/, 'run.js is given the step to count it failed and keep the times');
    assert.ok(await until(() => !alive(s.pids.leader) && !alive(s.pids.child), 5000), 'the window is gone');
    if (LINUX) assert.ok(await until(() => !alive(s.pids.away), 5000), 'and the process that left it');
  } finally { cleanUp(s); }
});

test('a process still kept alive after the run ended stops what it started and exits with the run\'s status; one with nothing left exits at once', { skip: !GROUPS && 'stands in with process groups' }, async () => {
  const s = await standIn();
  try {
    const kept = await runScript(`process.exitCode = 0;
setInterval(() => {}, 1000);
deadline.exitWithin({ ms: 800, stop: () => deadline.stopRun({ root: ${JSON.stringify(s.root)}, wait: 500, window: { kill: () => { try { process.kill(-${s.pids.leader}, 'SIGKILL'); } catch (_) {} } } }), say: (l) => console.log(l) });`);
    assert.strictEqual(kept.code, 0, kept.out);
    assert.match(kept.out, /note {2}1 s after the run ended its process was still kept alive by [^\n]*Timeout[^\n]*; what it started is stopped and it exits/);
    assert.ok(await until(() => !alive(s.pids.leader) && !alive(s.pids.child), 5000), 'what the run started is gone');
    const failed = await runScript("process.exitCode = 1; setInterval(() => {}, 1000); deadline.exitWithin({ ms: 500 });");
    assert.strictEqual(failed.code, 1, 'a run that failed still exits with 1');
    const done = await runScript("deadline.exitWithin({ ms: 20000 }); console.log('ended');");
    assert.deepStrictEqual([done.code, done.out.trim()], [0, 'ended']);
    assert.ok(done.ms < 10000, `a process with nothing left is not held for the limit: ${done.ms} ms`);
  } finally { cleanUp(s); }
});
