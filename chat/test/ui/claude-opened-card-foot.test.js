// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code request card opened in the message box's place (media/claude-card-states.css) stands on the bar under
 * the log as the box stood, its foot as high over the page's foot as the box's: the bar then has no strip at its top,
 * so the card is not let down into one as it is over the box (media/claude-card-gap.css). Its sticky inset is the log's
 * bottom padding edge and its bottom margin a pixel further, so that its place in the flow is never over the place the
 * inset holds it at; the rule outweighs the one that holds a waiting card over the box, and no other part of its place
 * changes.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { rulesOf, of, specificity, compare } = require('./css-rules');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, 'media', f), 'utf8');
const STATES = rulesOf(read('claude-card-states.css'));
const GAP = rulesOf(read('claude-card-gap.css'));

const P = 'body[data-agent="Claude Code"]';
const OPENED = `${P} #log > .permission[data-card-state="opened"]:not(.settled)`;
const HELD = `${P} #log > .permission:not(.settled)`;
const COVERED = `${P} #bottom[data-covered]`;

test('the bar a card is opened over has no strip at its top and no box', () => {
  const bar = of(STATES, COVERED);
  assert.equal(bar['padding-top'], '0');
  assert.equal(bar.background, 'none');
  assert.equal(of(STATES, `${COVERED} #composer`).display, 'none');
});

test('the opened card stands at the log\'s bottom padding edge, its margin a pixel further, and nothing else of its place', () => {
  const card = of(STATES, OPENED);
  assert.equal(card.bottom, '0');
  assert.equal(card['margin-bottom'], '-1px');
  assert.deepEqual(Object.keys(card).sort(), ['bottom', 'margin-bottom']);
});

test('the rule outweighs the one that lets a waiting card down into the strip over the box', () => {
  const held = of(GAP, HELD);
  assert.equal(held.bottom, 'calc(var(--cc-card-gap) - var(--fade) + var(--cc-bar-rest, 0px))', 'the card is lowered into the strip above the box');
  assert.ok(compare(specificity(OPENED), specificity(HELD)) > 0, 'the opened card\'s rule wins whichever sheet comes later');
});

test('the rule is a Claude Code page\'s, with no sibling combinator', () => {
  const rule = STATES.find((r) => r.selector === OPENED);
  assert.ok(rule, 'the rule is there');
  assert.ok(!/[+~]/.test(OPENED));
});
