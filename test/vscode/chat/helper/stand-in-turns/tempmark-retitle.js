// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:tempmark-retitle] <title>`, for the window
   step of a temporary conversation's hourglass (lib/temp-mark.js): the conversation renames itself as a Claude Code
   conversation does, by running the work plan plugin's retitle.py from its Bash tool with the title on standard input
   and the conversation's id in CLAUDE_CODE_SESSION_ID. The window that has it open sees the Bash call, takes the rename
   request retitle.py writes and renames the conversation; the turn ends with what retitle.py printed. On a machine with
   no Python the stand-in writes that request itself, as retitle.py writes it (test/lib/retitle-request.js), and ends
   the turn with what retitle.py would have printed; the call is the same. */
const os = require('os');
const path = require('path');
const R = require('../../../../lib/retitle-request');

const ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'retitle.py');
/* The plugin's data folder, where the window reads Claude Code's rename requests (chat/src/host/engine-source.js
   planDirFor). */
const dataDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'plugins', 'data', 'agent-work-plan-agent-tower');
/* The agent retitle.py names in its request and the variable it reads the conversation from: plan_agent.AGENT and
   SELF_ENV in shared/plugin/claude/plan_agent.py. */
const AGENT = 'Claude Code';
const ENV = 'CLAUDE_CODE_SESSION_ID';
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

/* What retitle.py printed, or would have printed, renaming conversation `sessionId` to `title`. */
async function run(title, sessionId) {
  return (await R.retitle({ script: SCRIPT, dataDir: dataDir(), env: ENV, agent: AGENT, sessionId, title })).out;
}

async function play(ctx, words) {
  const title = String(words || '').trim() || 'Renamed by itself';
  const sessionId = ctx.base().session_id;
  ctx.answer([{ type: 'text', text: 'Renaming this conversation.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  const command = `python3 ${quote(SCRIPT)} ${quote(dataDir())} <<'EOF'\n${title}\nEOF`;
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'Bash', input: { command, description: 'Rename this conversation' } }], 'tool_use');
  /* Waits a moment: the window takes the request only after it has seen the call among the conversation's events. */
  await new Promise((r) => setTimeout(r, 300));
  const said = await run(title, sessionId);
  ctx.result(toolId, said);
  ctx.answer([{ type: 'text', text: said }], 'end_turn');
  ctx.end(said);
}

module.exports = { play, run, SCRIPT, dataDir, AGENT, ENV };
