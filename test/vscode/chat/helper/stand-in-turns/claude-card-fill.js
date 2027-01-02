// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-card-fill]`, for the window test of the
   colour a request card's command lines and boxes are drawn in (lib/claude-card-fill.js). The model asks, one after the
   other and each waiting for its answer:
   - to run FILL.command with Bash: two lines, the first a chain of commands;
   - to fetch FILL.url with WebFetch;
   - to search for FILL.query with WebSearch, on FILL.site only.
   An allow gives each call a short result, a refusal an error; the model then replies with FILL.done. */
const { DECLINED } = require('../claude-stand-in');
const FILL = Object.freeze({
  command: 'cd notes && grep --line-number alpha-beta notes-1.txt | sort\necho done > fill-out.txt',
  description: 'Search the notes and write the result',
  url: 'https://docs.example.org/guide/start',
  prompt: 'Read the start of the guide',
  query: 'oklab lightness formula',
  site: 'example.org',
  done: 'Asked for the three calls.',
});

/* Asks to run `name` with `input` and waits for the answer; an allow gives the call `text` and `account` as its result. */
async function call(ctx, name, input, description, text, account) {
  const toolId = ctx.id('toolu');
  ctx.answer([{ type: 'tool_use', id: toolId, name, input }], 'tool_use');
  const answer = await ctx.ask({ subtype: 'can_use_tool', tool_name: name, input, tool_use_id: toolId, display_name: name, description });
  if (answer && answer.behavior === 'allow') ctx.result(toolId, text, account);
  else {
    ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolId, content: DECLINED, is_error: true }] },
      parent_tool_use_id: null, ...ctx.base() });
  }
}

async function play(ctx) {
  ctx.answer([{ type: 'text', text: 'I will run a command, fetch the guide and search for the formula.' }], 'tool_use');
  await call(ctx, 'Bash', { command: FILL.command, description: FILL.description }, FILL.description, '', { stdout: '', stderr: '', interrupted: false, isImage: false });
  await call(ctx, 'WebFetch', { url: FILL.url, prompt: FILL.prompt }, FILL.prompt, 'The guide starts with an install step.',
    { bytes: 512, code: 200, codeText: 'OK', result: 'The guide starts with an install step.', durationMs: 120, url: FILL.url });
  await call(ctx, 'WebSearch', { query: FILL.query, allowed_domains: [FILL.site] }, FILL.query, 'No results.', { query: FILL.query, results: [], durationSeconds: 0.2 });
  ctx.answer([{ type: 'text', text: FILL.done }], 'end_turn');
  ctx.end(FILL.done);
}

module.exports = { play, FILL };
