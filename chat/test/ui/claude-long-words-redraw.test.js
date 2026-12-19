// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step in test/vscode/chat/lib/claude-long-words.js adjusts the Claude Code page width by a few pixels to
 * match the number of columns used to measure the panel's rows for comparison with the page's long lines. Like the
 * panel, the page keeps a long line's original cutoff until the width of its change box shifts by more than FOLLOW_STEP
 * pixels, so the step resizes past that threshold and back to redraw the line at the comparison width. The page may have
 * been moved wider or narrower, so it goes past the widest width it has had since the line was drawn.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const DF = require('../../media/claude-diff-fold.js');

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

test('after moving the page to the panel\'s columns, the step moves it past FOLLOW_STEP and back before it reads the rows', () => {
  const nudge = STEP.indexOf('COL.nextWidth(page, held, edit, want)');
  const redraw = STEP.indexOf('await sizeTo(widest + DF.FOLLOW_STEP + 8);');
  const back = STEP.indexOf('page = await sizeTo(page);', redraw);
  const read = STEP.indexOf('seen = await settled(tag);', back);
  const drawn = STEP.indexOf('the rows are drawn again for the width of their box');
  assert.ok(nudge > 0 && redraw > nudge && back > redraw && read > back && drawn > read, 'resized to that width, then past the step and back, then read');
  assert.match(STEP.slice(nudge, redraw), /if \(seen\) \{/, 'at every width, the page moved or not');
});

test('the step goes past FOLLOW_STEP beyond the widest page since the rows were drawn, as it may have moved the page narrower', () => {
  const loop = STEP.indexOf('for (const [px, name, tag, want] of WIDTHS)');
  assert.ok(STEP.lastIndexOf('let widest = WIDTHS[0][0];', loop) > 0, 'the turn is drawn at the first width');
  assert.ok(STEP.indexOf('widest = Math.max(widest, got);', loop) > loop, 'each width the page is sized to counts');
  assert.match(STEP.slice(loop), /page = await sizeTo\(next\);\n\s*widest = Math\.max\(widest, page\);/, 'each move to the columns counts');
  const back = STEP.indexOf('page = await sizeTo(page);', loop);
  assert.ok(STEP.indexOf('widest = page;', back) > back, 'once drawn again, they are drawn for the page as it is');
  /* A page 393px wide whose rows hold more columns than the panel's is moved narrower, to 373px. Past FOLLOW_STEP of
     the page alone (413px) is within it of the 393px the rows were drawn at, so they would not be drawn again. */
  const drawnAt = 393, page = 373;
  const moved = (from, to) => Math.abs(to - from) > DF.FOLLOW_STEP;
  assert.equal(moved(drawnAt, page + DF.FOLLOW_STEP + 8), false);
  const far = Math.max(drawnAt, page) + DF.FOLLOW_STEP + 8;
  assert.ok(moved(drawnAt, far) && moved(far, page), 'past the step from where they were drawn, and back');
});
