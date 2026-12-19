// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-menu-words.js. The
   program lists COMMANDS, among them /clear with its other names and a command whose words in the menu are shorter.
   Its models take the five effort levels, and Medium is the one applied. */
/* The model the stand-in runs and reports. Default resolves to it, so the menu checks Default, as it does with the
   real program. */
const OWN = 'claude-stand-in-1';
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const COMMANDS = Object.freeze([
  { name: 'clear', description: 'Start a new session with empty context; loops carry over, and the old one stays in /resume', aliases: ['reset', 'new'] },
  { name: 'init', description: 'Initialize a new CLAUDE.md file with codebase documentation' },
  { name: 'review', description: 'Review a pull request in full, file by file, with comments on every change', menuDescription: 'Review a pull request' },
]);

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, commands: COMMANDS.map((c) => ({ ...c, ...(c.aliases ? { aliases: c.aliases.slice() } : {}) })),
      models: [{ value: 'default', resolvedModel: OWN, displayName: 'Default', description: 'The stand-in model', supportsEffort: true, supportedEffortLevels: LEVELS.slice() }] };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, effort: 'medium' } };
  }
  return undefined;
}

module.exports = { control, COMMANDS, LEVELS };
