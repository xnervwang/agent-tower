// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Why the conversation host does not deliver a message to a conversation that waits on the user: in the words a
 * window gives for the same wait (chat/src/host/engine-source.js busyReason), which are Claude Code Plus's.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { waitingWhy } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const w = (o) => waitingWhy({ status: 'waiting', ...o });
  eq(w({ waitingKind: 'question' }), 'it is waiting in its window for the user to answer its question', 'a question, as Claude Code Plus says it');
  eq(w({ waitingKind: 'plan' }), 'it is waiting in its window for the user to approve its plan', 'a plan');
  eq(w({ waitingKind: 'choice' }), 'it is waiting in its window for the user to answer a dialog', 'a choice');
  eq(w({ waitingTool: 'Bash' }), 'it is waiting in its window for the user to approve Bash', 'an approval, naming the tool');
  eq(w({}), 'it is waiting in its window for the user to approve a tool', 'an approval of a tool not named');
  eq(waitingWhy({ status: 'running' }), '', 'not waiting: nothing');
  /* The same words as the window's, kind by kind. */
  const page = fs.readFileSync(path.join(root, 'chat', 'src', 'host', 'engine-source.js'), 'utf8');
  for (const words of ['it is waiting in its window for the user to answer its question', 'it is waiting in its window for the user to approve its plan',
    'it is waiting in its window for the user to answer a dialog']) eq(page.includes(`'${words}'`), true, `the window says "${words}" too`);
};
