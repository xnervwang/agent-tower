// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A failed step whose time alone, by the step times, is above ten minutes is not run alone in the run that failed it
 * (test/vscode/chat/lib/reruns.js MOST_ALONE): the chat window test and the core window test leave it in notRerun with
 * what another machine needs to run it alone, and test/vscode/full-plan.js --reruns-from makes those into a plan, a
 * segment a step, marked to run that step alone, which the runners take with --plan-file and --segment and in which they
 * run no failed step alone again. A step with no time runs alone in its run as before. Nothing here opens a window: a
 * stand-in for run.js prints what a step alone would.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const chat = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'reruns.js'));
  const core = require(path.join(root, 'test', 'vscode', 'lib', 'reruns.js'));
  const full = require(path.join(root, 'test', 'vscode', 'lib', 'full-plan.js'));
  const common = require(path.join(root, 'test', 'lib', 'shards.js'));
  const passing = '\nVS Code window: 3 passed, 0 failed, 0 skipped; screenshots in /o/shots';

  const needs = { a: [], b: ['a'], c: ['b', 'x'], d: ['c'] };
  const times = { a: 100, b: 200, c: 300, d: 50 };
  eq([chat.aloneSeconds('b', times, needs), chat.aloneSeconds('d', times, needs), chat.aloneSeconds('c', { ...times, x: 7 }, needs),
    chat.aloneSeconds('x', times, needs), chat.aloneSeconds('a', null, needs), chat.MOST_ALONE, core.aloneSeconds === chat.aloneSeconds],
  [300, 650, 607, null, null, 600, true],
  'a step\'s time alone is its own and that of every step it needs, followed through, one with no time counting nothing; none when the step itself has no time');

  const calls = [];
  /* A step alone passes by a check of its own (chat.ownOf), under its head. */
  const alone = (step) => `  step  ${step}\n  ok    a${passing}`;
  const spawnOne = async (step, n, dir) => { calls.push([step, n, path.basename(dir)]); return { status: 0, text: alone(step) }; };
  const secs = { long: 1290, short: 120, edge: 600 };
  const got = await chat.rerunAll({ failed: new Map([['long', 2], ['unknown', 1], ['short', 1], ['edge', 1]]), limit: 10, out: '/o', spawnOne,
    seconds: (s) => (s in secs ? secs[s] : null), elsewhere: () => ({ runner: 'chat', args: ['--restricted'] }) });
  eq(calls, [['unknown', 1, '01-unknown'], ['short', 2, '02-short'], ['edge', 3, '03-edge']],
    'a step that takes more than ten minutes alone does not run alone in its run; one with no time, one shorter and one of ten minutes do, numbered among themselves');
  eq(got.notRerun, [{ step: 'long', failedInRun: 2, seconds: 1290,
    why: 'about 22 min alone by the step times, more than 10 min: it runs alone on another machine (test/vscode/full-plan.js --reruns-from)',
    elsewhere: { runner: 'chat', args: ['--restricted'], step: 'long', pattern: '^long$', seconds: 1290 } }],
  'it is not run alone, saying why, with what another machine needs to run it alone: the runner, the run\'s own options, its name, its pattern and its time');
  eq([got.passedAlone.map((r) => r.step), chat.exitCode(got)], [['unknown', 'short', 'edge'], 1], 'and until it has run there, the run stays failed');
  const said = chat.lines(got, { out: '/o' });
  eq(said.filter((l) => l.startsWith('  rerun  not run alone: ')),
    ['  rerun  not run alone: long (about 22 min alone by the step times, more than 10 min: it runs alone on another machine (test/vscode/full-plan.js --reruns-from))'],
    'the report says so on its own line');
  const lim = await chat.rerunAll({ failed: new Map([['long', 1], ['p', 1], ['q', 1]]), limit: 1, out: '/o', spawnOne: async (step) => ({ status: 0, text: alone(step) }),
    seconds: (s) => (s === 'long' ? 900 : null) });
  eq([lim.passedAlone.map((r) => r.step), lim.notRerun.map((r) => [r.step, /another machine|more than 1 steps failed/.exec(r.why)[0], !!r.elsewhere])],
    [['p'], [['long', 'another machine', true], ['q', 'more than 1 steps failed', false]]],
    'a step left to another machine takes no place among those the limit lets run alone');
  calls.length = 0;
  await chat.rerunAll({ failed: new Map([['old', 1]]), limit: 10, out: '/o', spawnOne });
  eq(calls.map((c) => c[0]), ['old'], 'with no step times given, every failed step runs alone as before');

  /* The core window test, through a stand-in for run.js that writes down what it was asked to run. */
  const dir = tmp('rerun-elsewhere');
  const script = path.join(dir, 'stand-in.js');
  fs.writeFileSync(script, [
    "const fs = require('fs'), path = require('path');",
    "const a = process.argv.slice(2), out = a[a.indexOf('--out') + 1];",
    "fs.mkdirSync(out, { recursive: true });",
    "fs.writeFileSync(path.join(out, 'called.json'), JSON.stringify({ steps: process.env.AGENT_TOWER_UI_STEPS }));",
    "console.log('── ' + process.env.AGENT_TOWER_UI_STEPS.slice(1, -1)); console.log('  ok    a'); console.log('  ok    b');",
    "console.log('\\nlook run: 2 passed, 0 failed, 0 notes; x');",
  ].join('\n'));
  const out = path.join(dir, 'core');
  fs.mkdirSync(out, { recursive: true });
  const coreGot = await core.afterStage({ failed: new Map([['big', 1], ['small', 2]]), limit: 10, argv: ['core.vsix', '--look', '--out', out], out, exe: '', script,
    look: true, say: () => {}, seconds: (s) => (s === 'big' ? 700 : 30), elsewhere: () => ({ runner: 'core', args: ['--look'] }) });
  const written = JSON.parse(fs.readFileSync(path.join(out, 'reruns.json'), 'utf8'));
  eq([fs.readdirSync(path.join(out, 'rerun')).filter((n) => !n.endsWith('.txt')), coreGot.passedAlone.map((r) => r.step), written.notRerun.map((r) => r.elsewhere)],
    [['01-small'], ['small'], [{ runner: 'core', args: ['--look'], step: 'big', pattern: '^big$', seconds: 700 }]],
    'the core window test runs only the short one alone, and leaves the long one in reruns.json for another machine, with --look for a look run');

  /* A plan of the steps the runs left: from the reruns.json of each segment's results, past their rerun/ folders. */
  const results = path.join(dir, 'results');
  const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(results, rel)), { recursive: true }); fs.writeFileSync(path.join(results, rel), typeof body === 'string' ? body : JSON.stringify(body)); };
  const left = (runner, step, args, seconds) => ({ step, failedInRun: 1, seconds, why: 'w', elsewhere: { runner, args, step, pattern: `^${step}$`, seconds } });
  put('L01/fake/reruns.json', { passedAlone: [], failsAlone: [], notRerun: [{ step: 'start', failedInRun: 1, why: 'w' }, left('chat', 'plain-step', [], 700), left('chat', 'host-mix', [], 1500)] });
  put('L02/fake/reruns.json', { passedAlone: [], failsAlone: [], notRerun: [left('chat', 'plain-step', [], 650), left('chat', 'corpus-two', [], 900), left('chat', 'restricted', ['--restricted'], 800)] });
  put('look/core/reruns.json', { passedAlone: [], failsAlone: [], notRerun: [left('core', 'cx-tl-plan', ['--look'], 1200), left('core', 'sessions-rows', [], 610)] });
  put('look/core/rerun/01-x/reruns.json', { passedAlone: [], failsAlone: [], notRerun: [left('chat', 'not-read', [], 5000)] });
  put('bad/reruns.json', '{ not json');
  const config = { classes: [{ name: 'pool', slots: 2, cannot: ['build-id'] }, { name: 'ec2', slots: 1 }] };
  const p = full.rerunPlan({ os: 'linux', paths: [results], config });
  eq(p.segments.map((s) => [s.name, s.runner, s.kind, s.steps, s.pattern, s.args, s.env, s.seconds, s.tags, s.alone, s.classes]), [
    ['alone-01', 'chat', 'chat', ['host-mix'], '^(host-mix)$', [], { AGENT_TOWER_CHAT_UI_STEPS: '^(host-mix)$' }, 1500, ['build-id'], true, ['ec2']],
    ['alone-02', 'core', 'look', ['cx-tl-plan'], '^(cx-tl-plan)$', ['--look'], { AGENT_TOWER_UI_STEPS: '^(cx-tl-plan)$' }, 1200, [], true, ['pool', 'ec2']],
    ['alone-03', 'chat', 'corpus', ['corpus-two'], '^(corpus-two)$', [], { AGENT_TOWER_CHAT_UI_STEPS: '^(corpus-two)$' }, 900, [], true, ['pool', 'ec2']],
    ['alone-04', 'chat', 'restricted', ['restricted'], '^(restricted)$', ['--restricted'], { AGENT_TOWER_CHAT_UI_STEPS: '^(restricted)$' }, 800, [], true, ['pool', 'ec2']],
    ['alone-05', 'chat', 'chat', ['plain-step'], '^(plain-step)$', [], { AGENT_TOWER_CHAT_UI_STEPS: '^(plain-step)$' }, 700, [], true, ['pool', 'ec2']],
    ['alone-06', 'core', 'core', ['sessions-rows'], '^(sessions-rows)$', [], { AGENT_TOWER_UI_STEPS: '^(sessions-rows)$' }, 610, [], true, ['pool', 'ec2']]],
  'each step a run left becomes a segment of its own that runs it alone, longest first, of the kind and tags the plan of a whole run gives it, so it goes to a class that can run it; '
    + 'a step two runs left is run once, and nothing is taken from a run alone\'s own folder');
  /* A file's path under the results, with forward slashes on every system. */
  const under = (f) => path.relative(results, f).split(path.sep).join('/');
  eq([p.kind, p.reruns, p.read.map(under).sort(), p.skipped.map((s) => [under(s.file), /cannot be read/.test(s.why)]),
    p.queue.slots.map((s) => [s.name, s.segments.map((x) => x.name)])],
  ['agent-tower-full-plan', true, ['L01/fake/reruns.json', 'L02/fake/reruns.json', 'look/core/reruns.json'], [['bad/reruns.json', true]],
    [['pool-1', ['alone-02', 'alone-05']], ['pool-2', ['alone-03', 'alone-04']], ['ec2-1', ['alone-01', 'alone-06']]]],
  'it is a plan as full-plan.js writes one, its segments handed out as each slot frees, with the files it read and the ones it could not');
  eq([full.rerunPlan({ os: 'linux', paths: [path.join(dir, 'none')] }).segments, full.rerunText(p)[0]],
    [[], 'steps to run alone on another machine, on linux: 6, from 3 reruns.json; not read: ' + `${path.join(results, 'bad', 'reruns.json')} (${p.skipped[0].why})`],
    'with nothing left there is nothing to run, and the summary for a reader starts by counting them');

  /* The command line, and the runners taking such a segment. */
  const planFile = path.join(dir, 'alone.json');
  const r = cp.spawnSync(process.execPath, [path.join(root, 'test', 'vscode', 'full-plan.js'), '--os', 'linux', '--reruns-from', results, '--out', planFile], { encoding: 'utf8' });
  const written2 = r.status === 0 ? JSON.parse(fs.readFileSync(planFile, 'utf8')) : null;
  eq([r.status, r.stderr, written2 && written2.segments.map((s) => s.name)], [0, '', ['alone-01', 'alone-02', 'alone-03', 'alone-04', 'alone-05', 'alone-06']],
    'full-plan.js --reruns-from writes that plan to --out');
  const ws = (argv, runner) => { const x = common.withSegment(argv, runner, {}); return [x.argv, x.segment.pattern, x.segment.alone]; };
  eq([ws(['x.vsix', '--plan-file', planFile, '--segment', 'alone-02'], 'core'), ws(['--plan-file', planFile, '--segment', 'alone-04', '--local'], 'chat')],
    [[['x.vsix', '--look'], '^(cx-tl-plan)$', true], [['--local', '--restricted'], '^(restricted)$', true]],
    'and a runner takes one of its segments with --plan-file and --segment, its options in their place, knowing that it runs that step alone');
  const plain = path.join(dir, 'plain.json');
  fs.writeFileSync(plain, JSON.stringify({ kind: 'agent-tower-full-plan', segments: [{ name: 'chat-01', runner: 'chat', pattern: '^(a)$', args: [] }] }));
  eq(ws(['--plan-file', plain, '--segment', 'chat-01'], 'chat')[2], false, 'while a segment of a plan of a whole run does not');

  const chatRun = fs.readFileSync(path.join(root, 'test', 'vscode', 'chat', 'run.js'), 'utf8');
  const coreRun = fs.readFileSync(path.join(root, 'test', 'vscode', 'run.js'), 'utf8');
  eq([/const limit = SEGMENT && SEGMENT\.alone \? 0 : Number\(RERUNS\);/.test(chatRun), /const times = \{ \.\.\.recorded, \.\.\.CLOCK\.steps\(\) \};/.test(chatRun),
    /seconds: \(name\) => reruns\.aloneSeconds\(name, times, needs\), elsewhere: \(\) => \(\{ runner: 'chat', args: own \}\)/.test(chatRun),
    /const times = \{ \.\.\.timesOf\(timesPaths\(\)\), \.\.\.timesOf\(\[path\.join\(out, shards\.RECORD\)\]\) \};/.test(coreRun),
    /limit: SEGMENT && SEGMENT\.alone \? 0 : Number\(RERUNS\)/.test(coreRun),
    /seconds: \(name\) => reruns\.aloneSeconds\(name, times, needs\), elsewhere: \(\) => \(\{ runner: 'core', args: LOOK \? \['--look'\] : \[\] \}\)/.test(coreRun)],
  [true, true, true, true, true, true],
  'both runners take a step\'s time alone from their own run\'s times, then from the records --shard-times names, and run no failed step alone in a segment that is itself a step run alone');
};
