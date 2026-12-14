// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands a Claude Code conversation lists (src/engines/claude/mapper.js commandsOf) keep the other names the
 * program gives a command (`aliases`), which the chat page's "/" menu matches as Claude Code's panel does.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const { commandsOf } = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  eq(commandsOf([
    { name: 'usage', description: 'Show usage', argumentHint: '', aliases: ['cost'] },
    { name: 'doctor', description: 'Check the setup', aliases: ['checkup', '', 7] },
    { name: 'compact', description: 'Compact the conversation', aliases: [] },
    { name: 'init' },
    { description: 'no name', aliases: ['x'] },
  ]), [
    { name: 'usage', description: 'Show usage', aliases: ['cost'] },
    { name: 'doctor', description: 'Check the setup', aliases: ['checkup'] },
    { name: 'compact', description: 'Compact the conversation' },
    { name: 'init', description: '' },
  ], 'a command keeps the names the program gives it beside its own, and one with none has no aliases field');
};
