// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step in test/vscode/chat/lib/claude-long-words.js adjusts the Claude Code page width by a few pixels to
 * match the number of columns used to measure the panel's rows for comparison with the page's long lines. Like the
 * panel, the page keeps a long line's original cutoff until the width of its change box shifts by more than FOLLOW_STEP
 * pixels, so the step resizes past that threshold and back to redraw the line at the comparison width. The page may have
 * been moved wider or narrower, and a page past 400px gives the rail its room back, so the step reads the box's own width
 * and widens the page until the box is past the threshold of every width it has had since the line was drawn.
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

test('the step makes sure the box\'s lines are drawn for its width, at each width before it reads them and after moving the page to the panel\'s columns', () => {
  const sure = STEP.indexOf('const surely = async (at, went) => {');
  const body = STEP.slice(sure, STEP.indexOf('\n    };\n', sure));
  assert.ok(sure > 0, 'a helper that makes sure');
  assert.match(body, /if \(box > 0 && low === high && high === box\) return at;/, 'nothing to do where they surely are');
  assert.match(body, /!\(low === high && high === box\)/, 'widened until the box is past the step of every width it has had');
  assert.match(body, /far = await sizeTo\(far \+ high \+ DF\.FOLLOW_STEP \+ 8 - box\);\n\s*box = await boxNow\(\);\n\s*boxIs\(box\);/, 'each width it is widened to read off the box and counted');
  assert.match(body, /const back = await sizeTo\(at\);\n\s*boxIs\(await boxNow\(\)\);/, 'and moved back');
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
    'sized, made sure, read, moved to the columns, made sure again unless they surely are, read again');
  const settles = STEP.split('seen = await settled(tag);\n').slice(1).filter((rest) => /^\s*if \(seen\) boxIs\(seen\.rows\[0\]\.box\);/.test(rest)).length;
  assert.equal(settles, 2, 'each reading after a move to the columns or after making sure counts the box');
});

test('the widths a box\'s lines may be drawn for, through the moves of a page 393px wide whose box holds more columns than the panel\'s', () => {
  const S = DF.FOLLOW_STEP;
  /* The turn drawn at 393px, its box 339px; moved narrower to 373px, the box 319px: within the step, not followed. */
  let d = COL.drawnFor([0, 0], 339, S);
  assert.deepEqual(d, [339, 339]);
  d = COL.drawnFor(d, 319, S);
  assert.deepEqual(d, [319, 339]);
  /* At 433px a page past 400px gives the rail its room back, so its box is 350px: within the step of 339px still, as a
     move of FOLLOW_STEP and a few pixels past the page alone would leave it. */
  assert.deepEqual(COL.drawnFor(d, 350, S), [319, 350]);
  /* Widened on, a box of 379px could still be drawn for 350px; at 473px it is 390px, past the step of every width it
     has had: drawn for it; and back at 319px drawn for that. */
  d = COL.drawnFor(d, 350, S);
  assert.deepEqual(COL.drawnFor(d, 379, S), [319, 379]);
  d = COL.drawnFor(d, 390, S);
  assert.deepEqual(d, [390, 390]);
  assert.deepEqual(COL.drawnFor(d, 319, S), [319, 319]);
  /* A box that was not read leaves them as they were. */
  assert.deepEqual(COL.drawnFor([300, 310], 0, S), [300, 310]);
});
