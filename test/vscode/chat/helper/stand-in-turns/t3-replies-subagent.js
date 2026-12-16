// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for lib/t3-replies-subagent.js,
   `[turn:t3-replies-subagent]`: the model calls Agent, whose subagent replies once (`reply`) and hands back its report
   (`report`), and a last answer ends the turn. As Claude Code does, the turn is also written to the session's
   transcript, <config>/projects/<project>/<session>.jsonl (the config folder CLAUDE_CONFIG_DIR, else .claude in the home
   folder); the subagent's own transcript, which Claude Code keeps in <session>/subagents/, is not written, as when it
   was moved away or could not be read, so a window that reads the session back has the Agent call but none of the
   subagent's messages. The ids and words are made up. */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AGENT = Object.freeze({ description: 'Look for the README', prompt: 'Find the README of this folder and say what it holds.', type: 'general-purpose',
  reply: 'The README holds one heading.', report: 'Found it: a README with a heading.', id: 'a3f1c2d4e5b6a7980' });
const CLOSING = 'The helper found the README.';

/* The session's transcript in Claude Code's config folder `config`, as Claude Code names it. */
function transcriptOf(cwd, session, config = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude')) {
  return path.join(config, 'projects', String(cwd).replace(/[^a-zA-Z0-9]/g, '-'), `${session}.jsonl`);
}

async function play(ctx, words) {
  const session = ctx.base().session_id;
  const said = `[turn:t3-replies-subagent]${words ? ` ${words}` : ''}`;
  const agent = ctx.id('toolu');
  const input = { description: AGENT.description, prompt: AGENT.prompt, subagent_type: AGENT.type };
  const report = [{ type: 'text', text: AGENT.report }];
  const account = { status: 'completed', prompt: AGENT.prompt, agentId: AGENT.id, content: report, totalDurationMs: 1200, totalTokens: 900, totalToolUseCount: 0 };
  const t0 = Date.now();
  ctx.answer([{ type: 'tool_use', id: agent, name: 'Agent', input }], 'tool_use');
  ctx.answer([{ type: 'text', text: AGENT.reply }], 'end_turn', agent);
  ctx.result(agent, report, account);
  ctx.answer([{ type: 'text', text: CLOSING }], 'end_turn');

  const ids = Array.from({ length: 4 }, () => crypto.randomUUID());
  const at = (ms) => new Date(t0 + ms).toISOString();
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: ctx.cwd, sessionId: session, version: '2.1.346', gitBranch: '', ...o })}\n`;
  const model = (uuid, parent, id, content, ms, stop) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: at(ms), requestId: `req_stand_in_${uuid.slice(0, 8)}`,
    message: { model: ctx.model, id, type: 'message', role: 'assistant', content, stop_reason: stop, usage: ctx.usage } });
  const file = transcriptOf(ctx.cwd, session);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, [
    rec({ parentUuid: null, type: 'user', uuid: ids[0], timestamp: at(0), message: { role: 'user', content: said }, permissionMode: 'default', promptSource: 'sdk' }),
    model(ids[1], ids[0], 'msg_stand_in_agent', [{ type: 'tool_use', id: agent, name: 'Agent', input }], 100, 'tool_use'),
    rec({ parentUuid: ids[1], type: 'user', uuid: ids[2], timestamp: at(1300), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: agent, content: report }] }, toolUseResult: account }),
    model(ids[3], ids[2], 'msg_stand_in_closing', [{ type: 'text', text: CLOSING }], 1400, 'end_turn'),
  ].join(''));
  ctx.end(CLOSING, { num_turns: 2 });
}

module.exports = { play, AGENT, CLOSING, transcriptOf };
