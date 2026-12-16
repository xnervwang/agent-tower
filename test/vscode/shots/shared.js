// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The README's and the handbook's pictures of what the three kinds of conversation share: the Conversations list, the
 * chat page, the work plan, the Conversations panel and the rest. Each is a shot of test/vscode/readme-shots.js, whose
 * header says what a shot is and what the context `t` gives.
 */

const shots = [
  {
    /* The list with the three kinds of conversation, a Claude Code conversation's tab with its plan bar beside it, and
       the Conversations panel answering that conversation's newest question. */
    name: 'overview',
    async arrange(t) {
      await t.open('claude');
      await t.exec('agentTower.answerQuestionOf', t.ask);
      await t.sleep(2500);
      await t.list();
      await t.sleep(1000);
      await t.quiet();
      await t.away();
    },
    area: (t) => t.body(),
    restore: (t) => t.exec('workbench.action.closePanel').catch(() => {}),
  },
];

module.exports = { shots };
