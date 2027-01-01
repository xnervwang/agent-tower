// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cut of the comparison cases of lib/cx-compare.js into its steps (STEPS), outside a window: every case is in one
 * step, each step's cases follow one another in casesOf()'s order and the steps' files run them in that order, so a
 * run of every step pictures them as one step did; cx-compare-work-live takes the live work items and no other; a
 * table whose step starts at a case that is not there, or before the step listed before it, is refused; a case left out
 * by AGENT_TOWER_CHAT_CX_COMPARE does not move the others to another step; and each step has its file, its place in
 * the feature list with its own last picture, and makes run.js install Codex's own extension.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const cx = require('./lib/cx-compare');
const chatSteps = require('./lib/steps');

const scratch = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cx-compare-steps-'));
const all = () => cx.casesOf({ cwd: scratch(), now: Date.now(), steps: cx.STEPS });

test('every case is in one step, and each step takes cases that follow one another, in the order of its file', () => {
  const cases = all();
  const names = Object.keys(cx.STEPS);
  assert.deepEqual(cases.filter((c) => !names.includes(c.step)).map((c) => c.key), [], 'each case has a step of STEPS');
  const runs = cases.map((c) => c.step).filter((s, i, a) => i === 0 || a[i - 1] !== s);
  assert.deepEqual(runs, names, 'the steps take the cases in turn, in the order STEPS lists them, each once');
  const order = names.map((s) => chatSteps.STEPS[s] && chatSteps.STEPS[s].order);
  assert.deepEqual(order, [...order].sort((a, b) => a - b), 'the steps\' files run them in that order');
  assert.ok(order.every((o, i) => i === 0 || o > order[i - 1]), 'no two of them share a place');
  for (const [step, first] of Object.entries(cx.STEPS)) {
    const own = cases.filter((c) => c.step === step);
    assert.ok(own.length > 0, `${step} has cases`);
    if (first) assert.equal(own[0].key, first, `${step} starts at ${first}`);
  }
});

test('cx-compare-work-live takes the live work items, and cx-compare-work-items the other work items', () => {
  const cases = all();
  const live = cases.filter((c) => c.module === 'work-items' && /^live-/.test(c.name)).map((c) => c.key);
  assert.ok(live.length > 0);
  assert.deepEqual(cases.filter((c) => c.step === 'cx-compare-work-live').map((c) => c.key), live);
  assert.deepEqual(cases.filter((c) => c.step === 'cx-compare-work-items').map((c) => c.key),
    cases.filter((c) => c.module === 'work-items' && !/^live-/.test(c.name)).map((c) => c.key));
  assert.deepEqual([...new Set(cases.filter((c) => ['cx-compare', 'cx-compare-turns'].includes(c.step)).map((c) => c.module))].includes('work-items'), false,
    'no work item is in the steps of the conversations as written');
});

test('a step that starts at a case that is not there, or before the step listed before it, is refused', () => {
  const dir = scratch();
  const mod = (name, cases) => fs.writeFileSync(path.join(dir, `${name}.js`), `'use strict';\nmodule.exports = { cases: () => ${JSON.stringify(cases)} };\n`);
  const conv = (n) => ({ rollouts: [{ id: `01a2c0de-0000-7000-8000-00000000000${n}`, lines: [] }] });
  mod('a', [{ name: 'one', ...conv(1) }, { name: 'two', ...conv(2) }]);
  mod('b', [{ name: 'three', ...conv(3) }]);
  const of = (steps) => cx.casesOf({ cwd: dir, now: 0, dir, steps }).map((c) => `${c.key}:${c.step}`);
  assert.deepEqual(of({ s1: '', s2: 'a/two', s3: 'b/three' }), ['a/one:s1', 'a/two:s2', 'b/three:s3']);
  assert.throws(() => of({ s1: '', s2: 'a/gone' }), /the first case of s2 \(a\/gone\) is not among the cases/);
  assert.throws(() => of({ s1: '', s2: 'b/three', s3: 'a/two' }), /the step s3 starts at a\/two, before b\/three, the first case of s2, a step listed before it/);
  assert.deepEqual(cx.casesOf({ cwd: dir, now: 0, dir }).map((c) => c.step), [undefined, undefined, undefined], 'with no table no case gets a step');
});

test('a case AGENT_TOWER_CHAT_CX_COMPARE leaves out does not move the others to another step', () => {
  const was = process.env.AGENT_TOWER_CHAT_CX_COMPARE;
  process.env.AGENT_TOWER_CHAT_CX_COMPARE = '^(user-side/one-line|user-side/review|work-items/context|work-items/live-plan)$';
  try {
    assert.deepEqual(all().map((c) => `${c.key}:${c.step}`), ['user-side/one-line:cx-compare', 'user-side/review:cx-compare-turns',
      'work-items/context:cx-compare-work-items', 'work-items/live-plan:cx-compare-work-live']);
  } finally {
    if (was === undefined) delete process.env.AGENT_TOWER_CHAT_CX_COMPARE; else process.env.AGENT_TOWER_CHAT_CX_COMPARE = was;
  }
});

test('each step has its file, which pictures its share with a last picture of its own, is in the feature list, and is wanted', () => {
  const feature = JSON.parse(fs.readFileSync(path.join(__dirname, 'features', 'codex-compare.json'), 'utf8'));
  const lib = fs.readFileSync(path.join(__dirname, 'lib', 'cx-compare.js'), 'utf8');
  for (const step of Object.keys(cx.STEPS)) {
    assert.ok(lib.includes(`'${step}': () => shot('${step}-last', last)`) || (step === cx.STEP && lib.includes(`[STEP]: () => shot('${step}-last', last)`)),
      `run() takes ${step}'s last picture by its name, written out, as test/parts/77-ui-features.js finds pictures`);
    const s = chatSteps.STEPS[step];
    assert.ok(s && s.runs.includes('fake'), `${step} is a step of the fake backend`);
    const text = fs.readFileSync(path.join(__dirname, 'steps', `${step}.js`), 'utf8');
    assert.ok(text.includes(`prepared: compared }, '${step}')`), `${step}'s file runs its own share`);
    assert.ok(feature.steps.includes(step) && feature.looks.includes(`${step}-last`), `${step} and its last picture are in the feature list`);
    assert.equal(cx.wanted(new Set([step])), true, `a run of ${step} alone installs Codex's own extension and writes the cases`);
  }
  assert.equal(cx.wanted(new Set(['cx-dual-open-official'])), false);
});

test('the live work items whose page keeps changing as it is pictured are marked moving, and only their live picture', () => {
  const cases = all();
  const moving = cases.flatMap((c) => (c.live || []).filter((s) => s.moving).map((s) => `${c.key}:${s.picture}`));
  assert.deepEqual(moving, ['work-items/live-command-running:live', 'work-items/live-streaming:live']);
});
