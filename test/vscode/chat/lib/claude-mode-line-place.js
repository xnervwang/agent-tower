// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where Learn more goes in the auto mode line of a Claude Code page's message box, worked out from what
 * lib/claude-mode-line-look.js readLine() measures in the window. Kept apart from that step so that its unit test
 * (test/vscode/chat/claude-mode-line-place.test.js) loads it without the window's helpers.
 */
const round = (n) => Math.round(n * 10) / 10;

/*
 * Where Learn more belongs in line `v` (readLine()'s, its words on two lines or more), as the panel floats its first
 * action to the end of the words: `place` 'last' when the words' last line leaves room for it after the space they end
 * with (Learn more's width and its margins either side), 'own' when it would not even without that space, so that it
 * takes a line of its own under them; 'either' in between, where the space at the line's end decides it, and within
 * half a pixel of either bound. Which one a page shows depends on how wide its font sets the words: the same words leave
 * room on one computer and not on another.
 */
function learnPlace(v) {
  const need = v.learn.w + v.learn.margins[1] + v.learn.margins[3];
  const room = v.text.right - v.clauseRight;
  const place = room - v.space >= need + 0.5 ? 'last' : room <= need - 0.5 ? 'own' : 'either';
  return { place, room: round(room), space: round(v.space), need: round(need) };
}
/* Learn more's top from the box's top for place `p` ('last' or 'own'), with the words on lines `lh` high: its top
   margin under the top of the words' last line, or of the line under it. */
const learnTop = (v, p, lh) => v.text.y - v.box.y + lh * (p === 'last' ? v.lines - 1 : v.lines) + v.learn.margins[0];

module.exports = { learnPlace, learnTop };
