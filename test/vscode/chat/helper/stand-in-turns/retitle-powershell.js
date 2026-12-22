// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:retitle-powershell] <title>`, for the window
   step of a conversation that renames itself from a shell (lib/retitle-shells.js): the conversation runs the work plan
   plugin's retitle.js with Node from its PowerShell tool in the form the plugin's retitle skill teaches for it, the
   $OutputEncoding line and then the title in a here-string piped into the script. The window reads the command as
   PowerShell reads it, on any system, takes the rename request and renames the conversation. The machine need not have
   PowerShell: retitle.js runs as in tempmark-retitle.js, with the title on standard input, and the turn ends with what
   it printed. */
const { run, SCRIPT, dataDir } = require('./tempmark-retitle');

const command = (title) => `$OutputEncoding = [Text.UTF8Encoding]::new($false)\n@'\n${title}\n'@ | node "${SCRIPT}" "${dataDir()}"`;

async function play(ctx, words) {
  const title = String(words || '').trim() || 'Renamed from PowerShell';
  const sessionId = ctx.base().session_id;
  ctx.answer([{ type: 'text', text: 'Renaming this conversation.' }], 'tool_use');
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name: 'PowerShell', input: { command: command(title), description: 'Rename this conversation' } }], 'tool_use');
  /* Waits a moment: the window takes the request only after it has seen the call among the conversation's events. */
  await new Promise((r) => setTimeout(r, 300));
  const said = await run(title, sessionId);
  ctx.result(toolId, said);
  ctx.answer([{ type: 'text', text: said }], 'end_turn');
  ctx.end(said);
}

module.exports = { play, command };
