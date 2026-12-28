// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A core window step that clicks or points at a row of the Work plan view by its title brings a conversation's tab to
 * the front itself, with openConv(), before it does. The view shows the plan of the conversation whose tab is in
 * front, and a step does not always run right after the steps before it in the step table: a segment of a whole run
 * (test/vscode/full-plan.js; on macOS the core window test is cut into segments) and a failed step's run alone take
 * it with only the steps it needs, so the tab in front is the one the last of those left, not one that a step between
 * them in the table opened. Read from each step's file as it is (lib/step-code.js readStepFile()).
 */
const fs = require('fs');
const path = require('path');

const ROW = /\b(?:clickRow|rowLoc)\(\s*'agentTower\.workPlan'/;
const TAB = /\bopenConv\(/;

/* Whether `body` reaches a row of the Work plan view by its title before it has brought a conversation to the front. */
function rowBeforeTab(body) {
  const row = body.search(ROW);
  if (row < 0) return false;
  const tab = body.search(TAB);
  return tab < 0 || tab > row;
}

module.exports = async ({ eq, root }) => {
  const vscode = path.join(root, 'test', 'vscode');
  const steps = require(path.join(vscode, 'lib', 'steps.js'));
  const code = require(path.join(vscode, 'lib', 'step-code.js'));

  eq([
    rowBeforeTab("    await showPlanView();\n    await clickRow('agentTower.workPlan', '2. Rewrite the parser');"),
    rowBeforeTab("    await showPlanView();\n    await clickRow('agentTower.workPlan', 'x');\n    await openConv('asks-new');"),
    rowBeforeTab("    await openConv('asks-new');\n    await showPlanView();\n    const row = rowLoc('agentTower.workPlan', 'x');"),
    rowBeforeTab("    await showPlanView();\n    const r = await planRows();"),
    rowBeforeTab("    await clickRow('agentTower.conversations', 'x');"),
  ], [true, true, false, false, false],
  'a body that clicks or points at a Work plan row by its title is found when no openConv() comes before it, and not when one does, nor when it only reads the rows or uses another view');

  const all = Object.values(steps.load());
  const unread = [], early = [];
  let reaching = 0;
  for (const s of all) {
    const read = code.readStepFile(fs.readFileSync(path.join(steps.DIR, `${s.name}.js`), 'utf8'));
    if (!read) { unread.push(s.name); continue; }
    if (ROW.test(read.body)) reaching++;
    if (rowBeforeTab(read.body)) early.push(s.name);
  }
  eq(unread, [], 'every core step\'s file is read');
  eq([reaching > 3, early], [true, []],
    'each core step that clicks or points at a Work plan row by its title brings a conversation\'s tab to the front itself before it, as a segment or a run alone takes it with only the steps it needs');
};
