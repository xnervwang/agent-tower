// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-h3-composer.js: the
   program lists two built-in commands of its own, /__h3-internal, which a chat page leaves out as Claude Code's panel
   does, and /h3-kept, which it lists. */
const COMMANDS = Object.freeze([
  Object.freeze({ name: '__h3-internal', description: 'An internal command of the program', argumentHint: '', builtin: true }),
  Object.freeze({ name: 'h3-kept', description: 'A built-in command the menu lists', argumentHint: '', builtin: true }),
]);

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, commands: [...(Array.isArray(d.commands) ? d.commands : []), ...COMMANDS.map((c) => ({ ...c }))] };
  }
  return undefined;
}

module.exports = { control, COMMANDS };
