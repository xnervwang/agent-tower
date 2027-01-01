// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * After the window test's summary line, test/vscode/run.js runs each step with a failed check once more alone
 * (test/vscode/lib/reruns.js): run.js again with the step in AGENT_TOWER_UI_STEPS, the run's options and VS Code, a
 * results folder of its own and no reruns, and then lists the steps as passed alone, failing alone or not run alone,
 * also in <out>/reruns.json. The run's exit status stays its own. Nothing here opens a window: a stand-in for run.js
 * prints what a step alone would.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const reruns = require(path.join(root, 'test', 'vscode', 'lib', 'reruns.js'));
  const { SUMMARY } = require(path.join(root, 'test', 'vscode', 'lib', 'stage.js'));
  const { annotations } = require(path.join(root, 'test', 'vscode', 'annotate.js'));
  const summary = (p, f, n, label = 'VS Code window') => `\n${label}: ${p} passed, ${f} failed, ${n} notes; screenshots in /out/shots`;

  eq([reruns.summaryOf(`── a\n  ok    x${summary(12, 0, 1)}\n`), reruns.summaryOf(`VS Code window: 0 passed, 0 failed, 1 notes; nothing to run${summary(3, 2, 0, 'look run')}`),
    reruns.summaryOf('── a\n  ok    x\n'), reruns.summaryOf('VS Code window: 1 passed, 0 failed, 0 skipped; x')],
  [{ passed: 12, failed: 0, notes: 1 }, { passed: 3, failed: 2, notes: 0 }, null, null],
  'the window test\'s summary line is read, the last one of several and a look run\'s too, and the chat window test\'s is not');

  const argv = ['core.vsix', '--local', '--vscode', '/a/code', '--out', '/o', '--shard', '2/6', '--shard-times', '/t', '--reruns', '5', '--look',
    '--corpus', '/c', '--plan', '--within', '30'];
  eq([reruns.argsFor(argv, { out: '/o/rerun/01-x', exe: '/b/code' }), reruns.argsFor(['v.vsix', '--out', '/o'], { out: '/r', exe: '' })],
    [['core.vsix', '--local', '--look', '--corpus', '/c', '--out', '/o/rerun/01-x', '--vscode', '/b/code', '--reruns', '0'], ['v.vsix', '--out', '/r', '--reruns', '0']],
    'a step runs alone on the run\'s .vsix with its options, --look and the corpus among them, its own results folder, the VS Code of the run, no shard and no reruns');
  eq(reruns.envFor({ PATH: '/bin', AGENT_TOWER_UI_STEPS: '^x', AGENT_TOWER_UI_SHARD: '2/6', AGENT_TOWER_UI_SHARD_TIMES: '/t', AGENT_TOWER_UI_RERUNS: '3', CI: 'true' }, 'a.b+c'),
    { PATH: '/bin', AGENT_TOWER_UI_STEPS: '^a\\.b\\+c$', CI: 'true' }, 'and with AGENT_TOWER_UI_STEPS naming that step alone, and no shard and no reruns in its environment');

  /* A stand-in for run.js: it writes down its command line and AGENT_TOWER_UI_STEPS, and prints what the step named
     there does alone. */
  const dir = tmp('window-reruns');
  const script = path.join(dir, 'stand-in.js');
  fs.writeFileSync(script, [
    "const fs = require('fs'), path = require('path');",
    "const a = process.argv.slice(2), out = a[a.indexOf('--out') + 1];",
    "fs.mkdirSync(out, { recursive: true });",
    "fs.writeFileSync(path.join(out, 'called.json'), JSON.stringify({ args: a, steps: process.env.AGENT_TOWER_UI_STEPS, rerunsEnv: process.env.AGENT_TOWER_UI_RERUNS || '' }));",
    "const step = process.env.AGENT_TOWER_UI_STEPS.slice(1, -1), label = a.includes('--look') ? 'look run' : 'VS Code window';",
    "console.log('── ' + step);",
    "if (step === 'flaky') { console.log('  ok    a'); console.log('  ok    b'); console.log('\\n' + label + ': 2 passed, 0 failed, 0 notes; x'); }",
    "else if (step === 'broken') { console.log('  FAIL  broken: still'); console.log('\\n' + label + ': 1 passed, 1 failed, 0 notes; x'); process.exitCode = 1; }",
    "else if (step === 'gone') process.exit(1);",
    "else { console.log('\\n' + label + ': 0 passed, 0 failed, 1 notes; nothing to run'); }",
  ].join('\n'));
  const out = path.join(dir, 'out');
  fs.mkdirSync(out, { recursive: true });
  const said = [];
  const failed = new Map([['start', 1], ['flaky', 2], ['broken', 1], ['gone', 3], ['empty', 1], ['late', 1]]);
  const got = await reruns.afterStage({ failed, limit: 4, argv: ['core.vsix', '--local', '--look', '--out', out, '--reruns', '4'], out, exe: '/b/code', script,
    env: { ...process.env, AGENT_TOWER_UI_RERUNS: '4' }, look: true, say: (l) => said.push(l) });
  const called = (n, step) => JSON.parse(fs.readFileSync(path.join(out, 'rerun', `${n}-${step}`, 'called.json'), 'utf8'));
  eq(['flaky', 'broken', 'gone', 'empty'].map((s, i) => called(`0${i + 1}`, s)).map((c) => [c.steps, c.args.join(' '), c.rerunsEnv]),
    ['flaky', 'broken', 'gone', 'empty'].map((s, i) => [`^${s}$`, `core.vsix --local --look --out ${path.join(out, 'rerun', `0${i + 1}-${s}`)} --vscode /b/code --reruns 0`, '']),
    'the failed steps run alone in the order they failed, up to the limit, each as run.js with its own pattern, the run\'s options and its own results folder');
  eq([got.passedAlone.map((r) => [r.step, r.failedInRun, r.alone]), got.failsAlone.map((r) => [r.step, r.why]), got.notRerun.map((r) => [r.step, r.why])],
    [[['flaky', 2, { passed: 2, failed: 0, notes: 0 }]],
      [['broken', '1 failed alone; first: broken: still'], ['gone', 'it ended before its summary line']],
      [['start', 'it failed before the first step, which cannot run alone'], ['empty', 'alone it ran no check'],
        ['late', 'more than 4 steps failed, and only the first 4 run alone']]],
    'they are sorted by what they did alone: passed alone, failing alone, or not run alone');
  eq(JSON.parse(fs.readFileSync(path.join(out, 'reruns.json'), 'utf8')), JSON.parse(JSON.stringify(got)), 'and the same is written to <out>/reruns.json');
  const flakyText = fs.readFileSync(path.join(out, 'rerun', '01-flaky.txt'), 'utf8');
  eq([got.passedAlone[0].file, /^look run: 2 passed/m.test(flakyText)], [path.join(out, 'rerun', '01-flaky.txt'), true], 'what a step alone printed is kept beside its results folder');
  const tail = said.slice(said.indexOf('') + 1);
  eq([tail[0].startsWith('  rerun  flaky runs alone (1 of 4)'), said.some((l) => /^ {2}rerun {2}passed alone: flaky \(2 checks failed in the run; alone 2 passed\), /.test(l)),
    said.some((l) => /^ {2}rerun {2}fails alone: broken \(1 failed alone; first: broken: still\), /.test(l)), said.some((l) => /^ {2}rerun {2}not run alone: empty \(alone it ran no check\), /.test(l)),
    said[said.length - 1]], [true, true, true, true, 'look run after the reruns: 1 passed alone, 2 fails alone, 3 not run alone'],
  'after a blank line the report names each step and its kind, and its last line counts each kind, as the look run says it');
  eq([said.filter((l) => /^ {2}FAIL /.test(l) || SUMMARY.test(l)), annotations(`── x\n  FAIL  y${summary(1, 1, 0)}\n${said.join('\n')}`, 'core')],
    [[], ['::error title=core failed::x: y']], 'with no FAIL line and no summary line of a run, so the job\'s annotations stay those of the run');
  eq(reruns.lines({ passedAlone: [], failsAlone: [], notRerun: [] }, { out: '/o' }).slice(-1), ['VS Code window after the reruns: 0 passed alone, 0 fails alone, 0 not run alone'],
    'without --look the last line starts as the window test\'s summary line does');

  /* A step that alone prints none of its own checks under its head, only those of the step it needs before it. */
  const needs = await reruns.rerunAll({ failed: new Map([['needy', 1], ['mine', 1]]), limit: 4, out,
    spawnOne: async (step) => ({ status: 0, text: step === 'needy' ? `── first-start\n  ok    a\n\n── needy${summary(1, 0, 0)}` : `── mine\n  ok    a${summary(1, 0, 0)}` }) });
  eq([needs.passedAlone.map((r) => r.step), needs.notRerun.map((r) => [r.step, r.why])],
    [['mine'], [['needy', 'alone it ran no check of its own; the 1 check that passed came from the steps it needs']]],
    'a step passes alone only by a check under its own head, not by those of the step it needs');

  const none = tmp('window-reruns-none');
  const off = await reruns.afterStage({ failed: new Map([['x', 1]]), limit: 0, argv: [], out: none, exe: '', script, say: () => { throw new Error('said something'); } });
  const clean = await reruns.afterStage({ failed: new Map(), limit: 10, argv: [], out: none, exe: '', script, say: () => { throw new Error('said something'); } });
  eq([off, clean, fs.readdirSync(none)], [null, null, []], 'with --reruns 0, or with no failed step, nothing runs alone and nothing is written');

  const run = fs.readFileSync(path.join(root, 'test', 'vscode', 'run.js'), 'utf8');
  const at = (re) => { const m = re.exec(run); return m ? m.index : -1; };
  const stageAt = at(/process\.exitCode = await windowStage\(__filename, \['--stage', 'test'[^\n]*\n[^\n]*shots: path\.join\(out, 'shots'\), failed, live: LIVE \}\);/);
  const afterAt = at(/await reruns\.afterStage\(\{ failed, limit: SEGMENT && SEGMENT\.alone \? 0 : Number\(RERUNS\), argv: ARGV, out, exe, script: __filename, look: LOOK,/);
  const rootAt = at(/fs\.rmSync\(root, \{ recursive: true, force: true \}\);\n\}/);
  eq([stageAt > 0 && stageAt < afterAt && afterAt < rootAt, /const RERUNS = flag\('--reruns', process\.env\.AGENT_TOWER_UI_RERUNS \|\| '10'\);/.test(run),
    /\}\)\(\);\n[^\n]*\nconst ARGV = \[\.\.\.args\];\nconst CORPUS = corpusHome\.given\(args\);/.test(run), /process\.exitCode = [^\n]*afterStage|exitCode\(got\)/.test(run)],
  [true, true, true, false],
  'run.js runs the failed steps alone after its window stage and before its temporary root goes, takes --reruns or AGENT_TOWER_UI_RERUNS (10), gives them the command line with a segment\'s options, and leaves its exit status to its own steps');
};
