// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:code-block-ink]`, for the window test of a
   reply's code block (lib/code-block-ink.js): the model answers with REPLY, a JavaScript code block of CODE and then a
   block without a language, PLAIN. */
const CODE = '// Adds up the prices.\nfunction total(items) {\n  const tax = 0.2;\n  return items.reduce((sum, i) => sum + i.price, 0) * (1 + tax);\n}\nconsole.log("total", total([]));';
const PLAIN = 'total 0';
const REPLY = `The total, and what it prints:\n\n\`\`\`js\n${CODE}\n\`\`\`\n\nIts output:\n\n\`\`\`\n${PLAIN}\n\`\`\``;

async function play(ctx) {
  ctx.answer([{ type: 'text', text: REPLY }], 'end_turn');
  ctx.end(REPLY);
}

module.exports = { play, CODE, PLAIN, REPLY };
