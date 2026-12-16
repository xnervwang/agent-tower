// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/t1-menu.js: the program
   lists two slash commands of its own, its default model takes the five efforts, and it applies Medium until an effort
   is set with apply_flag_settings, which get_settings then says it applies. Its answer to initialize names no account;
   the other t1-menu profiles add one (withAccount). */
const COMMANDS = Object.freeze([
  Object.freeze({ name: 'init', description: 'Initialize a new CLAUDE.md file with codebase documentation', argumentHint: '' }),
  Object.freeze({ name: 'pr-comments', description: 'Get comments from a GitHub pull request', argumentHint: '' }),
]);
const LEVELS = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
const FIRST = 'medium';

let effort = FIRST;

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, commands: COMMANDS.map((c) => ({ ...c })),
      models: d.models.map((m) => ({ ...m, supportsEffort: true, supportedEffortLevels: LEVELS.slice() })) };
  }
  if (request.subtype === 'get_settings') {
    const d = defaults(request);
    return { ...d, applied: { ...d.applied, effort } };
  }
  if (request.subtype === 'apply_flag_settings' && request.settings && Object.prototype.hasOwnProperty.call(request.settings, 'effortLevel')) {
    effort = LEVELS.includes(request.settings.effortLevel) ? request.settings.effortLevel : FIRST;
    return {};
  }
  return undefined;
}

/* This profile with `account` in its answer to initialize, as the program says there how it signs in. */
function withAccount(account) {
  return (request, defaults) => {
    const r = control(request, defaults);
    return request.subtype === 'initialize' ? { ...r, account: { ...account } } : r;
  };
}

module.exports = { control, withAccount, COMMANDS, LEVELS, FIRST };
