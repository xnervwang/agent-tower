// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Open diff in the note over a Claude Code request card's cut lines (media/claude-box-cap.js paintNote, wired in
 * media/chat.js): the Claude Code panel's new look always puts it after "Long lines are cut here.", also on the open
 * card that has no View diff line, so the page offers it whenever the request brings a change, and a press of it opens
 * the change as View diff would.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const CALL = 'window.ClaudeBoxCap.lines(entry.el, file ? shown : null, { doc: document, open: ';

/* The page's `open` for the card's lines, as a function of the request `req` and the card's `entry`. */
function opener() {
  const at = SRC.indexOf(CALL);
  assert.ok(at > 0, 'the page lays out the card\'s lines with an opener');
  const end = SRC.indexOf(' });\n', at);
  const expr = SRC.slice(at + CALL.length, end);
  // eslint-disable-next-line no-new-func
  return new Function('req', 'entry', `return (${expr})();`);
}

test('the note\'s Open diff opens the change of a request that brings one, though View diff is hidden', () => {
  const open = opener();
  let clicks = 0;
  const entry = { diffBtn: { hidden: true, click: () => { clicks++; } } };
  const run = open({ hasDiff: true }, entry);
  assert.equal(typeof run, 'function', 'offered on the open card, whose View diff the new look hides');
  run();
  assert.equal(clicks, 1, 'pressed, it opens the change as View diff does');
  entry.diffBtn.hidden = false;
  assert.equal(typeof open({ hasDiff: true }, entry), 'function', 'and where View diff shows');
});

test('no Open diff for a request that brings no change', () => {
  const open = opener();
  const entry = { diffBtn: { hidden: false, click: () => assert.fail('nothing to open') } };
  assert.equal(open({ hasDiff: false }, entry), null);
  assert.equal(open({}, entry), null);
});

test('the open card of the new look still shows no View diff line', () => {
  assert.ok(SRC.includes("entry.diffBtn.hidden = !req.hasDiff || (!decided && NEW_LOOK && AGENT === 'Claude Code');"));
  const at = SRC.indexOf(CALL);
  const expr = SRC.slice(at, SRC.indexOf(' });\n', at));
  assert.ok(!expr.includes('diffBtn.hidden'), 'the note\'s Open diff does not follow it');
});
