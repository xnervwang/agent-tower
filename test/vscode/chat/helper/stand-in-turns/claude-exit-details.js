// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-exit-details]`, for the window test of
   Details in the box over the log once the claude program stops unexpectedly having written words of its own to its
   error output (lib/claude-exit-details.js): the model starts to answer, and then the program writes EXIT.stderr, a
   DEBUG and a WARN log line, an error and a line of its stack, to its error output and exits with code 2 before the
   turn ends. EXIT.shown is what Details opens to, as the Claude Code panel shows it: the error and its stack line, the
   WARN line put at the end, the DEBUG one left out, then the panel's first sentence for the exit. */
const EXIT = Object.freeze({
  words: 'Glaciers carve their valleys over thousands of',
  stderr: '2026-12-17T10:00:00.000Z [DEBUG] Reading settings\n2026-12-17T10:00:00.100Z [WARN] The settings file is old\n'
    + 'Error: The program failed on purpose.\n    at fail (stand-in.js:1:1)\n',
  shown: ['Error: The program failed on purpose.', '    at fail (stand-in.js:1:1)', '2026-12-17T10:00:00.100Z [WARN] The settings file is old',
    'Error: Claude Code process exited with code 2.'],
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: EXIT.words }], 'tool_use');
  await new Promise((resolve) => setTimeout(resolve, 400));
  process.stderr.write(EXIT.stderr, () => process.exit(2));
  await new Promise(() => {});
}

module.exports = { play, EXIT };
