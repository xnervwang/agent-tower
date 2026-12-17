// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:code-block-wrap]`, for the window test of
   where a reply's long code line breaks (lib/code-block-ink.js): the model answers with REPLY, a Python code block of
   CODE whose second line is longer than a narrow page's block, and whose last line has a deep indent (DEEP_INDENT)
   followed by a name (DEEP_WORD) too long for the room after it in that block. */
const DEEP_INDENT = ' '.repeat(12);
const DEEP_WORD = 'totals_by_customer_and_region_after_tax';
const CODE = ['def total(items):', '    return sum(item.amount for item in items)', '', '', 'class Report:', '    def build(self, rows):',
  '        for row in rows:', `${DEEP_INDENT}${DEEP_WORD}[row.key] = row.amount`].join('\n');
const REPLY = `The total of the items:\n\n\`\`\`python\n${CODE}\n\`\`\``;

async function play(ctx) {
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, CODE, REPLY, DEEP_INDENT, DEEP_WORD };
