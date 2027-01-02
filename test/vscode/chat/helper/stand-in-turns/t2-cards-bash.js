// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t2-cards-bash]`, for the window test's
   request cards (lib/t2-cards-bash.js): the model asks to run each of BASH.commands, one after the other, each request
   suggesting the rule BASH.rule and access to the folder BASH.folder, both kept for this project (just you), as Claude
   Code suggests them for a command that reaches outside the project. After each answer the model says how it was
   answered, with the places an allow for more than once kept its grant in; the turn ends after the last. */
const { DECLINED } = require('../claude-stand-in');
const BASH = Object.freeze({
  commands: ['npm test -- --runInBand', 'npm test -- --coverage'],
  description: 'Run the tests',
  rule: 'npm test:*',
  folder: '/srv/shared/fixtures',
  output: '12 passing',
});

async function play(ctx) {
  const said = [];
  for (const command of BASH.commands) {
    const toolId = ctx.id('toolu');
    const input = { command, description: BASH.description };
    ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input }], 'tool_use');
    const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: 'Bash', display_name: 'Bash', input, tool_use_id: toolId, description: BASH.description,
      permission_suggestions: [{ type: 'addRules', rules: [{ toolName: 'Bash', ruleContent: BASH.rule }], behavior: 'allow', destination: 'localSettings' },
        { type: 'addDirectories', directories: [BASH.folder], destination: 'localSettings' }] });
    const allowed = !!answer && answer.behavior === 'allow';
    ctx.result(toolId, allowed ? BASH.output : DECLINED, allowed ? { stdout: BASH.output, stderr: '', interrupted: false, isImage: false } : undefined);
    const kept = allowed && Array.isArray(answer.updatedPermissions) ? [...new Set(answer.updatedPermissions.map((p) => p && p.destination).filter(Boolean))] : [];
    const words = !allowed ? 'Refused.' : kept.length ? `Allowed and kept in ${kept.join(', ')}.` : 'Allowed once.';
    said.push(words);
    ctx.answer([{ type: 'text', text: words }], said.length === BASH.commands.length ? 'end_turn' : 'tool_use');
  }
  ctx.end(said.join(' '));
}

module.exports = { play, BASH };
