// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The cut of lib/cc-compare.js's pictures into its steps, outside a window: at each place of the four themes, the step
 * of the states pictured where they open and its -marks step of the states also pictured at their marks (MARKED)
 * together take every state in every theme once; MARKED holds exactly the states marksOf() gives marks for; the
 * empty state, whose check compares the latest conversations, goes to one step a place; each step has its file, with
 * its own last picture, and makes run.js prepare the window; and test/vscode/lib/full-plan.js acceptance() leaves out
 * only cc-compare, whose pictures the mid steps take, keeping a step no other takes all the pictures of.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const ccCompare = require('./lib/cc-compare');
const chatSteps = require('./lib/steps');
const full = require('../lib/full-plan');

const { STEPS, STATES, MARKED, THEMES, PLACES } = ccCompare;
const ALL_THEMES = Object.keys(THEMES);

test('at each place, the place\'s step and its -marks step take every state in each of the four themes once', () => {
  for (const place of Object.keys(PLACES)) {
    const mine = Object.entries(STEPS).filter(([n, p]) => n !== 'cc-compare' && p.places.includes(place));
    assert.deepEqual(mine.map(([n]) => n), [`cc-compare-${place}`, `cc-compare-${place}-marks`], `${place}: a step and its -marks step`);
    const taken = mine.flatMap(([, p]) => p.states.flatMap((s) => p.themes.map((t) => `${s}/${t}`)));
    assert.deepEqual([...taken].sort(), STATES.flatMap((s) => ALL_THEMES.map((t) => `${s}/${t}`)).sort(), `${place}: each state in each theme once`);
    for (const [n, p] of mine) {
      assert.deepEqual(p.places, [place], n);
      assert.deepEqual(p.themes, ALL_THEMES, `${n}: the four themes`);
      assert.deepEqual(p.states, STATES.filter((s) => p.states.includes(s)), `${n}: its states in the order of STATES`);
    }
    assert.deepEqual(STEPS[`cc-compare-${place}-marks`].states, MARKED, `${place}: the -marks step takes MARKED`);
    assert.deepEqual(mine.filter(([, p]) => p.states.includes('empty')).map(([n]) => n), [`cc-compare-${place}`], `${place}: one step takes the empty state`);
  }
  assert.deepEqual(STEPS['cc-compare'], { states: STATES, themes: ['dark'], places: ['mid'] }, 'cc-compare: every state once, in Dark Modern, in a tab');
});

test('MARKED holds the states pictured at their marks besides where they open', () => {
  const prep = { folder: path.join(path.sep, 'work', 'folder'), sources: { long: 'long-id' }, shapes: { 'long-id': { middle: 'the words in the middle' } } };
  const marked = STATES.filter((s) => ccCompare.internals.marksOf(prep, s).length > 0);
  assert.deepEqual(marked, [...MARKED]);
});

test('each step has its file, its own last picture, and makes run.js prepare the window', () => {
  const lib = fs.readFileSync(path.join(__dirname, 'lib', 'cc-compare.js'), 'utf8');
  const feature = JSON.parse(fs.readFileSync(path.join(__dirname, 'features', 'claude-compare.json'), 'utf8'));
  assert.deepEqual(feature.steps, Object.keys(STEPS), 'the feature lists the steps');
  for (const name of Object.keys(STEPS)) {
    assert.ok(chatSteps.STEPS[name], `${name} is a step`);
    assert.match(fs.readFileSync(path.join(chatSteps.DIR, `${name}.js`), 'utf8'), new RegExp(`ccCompare\\.run\\(ccT, '${name}'\\)`), `${name}: its file runs it`);
    assert.ok(lib.includes(`t.shot('${name}-last', last)`), `${name}: it takes its own last picture`);
    assert.ok(feature.looks.includes(`${name}-last`), `${name}: the feature lists its last picture`);
    assert.equal(ccCompare.wanted(new Set([name])), true, `${name}: run.js prepares the window for it`);
  }
});

test('the plan leaves out only cc-compare, whose pictures the mid steps take, and a step another takes all the pictures of', () => {
  assert.deepEqual(full.acceptance().subset, { 'cc-compare': ['cc-compare-mid', 'cc-compare-mid-marks'] });
  const s = (states, themes = ['dark'], places = ['mid']) => ({ states, themes, places });
  /* Each of three steps has its pictures among those of the other two: the first of them is left out, the two others
     then take a picture no other does. */
  assert.deepEqual(full.acceptance({ a: s(['empty', 'history']), b: s(['history', 'entries']), c: s(['empty', 'entries']) }).subset, { a: ['b', 'c'] });
  /* Two steps of the same pictures: the first by name is left out. */
  assert.deepEqual(full.acceptance({ one: s(['empty']), two: s(['empty']) }).subset, { one: ['two'] });
  /* One inside another in every way. */
  assert.deepEqual(full.acceptance({ small: s(['empty']), big: s(['empty', 'history'], ['dark', 'light']) }).subset, { small: ['big'] });
  assert.deepEqual(full.acceptance({ x: s(['empty']), y: s(['history']) }).subset, {});
});
