// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The turn of the stand-in claude program (../claude-stand-in.js) for lib/claude-reply-text.js. It writes two files in
   its working folder, NOISE (a .png whose bytes are not an image) and BIG (9 MB), and answers with a first paragraph
   long enough to wrap, a paragraph with a link to a web page and inline code, a table too wide for the reply, a code
   block, the three files as images (the third, TEXT, is not named as an image), and a last line. */
const fs = require('fs');
const path = require('path');

const LAST_LINE = 'BODY-LAST-LINE ends the reply.';
const NOISE = 'body-noise.png';
const BIG = 'body-big.png';
const TEXT = 'body-notes.txt';

function reply(cwd) {
  /* Words that cannot be broken, so the table cannot shrink to the reply's width by wrapping its cells. */
  const wide = Array.from({ length: 9 }, (_, i) => `Columnnumber${i + 1}withalongname`);
  return [
    'BODY-FIRST the first paragraph of this reply is long enough to run over more than one line of the reply at the width the chat is opened at, so its width is that of its lines.',
    '',
    'See [the docs](https://example.com/docs) and run `inline code` in it.',
    '',
    `| ${wide.join(' | ')} |`,
    `| ${wide.map(() => '---').join(' | ')} |`,
    `| ${wide.map((w) => w.replace('Column', 'Cell')).join(' | ')} |`,
    '',
    '```',
    'plain words in a block',
    '```',
    '',
    `![noise](${path.join(cwd, NOISE)})`,
    '',
    `![big](${path.join(cwd, BIG)})`,
    '',
    `![notes](${path.join(cwd, TEXT)})`,
    '',
    LAST_LINE,
  ].join('\n');
}

function play(ctx) {
  fs.writeFileSync(path.join(ctx.cwd, NOISE), 'these bytes are no picture');
  fs.writeFileSync(path.join(ctx.cwd, BIG), Buffer.alloc(9 * 1048576));
  const text = reply(ctx.cwd);
  ctx.answer([{ type: 'text', text }], 'end_turn');
  ctx.end(text);
}

module.exports = { play, reply, LAST_LINE, NOISE, BIG, TEXT };
