// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a supervisor's notice says a waiting conversation waits on (src/supervisors/notices.js waitingWords), in Claude
 * Code Plus's words: for a Claude Code conversation the call it asks to approve with its command, the question it asked
 * or its plan; for a Codex or OpenCode conversation, what the user answers in its window, where a message does not reach
 * it meanwhile. The conversation host's session table carries the command of the call (src/agent-host/module-api.js).
 */
const path = require('path');

const CL = '64000000-0000-4000-8000-0000000000d1';

module.exports = async ({ eq, root }) => {
  const { waitingWords } = require(path.join(root, 'src', 'supervisors', 'notices.js'));
  const { createModuleApi } = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  eq([waitingWords(CL, { kind: 'permission', tool: 'Bash', input: 'rm -rf build' }), waitingWords(CL, { kind: 'permission', tool: 'Write' }),
    waitingWords(CL, { kind: 'question', text: 'Which day?' }), waitingWords(CL, { kind: 'plan' }), waitingWords(CL, { kind: 'choice' })],
  ['the user\'s answer to a permission prompt for Bash: rm -rf build', 'the user\'s answer to a permission prompt for Write',
    'an answer to a question it asked the user: Which day?', 'the user\'s approval of its plan', 'the user\'s answer to a dialog'],
  'a Claude Code conversation\'s wait, as Claude Code Plus words it');
  const tail = '; only the user can answer it there, and a message from you does not reach it meanwhile';
  eq([waitingWords('codex:Cx01', { kind: 'permission', tool: 'shell' }), waitingWords('codex:Cx01', { kind: 'question' }), waitingWords('codex:Cx01', { kind: 'planQuestion' })],
    [`the user to approve shell in its window${tail}`, `the user's answer to a question in its window${tail}`, `the user in its window${tail}`],
    'another agent\'s, as Claude Code Plus words it for a conversation of another agent');
  eq(waitingWords(CL, { kind: 'heldMessage' }), '', 'a message held in the box is not a wait the notice names');

  const rec = { key: `claude:${CL}`, id: CL, engine: 'claude', conv: { status: 'waiting', waitingKind: 'permission', waitingTool: 'Bash', waitingInput: 'npm\n test' }, clients: new Set() };
  const { api } = createModuleApi({ records: new Map([[rec.key, rec]]), backend: () => null, stateOf: () => 'waiting', log: () => {} });
  const row = api.sessions().find((r) => r.sessionId === CL);
  eq(row && row.waitingFor, { kind: 'permission', tool: 'Bash', input: 'npm test' }, 'the host\'s session table names the command of the call it waits on');
};
