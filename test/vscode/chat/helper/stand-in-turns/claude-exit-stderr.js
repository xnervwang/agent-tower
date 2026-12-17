// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-exit-stderr]`, for the window test of
   the box over the log once the claude program quits with exit code 1 having written to its error output
   (lib/claude-exit-stderr.js): the model starts to answer, and then the program writes EXIT.stderr, a log line, an error
   and a line of its stack, to its error output and exits with code 1 before the turn ends, as a program that failed
   does. EXIT.shown is that output as the page shows it, without the log line. */
const EXIT = Object.freeze({
  words: 'Tides follow the moon around the world in',
  stderr: '2026-12-17T10:00:00.000Z [DEBUG] Reading settings\nError: The settings file could not be read.\n    at readSettings (settings.js:12:3)\n',
  shown: ['Error: The settings file could not be read.', '    at readSettings (settings.js:12:3)'],
});

async function play(ctx) {
  ctx.answer([{ type: 'text', text: EXIT.words }], 'tool_use');
  await new Promise((resolve) => setTimeout(resolve, 400));
  process.stderr.write(EXIT.stderr, () => process.exit(1));
  await new Promise(() => {});
}

module.exports = { play, EXIT };
