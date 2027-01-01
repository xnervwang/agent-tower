// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cut of lib/cc-probe.js's probes into the cc-probe steps (lib/cc-probe-steps.js), outside a window: every probe is
 * in one step, each step's share keeps PROBES' order, memory goes with memory-reload, a probe outside cc-probe-history
 * that opens one of the conversations with history comes, in PROBES' order and in the steps' order, before every probe
 * of cc-probe-history that opens it, and each step has its file, with its own last picture, and makes run.js prepare
 * the window as the cc-compare steps do.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { STEPS, stepOf } = require('./lib/cc-probe-steps');
const { PROBES, picked } = require('./lib/cc-probe');
const ccCompare = require('./lib/cc-compare');
const chatSteps = require('./lib/steps');

const NAMES = Object.keys(PROBES);
/* The conversations lib/cc-compare.js prepare() writes with history, which the probes that open them share. */
const SHARED = ['entries', 'history', 'long', 'tools', 'midturn', 'compacted'];
/* The ones of them probe `name`'s code opens: by name, or in a list it opens one by one. */
const opens = (name) => {
  const text = String(PROBES[name].run);
  return SHARED.filter((s) => new RegExp(`P\\.open\\('${s}'\\)|for \\(const st(?:ate)? of \\[[^\\]]*'${s}'`).test(text));
};

test('every probe is in one step, and each step\'s share keeps PROBES\' order', () => {
  const all = Object.values(STEPS).flat();
  assert.deepEqual(all.filter((n) => !PROBES[n]), [], 'a step names only probes');
  assert.deepEqual(NAMES.filter((n) => all.filter((x) => x === n).length !== 1), [], 'each probe is in exactly one step');
  for (const [step, share] of Object.entries(STEPS)) {
    assert.deepEqual(share, NAMES.filter((n) => share.includes(n)), `${step} lists its probes in PROBES' order`);
    assert.ok(share.length > 0, `${step} has probes`);
  }
  assert.equal(stepOf('memory'), stepOf('memory-reload'), 'memory goes with memory-reload, which looks at what it set');
  assert.equal(stepOf('no-such-probe'), '');
});

test('a probe outside cc-probe-history that opens a conversation with history comes before every probe of cc-probe-history that opens it', () => {
  const order = (step) => chatSteps.STEPS[step].order;
  const history = STEPS['cc-probe-history'];
  const late = [];
  for (const name of NAMES.filter((n) => !history.includes(n))) {
    for (const conv of opens(name)) {
      const first = history.find((h) => opens(h).includes(conv));
      if (!first) continue;
      if (NAMES.indexOf(name) > NAMES.indexOf(first) || order(stepOf(name)) > order('cc-probe-history')) late.push(`${name} (${stepOf(name)}) opens ${conv} after ${first}`);
    }
  }
  assert.deepEqual(late, []);
  assert.ok(opens('memory').includes('tools') && opens('chips').includes('entries') && opens('pin').includes('long'), 'the probes\' opening of a conversation is read from their code');
});

test('each step has its file, which runs its share with a last picture of its own, and makes run.js prepare the window', () => {
  assert.equal(chatSteps.STEPS['cc-probe'], undefined, 'the one step that took every probe is gone');
  for (const step of Object.keys(STEPS)) {
    const s = chatSteps.STEPS[step];
    assert.ok(s && !s.inline && s.runs.includes('fake'), `${step} is a step of its own file, on the fake backend`);
    const text = fs.readFileSync(path.join(chatSteps.DIR, `${step}.js`), 'utf8');
    assert.ok(text.includes(`require('../lib/cc-probe').run(`) && text.includes(`'${step}',`), `${step}'s file runs lib/cc-probe.js for itself`);
    assert.ok(text.includes(`shot('${step}-last'`), `${step}'s file names its last picture`);
    assert.equal(ccCompare.wanted(new Set([step])), true, `run.js prepares the window for ${step}`);
  }
  const feature = JSON.parse(fs.readFileSync(path.join(__dirname, 'features', 'claude-probe.json'), 'utf8'));
  assert.deepEqual([feature.steps, feature.looks], [Object.keys(STEPS), Object.keys(STEPS).map((s) => `${s}-last`)]);
});

test('a step takes the probes of its share that AGENT_TOWER_CHAT_CC_PROBE names, or all of its share', () => {
  assert.deepEqual(picked('cc-probe-ends', {}), { names: [...STEPS['cc-probe-ends']], unknown: [] });
  const env = { AGENT_TOWER_CHAT_CC_PROBE: 'stop, models,memory-reload,nope' };
  assert.deepEqual(picked('cc-probe-ends', env), { names: ['stop'], unknown: ['nope'] });
  assert.deepEqual(picked('cc-probe-controls', env).names, ['models']);
  assert.deepEqual(picked('cc-probe-history', env).names, ['memory', 'memory-reload']);
  assert.deepEqual(picked('cc-probe-askwait', env).names, []);
  assert.deepEqual(picked('no-such-step', {}).names, []);
});
