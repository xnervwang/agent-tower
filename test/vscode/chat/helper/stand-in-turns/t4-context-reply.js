// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:t4-context-reply] <gate> [--ls] <reply>`,
 * for lib/t4-context-quiet.js: the turn waits until a file named <gate> is in the folder T4_CONTEXT_GATES names, so
 * that the step can put another tab in front of the conversation's first, at most a minute; with --ls the model then
 * runs ls with Bash; and it ends the turn answering <reply>, words or a quiet reply such as a dash or [[quiet]].
 */
const fs = require('fs');
const path = require('path');

const GATE_WAIT_MS = 60000;

async function play(ctx, words) {
  const m = /^(\S+)\s+(--ls\s+)?([\s\S]*)$/.exec(String(words)) || [];
  const gate = m[1] || '';
  const reply = m[3] || '';
  const dir = process.env.T4_CONTEXT_GATES || '';
  if (gate && dir) {
    const file = path.join(dir, path.basename(gate));
    const until = Date.now() + GATE_WAIT_MS;
    while (!fs.existsSync(file) && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
  }
  if (m[2]) {
    const toolId = ctx.id('toolu');
    ctx.answer([{ type: 'text', text: 'Listing the folder first.' },
      { type: 'tool_use', id: toolId, name: 'Bash', input: { command: 'ls', description: 'List the folder' } }], 'tool_use');
    ctx.result(toolId, 'README.md', { stdout: 'README.md', stderr: '', interrupted: false, isImage: false });
  }
  ctx.answer([{ type: 'text', text: reply }], 'end_turn');
  ctx.end(reply);
}

module.exports = { play };
