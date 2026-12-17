// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-log-gaps-artifact]`, used by the
   window test of an Artifact call's link (lib/claude-log-gaps.js). The model makes an artifact with the Artifact tool,
   whose result says in the program's words that it created one at ART.url, and ends the turn with ART.done. */
const ART = Object.freeze({
  input: Object.freeze({ title: 'Totals', content: '<h1>Totals</h1>' }),
  url: 'https://claude.ai/artifact/0f1e2d3c-test',
  done: 'The artifact is ready.',
});

async function play(ctx) {
  const id = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id, name: 'Artifact', input: ART.input }], 'tool_use');
  ctx.result(id, `Created a new Artifact at ${ART.url}`);
  ctx.answer([{ type: 'text', text: ART.done }], 'end_turn');
  ctx.end(ART.done);
}

module.exports = { play, ART };
