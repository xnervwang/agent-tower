// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-reply-prose.js: one answer of the
   model, REPLY, with each kind of block a reply's markdown has, in the order the step measures the room between them:
   three headings, a paragraph with bold words, code in a line and a link, a list with a list inside it, a numbered
   list, a table, a code block in Python and a last line. */
const LAST_LINE = 'PROSE-LAST-LINE ends the reply.';
const REPLY = [
  '# Prose heading one',
  '## Prose heading two',
  '### Prose heading three',
  'A paragraph with **strong words**, `inline code` and [a link](https://example.com/docs).',
  '- first item',
  '- second item',
  '  - nested item',
  '- third item',
  '',
  '1. numbered one',
  '2. numbered two',
  '',
  '| Name | Value |',
  '| --- | --- |',
  '| alpha | 1 |',
  '| beta | 2 |',
  '',
  '```python',
  'print("PROSE-CODE")',
  '```',
  '',
  LAST_LINE,
].join('\n');

function play(ctx) {
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, REPLY, LAST_LINE };
