// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-midturn]`, for the window test of the
 * messages that come while a turn runs (lib/claude-midturn-messages.js): the model runs MID.first, then MID.second,
 * and once that call's result is in takes up the messages that came meanwhile into the turn, as the program does; then
 * it runs MID.third and ends with MID.done. With `gate=<name>` in the message it waits for that gate of the step
 * (t7-bg-kit.js gate()) before the second call ends, so that the step can send its messages while the turn runs.
 */
const kit = require('./t7-bg-kit');

const MID = Object.freeze({
  first: Object.freeze({ command: 'ls src', description: 'List the sources', output: 'client.js\nretry.js' }),
  second: Object.freeze({ command: 'sleep 1', description: 'Wait for the build', output: '' }),
  third: Object.freeze({ command: 'git status --short', description: 'Show the changes', output: ' M src/retry.js' }),
  done: 'The retry change is in src/retry.js.',
});

async function play(ctx, words) {
  const gateName = (/\bgate=([a-z0-9-]+)/.exec(String(words || '')) || [])[1] || '';
  const ran = (c) => {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name: 'Bash', input: { command: c.command, description: c.description } }], 'tool_use');
    return id;
  };
  const done = (id, out) => ctx.result(id, out, { stdout: out, stderr: '', interrupted: false, isImage: false });
  done(ran(MID.first), MID.first.output);
  const second = ran(MID.second);
  if (gateName) await kit.gate(gateName);
  done(second, MID.second.output);
  ctx.takeWaiting();
  done(ran(MID.third), MID.third.output);
  ctx.answer([{ type: 'text', text: MID.done }], 'end_turn');
  ctx.end(MID.done, { num_turns: 4 });
}

module.exports = { play, MID };
