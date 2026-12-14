// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title of a Codex conversation Codex has no name for, as Codex's own page titles one from its first message: the
 * request after the last "## My request:" (or "## My request for Codex:"), so that a message that went with files, a
 * selection or a long paste is listed by its words rather than by the heading of the files; any other message is
 * listed as it is. The row (mapper.js sessionInfoOf) and the conversation opened (its title) agree.
 */
const path = require('path');

const ID = '01a2f000-0000-7000-8000-0000000000a1';

module.exports = async ({ eq, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { sessionInfoOf, filesHead } = require(path.join(dir, 'mapper.js'));
  const { createConversation } = require(path.join(dir, 'conversation.js'));
  const row = (preview, more = {}) => sessionInfoOf({ id: ID, preview, cwd: '/w', createdAt: 1, updatedAt: 1, status: { type: 'idle' }, ...more });
  const withFiles = `${filesHead([{ name: 'Pasted text.txt', path: '/c/scratch/-w/x/attachments/y/Pasted text.txt' }, { name: 'budget.py', path: '/w/budget.py', startLine: 2, endLine: 3 }])}Read the pasted text.\n`;
  eq(row(withFiles).title, 'Read the pasted text.', 'a first message that went with files is listed by the words under its "## My request:"');
  eq(row('\n# Context from my IDE setup:\n\n## Open tabs:\n- a.py\n\n## My request for Codex:\nFix the parser.\nThen run the tests.').title, 'Fix the parser.',
    'as is one under "## My request for Codex:", by its first line');
  eq(row('Add a budget check to the report.').title, 'Add a budget check to the report.', 'a message without that heading is listed as it is');
  eq(row(withFiles, { name: 'Pasted rows' }).title, 'Pasted rows', 'a name Codex gives wins');
  const conv = createConversation({ server: { request: async () => ({}) }, thread: { id: ID, cwd: '/w', preview: withFiles }, log: () => {} });
  eq(conv.title, 'Read the pasted text.', 'the conversation opened has the same title as its row');
  conv.dispose();
};
