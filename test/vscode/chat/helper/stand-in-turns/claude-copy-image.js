// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-copy-image.js: one answer of the model,
   REPLY, with a code block of two lines, MULTI, a code block of one line, ONE, an image named by a path relative to the
   conversation's folder, REL (a file the step writes there first), an image whose path is not an image file's, NOT_IMAGE,
   an image at a web address, WEB, and a last line. */
const MULTI = 'x = 1\nprint(x)';
const ONE = 'print("hi")';
const REL = 'artifacts/blocked-rel.png';
const NOT_IMAGE = 'notes/blocked.md';
const WEB = 'https://example.com/blocked-web.png';
const LAST_LINE = 'COPY-IMAGE-LAST ends the reply.';
const REPLY = [
  'Two blocks:',
  '',
  '```python',
  MULTI,
  '```',
  '',
  '```',
  ONE,
  '```',
  '',
  `Images: ![rel](${REL}) then ![](${NOT_IMAGE}) then ![web](${WEB})`,
  '',
  LAST_LINE,
].join('\n');

function play(ctx) {
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, REPLY, MULTI, ONE, REL, NOT_IMAGE, WEB, LAST_LINE };
