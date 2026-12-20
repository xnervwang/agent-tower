// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The chat window test runs each step that failed once more, alone with the steps it needs, in a window of its own
 * (lib/reruns.js), and sorts the failures into those that passed alone and those that fail alone too; a step it could
 * not run alone is said apart. Its exit status then follows only what failed alone or was not run alone.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const reruns = require('./lib/reruns');

const RUN_JS = fs.readFileSync(path.join(__dirname, 'run.js'), 'utf8');
const SUMMARY = /^(?:VS Code window|look run): \d+ passed/;
const summary = (p, f, s) => `\nVS Code window: ${p} passed, ${f} failed, ${s} skipped; screenshots in /out/shots`;

test('the summary line of a run is read, the last one if it has several', () => {
  assert.deepStrictEqual(reruns.summaryOf(`  step  a\n  ok    x${summary(12, 0, 1)}\n`), { passed: 12, failed: 0, skipped: 1 });
  assert.deepStrictEqual(reruns.summaryOf('VS Code window: 0 passed, 0 failed, 0 skipped; nothing to run\nVS Code window: 3 passed, 2 failed, 0 skipped; x'),
    { passed: 3, failed: 2, skipped: 0 });
  assert.strictEqual(reruns.summaryOf('  step  a\n  ok    x\n'), null);
  assert.strictEqual(reruns.firstFail('  ok    a\n  FAIL  b breaks: {"x":1}\n  FAIL  c\n'), 'b breaks: {"x":1}');
});

test('a step runs alone with the run\'s own options, its own results folder, the package and VS Code of the run, and no reruns of its own', () => {
  const argv = ['--local', '--vscode', '/a/code', '--out', '/o', '--shard', '2/6', '--shard-times', '/t', '--reruns', '5', '--backend', 'fake',
    '--restricted', '--plan', '--within', '30', '--vsix', '/old.vsix'];
  assert.deepStrictEqual(reruns.argsFor(argv, { out: '/o/rerun/01-x', vsix: '/v.vsix', exe: '/b/code' }),
    ['--local', '--backend', 'fake', '--restricted', '--out', '/o/rerun/01-x', '--vsix', '/v.vsix', '--vscode', '/b/code', '--reruns', '0']);
  assert.deepStrictEqual(reruns.argsFor(['--out', '/o'], { out: '/r', vsix: '/v.vsix', exe: '' }), ['--out', '/r', '--vsix', '/v.vsix', '--reruns', '0']);
  const p = reruns.pattern('a.b+c');
  assert.strictEqual(p, '^a\\.b\\+c$');
  assert.deepStrictEqual([new RegExp(p).test('a.b+c'), new RegExp(p).test('aXb+c'), new RegExp(p).test('a.b+cd')], [true, false, false]);
});

test('a step alone runs in a process of its own, with its pattern and no shard, what it prints kept in a file beside its folder', async () => {
  const env = reruns.envFor({ PATH: '/bin', AGENT_TOWER_CHAT_UI_STEPS: '^x', AGENT_TOWER_CHAT_UI_SHARD: '2/6', AGENT_TOWER_CHAT_UI_SHARD_TIMES: '/t' }, 'cc-probe');
  assert.deepStrictEqual(env, { PATH: '/bin', AGENT_TOWER_CHAT_UI_STEPS: '^cc-probe$' });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chat-reruns-'));
  const script = path.join(dir, 'stand-in.js');
  fs.writeFileSync(script, [
    "const [mode] = process.argv.slice(2);",
    "console.log('  step  ' + process.env.AGENT_TOWER_CHAT_UI_STEPS);",
    "if (mode === 'hang') setInterval(() => {}, 1000);",
    "else { console.log('  ok    a'); console.log('\\nVS Code window: 1 passed, 0 failed, 0 skipped; x'); }",
  ].join('\n'));
  const ran = await reruns.spawnRun({ script, args: ['pass'], env: { ...process.env, AGENT_TOWER_CHAT_UI_STEPS: '^y$' }, dir: path.join(dir, 'rerun', '01-y') });
  assert.deepStrictEqual([ran.status, ran.file, reruns.summaryOf(ran.text), /^ {2}step {2}\^y\$$/m.test(ran.text), fs.readFileSync(ran.file, 'utf8') === ran.text],
    [0, path.join(dir, 'rerun', '01-y.txt'), { passed: 1, failed: 0, skipped: 0 }, true, true]);
  const stopped = await reruns.spawnRun({ script, args: ['hang'], env: process.env, dir: path.join(dir, 'rerun', '02-z'), limitMs: 300 });
  assert.deepStrictEqual([stopped.status, reruns.summaryOf(stopped.text)], [null, null]);
});

test('the failed steps run alone in their order, up to the limit, and are sorted by what happened alone', async () => {
  const failed = new Map([['start', 1], ['x', 2], ['y', 1], ['gone', 1], ['crash', 4], ['z', 3], ['w', 1]]);
  const calls = [];
  const spawnOne = async (step, n, dir) => {
    calls.push([step, n, path.basename(dir)]);
    if (step === 'x') return { status: 0, text: `  step  x${summary(5, 0, 0)}` };
    if (step === 'y') return { status: 1, text: `  step  y\n  FAIL  y breaks: detail${summary(3, 1, 0)}` };
    if (step === 'gone') return { status: 1, text: `  step  gone${summary(4, 0, 0)}` };
    if (step === 'crash') throw new Error('no node');
    return { status: 0, text: '' };
  };
  const got = await reruns.rerunAll({ failed, limit: 4, out: '/o', spawnOne });
  assert.deepStrictEqual(calls, [['x', 1, '01-x'], ['y', 2, '02-y'], ['gone', 3, '03-gone'], ['crash', 4, '04-crash']]);
  assert.deepStrictEqual(got.passedAlone.map((r) => [r.step, r.failedInRun, r.alone]), [['x', 2, { passed: 5, failed: 0, skipped: 0 }]]);
  assert.deepStrictEqual(got.failsAlone.map((r) => [r.step, r.why]), [
    ['y', '1 failed alone; first: y breaks: detail'],
    ['gone', 'it ended with exit status 1 although none of its checks failed'],
    ['crash', 'it could not be started: no node']]);
  assert.deepStrictEqual(got.notRerun.map((r) => [r.step, r.why]), [
    ['start', 'it failed before the first step, which cannot run alone'],
    ['z', 'more than 4 steps failed, and only the first 4 run alone'],
    ['w', 'more than 4 steps failed, and only the first 4 run alone']]);
  const cut = await reruns.rerunAll({ failed: new Map([['v', 1]]), limit: 4, out: '/o', spawnOne: async () => ({ status: null, text: '  step  v\n  ok    a\n' }) });
  assert.deepStrictEqual(cut.failsAlone.map((r) => r.why), ['it ended before its summary line']);
  const empty = await reruns.rerunAll({ failed: new Map([['v', 1]]), limit: 4, out: '/o', spawnOne: async () => ({ status: 0, text: summary(0, 0, 0) }) });
  assert.deepStrictEqual([empty.passedAlone, empty.notRerun.map((r) => r.why)], [[], ['alone it ran no check']]);
});

test('only what failed alone, or could not run alone, fails the run', () => {
  const one = { step: 'x', failedInRun: 1, alone: { passed: 1, failed: 0, skipped: 0 }, file: '/o/rerun/01-x.txt' };
  assert.strictEqual(reruns.exitCode({ passedAlone: [one], failsAlone: [], notRerun: [] }), 0);
  assert.strictEqual(reruns.exitCode({ passedAlone: [], failsAlone: [], notRerun: [] }), 0);
  assert.strictEqual(reruns.exitCode({ passedAlone: [one], failsAlone: [{ ...one, why: 'w' }], notRerun: [] }), 1);
  assert.strictEqual(reruns.exitCode({ passedAlone: [], failsAlone: [], notRerun: [{ step: 'start', failedInRun: 1, why: 'w' }] }), 1);
});

test('the report names each kind apart, with no FAIL line and no summary line of a run', () => {
  const got = { passedAlone: [{ step: 'x', failedInRun: 2, alone: { passed: 5, failed: 0, skipped: 0 }, file: '/o/rerun/01-x.txt' }],
    failsAlone: [{ step: 'y', failedInRun: 1, why: '1 failed alone; first: y breaks', file: '/o/rerun/02-y.txt' }],
    notRerun: [{ step: 'start', failedInRun: 1, why: 'it failed before the first step, which cannot run alone' }] };
  const lines = reruns.lines(got, { out: '/o' });
  assert.ok(lines.some((l) => /^ {2}rerun {2}passed alone: x \(2 checks failed in the run; alone 5 passed\), \/o\/rerun\/01-x\.txt$/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /^ {2}rerun {2}fails alone: y \(1 failed alone; first: y breaks\), \/o\/rerun\/02-y\.txt$/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /^ {2}rerun {2}not run alone: start \(it failed before the first step, which cannot run alone\)$/.test(l)), lines.join('\n'));
  assert.deepStrictEqual(lines.filter((l) => /^ {2}FAIL /.test(l) || SUMMARY.test(l)), []);
  assert.strictEqual(lines[lines.length - 1], 'VS Code window after the reruns: 1 passed alone, 1 fails alone, 1 not run alone');
});

test('run.js records its step times, takes --shard, and runs the failed steps alone after its summary', () => {
  assert.match(RUN_JS, /flag\('--shard', process\.env\.AGENT_TOWER_CHAT_UI_SHARD \|\| ''\)/);
  assert.match(RUN_JS, /flag\('--reruns', /);
  assert.match(RUN_JS, /shards\.pick\(/);
  assert.match(RUN_JS, /path\.join\(OUT, shards\.RECORD\)/);
  assert.match(RUN_JS, /reruns\.rerunAll\(/);
  assert.match(RUN_JS, /reruns\.spawnRun\(\{ script: __filename, dir, env: reruns\.envFor\(process\.env, name\),/);
  assert.match(RUN_JS, /\nmain\(\)\.then\(afterRun\)/);
});
