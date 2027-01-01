// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The plan of a whole run of the window tests (test/vscode/full-plan.js, lib/full-plan.js): each step's time on the
 * system planned for, from its own records, another system's times a ratio, the steps of the same first word, or a
 * default; the segments on a stand-in step table, by its rules (corpus makers and readers apart, families whole, the
 * limits, the most steps a segment names, the steps that name the package's build apart where a class of machine cannot
 * run them, a run of its own option a segment of its own, the core window test whole or cut); the queue over the classes
 * of machine; the same plan from the same input; the command line; and, on the real step tables, that the tables the
 * rules read exist and that every step a plan takes is in exactly one segment, which the runners take with --plan-file
 * and --segment. Nothing here opens a window.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

module.exports = ({ eq, tmp, root }) => {
  const full = require(path.join(root, 'test', 'vscode', 'lib', 'full-plan.js'));
  const common = require(path.join(root, 'test', 'lib', 'shards.js'));
  standIn({ eq, tmp, full, common });
  queue({ eq, full });
  realTables({ eq, tmp, root, full });
  commandLine({ eq, tmp, root });
};

/* A step table of the chat window test, in the shape lib/steps.js gives, and one of the core window test. */
function tables() {
  const chat = {};
  const add = (name, order, more = {}) => { chat[name] = { name, order, needs: [], runs: ['fake'], onlyPicked: false, inline: false, ...more }; };
  add('new-conversation', 20, { inline: true, runs: null });
  add('alpha', 100); add('alpha-two', 110, { needs: ['alpha'] }); add('beta', 200); add('beta-new', 205); add('beta-x', 210); add('gamma', 300);
  add('zeta', 350); add('host-mix', 400); add('real-only', 450, { runs: ['real'] }); add('typing-lag-long', 500, { onlyPicked: true });
  add('typing-lag-official', 600); add('claude-esc-official', 610); add('corpus-one', 700, { inline: true, runs: null }); add('corpus-two', 710);
  return { chat, coreTable: { names: ['alone', 'first-start', 'x', 'y'], needs: { 'first-start': ['alone'] } } };
}

function standIn({ eq, tmp, full, common }) {
  const dir = tmp('full-plan-records');
  const put = (rel, r) => { fs.mkdirSync(path.join(dir, rel), { recursive: true }); fs.writeFileSync(path.join(dir, rel, 'step-times.json'), JSON.stringify(r)); };
  put('lin', common.record({ kind: common.KINDS.chat, platform: 'linux', at: '2026-12-19T01:00:00.000Z', steps: { alpha: 100, 'alpha-two': 50, beta: 200,
    'beta-x': 30, gamma: 4, 'claude-esc-official': 2000, 'typing-lag-official': 900, 'corpus-one': 300, 'corpus-two': 100, 'host-mix': 400, 'new-conversation': 60, 'typing-lag-long': 70 } }));
  put('lin-r', common.record({ kind: common.KINDS.chat, platform: 'linux', run: 'restricted', at: '2026-12-19T01:30:00.000Z', steps: { restricted: 40 } }));
  put('lin/rerun/x', common.record({ kind: common.KINDS.chat, platform: 'linux', at: '2026-12-19T02:00:00.000Z', steps: { alpha: 9999 } }));
  put('win', common.record({ kind: common.KINDS.chat, platform: 'win32', at: '2026-12-19T01:00:00.000Z', steps: { alpha: 150, 'alpha-two': 75, beta: 300, 'beta-x': 45, 'typing-lag-official': 1350 } }));
  put('core', common.record({ kind: common.KINDS.core, platform: 'linux', at: '2026-12-19T01:00:00.000Z', steps: { alone: 30, 'first-start': 60, x: 90 }, more: { outside: 200 } }));
  const { chat, coreTable } = tables();
  const plan = (o) => full.plan({ paths: [dir], chat, coreTable, ...o });

  const lin = plan({ os: 'linux', limit: 10 });
  const e = lin.estimates.chat;
  eq([e.alpha, e.gamma, e['beta-new'], e.zeta, e.restricted], [{ seconds: 100, from: 'own' }, { seconds: 8, from: 'own' },
    { seconds: 115, from: 'similar', word: 'beta', steps: 2 }, { seconds: 60, from: 'default' }, { seconds: 40, from: 'own' }],
  'a step takes its time on this system, no less than 8 s; with none, the median of the steps of its first word, else a default; a rerun\'s record is not read');
  const w = plan({ os: 'win32', limit: 10 }).estimates.chat;
  eq([w.alpha, w['claude-esc-official'], w.gamma, plan({ os: 'win32' }).factors.chat['linux->win32']], [{ seconds: 150, from: 'own' },
    { seconds: 3000, from: 'other', system: 'linux', factor: 1.5 }, { seconds: 8, from: 'other', system: 'linux', factor: 1.5 }, { value: 1.5, from: 'records', steps: 5 }],
  'a step this system has no record of takes another system\'s time times the median ratio of the steps both have, when there are five of them');
  const d = plan({ os: 'darwin' });
  eq([d.estimates.chat.alpha, d.factors.chat['linux->darwin']], [{ seconds: 110, from: 'other', system: 'linux', factor: 1.1 }, { value: 1.1, from: 'default', steps: 0 }],
    'and with fewer, the ratio of the systems\' default factors');

  const seg = (p) => p.segments.map((s) => `${s.name} ${s.kind} ${s.seconds}${s.tags.length ? ` [${s.tags}]` : ''}${s.args.length ? ` ${s.args.join(' ')}` : ''}: ${s.steps.join(' ')}`);
  eq(seg(lin), ['corpus-01 corpus 2060: claude-esc-official', 'corpus-02 corpus 1360: typing-lag-official corpus-one corpus-two', 'chat-01 chat 583 [build-id]: beta-new gamma host-mix',
    'chat-02 chat 500: alpha alpha-two beta beta-x zeta', 'look look 440 --look: alone first-start x y', 'restricted restricted 40 --restricted: restricted'],
  'the corpus makers share segments only with each other and the corpus readers, a family stays whole, a step longer than the limit has a segment of its own, and each segment counts the base step once');
  eq([lin.left, plan({ os: 'linux', release: true }).segments.some((s) => s.steps.includes('typing-lag-long'))],
    [[{ step: 'real-only', why: 'it does not run on the fake backend' }, { step: 'typing-lag-long', why: 'it runs only where it is named, and the plan is not for a release' }], true],
    'a step that does not run on the fake backend is left out, and one that runs only where it is named is named only for a release');
  const chatPattern = lin.segments.find((s) => s.name === 'chat-02');
  eq([chatPattern.pattern, chatPattern.env, chatPattern.runner, lin.segments.find((s) => s.name === 'look').pattern], ['^(alpha|alpha-two|beta|beta-x|zeta)$',
    { AGENT_TOWER_CHAT_UI_STEPS: '^(alpha|alpha-two|beta|beta-x|zeta)$' }, 'chat', ''], 'a segment names its steps exactly; the whole look run names none');
  eq(seg(plan({ os: 'linux', limit: 10, most: 2 })).filter((l) => / chat /.test(l)).map((l) => l.split(': ')[1].split(' ').length).every((n) => n <= 2), true,
    'a segment names no more steps than --most');

  const before = tmp('full-plan-before');
  const putB = (rel, r) => { fs.mkdirSync(path.join(before, rel), { recursive: true }); fs.writeFileSync(path.join(before, rel, 'step-times.json'), JSON.stringify(r)); };
  putB('plain', common.record({ kind: common.KINDS.chat, platform: 'linux', at: '2026-12-19T03:00:00.000Z', steps: { alpha: 100 }, more: { outside: 25 } }));
  putB('maker', common.record({ kind: common.KINDS.chat, platform: 'linux', at: '2026-12-19T03:00:00.000Z', steps: { 'claude-esc-official': 2000 }, more: { outside: 300 } }));
  putB('restricted', common.record({ kind: common.KINDS.chat, platform: 'linux', run: 'restricted', at: '2026-12-19T03:00:00.000Z', steps: { restricted: 40 }, more: { outside: 15 } }));
  const withBefore = full.plan({ paths: [dir, before], chat, coreTable, os: 'linux', limit: 10 });
  eq([withBefore.estimates.chatOutside, seg(withBefore).filter((l) => /^(corpus-01|restricted) /.test(l))], [{ chat: { seconds: 25, from: 'own' }, corpus: { seconds: 300, from: 'own' },
    restricted: { seconds: 15, from: 'own' } }, ['corpus-01 corpus 2360: claude-esc-official', 'restricted restricted 55 --restricted: restricted']],
  'each segment counts the time a run of its kind spends before its first step, by the latest record that says it: one that makes a corpus, one that does not, and a run of its own option');

  const machines = { classes: [{ name: 'fleet', slots: 2, boot: 60 },{ name: 'pool', slots: 2, speed: 1.5, overhead: 30, cannot: ['build-id', 'corpus', 'restricted', 'core'] }] };
  const split = plan({ os: 'linux', limit: 10, config: machines });
  eq(seg(split).filter((l) => / chat /.test(l)), ['chat-01 chat 593: alpha alpha-two beta beta-new gamma zeta', 'chat-02 chat 460 [build-id]: host-mix', 'chat-03 chat 90: beta-x'],
    'where a class of machine cannot run the steps that name the package\'s build, their families keep to segments of their own');
  eq(split.segments.map((s) => [s.name, s.classes.join(',')]).filter(([n]) => /^(chat-01|chat-02|corpus-01|restricted)$/.test(n)),
    [['corpus-01', 'fleet'], ['chat-01', 'fleet,pool'], ['chat-02', 'fleet'], ['restricted', 'fleet']], 'each segment lists the classes that can run it');
  const joined = full.plan({ paths: [dir, before], chat, coreTable, os: 'linux', limit: 10, config: { classes: [{ name: 'ec2', slots: 5, together: true }] } });
  eq([joined.segments.map((s) => `${s.name} ${s.fixed}`), full.text(joined).filter((l) => /one job|^ {2}ec2-[15] /.test(l))],
    [['corpus-01 360', 'corpus-02 360', 'chat-01 85', 'chat-02 85', 'look 200', 'restricted 15'], ['  ec2 runs each slot\'s segments as one job: 1 chat, 2 corpus, 1 look; 1 take nothing',
      '  ec2-1 chat        18.4 min  chat-01 chat-02 restricted', '  ec2-5 -            0.0 min  -']],
    'each segment says the time a run of it spends before its first step and on the base step, or outside the steps; the summary says how the slots of a class that runs together were given');

  const mac = plan({ os: 'darwin', limit: 6.5 });
  eq([mac.left.filter((l) => /corpus/.test(l.step)).map((l) => l.step), mac.segments.filter((s) => s.kind === 'core').map((s) => `${s.name}: ${s.steps.join(' ')}`)],
    [['corpus-one', 'corpus-two'], ['core-01: alone first-start y', 'core-02: x']],
    'on macOS the corpus readers are left out, and the core window test is cut into segments within the limit, each with the steps it needs');
  const kinds = (o) => plan(o).segments.map((s) => s.kind).filter((k) => k === 'core' || k === 'look');
  eq([kinds({ os: 'linux' }), kinds({ os: 'linux', core: 'whole' }), kinds({ os: 'win32' }), kinds({ os: 'win32', look: true }), kinds({ os: 'darwin' }).every((k) => k === 'core'),
    kinds({ os: 'linux', look: false })], [['look'], ['core', 'look'], [], ['look'], true, []],
  'on Linux the look run takes the place of the plain core window test, which --core whole adds back; Windows plans neither by default, macOS the plain one; --look and --no-look say otherwise');
  eq(JSON.stringify(plan({ os: 'win32', config: machines, release: true })), JSON.stringify(plan({ os: 'win32', config: machines, release: true })),
    'the same records, configuration and options give the same plan');
  const refused = (o) => { try { plan(o); return ''; } catch (x) { return x.message; } };
  eq([refused({ os: 'sunos' }), refused({ os: 'linux', core: 'half' }), refused({ os: 'linux', config: { classes: [{ name: 'a', slots: 0 }] } }),
    refused({ os: 'linux', config: { classes: [{ name: 'a', cannot: ['gpu'] }] } }), refused({ os: 'linux', config: { win32: { classes: [] } } })].map((m) => m.length > 0),
  [true, true, true, true, true], 'a system, a way to run the core window test, or a class of machine it cannot read is refused');
}

function queue({ eq, full }) {
  const segs = [{ name: 's2', kind: 'corpus', seconds: 300, tags: [] }, { name: 's1', kind: 'chat', seconds: 100, tags: [] },
    { name: 's3', kind: 'chat', seconds: 50, tags: ['build-id'] }, { name: 's4', kind: 'restricted', seconds: 10, tags: [] }, { name: 's5', kind: 'look', seconds: 5, tags: [] }];
  const classes = full.classesOf({ classes: [{ name: 'fleet', slots: 1, overhead: 10, boot: 100, cannot: ['look'] },
    { name: 'pool', slots: 2, speed: 2, overhead: 5, cannot: ['corpus', 'build-id', 'restricted', 'look'] }] }, 'linux');
  const q = full.simulate(segs, classes);
  eq([q.slots.map((s) => `${s.name} ${s.end}: ${s.segments.map((x) => `${x.name}@${x.start}`).join(' ')}`), q.end, q.slowest, q.slotSeconds, q.busySeconds, q.unplaced],
    [['fleet-1 490: s2@100 s3@410 s4@470', 'pool-1 205: s1@0', 'pool-2 0: '], 490, { slot: 'fleet-1', segments: ['s2', 's3', 's4'] }, 695, 595, ['s5']],
    'the slot free first takes the longest segment left that its class can run, after its boot, at its speed and with its overhead; one no class can run is said');
  together({ eq, full });
}

/* A class whose every slot runs all its segments in one job. */
function together({ eq, full }) {
  const line = (q) => q.slots.map((s) => `${s.name} ${s.group === undefined ? '' : `${s.group || '-'} `}${s.end}: ${s.segments.map((x) => `${x.name}@${x.start}`).join(' ')}`);
  const seg = (name, kind, seconds, fixed, args = []) => ({ name, kind, seconds, fixed, args, tags: [] });
  const one = [seg('p1', 'corpus', 150, 20), seg('c1', 'chat', 100, 10), seg('c2', 'chat', 60, 10), seg('p2', 'corpus', 40, 20), seg('k1', 'core', 30, 5),
    seg('k2', 'core', 30, 5), seg('r', 'restricted', 5, 3, ['--restricted'])];
  const ec2 = (slots, more = {}) => full.classesOf({ classes: [{ name: 'ec2', slots, together: true, ...more }] }, 'linux');
  const q = full.simulate(one, ec2(3, { overhead: 7 }));
  eq([line(q), q.end, q.split], [['ec2-1 chat 162: c1@0 c2@107 r@157', 'ec2-2 corpus 177: p1@0 p2@157', 'ec2-3 core 62: k1@0 k2@37'], 177, { ec2: { chat: 1, corpus: 1, core: 1 } }],
    'a slot of a class that runs together takes segments of one group, the restricted run with the chat ones; it pays the overhead once, and a segment that joins its kind\'s run does not count again the time before the first step');
  eq(line(full.simulate([seg('c', 'chat', 100, 10), seg('s', 'chat', 50, 5, ['--steward']), seg('d', 'chat', 40, 10)], ec2(1))), ['ec2-1 chat 180: c@0 s@100 d@150'],
    'a segment with options of its own is a run of its own in the job, and counts its whole time');
  const lead = [seg('a', 'chat', 100, 0), seg('b', 'chat', 30, 0), seg('c', 'chat', 30, 0), seg('p', 'corpus', 200, 0)];
  const trimmed = full.simulate(lead, ec2(4));
  eq([line(trimmed), trimmed.split], [['ec2-1 chat 160: a@0 b@100 c@130', 'ec2-2 corpus 200: p@0', 'ec2-3 - 0: ', 'ec2-4 - 0: '], { ec2: { chat: 1, corpus: 1 } }],
    'the slots go to the groups so that the queue ends earliest, and no more of them than end it as early: those that would only make a slot end earlier that does not end last take nothing');
  const even = [seg('a', 'chat', 100, 0), seg('b', 'chat', 100, 0), seg('c', 'chat', 100, 0), seg('p', 'corpus', 90, 0)];
  eq(full.simulate(even, ec2(10)).split, { ec2: { chat: 3, corpus: 1 } }, 'a group gets a slot for each segment that would otherwise make the queue end later');
  const mixed = full.classesOf({ classes: [{ name: 'lane', slots: 2, together: true, cannot: ['corpus'] }, { name: 'big', slots: 1, cannot: ['chat', 'core', 'restricted'] }] }, 'linux');
  const m = full.simulate(one, mixed);
  eq([line(m), m.split], [['lane-1 chat 155: c1@0 c2@100 r@150', 'lane-2 core 55: k1@0 k2@30', 'big-1 190: p1@0 p2@150'], { lane: { chat: 1, core: 1 } }],
    'only the groups a class can run get its slots, beside a class that does not run together');
  const alone = full.simulate([seg('x', 'chat', 50, 10), seg('y', 'chat', 40, 10)], ec2(1, { overhead: 5 }), { alone: true });
  eq([line(alone), alone.split], [['ec2-1 100: x@0 y@55'], undefined], 'the steps runs left to be run alone are each a job of its own, on a class that runs together too');
  const refused = (c) => { try { full.classesOf({ classes: [c] }, 'linux'); return ''; } catch (e) { return e.message; } };
  eq([full.classesOf({ classes: [{ name: 'a' }] }, 'linux')[0].together, /together "yes": it takes true or false/.test(refused({ name: 'a', together: 'yes' }))], [false, true],
    'a class runs together only when it says so, and together takes true or false');
}

function realTables({ eq, tmp, root, full }) {
  const chatSteps = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'steps.js'));
  const ccCompare = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'cc-compare.js'));
  const names = Object.keys(chatSteps.STEPS);
  eq(full.BUILD_ID.filter((n) => !chatSteps.STEPS[n]), [], 'every step of the table of steps that name the package\'s build is a step of the chat window test');
  /* A step whose own lib fetches the released package to install the package under test over it. */
  const libOf = (n) => { const m = /require\('\.\.\/lib\/([\w-]+)'\)/.exec(fs.readFileSync(path.join(chatSteps.DIR, `${n}.js`), 'utf8')); return m ? m[1] : ''; };
  const fetches = names.filter((n) => !chatSteps.STEPS[n].inline && libOf(n) && /\boldPackage\(/.test(fs.readFileSync(path.join(chatSteps.DIR, '..', 'lib', `${libOf(n)}.js`), 'utf8')));
  eq([fetches.length > 0, fetches.filter((n) => !full.BUILD_ID.includes(n))], [true, []], 'and every step whose code fetches the released package is in it');
  eq([names.filter((n) => full.CORPUS_STEPS.test(n)).length > 0, names.filter((n) => ccCompare.wanted(new Set([n]))).length > 0], [true, true],
    'some steps read the test corpus, and some make one (lib/cc-compare.js wanted())');
  const acc = full.acceptance();
  eq([acc.steps.filter((n) => !chatSteps.STEPS[n]), acc.subset], [[], { 'cc-compare': ['cc-compare-mid', 'cc-compare-mid-marks'] }],
    'the steps that only take pictures to compare with Claude Code\'s own panel are steps, and the one whose pictures another takes is found from lib/cc-compare.js');
  const named = (o) => full.plan({ release: true, ...o }).segments.flatMap((s) => s.steps).filter((n) => acc.steps.includes(n)).sort();
  eq([named({ os: 'linux' }), named({ os: 'win32' }), named({ os: 'darwin' }), named({ os: 'linux', acceptance: 'linux' }), named({ os: 'win32', acceptance: 'linux' }),
    named({ os: 'darwin', acceptance: 'darwin' })], [[], [], [], ['cc-compare-mid', 'cc-compare-mid-marks', 'cc-compare-side', 'cc-compare-side-marks', 'cc-compare-wide', 'cc-compare-wide-marks', 'cc-probe-askback', 'cc-probe-askrows', 'cc-probe-askwait', 'cc-probe-box', 'cc-probe-calls', 'cc-probe-controls', 'cc-probe-ends', 'cc-probe-history'], [],
    ['cc-compare-mid', 'cc-compare-mid-marks', 'cc-compare-side', 'cc-compare-side-marks', 'cc-compare-wide', 'cc-compare-wide-marks', 'cc-probe-askback', 'cc-probe-askrows', 'cc-probe-askwait', 'cc-probe-box', 'cc-probe-calls', 'cc-probe-controls', 'cc-probe-ends', 'cc-probe-history']],
  'no plan names them unless it is one of the comparison, and then only on the system it names, and not cc-compare, whose pictures cc-compare-mid and cc-compare-mid-marks take');
  for (const os of full.SYSTEMS) {
    const p = full.plan({ os, release: true });
    const named = p.segments.filter((s) => s.runner === 'chat' && !s.args.length).flatMap((s) => s.steps);
    const want = full.chatNames({ release: true, corpus: full.DEFAULTS[os].corpus }).names;
    eq([named.length, new Set(named).size, want.filter((n) => !named.includes(n)), p.segments.filter((s) => s.runner === 'chat' && s.steps.length > full.MOST).map((s) => s.name),
      p.segments.filter((s) => s.kind === 'restricted').length, p.queue.unplaced],
    [want.length, want.length, [], [], 1, []], `${os}: every step the plan takes is in one segment, none names more than ${full.MOST}, and the restricted run has one`);
  }
}

function commandLine({ eq, tmp, root }) {
  const dir = tmp('full-plan-cli');
  const tool = path.join(root, 'test', 'vscode', 'full-plan.js');
  const machines = path.join(dir, 'machines.json');
  fs.writeFileSync(machines, JSON.stringify({ linux: { classes: [{ name: 'big', slots: 3, overhead: 120, cannot: ['chat'] }, { name: 'pool', slots: 8, speed: 1.5, overhead: 60, cannot: ['corpus', 'core', 'look'] }] } }));
  const planFile = path.join(dir, 'plan.json');
  const r = cp.spawnSync(process.execPath, [tool, '--os', 'linux', '--machines', machines, '--release', '--out', planFile, '--text'], { encoding: 'utf8', timeout: 120000 });
  eq([r.status, /^plan of a whole run on linux: \d+ segments; limits 30 min, corpus 25 min, 19 steps; for a release; core window test: none, and a look run$/m.test(r.stdout),
    /^queue: ends at [\d.]+ min on /m.test(r.stdout), fs.existsSync(planFile)], [0, true, true, true], 'full-plan.js writes the plan with --out and prints a summary with --text');
  const p = JSON.parse(fs.readFileSync(planFile, 'utf8'));
  eq([p.kind, p.segments.filter((s) => s.kind === 'corpus').every((s) => s.classes.join() === 'big'), p.segments.filter((s) => s.kind === 'chat').every((s) => s.classes.join() === 'pool')],
    ['agent-tower-full-plan', true, true], 'the classes of machine come from the configuration given for the system');
  const bad = cp.spawnSync(process.execPath, [tool, '--os', 'linux', '--frobnicate'], { encoding: 'utf8', timeout: 60000 });
  eq([bad.status, /^test\/vscode\/full-plan\.js: no option "--frobnicate"/.test(bad.stderr)], [2, true], 'an option it does not know is said in one line, with exit status 2');

  /* The chat window test takes a segment of the plan: its steps, with the base step, or its own run. */
  const chatRun = path.join(root, 'test', 'vscode', 'chat', 'run.js');
  const env = { ...process.env };
  for (const k of ['AGENT_TOWER_CHAT_UI_STEPS', 'AGENT_TOWER_CHAT_UI_SHARD', 'AGENT_TOWER_CHAT_UI_SHARD_TIMES', 'CI']) delete env[k];
  const chat = p.segments.find((s) => s.kind === 'chat');
  const one = cp.spawnSync(process.execPath, [chatRun, '--plan', '--shard', '1/1', '--plan-file', planFile, '--segment', chat.name], { encoding: 'utf8', env, timeout: 120000 });
  const line = (one.stdout.split('\n').find((l) => /^ {2}shard 1\/1 \(this run\): /.test(l)) || '').replace(/^.*?: \d+ steps?: /, '').split(' ');
  eq([one.status, [...line].sort()], [0, ['new-conversation', ...chat.steps].sort()], 'chat/run.js --plan-file --segment takes the segment\'s steps and the base step');
  const own = cp.spawnSync(process.execPath, [chatRun, '--plan', '--shard', '1/1', '--plan-file', planFile, '--segment', 'restricted'], { encoding: 'utf8', env, timeout: 120000 });
  eq([own.status, /^1 shard of the restricted run, one step, which the first shard takes$/m.test(own.stdout)], [0, true], 'and a segment of a run of its own option runs with that option');
  const both = cp.spawnSync(process.execPath, [chatRun, '--plan', '--shard', '1/1', '--plan-file', planFile, '--segment', chat.name],
    { encoding: 'utf8', env: { ...env, AGENT_TOWER_CHAT_UI_STEPS: `^${chat.steps[0]}$` }, timeout: 120000 });
  const other = cp.spawnSync(process.execPath, [chatRun, '--plan', '--shard', '1/1', '--restricted', '--plan-file', planFile, '--segment', chat.name], { encoding: 'utf8', env, timeout: 120000 });
  eq([both.status, /AGENT_TOWER_CHAT_UI_STEPS.*not the steps the run takes/.test(both.stderr), other.status, /--restricted.*not the steps the run takes/.test(other.stderr)], [2, true, 2, true],
    'and refuses, with exit status 2, a segment with AGENT_TOWER_CHAT_UI_STEPS set beside it or with a run option the segment does not bring');
  const reruns = require(path.join(root, 'test', 'vscode', 'chat', 'lib', 'reruns.js'));
  eq(reruns.argsFor(['--plan-file', planFile, '--segment', 'x', '--restricted'], { out: 'o', vsix: 'v', exe: '' }), ['--restricted', '--out', 'o', '--vsix', 'v', '--reruns', '0'],
    'a step run alone after the summary takes the segment\'s options, and not the segment');
}
