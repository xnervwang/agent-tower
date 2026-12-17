// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step in test/vscode/chat/lib/claude-long-words.js adjusts the Claude Code page width by a few pixels to
 * match the number of columns used to measure the panel's rows for comparison with the page's long lines. Like the
 * panel, the page keeps a long line's original cutoff until the width of its change box shifts by more than FOLLOW_STEP
 * pixels, so the step resizes past that threshold and back to redraw the line at the comparison width.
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
  const redraw = STEP.indexOf('await sizeTo(page + DF.FOLLOW_STEP + 8);');
  const back = STEP.indexOf('page = await sizeTo(page);', redraw);
  const read = STEP.indexOf('seen = await settled(tag);', back);
  const drawn = STEP.indexOf('the rows are drawn again for the width of their box');
  assert.ok(nudge > 0 && redraw > nudge && back > redraw && read > back && drawn > read, 'resized to that width, then past the step and back, then read');
  assert.match(STEP.slice(nudge, redraw), /if \(seen && page !== got\) \{/, 'only when the page was moved');
});
