// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time limits of test/vscode/run.js (lib/time-limit.js, with the chat window test's chat/lib/run-deadline.js),
 * against stand-ins as test/vscode/chat/run-deadline.test.js has them. The window stage's stand-in prints a step that
 * never ends, with a process under it that, like VS Code, shrugs off SIGTERM, and a process of the run that has left
 * its tree. When the run's time is up the run says that step was under way, ends the child with every process under it
 * (on Linux the one that left too, by the run's folder in its environment), says no more of the child's end and exits
 * with 1. A window that never answers the request to close is ended with every process under it, and the run is told in
 * one line. Also the default limit and how run.js, ui.js and lib/window.js are wired to these.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, note }) => {
  const vscode = path.join(root, 'test', 'vscode');
  const TL = path.join(vscode, 'lib', 'time-limit.js'), STAGE = path.join(vscode, 'lib', 'stage.js');
  const deadline = require(path.join(vscode, 'chat', 'lib', 'run-deadline.js'));
  const tl = require(TL);
  const LINUX = process.platform === 'linux';

  eq([tl.limitMs('', 1), tl.limitMs(undefined, 111), tl.limitMs('8', 3), tl.limitMs('off', 3), tl.limitMs('0', 3)], [32 * 60000, (30 + 2 * 111) * 60000, 8 * 60000, null, null],
    'a run\'s time limit is 30 minutes and 2 for each step it takes by default, the minutes given, or none');
  let refused = '';
  try { tl.limitMs('soon', 3); } catch (e) { refused = e.message; }
  eq(refused, '--time-limit (or AGENT_TOWER_UI_TIME_LIMIT) takes a number of minutes, or off, not "soon"', 'and a value that is neither is refused, naming the option');

  const listing = () => '    1     0\n   10     1\n   11    10\n   12    11\n   13    10\n   20     1\n   21    20\n';
  eq([deadline.processTree(10, { list: listing, platform: 'linux' }), deadline.processTree(10, { list: () => { throw new Error('no ps'); }, platform: 'darwin' }),
    deadline.processTree(10, { platform: 'win32' }), deadline.processTree(0)], [[10, 11, 13, 12], [10], [10], []],
  'a process tree is the process and every process under it, its children\'s children too, as ps lists them; the process alone when ps cannot be read or on Windows');

  const src = (f) => fs.readFileSync(path.join(vscode, f), 'utf8');
  const run = src('run.js'), ui = src('ui.js'), win = src(path.join('lib', 'window.js'));
  const at = (s) => run.indexOf(s);
  eq([at('const limit = timeLimit.arm({ ms: timeLimit.limitMs(TIME_LIMIT, count), live: LIVE });') > 0
    && at('const limit = timeLimit.arm(') < at("require('@vscode/test-electron')"),
  /failed, live: LIVE \}\);\n {2}limit\.disarm\(\);/.test(run), /\.finally\(\(\) => deadline\.exitWithin\(/.test(run),
  /const TIME_LIMIT = flag\('--time-limit', process\.env\.AGENT_TOWER_UI_TIME_LIMIT \|\| ''\);/.test(run)], [true, true, true, true],
  'run.js arms the limit for the steps it picks before it fetches VS Code, gives the window stage the handle it ends, disarms it once the stage is over, and exits a process kept alive after its end');
  eq([/await deadline\.closeOrStop\(\{ closing: closing\.close\(\), window: closing, root,/.test(ui), /const kill = async \(\) => \{ const pids = await stopTree\(proc\.pid\);[^\n]*return pids; \};/.test(win)], [true, true],
    'ui.js closes each window within CLOSE_MS, and the core window ends VS Code as a process tree');

  if (process.platform === 'win32') { note('the stand-ins of the window stage and the window are left out on Windows: they end processes with signals'); return; }
  const dir = tmp('window-time-limit');
  const home = path.join(dir, 'home');
  fs.mkdirSync(home);
  const pidsFile = path.join(dir, 'pids.json');
  const stay = "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);";
  const alive = (pid) => { try { process.kill(pid, 0); } catch (_) { return false; } try { const s = fs.readFileSync(`/proc/${pid}/stat`, 'latin1'); return s.slice(s.lastIndexOf(')') + 2)[0] !== 'Z'; } catch (_) { return true; } };
  const until = async (fn, ms) => { for (const end = Date.now() + ms; Date.now() < end && !fn();) await new Promise((r) => setTimeout(r, 50)); return fn(); };
  const end = (pids) => { for (const pid of pids) { try { process.kill(pid, 'SIGKILL'); } catch (_) { /* gone */ } } };
  /* A process of the run that has left the tree: started by a process that has ended, with the run's home folder. */
  const leftBody = `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(stay)}], { stdio: 'ignore', detached: true, env: { ...process.env, HOME: ${JSON.stringify(home)} } }); c.unref(); console.log(c.pid);`;
  const child = path.join(dir, 'stage.js');
  fs.writeFileSync(child, `const cp = require('child_process');
console.log('── a\\n  ok    one\\n── never-ends');
const vscode = cp.spawn(process.execPath, ['-e', ${JSON.stringify(stay)}], { stdio: 'ignore' });
const left = Number(cp.spawnSync(process.execPath, ['-e', ${JSON.stringify(leftBody)}], { encoding: 'utf8' }).stdout.trim());
require('fs').writeFileSync(${JSON.stringify(pidsFile)}, JSON.stringify({ child: process.pid, vscode: vscode.pid, left }));
${stay}`);
  const runner = `const live = { root: ${JSON.stringify(dir)}, child: null, over: false, step: () => 'start' };
require(${JSON.stringify(TL)}).arm({ ms: 2000, live, wait: 500 });
require(${JSON.stringify(STAGE)}).windowStage(${JSON.stringify(child)}, [], { label: 'VS Code window', shots: '/s', live })
  .then((code) => { console.log('the stage ended with ' + code); process.exitCode = code; });`;
  const t0 = Date.now();
  const r = await new Promise((resolve) => {
    const p = cp.spawn(process.execPath, ['-e', runner], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    const timer = setTimeout(() => p.kill('SIGKILL'), 30000);
    p.on('close', (code, signal) => { clearTimeout(timer); resolve({ code, signal, out }); });
  });
  const pids = fs.existsSync(pidsFile) ? JSON.parse(fs.readFileSync(pidsFile, 'utf8')) : {};
  try {
    const lines = r.out.split('\n').filter(Boolean);
    eq([r.code, lines.slice(0, 4), (/^ {2}note {2}(\d+) process(es)? of this run ended$/.exec(lines[4] || '') || [])[1] >= (LINUX ? 3 : 2), lines.length, Date.now() - t0 < 20000],
      [1, ['── a', '  ok    one', '── never-ends', '  FAIL  the run did not end within its time limit of 2 s (--time-limit or AGENT_TOWER_UI_TIME_LIMIT): step never-ends was under way; its window and the processes this run started are ended'],
        true, 5, true],
      'a run whose time is up while a step never ends says which step was under way, counts the processes it ended (the child\'s tree, and on Linux the one that left it), prints no summary line and no more of the stage\'s end, and exits with 1');
    eq([await until(() => !!pids.child && !alive(pids.child) && !alive(pids.vscode), 5000)], [true],
      'the window stage\'s child is ended with the process under it that shrugs off SIGTERM, as VS Code\'s are in the core window test');
    if (LINUX) eq(await until(() => !!pids.left && !alive(pids.left), 5000), true, 'and on Linux the process of the run that has left its tree, by the run\'s folder in its environment');
  } finally { end(Object.values(pids)); }

  /* The window: a process in this process's group, as the core window's VS Code is, with a child, both shrugging off
     SIGTERM, which never answers the request to close. */
  const leader = cp.spawn(process.execPath, ['-e', `${stay} const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(stay)}], { stdio: 'ignore' }); console.log(c.pid);`], { stdio: ['ignore', 'pipe', 'ignore'] });
  const under = await new Promise((resolve) => { let t = ''; leader.stdout.on('data', (d) => { t += d; if (/\n/.test(t)) resolve(Number(t.trim())); }); setTimeout(() => resolve(0), 10000); });
  try {
    const said = [];
    const window = { close: () => new Promise(() => {}), kill: () => deadline.stopTree(leader.pid) };
    const t1 = Date.now();
    const closed = await deadline.closeOrStop({ closing: window.close(), window, root: tmp('no-run'), ms: 500, wait: 500, ended: 'VS Code was ended with every process under it', say: (l) => said.push(l) });
    eq([closed, Date.now() - t1 < 10000, await until(() => !alive(leader.pid) && !!under && !alive(under), 5000), said.length, said[0]],
      [false, true, true, 1, '  note  the window did not close within 1 s (a dialog in it may hold it open); VS Code was ended with every process under it'],
      'a window that never answers the request to close is ended within its limit, with every process under it, and the run is told in one line');
  } finally { end([leader.pid, under].filter(Boolean)); }
};
