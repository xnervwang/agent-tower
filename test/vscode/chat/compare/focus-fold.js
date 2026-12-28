// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation cx-compare pictures to hold Agent Tower's Codex page in Focus view beside Codex's own page, written
 * by test/corpus/codex-work-items.js: one turn of a dozen steps (reads, a search, commands, file changes), thinking
 * between them and a narration in their middle, then its answer. Codex's page folds its work under "Worked for …";
 * Agent Tower's page in Focus view puts the steps either side of the narration in a line each, in Codex's words, the
 * narration in view between them, with the turn's time line once, over the answer (media/codex-timeline.js focusFold,
 * focusWords). Pictured as the pages open, with Agent Tower's page in
 * Focus view beside Codex's at rest (focus), and with each opened (focus-open).
 */
const path = require('path');
const { conversation } = require(path.join(__dirname, '..', '..', '..', 'corpus', 'codex-work-items.js'));

const DAY = 86400000;
const ID = '019b2c20-0000-7000-8000-000000000001';
const USER = 'Fix the refund importer.';
const ANSWER = 'The refunds keep their sign now, and the tests pass.';
/* A Focus view line keeps each of its phrases on one line (media/focus-view.js rows()). */
const nb = (s) => s.replace(/ /g, '\u00a0');
/* The lines before and after the narration. */
const WORDS = [[nb('Read 2 files'), nb('searched files'), nb('ran a command')].join(', '), [nb('Edited 2 files'), nb('ran a command')].join(', ')];
const NARRATION = 'The CSV importer drops the sign of a refund.';

function cases({ cwd, now }) {
  const c = conversation({ id: ID, cwd, start: now - 2 * DAY });
  c.turn({ user: USER, steps: [
    { reasoning: ['**Finding the importers**'] },
    { command: "sed -n '1,80p' src/import/csv.js", output: '// the CSV importer\n' },
    { command: "sed -n '1,80p' src/import/json.js", output: '// the JSON importer\n' },
    { command: 'rg -n "refund" src', output: 'src/refunds.js:3:export function refund(row) {\n' },
    { reasoning: ['**Checking the failing case**'] },
    { command: 'npm test -- refunds', output: '1 failing\n', exit: 1 },
    { say: NARRATION, phase: 'commentary' },
    { reasoning: ['**Editing the parser**'] },
    { patch: [{ path: 'src/import/csv.js', update: '@@ -1 +1 @@\n-// the CSV importer\n+// the CSV importer, signs kept\n' }] },
    { patch: [{ path: 'src/refunds.js', update: '@@ -1 +1 @@\n-// refunds\n+// refunds, signed\n' }] },
    { command: 'npm test', output: '12 passing\n' },
    { say: ANSWER, phase: 'final_answer' },
  ] });
  const tower = (what, has, lacks = []) => ({ expect: { side: 'tower', what, has, lacks } });
  return [{ name: 'focus-fold', rollouts: [{ id: c.id, lines: c.lines }], ready: USER, live: [
    { click: { tower: 'Showing thinking and tool calls' } }, { picture: 'focus' },
    tower('in Focus view the turn\'s steps either side of the narration are a line each in Codex\'s words, the narration and the answer in view, and no thought',
      [...WORDS, NARRATION, ANSWER], ['Finding the importers', 'Checking the failing case', 'Editing the parser']),
    { expandAll: { official: true }, click: { tower: nb('Edited 2 files') } }, { picture: 'focus-open' },
  ] }];
}

module.exports = { cases };
