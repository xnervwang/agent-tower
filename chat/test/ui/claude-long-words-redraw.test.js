// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step in test/vscode/chat/lib/claude-long-words.js adjusts the Claude Code page width by a few pixels so
 * that the page has as many columns as the panel had when its rows were measured; the page's long lines are compared
 * against those rows. Like the panel, the page keeps a long line's original cutoff until the width of its change box
 * shifts by more than FOLLOW_STEP pixels, so the step resizes past that threshold and back to redraw the line at the
 * comparison width. The page may have been moved wider or narrower, and a page wider than 400px takes room from the box
 * for the rail, so the step reads the box's own width and widens the page until the box is past the threshold of every
 * width it has had since the line was drawn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DF = require('../../media/claude-diff-fold.js');
const COL = require('../../../test/vscode/chat/lib/claude-long-words-columns');

const STEP = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'test', 'vscode', 'chat', 'lib', 'claude-long-words.js'), 'utf8');

test('a box follows a change of its width only past 32px, as the panel\'s does', () => {
  assert.equal(DF.FOLLOW_STEP, 32);
});

test('a line is cut at the width its box was first drawn at, so moving the page a few pixels keeps that cut', () => {
  const line = 'exec ./bin/deploy --some-very-long-flag-name=production --region=us-west-2 --dry-run -v --config=./config/deploy/production.settings.yaml --timeout=600';
  const rows = [{ k: '+', t: line }];
  const narrow = DF.fold({ rows, more: 0 }, { width: 262, fontSize: 11.05, whole: true });
  const wider = DF.fold({ rows, more: 0 }, { width: 271, fontSize: 11.05, whole: true });
  assert.notEqual(narrow.change.rows[0].t, wider.change.rows[0].t, 'two widths 9px apart cut the line in two places');
  assert.ok(wider.change.rows[0].t.endsWith('--region=us-west-2 '), 'the wider one after the space, as the panel\'s row at 34 columns ends');
});

test('before reading a box\'s lines, the step makes sure they are drawn for the box\'s current width, after sizing the page and again after moving it to the panel\'s columns', () => {
  const sure = STEP.indexOf('const surely = async (at, went) => {');
  const body = STEP.slice(sure, STEP.indexOf('\n    };\n', sure));
  assert.ok(sure > 0, 'the step has a surely() helper');
  assert.match(body, /if \(box > 0 && low === high && high === box\) return at;/, 'it returns at once when the lines are already drawn for the box\'s width');
  assert.match(body, /!\(low === high && high === box\)/, 'otherwise it widens the page until the box is more than FOLLOW_STEP past every earlier width');
  assert.match(body, /far = await sizeTo\(far \+ high \+ DF\.FOLLOW_STEP \+ 8 - box\);\n\s*box = await boxNow\(\);\n\s*boxIs\(box\);/, 'after each widening it reads the box width and records it');
  assert.match(body, /const back = await sizeTo\(at\);\n\s*boxIs\(await boxNow\(\)\);/, 'then it moves the page back');
  assert.match(STEP, /const boxIs = \(b\) => \{ \[low, high\] = COL\.drawnFor\(\[low, high\], b, DF\.FOLLOW_STEP\); \};/);
  const loop = STEP.indexOf('for (const [px, name, tag, want] of WIDTHS)');
  const sized = STEP.indexOf('const got = await sizeTo(px);', loop);
  const first = STEP.indexOf('let page = await surely(got, went);', sized);
  const read = STEP.indexOf('let seen = await settled(tag);', first);
  const nudge = STEP.indexOf('COL.nextWidth(page, held, edit, want)', read);
  const unsure = STEP.indexOf('if (seen && !(low === high && high === seen.rows[0].box)) {', nudge);
  const again = STEP.indexOf('page = await surely(page, went);', unsure);
  const reread = STEP.indexOf('seen = await settled(tag);', again);
  const drawn = STEP.indexOf('the rows are drawn again for the width of their box', reread);
  assert.ok(loop > sure && sized > loop && first > sized && read > first && nudge > read && unsure > nudge && again > unsure && reread > again && drawn > reread,
    'each width is made sure before each of its two readings');
  const settles = STEP.split('seen = await settled(tag);\n').slice(1).filter((rest) => /^\s*if \(seen\) boxIs\(seen\.rows\[0\]\.box\);/.test(rest)).length;
  assert.equal(settles, 2, 'both readings record the box width');
});

test('the range of widths a box\'s lines may be drawn for, as a 393px page whose box holds more columns than the panel\'s is moved around', () => {
  const S = DF.FOLLOW_STEP;
  /* The turn drawn at 393px, its box 339px; moved narrower to 373px, the box 319px: within the step, not followed. */
  let d = COL.drawnFor([0, 0], 339, S);
  assert.deepEqual(d, [339, 339]);
  d = COL.drawnFor(d, 319, S);
  assert.deepEqual(d, [319, 339]);
  /* At 433px the page is wider than 400px and the rail takes its room, so the box is 350px: still within FOLLOW_STEP of
     339px, so widening the page by FOLLOW_STEP and a few pixels is not enough on its own. */
  assert.deepEqual(COL.drawnFor(d, 350, S), [319, 350]);
  /* Widened further, a 379px box could still be drawn for 350px. At 473px the box is 390px, more than FOLLOW_STEP past
     every earlier width, so its lines are drawn for 390px; moved back to 319px, they are drawn for 319px. */
  d = COL.drawnFor(d, 350, S);
  assert.deepEqual(COL.drawnFor(d, 379, S), [319, 379]);
  d = COL.drawnFor(d, 390, S);
  assert.deepEqual(d, [390, 390]);
  assert.deepEqual(COL.drawnFor(d, 319, S), [319, 319]);
  /* A box width of 0, from a box that was not read, leaves the range unchanged. */
  assert.deepEqual(COL.drawnFor([300, 310], 0, S), [300, 310]);
});
