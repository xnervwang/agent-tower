// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-figures-window]`, for the window test
   of the context share and the model named on a Claude Code page's call and reply lines (lib/claude-figures-window.js).
   The model reads READ.file and replies END, its context USED tokens, of a model whose window the result gives as
   WINDOW, while the program's own account (the profile stand-in-profiles/claude-figures-window.js) counts in a window
   it lowers to compact sooner once a turn has run (RUNS.done, which the profile reads). The step writes the file first. */
const path = require('path');

const READ = Object.freeze({ file: 'figures/notes.txt', content: 'first line\nsecond line\n' });
const END = 'The first line is "first line".';
/* The context of each answer, input, cache and output together: 21,146, 2% of WINDOW and 5% of the account's 400,000. */
const COUNTS = Object.freeze({ input_tokens: 2, output_tokens: 76, cache_read_input_tokens: 19648, cache_creation_input_tokens: 1420 });
const USED = COUNTS.input_tokens + COUNTS.output_tokens + COUNTS.cache_read_input_tokens + COUNTS.cache_creation_input_tokens;
const WINDOW = 1000000;
const RUNS = { done: 0 };

async function play(ctx) {
  /* Every answer of this turn counts COUNTS; the stand-in's own counts come back once it ends. */
  const was = { ...ctx.usage };
  Object.assign(ctx.usage, COUNTS);
  try {
    const file = path.join(ctx.cwd, READ.file);
    const read = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id: read, name: 'Read', input: { file_path: file } }], 'tool_use');
    ctx.result(read, READ.content.split('\n').filter(Boolean).map((l, i) => `     ${i + 1}\t${l}`).join('\n'),
      { type: 'text', file: { filePath: file, content: READ.content, numLines: 2, startLine: 1, totalLines: 2 } });
    ctx.answer([{ type: 'text', text: END }], 'end_turn');
    RUNS.done += 1;
    ctx.end(END, { modelUsage: { [ctx.model]: { contextWindow: WINDOW, maxOutputTokens: 128000, costUSD: 0.01 } } });
  } finally {
    Object.assign(ctx.usage, was);
  }
}

module.exports = { play, READ, END, USED, WINDOW, RUNS };
