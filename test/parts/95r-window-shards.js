// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The core window test's records of step times and its split over shards (test/vscode/lib/shards.js), what the two
 * window tests share in test/lib/shards.js (finding and reading records of either kind, the step clock with the time
 * outside the steps, a pattern naming exact steps, and a segment of a plan of a whole run), and the command lines of
 * test/vscode/run.js that take them: --plan with --shard or --within, and --plan-file with --segment. Nothing here opens
 * a window.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const common = require(path.join(root, 'test', 'lib', 'shards.js'));
  const core = require(path.join(root, 'test', 'vscode', 'lib', 'shards.js'));
  shared(common, eq, tmp);
  coreSplit(core, common, eq, tmp);
  coreRun({ eq, tmp, root, core, common });
  uiRecords({ eq, root });
};

function shared(common, eq, tmp) {
  const dir = tmp('shards-shared');
  const put = (rel, body) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), typeof body === 'string' ? body : JSON.stringify(body)); };
  put('a/step-times.json', common.record({ kind: common.KINDS.core, steps: { x: 1 }, platform: 'linux', at: '2026-12-19T01:00:00.000Z', more: { outside: 5 } }));
  put('b/step-times.json', common.record({ kind: common.KINDS.chat, steps: { y: 2 }, platform: 'linux', at: '2026-12-19T02:00:00.000Z' }));
  put('c/rerun/step-times.json', common.record({ kind: common.KINDS.core, steps: { x: 9 }, platform: 'linux' }));
  put('d/step-times.json', '[');
  const files = common.findRecords([dir], { name: 'step-times.json', skip: new Set(['rerun']) });
  const rel = (f) => path.relative(dir, f).split(path.sep).join('/');
  eq(files.map(rel), ['a/step-times.json', 'b/step-times.json', 'd/step-times.json'], 'records are found by name in folders, by name order, past the folders skipped');
  const coreRead = common.readRecords(files, { kind: common.KINDS.core });
  eq([coreRead.read.map((r) => [rel(r.file), r.run, r.record.outside]), coreRead.skipped.map((s) => rel(s.file))], [[['a/step-times.json', 'steps', 5]], ['d/step-times.json']],
    'a record of the other window test is passed over without a word; a file that is not JSON is said');
  eq(Object.keys(common.record({ kind: 'k', steps: {}, more: { outside: 1 } })), ['kind', 'at', 'platform', 'arch', 'run', 'vscode', 'steps', 'outside'],
    'a record keeps the fields of step-times.json, in their order, and adds what it is given after them');
  const c = common.clock(1000);
  c.start('a', 2000); c.stop(5000); c.start('b', 7000);
  eq([c.steps(), c.outside(8000)], [{ a: 3 }, 3], 'the time outside the steps is the time since the clock was made that no step had, a step under way counted');
  c.stop(9000);
  eq([c.steps(), c.outside(10000)], [{ a: 3, b: 2 }, 4], 'and a stopped step keeps its time');
  eq([common.exact(['a', 'b.c', 'd(e)']), common.exact([]), new RegExp(common.exact(['a-b'])).test('a-bc')], ['^(a|b\\.c|d\\(e\\))$', '^$', false],
    'exact() names exactly the steps it is given, and with none, no step');

  const planFile = path.join(dir, 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify({ kind: 'agent-tower-full-plan', segments: [
    { name: 'chat-01', runner: 'chat', pattern: '^(a|b)$', args: [] }, { name: 'restricted', runner: 'chat', pattern: '', args: ['--restricted'] },
    { name: 'core', runner: 'core', pattern: '', args: [] }] }));
  const ws = (argv, runner, env = {}) => { try { const r = common.withSegment(argv, runner, env); return [r.argv, r.segment && r.segment.pattern]; } catch (e) { return e.message; } };
  eq([ws(['x.vsix', '--plan-file', planFile, '--segment', 'restricted', '--local'], 'chat'), ws(['--segment', 'chat-01', '--plan-file', planFile], 'chat'), ws(['--local'], 'chat')],
    [[['x.vsix', '--local', '--restricted'], ''], [[], '^(a|b)$'], [['--local'], null]],
    'withSegment() puts a segment\'s options in the place of --plan-file and --segment, and gives its pattern');
  const errs = [ws(['--segment', 'chat-01'], 'chat'), ws(['--plan-file', planFile, '--segment', 'none'], 'chat'), ws(['--plan-file', planFile, '--segment', 'core'], 'chat'),
    ws(['--plan-file', path.join(dir, 'a', 'step-times.json'), '--segment', 'core'], 'core')];
  eq(errs.map((e) => typeof e === 'string' && /(give both|has no segment "none"|of the core window test, not of the chat one|is not a plan)/.test(e)), [true, true, true, true],
    'and says what is wrong with a command line that names a segment without its plan, one the plan does not have, one of the other window test, or a file that is no plan');
  const beside = (e, word) => typeof e === 'string' && e.includes(word) && /not the steps the run takes/.test(e);
  eq([beside(ws(['--plan-file', planFile, '--segment', 'chat-01'], 'chat', { AGENT_TOWER_CHAT_UI_STEPS: '^a$' }), 'AGENT_TOWER_CHAT_UI_STEPS'),
    beside(ws(['--plan-file', planFile, '--segment', 'core'], 'core', { AGENT_TOWER_UI_STEPS: '^x$' }), 'AGENT_TOWER_UI_STEPS'),
    beside(ws(['--plan-file', planFile, '--segment', 'chat-01', '--restricted'], 'chat'), '--restricted'),
    beside(ws(['--steward', '--plan-file', planFile, '--segment', 'restricted'], 'chat'), '--steward')],
  [true, true, true, true],
  'a segment refuses a step filter of its own window test set beside it, and a run option of the chat window test it does not bring itself: the command line would name one set of steps and the run take another');
  eq([ws(['--plan-file', planFile, '--segment', 'chat-01'], 'chat', { AGENT_TOWER_CHAT_UI_STEPS: '', AGENT_TOWER_UI_STEPS: '^x$' }),
    ws(['--restricted', '--plan-file', planFile, '--segment', 'restricted'], 'chat'), ws(['--restricted'], 'chat', { AGENT_TOWER_CHAT_UI_STEPS: '^a$' })],
  [[[], '^(a|b)$'], [['--restricted'], ''], [['--restricted'], null]],
  'an empty filter, the other window test\'s filter, the segment\'s own option, and a filter with no segment are taken as before');
}

function coreSplit(core, common, eq, tmp) {
  const t = { names: ['a', 'b', 'c', 'd', 'e', 'f'], needs: { c: ['b'], f: ['a'] } };
  const lines = (p) => p.shards.map((s) => `${s.seconds}: ${s.steps.join(' ')}`);
  const times = { a: 10, b: 40, c: 30, d: 20, e: 50 };
  const two = core.plan({ count: 2, times, t });
  eq([two.from, two.estimated, two.median, lines(two)], ['times', ['f'], 30, ['90: a e f', '90: b c d']],
    'with a record, a step goes with the steps it needs, followed through, and one the record has not counts at the median');
  eq(lines(core.plan({ count: 4, times: null, t })), ['2: a f', '2: b c', '1: d', '1: e'], 'with no record every step counts the same');
  eq([...core.pick(two, 2)], ['b', 'c', 'd'], 'pick() gives the steps of a shard');
  eq([core.fewest({ limit: 100, times, t }).count, core.fewest({ limit: 100, times, t, outside: 30 }).count], [2, 3],
    'fewest() counts the time outside the steps in each shard');
  const dir = tmp('shards-core');
  const put = (rel, r) => { fs.mkdirSync(path.join(dir, rel), { recursive: true }); fs.writeFileSync(path.join(dir, rel, 'step-times.json'), JSON.stringify(r)); };
  put('one', core.record({ steps: { a: 11, b: 41 }, outside: 70, platform: 'linux', at: '2026-12-19T01:00:00.000Z' }));
  put('two', core.record({ steps: { a: 12 }, outside: 60, platform: 'linux', at: '2026-12-19T02:00:00.000Z' }));
  put('look', core.record({ steps: { a: 99 }, outside: 300, look: true, platform: 'linux', at: '2026-12-19T03:00:00.000Z' }));
  put('win', core.record({ steps: { a: 13, c: 33 }, outside: 80, platform: 'win32', at: '2026-12-19T04:00:00.000Z' }));
  put('chat', common.record({ kind: common.KINDS.chat, steps: { a: 1 }, platform: 'linux', at: '2026-12-19T05:00:00.000Z' }));
  const r = core.readTimes([dir], { platform: 'linux' });
  eq([r.steps, r.outside, r.records.length, r.skipped.length], [{ a: 12, b: 41 }, 60, 2, 0],
    'readTimes() takes this system\'s records of runs without --look, the latest last, and the time outside the steps of the latest');
  eq([core.readTimes([dir], { platform: 'linux', look: true }).steps, core.readTimes([dir], { platform: 'darwin' }).steps], [{ a: 99 }, { a: 13, b: 41, c: 33 }],
    'a --look run reads the records of --look runs, and a system with none reads every other system\'s');
  const said = core.describe(core.plan({ count: 2, times: r.steps, t }), { index: 1, read: r });
  eq([said[0], said[1].startsWith('  shard 1/2 (this run): ')], ['2 shards of 6 steps, from the step times of 2 records (linux, the latest at 2026-12-19T02:00:00.000Z); '
    + '4 steps not in them counted at the median, 26.5 s; outside the steps, about 1.0 min a run', true], 'describe() says how the split was made, and marks this run\'s shard');
  const ch = core.choose({ only: '^(c|e)$', shard: '2/2', paths: [dir], platform: 'linux', t });
  eq([[...ch.picked], ch.by, /^shard 2\/2: 2 shards of 3 steps/.test(ch.note)], [['e'], 'shard 2/2 of AGENT_TOWER_UI_STEPS (^(c|e)$)', true],
    'choose() gives the steps of a shard of those AGENT_TOWER_UI_STEPS picks, with what they need');
  eq([[...core.choose({ only: '^c$', t }).picked].sort(), core.choose({ t }).picked], [['b', 'c'], null], 'and with no shard the steps the pattern picks, or null for every step');
  const ui = core.table();
  eq([ui.names.length > 40, ui.names.includes('alone')], [true, true], 'table() reads the steps of test/vscode/ui.js');
}

function coreRun({ eq, tmp, root, core, common }) {
  const dir = tmp('shards-core-run');
  const t = core.table();
  fs.writeFileSync(path.join(dir, 'step-times.json'), JSON.stringify(core.record({ steps: Object.fromEntries(t.names.map((n) => [n, 10])), outside: 100, platform: process.platform })));
  const run = path.join(root, 'test', 'vscode', 'run.js');
  const env = { ...process.env };
  for (const k of ['AGENT_TOWER_UI_STEPS', 'AGENT_TOWER_UI_SHARD', 'AGENT_TOWER_UI_SHARD_TIMES', 'CI']) delete env[k];
  const go = (...args) => cp.spawnSync(process.execPath, [run, ...args], { encoding: 'utf8', env, timeout: 60000 });
  const p = go('--plan', '--shard', '2/3', '--shard-times', dir);
  eq([p.status, new RegExp(`^3 shards of ${t.names.length} steps, from the step times of 1 record`, 'm').test(p.stdout), /^ {2}shard 2\/3 \(this run\): /m.test(p.stdout)], [0, true, true],
    'run.js --plan --shard prints the split by the records of --shard-times and opens no window');
  const w = go('--plan', '--within', '10', '--shard-times', dir);
  eq([w.status, /^\d+ shards keep each within 10 min: the longest is about \d+(\.\d)? min with the time outside the steps$/m.test(w.stdout)], [0, true],
    'run.js --plan --within prints the fewest shards that keep each within that time, the time outside the steps counted');
  const planFile = path.join(dir, 'plan.json');
  fs.writeFileSync(planFile, JSON.stringify({ kind: 'agent-tower-full-plan', segments: [{ name: 'core-02', runner: 'core', pattern: common.exact(['alone', 'first-start']), args: [] },
    { name: 'chat-01', runner: 'chat', pattern: '^(x)$', args: [] }] }));
  const s = go('--plan', '--shard', '1/1', '--plan-file', planFile, '--segment', 'core-02');
  eq([s.status, /^1 shard of 2 steps, by their number: no record of step times$/m.test(s.stdout), /shard 1\/1 \(this run\): 2 steps: alone first-start$/m.test(s.stdout)], [0, true, true],
    'run.js --plan-file --segment takes the segment\'s steps');
  const bad = go('--plan-file', planFile, '--segment', 'chat-01');
  eq([bad.status, /test\/vscode\/run\.js: segment chat-01 of .* is one of the chat window test, not of the core one/.test(bad.stderr)], [2, true],
    'and refuses, in one line with exit status 2, a segment of the chat window test');
  const both = cp.spawnSync(process.execPath, [run, '--plan', '--shard', '1/1', '--plan-file', planFile, '--segment', 'core-02'],
    { encoding: 'utf8', env: { ...env, AGENT_TOWER_UI_STEPS: '^alone$' }, timeout: 60000 });
  eq([both.status, /^test\/vscode\/run\.js: .*AGENT_TOWER_UI_STEPS.*not the steps the run takes/m.test(both.stderr)], [2, true],
    'and one with AGENT_TOWER_UI_STEPS set beside it');
}

function uiRecords({ eq, root }) {
  const ui = fs.readFileSync(path.join(root, 'test', 'vscode', 'ui.js'), 'utf8');
  const step = /const step = async \(name, fn\) => \{([\s\S]*?)\n {2}\};/.exec(ui);
  const body = step ? step[1] : '';
  eq([/require\('\.\/lib\/shards'\)/.test(ui), /used\.clock\.start\(name\)[\s\S]*await fn\(\)[\s\S]*used\.clock\.stop\(\);\s*saveTimes\(/.test(body),
    /finally \{\s*used\.clock\.stop\(\);\s*saveTimes\(o, used\);/.test(ui)], [true, true, true],
    'ui.js times each step from its start to its end, writes the record as each ends, and once more when the run ends');
  /* The window stage loads ui.js only inside VS Code, so a name it takes from a module that does not give it fails
     there alone, after the window is up. */
  const missing = [];
  for (const rel of ['test/vscode/ui.js', 'test/vscode/run.js', 'test/vscode/chat/run.js', 'test/vscode/full-plan.js', 'test/vscode/lib/full-plan.js',
    'test/vscode/lib/shards.js', 'test/vscode/chat/lib/shards.js']) {
    const file = path.join(root, ...rel.split('/'));
    if (!fs.existsSync(file)) { missing.push(`${rel}: not there`); continue; }
    const text = fs.readFileSync(file, 'utf8');
    const uses = [];
    for (const m of text.matchAll(/const (\w+) = require\('([^']*\bshards)'\)/g)) {
      for (const u of text.matchAll(new RegExp(`(?<![\\w/.])${m[1]}\\.(\\w+)`, 'g'))) uses.push([m[2], u[1]]);
    }
    for (const u of text.matchAll(/require\('([^']*\bshards)'\)\.(\w+)/g)) uses.push([u[1], u[2]]);
    for (const [req, prop] of uses) {
      const mod = require(path.resolve(path.dirname(file), req));
      if (!(prop in mod)) missing.push(`${rel}: ${req}.${prop}`);
    }
  }
  eq([...new Set(missing)], [], 'every name ui.js, the two window runners and the planner take from a shards module is one that module gives');
}
