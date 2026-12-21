// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:tempmark-retitle] <title>`, for the window
   step of a temporary conversation's hourglass (lib/temp-mark.js): the conversation renames itself as a Claude Code
   conversation does, by running the work plan plugin's retitle.py from its Bash tool with the title on standard input
   and the conversation's id in CLAUDE_CODE_SESSION_ID. The window that has it open sees the Bash call, takes the rename
   request retitle.py writes and renames the conversation; the turn ends with what retitle.py printed. */
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..', '..', '..', '..');
const SCRIPT = path.join(ROOT, 'chat', 'claude-plugin', 'agent-work-plan', 'hooks', 'retitle.py');
/* The plugin's data folder, where the window reads Claude Code's rename requests (chat/src/host/engine-source.js
   planDirFor). */
const dataDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'plugins', 'data', 'agent-work-plan-agent-tower');
const quote = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

function run(title, sessionId) {
  return new Promise((resolve) => {
    let out = '';
    let p;
    try {
      p = spawn(process.platform === 'win32' ? 'python' : 'python3', [SCRIPT, dataDir()],
        { env: { ...process.env, CLAUDE_CODE_SESSION_ID: sessionId }, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { resolve(`retitle.py did not start: ${e.message}`); return; }
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { out += d; });
    p.on('error', (e) => resolve(`retitle.py did not start: ${e.message}`));
    p.on('close', () => resolve(out.trim() || 'retitle.py printed nothing'));
    p.stdin.end(`${title}\n`);
  });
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

module.exports = { play, run, SCRIPT, dataDir };
