// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A profile of the stand-in claude program (../claude-stand-in.js) for test/vscode/chat/lib/claude-menu-rows.js: the
   program lists COMMANDS, two of them with the shorter words a program gives for a command's line in the menu
   (menuDescription), and one skill of a plugin's; it says it refuses reports for the session (feedback_mode disabled),
   and each turn says the organization refuses feedback too (productFeedbackDisabled); get_skills_dialog gives SKILLS,
   the one that command stands for. */
const COMMANDS = Object.freeze([
  { name: 'compact', description: 'Free up context by summarizing the conversation so far' },
  { name: 'context', description: 'Show what fills the context window', menuDescription: 'Show current context usage' },
  { name: 'clear', description: 'Clear conversation history and free up context', aliases: ['reset'] },
  { name: 'model', description: 'Set the AI model for Claude Code' },
  { name: 'code-review', description: 'Review the current diff, or a PR number/branch/path target, for correctness bugs, in depth and at length', menuDescription: 'Review the current diff or a PR for bugs' },
  { name: 'config', description: 'Set a setting by key' },
  { name: 'recap', description: 'Generate a one-line session recap now' },
  { name: 'release-notes', description: '(demo-plugin) Write release notes for the changes since the last tag' },
]);
const SKILLS = Object.freeze([
  { name: 'release-notes', display_name: 'release-notes', description: 'Write release notes for the changes since the last tag', source: 'plugin', tokens: 120, state: 'on', locked_by: 'plugin', advertised: true },
]);

function control(request, defaults) {
  if (request.subtype === 'initialize') {
    const d = defaults(request);
    return { ...d, commands: COMMANDS.map((c) => ({ ...c })), feedback_mode: { kind: 'disabled' } };
  }
  if (request.subtype === 'get_skills_dialog') return { skills: SKILLS.map((s) => ({ ...s })) };
  return undefined;
}

module.exports = { control, COMMANDS, SKILLS, productFeedbackDisabled: true };
