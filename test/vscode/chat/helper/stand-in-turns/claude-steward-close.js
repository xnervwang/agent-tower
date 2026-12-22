// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-steward-close] <json>`, for the window
   test of a supervisor closing the tab of a conversation it leads (test/vscode/ui.js cx-close-restored). The model runs
   the shared steward-relay.js with Node, --close and the conversation's key from its Bash tool, as the supervisor skill
   has a Claude Code supervisor run it; the stand-in then runs that command as Claude Code's Bash tool would, in its
   folder, with its session id in CLAUDE_CODE_SESSION_ID, answers the call with what the script printed and replies with
   DONE. <json>: { node (the Node program to run the script with), script, key, env (more of the command's environment),
   out (a file the script's words are copied to, for the test to read) }. */
const cp = require('child_process');
const fs = require('fs');

const DONE = 'Asked Agent Tower to close that tab.';
/* How long the script may take: it waits for Agent Tower's answer. */
const WAIT_MS = 90000;

async function play(ctx, words) {
  let p = {};
  try { p = JSON.parse(words); } catch (_) { /* no parameters */ }
  const session = ctx.base().session_id;
  const command = `node '${p.script}' --close ${p.key}`;
  const id = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command, description: 'Close the tab of the conversation this supervisor leads' } }], 'tool_use');
  const said = await new Promise((resolve) => {
    let text = '';
    let kid;
    try {
      kid = cp.spawn(p.node || process.execPath, [p.script, '--close', p.key], { cwd: ctx.cwd, stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, ...(p.env || {}), CLAUDE_CODE_SESSION_ID: session, ELECTRON_RUN_AS_NODE: '1' } });
    } catch (e) { resolve(`Not done: ${e.message}`); return; }
    kid.stdout.on('data', (d) => { text += d; });
    kid.stderr.on('data', (d) => { text += d; });
    const timer = setTimeout(() => kid.kill(), WAIT_MS);
    kid.on('error', (e) => { clearTimeout(timer); resolve(`Not done: ${e.message}`); });
    kid.on('close', () => { clearTimeout(timer); resolve(text.replace(/\r\n/g, '\n').trim()); });
  });
  if (p.out) { try { fs.writeFileSync(p.out, said); } catch (_) { /* the test reads the page instead */ } }
  ctx.result(id, said, { stdout: said, stderr: '', interrupted: false, isImage: false });
  ctx.answer([{ type: 'text', text: DONE }], 'end_turn');
  ctx.end(DONE);
}

module.exports = { play, DONE };
