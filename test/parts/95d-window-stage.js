// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How test/vscode/run.js ends: its window stage, run as a child (test/vscode/lib/stage.js), fails the run when it ends
 * before its summary line, whatever its exit status, and names the step it was in; it counts the FAIL lines of each
 * step, that one among them, for run.js to run those steps alone; a step pattern that picks none of
 * ui.js's steps runs nothing and passes, with its summary line. Also that ui.js's run does not end the window stage's
 * Node before that line, by waiting on nothing but an unreferenced timer once its last window has closed (lib/window.js
 * every()), and that it puts VS Code's request limit back when first-start left it raised.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const vscode = path.join(root, 'test', 'vscode');
  const { annotations } = require(path.join(vscode, 'annotate.js'));
  const dir = tmp('window-stage');
  const node = (args, opts = {}) => cp.spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 60000, ...opts });

  /* windowStage() on a stand-in child, in a Node of its own so that what it prints stays out of this suite's output. */
  const stage = (name, body) => {
    const child = path.join(dir, `${name}.js`);
    fs.writeFileSync(child, body);
    const r = node(['-e', `require(${JSON.stringify(path.join(vscode, 'lib', 'stage.js'))}).windowStage(${JSON.stringify(child)}, [], { label: 'VS Code window', shots: '/s' })
      .then((code) => { process.exitCode = code; });`]);
    return { status: r.status, lines: r.stdout.split('\n').filter(Boolean) };
  };
  const SAY = (lines) => `console.log(${JSON.stringify(lines.join('\n'))});`;
  const steps = ['── a', '  ok    one', '  note  two', '── b', '  ok    three'];
  const cut = (how) => `  FAIL  the window stage ran to its end: it stopped in step b, before its summary line, with ${how}`;
  const after = 'VS Code window: 2 passed, 1 failed, 1 notes; screenshots in /s';

  const quiet = stage('quiet', SAY(steps));
  eq(quiet, { status: 1, lines: [...steps, cut('exit status 0'), after] },
    'a window stage that exits with 0 before its summary line fails the run, with a FAIL line naming the step it was in and the summary line after it');
  eq(annotations(quiet.lines.join('\n'), 'core'), [`::error title=core failed::b: ${cut('exit status 0').slice(8)}`],
    'and the job\'s annotations give that FAIL line under the step');
  const drained = stage('drained', `${SAY(steps)} (async () => { await new Promise((r) => setTimeout(r, 500).unref()); console.log('VS Code window: 2 passed, 0 failed, 1 notes'); })();`);
  eq(drained, { status: 1, lines: [...steps, cut('exit status 0'), after] },
    'so does one whose Node ends on its own while it waits on nothing but an unreferenced timer');
  /* Windows has no signals: a Node that kills itself so is terminated with exit code 1, and its parent is told that
     code and no signal. */
  const killed = process.platform === 'win32' ? 'exit status 1' : 'signal SIGKILL';
  eq(stage('killed', `${SAY(steps)} process.kill(process.pid, 'SIGKILL');`), { status: 1, lines: [...steps, cut(killed), after] }, 'and one that is killed');
  eq(stage('silent', 'process.exitCode = 0;'), { status: 1, lines: ['  FAIL  the window stage ran to its end: it stopped before its first step, before its summary line, with exit status 0',
    'VS Code window: 0 passed, 1 failed, 0 notes; screenshots in /s'] }, 'and one that printed nothing');
  const done = [...steps, 'VS Code window: 2 passed, 0 failed, 1 notes; screenshots in /x'];
  eq([stage('passed', SAY(done)), stage('failed', `${SAY(done)} process.exitCode = 1;`)], [{ status: 0, lines: done }, { status: 1, lines: done }],
    'a window stage that prints its summary line ends the run with its own verdict, and nothing is added');

  /* The failed checks of each step, as windowStage() fills a Map it is given. */
  const counted = (name, body) => {
    const child = path.join(dir, `${name}.js`);
    fs.writeFileSync(child, body);
    const r = node(['-e', `const failed = new Map(); require(${JSON.stringify(path.join(vscode, 'lib', 'stage.js'))}).windowStage(${JSON.stringify(child)}, [], { label: 'VS Code window', shots: '/s', failed })
      .then((code) => { console.log('failed ' + JSON.stringify([...failed])); process.exitCode = code; });`]);
    return [r.status, (r.stdout.split('\n').find((l) => l.startsWith('failed ')) || '').slice(7)];
  };
  const failing = ['  FAIL  early', '── a', '  ok    one', '  FAIL  two', '── b', '  FAIL  three', '  note  four', '  FAIL  five', '── c', '  ok    six'];
  eq(counted('counted', `${SAY([...failing, 'VS Code window: 2 passed, 4 failed, 1 notes; x'])} process.exitCode = 1;`), [1, JSON.stringify([['start', 1], ['a', 1], ['b', 2]])],
    'each FAIL line is counted under the step it came in, one before the first step under start, in the order the steps first failed');
  eq(counted('counted-cut', SAY(failing.slice(1))), [1, JSON.stringify([['a', 1], ['b', 2], ['c', 1]])],
    'and the FAIL line added for a window stage that stopped short is counted under the step it stopped in');
  eq(counted('counted-none', SAY(done)), [0, '[]'], 'a run with no FAIL line leaves the Map empty');

  /* run.js itself, with a pattern that picks none of ui.js's steps: no window, and no VS Code fetched. */
  const env = { ...process.env, AGENT_TOWER_UI_STEPS: '^(no-such-step)$', HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9' };
  delete env.CI;
  const none = node([path.join(vscode, 'run.js'), path.join(root, 'package.json'), '--local'], { env, cwd: dir });
  eq([none.status, none.stdout.split('\n').filter(Boolean), annotations(none.stdout, 'core').length > 0],
    [1, ['  note  AGENT_TOWER_UI_STEPS (^(no-such-step)$) picks none of the window test\'s steps; nothing to run',
      '  FAIL  AGENT_TOWER_UI_STEPS (^(no-such-step)$) picks no step of either window: none of the core window\'s or the chat page window\'s steps match it',
      'VS Code window: 0 passed, 1 failed, 1 notes; nothing to run'], true],
    'run.js with a step pattern that picks no step of either window opens no window, prints its summary line and fails, and its annotations report it');
  const run = fs.readFileSync(path.join(vscode, 'run.js'), 'utf8');
  eq([/process\.exitCode = await windowStage\(__filename, \['--stage', 'test'/.test(run), /spawnSync\(process\.execPath/.test(run)], [true, false],
    'run.js runs its window stage through windowStage(), so that the stage\'s exit status alone does not pass the run');

  /* every(): a loop whose wait does not keep Node running, stopped at once. */
  const loop = (body) => node(['-e', `const { every } = require(${JSON.stringify(path.join(vscode, 'lib', 'window.js'))}); ${body}`], { timeout: 20000 });
  const stopped = loop("let n = 0; const l = every(async () => { n++; }, 500); setTimeout(async () => { await l.stop(); console.log('stopped ' + (n > 0)); }, 50);");
  const busy = loop("const l = every(() => new Promise((r) => setTimeout(r, 200)), 500); setTimeout(async () => { await l.stop(); console.log('stopped'); }, 50);");
  const left = loop('every(async () => {}, 500);');
  eq([stopped.status, stopped.stdout.trim(), busy.stdout.trim(), left.status, left.signal], [0, 'stopped true', 'stopped', 0, null],
    'every() calls its function and ends its wait when stopped, with nothing else keeping Node running, also when stopped in a call; a loop left running does not keep Node running');
  const ui = fs.readFileSync(path.join(vscode, 'ui.js'), 'utf8');
  eq([/const agentHostWatch = win\.every\(clearAgentHostNotice, \d+\);/.test(ui), /\n  await agentHostWatch\.stop\(\);\n/.test(ui), /agentHostWatching/.test(ui)], [true, true, false],
    'ui.js clears VS Code\'s Agent Host notice in such a loop and stops it at the end of the run, after its last window has closed');

  /* putBackLimit(): the request limit first-start raises, put back as VS Code ships it. */
  const { putBackLimit } = require(path.join(vscode, 'ui.js'));
  const app = tmp('app-root');
  const sw = path.join(app, 'out', 'vs', 'workbench', 'contrib', 'webview', 'browser', 'pre', 'service-worker.js');
  fs.mkdirSync(path.dirname(sw), { recursive: true });
  const limited = (n) => `a,maxActiveHostResourceResponseBodies=${n},b`;
  const said = [];
  const back = (n) => { fs.writeFileSync(sw, limited(n)); const r = putBackLimit(app, (m) => said.push(m), 'when this run ended'); return [r, fs.readFileSync(sw, 'utf8')]; };
  eq([back(1000000), said], [[true, limited(32)], ['VS Code\'s service-worker.js had the request limit at 1000000 when this run ended; put back to 32']],
    'a request limit left at 1000000 is put back to 32, with a note');
  said.length = 0;
  eq([back(32), back(64), putBackLimit(path.join(app, 'none'), (m) => said.push(m), 'x'), putBackLimit('', (m) => said.push(m), 'x'), said],
    [[false, limited(32)], [false, limited(64)], false, false, []], 'any other limit, a missing file and an unknown VS Code are left alone');
  const at = (s) => ui.indexOf(s);
  eq([at("await open('alone', []);") < at("putBackLimit(appRoot, note, 'from an earlier run');"), at("putBackLimit(appRoot, note, 'from an earlier run');") < at("await open('main', [SOURCE]"),
    /try \{ return await windows\(o, used\); \} finally \{ putBackLimit\(used\.appRoot, o\.note, 'when this run ended'\); \}/.test(ui)], [true, true, true],
    'ui.js puts it back before its main window opens, for a VS Code a killed run left raised, and as its run ends, however that ends');
};
