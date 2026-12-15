// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Fork Conversation (a copy of the whole conversation, chat/index.js forkWhole) says while the copy is made and
 * when making it fails, by the conversation's engine: Codex's panel says Branching chat… and Failed to branch chat;
 * the others say nothing while it is made, and that the conversation could not be forked.
 */

function forkWords(engine) {
  if (engine === 'codex') return { during: 'Branching chat…', failed: 'Failed to branch chat' };
  return { during: '', failed: 'The conversation could not be forked' };
}

module.exports = { forkWords };
