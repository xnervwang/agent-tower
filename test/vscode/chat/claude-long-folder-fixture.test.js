// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the long folder of the window step cards-file (lib/t2-cards-file.js, its stand-in's turn in
   helper/stand-in-turns/t2-cards-file.js) against the fonts of the systems the window runs on: the card cuts it in its
   middle to the folder the step expects, and the whole folder, which the card's folder box shows at the height it takes
   once it has the focus, takes more lines than the cut one at every line width the card can have, so that it scrolls
   with Down whatever the font. The lines are counted as the card wraps a folder, after its slashes only
   (chat/media/claude-request-card.js folderParts). */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const RC = require(path.join(ROOT, 'chat', 'media', 'claude-request-card.js'));
const { DEEP } = require('./helper/stand-in-turns/t2-cards-file');

const CUT = 'cards/deep/the_first_level_of_a_long_folder/…/the_seventh_level_of_it/the_eighth_level_of_it/the_ninth_level_of_it';
/* How many lines folder `text` takes at `width` characters a line, wrapped after its slashes. */
function linesOf(text, width) {
  let lines = 1;
  let used = 0;
  for (const piece of RC.folderParts(text)) {
    if (used && used + piece.length > width) { lines++; used = 0; }
    used += piece.length;
  }
  return lines;
}

test('the card cuts the long folder to the same folder with slashes and with backslashes', () => {
  const folder = DEEP.file.slice(0, DEEP.file.lastIndexOf('/'));
  for (const sep of ['/', '\\']) {
    const own = folder.split('/').join(sep);
    assert.equal(RC.folderShown(own), CUT.split('/').join(sep));
    assert.equal(RC.folderWhole(own), own);
  }
});

test('the whole long folder takes at least one line more than the cut one at any line width from 50 to 160 characters', () => {
  const folder = DEEP.file.slice(0, DEEP.file.lastIndexOf('/'));
  const longest = Math.max(...RC.folderParts(folder).map((p) => p.length));
  assert.ok(longest < 50, `no name between two slashes is longer than the narrowest line: ${longest}`);
  /* The card's folder line is some 420px to 600px wide in the windows the step runs in, at a 12px font: five to eight
     and a half pixels a character, from the narrower fonts of Windows to the wider ones of Linux. */
  for (let width = 50; width <= 160; width++) {
    const cut = linesOf(RC.folderShown(folder), width);
    const whole = linesOf(RC.folderWhole(folder), width);
    assert.ok(whole >= cut + 1, `${width} characters a line: the whole folder takes ${whole} lines, the cut one ${cut}`);
  }
});
