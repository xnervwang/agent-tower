// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-call-fields]`: four calls of a made-up
   MCP tool, each with inputs that the Claude Code panel lists in its own way under Request: eight short fields;
   three fields with long values; fields whose names are too long for the column of names; and sixty-two fields, more
   than it lists. Every step is also written to the transcript. */
const LONG = 'a value long enough to need more than one row of the box when the page is of a common width, and then some more words after that';

const FIELDS = Object.freeze({
  opening: 'I will look up the rates three ways.',
  tool: 'mcp__rates__lookup_rate',
  many: Object.freeze({ query: 'groceries', region: 'us-west', limit: 3, currency: 'USD', since: '2026-01-01', until: '2026-12-01', sort: 'asc', page: 2 }),
  long: Object.freeze({ query: 'groceries', note: LONG, reason: `${LONG}, and the longest of the three by far, so that it is the one given two rows` }),
  names: Object.freeze({ query: 'groceries', include_archived_rates: true, a_name_far_too_long_for_any_column: 'x', 'r\u00e9gion': 'ouest' }),
  /* Sixty-two fields, more than the panel lists; the second field's value is long and has two lines. */
  lots: Object.freeze(Object.fromEntries(Array.from({ length: 62 }, (_, i) => [`field${i + 1}`, i === 1 ? `${LONG}\n\tand a second line` : `value ${i + 1}`]))),
  result: 'rate: 0.07',
  closing: 'Done.',
});

async function play(ctx) {
  [FIELDS.many, FIELDS.long, FIELDS.names, FIELDS.lots].forEach((input, i) => {
    const id = ctx.id('toolu');
    const call = { type: 'tool_use', id, name: FIELDS.tool, input };
    ctx.answer(i ? [call] : [{ type: 'text', text: FIELDS.opening }, call], 'tool_use');
    ctx.result(id, [{ type: 'text', text: FIELDS.result }], [{ type: 'text', text: FIELDS.result }]);
  });
  ctx.answer([{ type: 'text', text: FIELDS.closing }], 'end_turn');
  ctx.end(FIELDS.closing);
}

module.exports = { play, FIELDS };
