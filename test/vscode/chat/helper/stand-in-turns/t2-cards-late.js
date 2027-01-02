// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t2-cards-late]`, for the window test's
   requests of subagents run in the background (lib/t2-cards-late.js): the model starts two subagents in the
   background, which the program answers at once ("Async agent launched successfully."), and the turn ends. Only then
   does each subagent ask to Edit its file of FILES, held as BEFORE, to AFTER, as Claude Code's subagents run in the
   background ask after the turn that started them has ended; the turn does not wait for the answers, so the stand-in
   plays the next message's turn meanwhile. An allow writes the file and the subagent says so. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const FILES = Object.freeze(['late/alpha.txt', 'late/beta.txt']);
const BEFORE = 'version = 1\n';
const AFTER = 'version = 2\n';
const STARTED = 'Two subagents are changing the files in the background.';

async function play(ctx) {
  const agents = FILES.map((f) => ({ file: path.join(ctx.cwd, f), name: path.basename(f), agent: ctx.id('toolu'), edit: ctx.id('toolu'), agentId: `b${ctx.id('agent').replace(/\W/g, '')}` }));
  const inputOf = (a) => ({ description: `Bump ${a.name}`, prompt: `Set the version in ${a.name} to 2.`, subagent_type: 'general-purpose', run_in_background: true });
  ctx.answer(agents.map((a) => ({ type: 'tool_use', id: a.agent, name: 'Agent', input: inputOf(a) })), 'tool_use');
  for (const a of agents) {
    ctx.result(a.agent, [{ type: 'text', text: `Async agent launched successfully.\nagentId: ${a.agentId}` }],
      { status: 'async_launched', isAsync: true, agentId: a.agentId, description: inputOf(a).description, prompt: inputOf(a).prompt });
  }
  ctx.answer([{ type: 'text', text: STARTED }], 'end_turn');
  ctx.end(STARTED);
  for (const a of agents) {
    const input = { file_path: a.file, old_string: BEFORE, new_string: AFTER, replace_all: false };
    ctx.answer([{ type: 'tool_use', id: a.edit, name: 'Edit', input }], 'tool_use', a.agent);
    ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: a.edit, description: a.name, agent_id: a.agentId,
      permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] }).then((answer) => {
      const allowed = !!answer && answer.behavior === 'allow';
      if (allowed) fs.writeFileSync(a.file, AFTER);
      ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: a.edit, content: allowed ? 'Updated.' : DECLINED, is_error: !allowed }] },
        parent_tool_use_id: a.agent, ...ctx.base() });
      ctx.answer([{ type: 'text', text: allowed ? `${a.name} is at version 2.` : `${a.name} was left as it was.` }], 'end_turn', a.agent);
    });
  }
}

module.exports = { play, FILES, BEFORE, AFTER, STARTED };
