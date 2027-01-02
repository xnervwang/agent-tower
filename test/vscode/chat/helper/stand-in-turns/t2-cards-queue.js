// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t2-cards-queue]`, for the window test's
   queue of diffs (lib/t2-cards-queue.js): the model starts three subagents at once, each of which asks to Edit one of
   FILES, held as BEFORE, to AFTER; the three requests come one after the other while none is answered yet. Each
   subagent goes on as its own answer comes: an allow writes its file, and it replies; once all three have, the model
   says which files were changed. */
const { DECLINED } = require('../claude-stand-in');
const fs = require('fs');
const path = require('path');

const FILES = Object.freeze(['queue/alpha.txt', 'queue/beta.txt', 'queue/gamma.txt']);
const BEFORE = 'version = 1\n';
const AFTER = 'version = 2\n';

async function play(ctx) {
  const agents = FILES.map((f) => ({ file: path.join(ctx.cwd, f), name: path.basename(f), agent: ctx.id('toolu'), edit: ctx.id('toolu'), agentId: `a${ctx.id('agent').replace(/\W/g, '')}` }));
  ctx.answer([{ type: 'text', text: 'Three subagents will each change one file.' },
    ...agents.map((a) => ({ type: 'tool_use', id: a.agent, name: 'Agent', input: { description: `Bump ${a.name}`, prompt: `Set the version in ${a.name} to 2.`, subagent_type: 'general-purpose' } }))], 'tool_use');
  const asked = agents.map((a) => {
    const input = { file_path: a.file, old_string: BEFORE, new_string: AFTER, replace_all: false };
    ctx.answer([{ type: 'tool_use', id: a.edit, name: 'Edit', input }], 'tool_use', a.agent);
    return ctx.ask({ subtype: 'can_use_tool', tool_name: 'Edit', display_name: 'Edit', input, tool_use_id: a.edit, description: a.name, agent_id: a.agentId,
      permission_suggestions: [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }] });
  });
  /* Each subagent runs its edit as soon as its own answer comes, as a subagent's call runs once it is allowed. */
  const changed = [];
  await Promise.all(agents.map((a, i) => asked[i].then((answer) => {
    const allowed = !!answer && answer.behavior === 'allow';
    if (allowed) { fs.writeFileSync(a.file, AFTER); changed.push(a.name); }
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: a.edit, content: allowed ? 'Updated.' : DECLINED, is_error: !allowed }] },
      parent_tool_use_id: a.agent, ...ctx.base() });
    const reply = allowed ? `${a.name} is at version 2.` : `${a.name} was left as it was.`;
    ctx.answer([{ type: 'text', text: reply }], 'end_turn', a.agent);
    ctx.result(a.agent, [{ type: 'text', text: reply }], { status: 'completed', prompt: `Set the version in ${a.name} to 2.`, content: [{ type: 'text', text: reply }] });
  })));
  changed.sort();
  const said = changed.length ? `Changed ${changed.join(', ')}.` : 'Changed nothing.';
  ctx.answer([{ type: 'text', text: said }], 'end_turn');
  ctx.end(said, { num_turns: 4 });
}

module.exports = { play, FILES, BEFORE, AFTER };
