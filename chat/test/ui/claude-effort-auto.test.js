// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort slider while no level is set (media/effort-slider.js): a Claude Code conversation's effort option then
 * holds '' named Auto before its levels, as the engine gives it until the program says the level it applies. As the
 * Claude Code panel draws its slider then, '' is no level of the slider: it has the levels alone, its knob on the first
 * and none passed, and it reads out the first level's name; the keys and a press go to a level, the arrows from Auto to
 * the first. An effort with no '' is drawn as before.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const ES = require('../../media/effort-slider.js');
const { fakeEl } = require('./codex-fake-page');

/* An element of the fake page with a style that takes custom properties, in a document of such elements. */
function part(tag = 'span', doc = null) {
  const e = fakeEl(tag);
  const props = {};
  e.style = { setProperty: (k, v) => { props[k] = String(v); }, getPropertyValue: (k) => props[k] || '' };
  e.ownerDocument = doc;
  e.getClientRects = () => (e.isConnected ? [{}] : []);
  e.getBoundingClientRect = () => ({ left: 100, width: 76, top: 0, height: 18 });
  return e;
}
function pageDoc() {
  const doc = { body: null, createElement: (tag) => part(tag, doc), addEventListener() {}, removeEventListener() {},
    defaultView: { getComputedStyle: () => ({ left: '' }) } };
  doc.body = part('body', doc);
  doc.body.root = true;
  return doc;
}
const NAMES = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra high', max: 'Max' };
const LEVELS = Object.keys(NAMES).map((v) => ({ value: v, name: NAMES[v] }));
const AUTO = { value: '', name: 'Auto' };
/* The effort as the page has it (chat.js effortNow) from the engine's option with no level set. */
const unset = (levels = LEVELS) => ({ values: [AUTO, ...levels], value: '', name: 'Auto', fixed: '' });
/* The page's marks of `e`, one per value (chat.js effortSteps), in a box made a slider in `doc`. */
function slider(e, doc, how = {}) {
  const box = part('div', doc);
  box.className = 'model-effort-steps';
  box.append(...e.values.map((v) => { const m = part('span', doc); m.className = 'effort-step'; m.dataset.effort = v.value; return m; }));
  return ES.attach(box, e, { doc, ...how });
}
const key = (k, extra = {}) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });
const fire = (box, type, ev) => { for (const fn of box.listeners[type] || []) fn({ preventDefault() {}, stopPropagation() {}, ...ev }); };

test('with no level set the slider has the levels alone: no mark for Auto, the knob on the first, none passed', () => {
  const box = slider(unset(), pageDoc());
  assert.deepEqual(box.children.map((c) => c.className), ['effort-fill', 'effort-step', 'effort-step', 'effort-step', 'effort-step', 'effort-step', 'effort-thumb'],
    'five marks, as many as the levels, between the fill and the knob');
  const marks = box.children.slice(1, -1);
  assert.deepEqual(marks.map((m) => m.dataset.effort), ['low', 'medium', 'high', 'xhigh', 'max'], 'the mark the page made for Auto is gone');
  assert.deepEqual(marks.map((m) => m.style.getPropertyValue('--notch-at')), ['0', '0.25', '0.5', '0.75', '1'], 'the levels spread over the whole travel');
  assert.deepEqual(marks.map((m) => m.getAttribute('data-passed')), [null, null, null, null, null]);
  assert.equal(box.style.getPropertyValue('--effort-at'), '0', 'the knob on the first level');
});

test('with no level set the slider reads as the panel\'s: five levels, the first in use by its name', () => {
  const box = slider(unset(), pageDoc());
  assert.deepEqual(['aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-valuetext'].map((a) => box.getAttribute(a)), ['1', '5', '1', 'Low']);
  const three = slider(unset(LEVELS.slice(0, 3)), pageDoc());
  assert.deepEqual([three.children.length - 2, three.getAttribute('aria-valuemax'), three.getAttribute('aria-valuetext')], [3, '3', 'Low'],
    'a model of three levels: three marks');
});

test('an effort with a level set has no Auto and is drawn as before', () => {
  const box = slider({ values: LEVELS, value: 'high', name: 'High', fixed: '' }, pageDoc());
  assert.deepEqual([box.children.length - 2, box.style.getPropertyValue('--effort-at'), box.getAttribute('aria-valuenow'), box.getAttribute('aria-valuetext')],
    [5, '0.5', '3', 'High']);
  assert.deepEqual(box.children.slice(1, -1).map((m) => m.getAttribute('data-passed')), ['', '', null, null, null]);
});

test('the keys from no level set go as the panel\'s: either arrow and Home to the first level, End to the last', () => {
  const values = ['', 'low', 'medium', 'high', 'xhigh', 'max'];
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'Home', 'End'].map((k) => ES.keyLevel(key(k), values, '')), ['low', 'low', 'low', 'max']);
  assert.deepEqual(['ArrowLeft', 'ArrowRight', 'Home', 'End'].map((k) => ES.keyLevel(key(k), values, 'low')), [null, 'medium', 'low', 'max'],
    'from the first level Left is past the end: Auto is no level to go back to');
  assert.deepEqual([ES.keyLevel(key('ArrowRight'), values, 'max'), ES.keyLevel(key('ArrowRight', { shiftKey: true }), values, ''), ES.keyLevel(key('Enter'), values, '')],
    [null, undefined, undefined]);
});

test('a key or a press on the slider with no level set takes a level, never Auto', () => {
  const picks = [];
  const box = slider(unset(), pageDoc(), { pick: (v) => picks.push(v) });
  fire(box, 'keydown', key('ArrowLeft'));
  const other = slider(unset(), pageDoc(), { pick: (v) => picks.push(v) });
  fire(other, 'pointerdown', { button: 0, pointerId: 1, clientX: 100 });
  const end = slider(unset(), pageDoc(), { pick: (v) => picks.push(v) });
  fire(end, 'pointerdown', { button: 0, pointerId: 2, clientX: 176 });
  assert.deepEqual(picks, ['low', 'low', 'max'], 'the left end is Low and the right end Max, read among the five levels');
});
