// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The 'pills' step of the narrow box's lines on a Claude Code page (media/composer-fit.js next(), look(); media/
 * claude-map-look.css), as the Claude Code panel's new look picks its footer's steps: where the model's line has room
 * for the agent map's pill though not for 8em, so that 'agents-up' does not take it, and the mode's words are cut, the
 * pill goes up after the model's name when it takes no less room than the mode lacks and the ring and the watch take
 * less, or gives up the words after its count where that alone makes the room; the readings go up first where they
 * are what the mode lacks; the selection pill's last word is not left out while the agent map's pill is on the
 * buttons' line; and the pill goes up even so where the mode would lose too much of its words. Once it is up, the
 * steps go on as they did. The button that shows one subagent's messages goes up with the pill.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const MEDIA = path.join(__dirname, '..', '..', 'media');
const F = require(path.join(MEDIA, 'composer-fit.js'));
const FIT = fs.readFileSync(path.join(MEDIA, 'composer-fit.js'), 'utf8');
const CSS = fs.readFileSync(path.join(MEDIA, 'claude-map-look.css'), 'utf8');

/* A row whose model's line has 60px left, less than the pill's 8em (88px at 11px), with the mode cut by 20px. */
const ROW = Object.freeze({ off: false, modeCut: 20, modeShown: 40, font: 11, warm: false, readings: 10, room: 60, roomNoWord: 60, wordCut: false,
  agents: 50, em8: 88, rest: false, restWidth: 0 });

test("'pills' is a step of its own, after the agent map pill's other two", () => {
  assert.deepEqual(F.STEPS.slice(-3), ['agents-up', 'agents', 'pills']);
});

test('the pill goes up where the model\'s line has room for it though not for 8em, it takes no less than the mode lacks and the readings take less', () => {
  assert.equal(F.next(ROW, []), 'pills');
  assert.equal(F.next({ ...ROW, room: 90 }, []), 'agents-up', "with room for 8em it is the agents-up step's, as before");
  assert.equal(F.next({ ...ROW, modeCut: 0 }, []), null, 'a mode with its words whole leaves the pill where it is');
  assert.equal(F.next({ ...ROW, warm: true }, []), 'countdown', "the warm cache's minutes go first");
});

test('a pill that still says words after its count gives them up first where that alone makes the room', () => {
  assert.equal(F.next({ ...ROW, agents: 70, rest: true, restWidth: 25 }, []), 'agents', '70px less its 25px of words fits the 60px left');
  assert.equal(F.next({ ...ROW, agents: 50, rest: false, restWidth: 0 }, ['agents']), 'pills', 'and goes up once it says its count alone');
});

test('the readings go up first where they take no less room than the mode lacks, and the selection pill keeps its word', () => {
  assert.equal(F.next({ ...ROW, readings: 28 }, []), 'readings', 'the ring, 28px, for a mode 20px short');
  /* With the readings too wide for the model's line, where the pill would lose its word without the agent map's pill. */
  const wide = { ...ROW, readings: 70, room: 60, roomNoWord: 100 };
  assert.equal(F.next({ ...wide, agents: 0 }, []), 'word', 'with no agent map pill on the buttons\' line, the word');
  assert.equal(F.next(wide, []), 'pills', 'with it there, the pill goes up instead, the mode then losing no more than it can');
});

test('the pill goes up even so where the mode would lose too much of its words, as the readings do', () => {
  /* No room for it on the model's line, the mode cut by more than it shows. */
  assert.equal(F.next({ ...ROW, room: 40, readings: 0, modeCut: 30, modeShown: 10 }, []), 'pills');
  assert.equal(F.next({ ...ROW, room: 40, readings: 28, modeCut: 30, modeShown: 10 }, []), 'readings', 'the readings first where there are any');
  assert.equal(F.next({ ...ROW, room: 40, readings: 0, modeCut: 6, modeShown: 80 }, []), null, 'a mode that keeps most of its words stays as it is');
});

test('once the pill is up the steps go on as they did, and a pick already taken ends them', () => {
  const looks = [];
  const got = F.lower((steps) => {
    looks.push(steps.join(' '));
    /* Up, the pill takes none of the buttons' line; the ring then goes up for what the mode still lacks. */
    if (!steps.length) return ROW;
    if (steps.join() === 'pills') return { ...ROW, agents: 0, readings: 28, room: 30 };
    return { ...ROW, agents: 0, readings: 0, modeCut: 0 };
  });
  assert.deepEqual(got, ['pills', 'readings']);
  assert.deepEqual(looks, ['', 'pills', 'pills readings']);
});

test('look() counts the pill as off the buttons\' line once either step took it up, and the room the words after its count take', () => {
  assert.match(FIT, /const agents = pillShown && !steps\.includes\('agents-up'\) && !steps\.includes\('pills'\) \? takes\(bg\) : 0;/);
  assert.match(FIT, /const restWidth = rest \? restWords\.reduce\(\(n, e\) => \{ const c = getComputedStyle\(e\); return n \+ e\.getBoundingClientRect\(\)\.width \+ px\(c\.marginLeft\) \+ px\(c\.marginRight\) \+ 2; \}, 0\) : 0;/,
    'its words\' width, their margins and 2px, as the panel counts them');
});

test('with either step the pill goes up after the model\'s name, the subagent button with it and after it', () => {
  const UP = '#tools:is([data-lowered~="agents-up"], [data-lowered~="pills"])';
  const rule = (sel) => { const i = CSS.indexOf(sel); assert.ok(i >= 0, sel); return CSS.slice(CSS.indexOf('{', i) + 1, CSS.indexOf('}', i)); };
  assert.match(rule(`${UP} > #background {`), /order: 3;/);
  assert.match(rule(`body[data-agent="Claude Code"] ${UP} > #subBtn {`), /order: 4;/);
  assert.ok(CSS.indexOf(`${UP} > #subBtn`) > CSS.indexOf('@container composer (max-width: 400px) or style(--fit-lines: 1)'), 'on the narrow box\'s lines only');
});
