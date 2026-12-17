// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-open-diff-wide]`, for the window test
   of Open diff on a wide Claude Code page (lib/claude-open-diff-wide.js). The model edits SHORT.file, in a folder of one
   short name, and then LONG.file, in folders whose names fill a row wider than the page, each edit replacing its `old`
   with its `new` and its result right after it, and ends the turn. The step writes the files first. */
const fs = require('fs');
const path = require('path');

const SHORT = Object.freeze({ file: 'expenses/wide_rates.py', before: 'RATE_X = 1\nRATE_Y = 2\n', old: 'RATE_X = 1', new: 'RATE_X = 10' });
/* Folders long enough that, cut at their start, their words reach the row's end on a page as wide as a window. */
const DEEP = ['quarterly_reports_for_the_regional_offices', 'archived_versions_kept_for_the_auditors', 'second_half_of_the_fiscal_year_with_corrections',
  'rates_and_conversions_used_by_the_ledger', 'figures_checked_again_after_the_review_meeting', 'copies_sent_to_the_head_office_for_approval'];
const LONG = Object.freeze({ file: ['expenses', ...DEEP, 'deep_rates.py'].join('/'), before: 'RATE_A = 1\nRATE_B = 2\n', old: 'RATE_A = 1', new: 'RATE_A = 10' });
const END = 'Changed both wide rates.';

/* What Claude Code's Edit gives back for a change of `was` in `file`. */
function edited(file, was, e) {
  return { filePath: file, oldString: e.old, newString: e.new, originalFile: was,
    structuredPatch: [{ oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${e.old}`, `+${e.new}`] }], userModified: false, replaceAll: false };
}

async function play(ctx) {
  for (const e of [SHORT, LONG]) {
    const file = path.join(ctx.cwd, e.file);
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Edit', input: { file_path: file, old_string: e.old, new_string: e.new, replace_all: false } }], 'tool_use');
    const was = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, was.replace(e.old, e.new));
    ctx.result(id, `The file ${file} has been updated successfully.`, edited(file, was, e));
  }
  ctx.answer([{ type: 'text', text: END }], 'end_turn');
  ctx.end(END);
}

module.exports = { play, SHORT, LONG, END };
