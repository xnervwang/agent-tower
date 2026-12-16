// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the parts of two window steps that size what they show from the fonts of the system the window runs on:
   the narrow pages of lib/claude-place-tip.js, worked out from the menu of places' width and its tip's, against the
   panel's rule for a tip beside a menu (chat/media/claude-request-card.js tipSide); and the chains of
   lib/claude-command-end.js, whose steps the stand-in's turn (helper/stand-in-turns/claude-command-end.js) makes a
   given number of characters longer. */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const RC = require(path.join(ROOT, 'chat', 'media', 'claude-request-card.js'));
const { narrowPages } = require('./lib/claude-place-tip');
const { asked, END } = require('./helper/stand-in-turns/claude-command-end');

/* The menu of places opened from the arrow, at the page's right side `width` px wide, and the room the panel's rule
   gives a tip `tip` px wide beside it. */
const side = (width, menu, tip) => RC.tipSide({ left: width - 8 - menu, right: width - 8 }, tip, { width, height: 800 });

test('the narrow pages leave no room for a tip, and less room than a one-line tip needs, whatever the fonts make the menu and the tip', () => {
  /* A menu and its tip as wide as fonts of three systems make them: the official panel's measured on a wide page, and
     two narrower pairs. */
  for (const [menu, tip] of [[195.859375, 216], [178.265625, 193.40625], [177.203125, 190.5]]) {
    const { none, some } = narrowPages(menu, tip);
    assert.ok(Number.isInteger(none) && Number.isInteger(some), `whole pixels: ${none}, ${some}`);
    assert.ok(none <= 347 && some <= 400, `no wider than the most: ${none}, ${some}`);
    assert.equal(side(none, menu, tip), null, `${none}px: no side of a ${menu}px menu leaves a ${tip}px tip room`);
    assert.equal(side(none + 1, menu, tip), null, `${none + 1}px, a pixel over: still none`);
    for (const w of [some - 1, some, some + 1]) {
      const at = side(w, menu, tip);
      assert.ok(at && at.side === 'left', `${w}px: the tip goes at the menu's left (${JSON.stringify(at)})`);
      assert.ok(at.room < tip - 15, `${w}px: the room there, ${at.room}px, is less than the ${tip}px of the tip's one line, so its words wrap`);
    }
  }
  assert.deepEqual(narrowPages(195.859375, 216), { none: 347, some: 400 }, 'with the menu and tip of the official panel measured, the pages of 347px and 400px');
  assert.deepEqual(narrowPages(177.203125, 190.5), { none: 339, some: 369 }, 'with a narrower menu and tip, narrower pages');
});

test('the chains of the stand-in\'s turn have steps 20 characters long, or as many more as the words ask', () => {
  const lengths = (command) => command.split('\n')[0].split(' && ').map((s) => s.length);
  assert.deepEqual(lengths(END.steps(4, 0)), [20, 17, 17, 17], 'steps of 20 characters with their "&& " (the first without)');
  assert.equal(END.steps(4, 2), END.steps(4, 2, 0), 'no width asked is no longer');
  assert.deepEqual(lengths(END.steps(4, 0, 5)), [25, 22, 22, 22], 'five characters longer each');
  assert.equal(END.steps(3, 1, 2), 'mkdir -p notes/q/a00xx && touch notes/q/a01xx && touch notes/q/a02xx\ntouch notes/q/b00', 'the short lines under it keep their length');
  const [[command, description]] = asked('[turn:claude-command-end] steps=7 pad=3 wide=4');
  assert.equal(command, END.steps(7, 3, 4), 'the words "steps=7 pad=3 wide=4" ask for 7 steps 4 characters longer and 3 short lines');
  assert.equal(description, 'Make a folder and touch files in it');
  assert.equal(asked('[turn:claude-command-end] steps=7 pad=3')[0][0], END.steps(7, 3, 0), 'without "wide=" the steps are 20 characters long');
});
