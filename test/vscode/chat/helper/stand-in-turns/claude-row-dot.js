// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-dot]`, for the window test of the
   dots of a Claude Code page's call rows (lib/claude-row-dot.js). The model runs a command that prints nothing, one that
   fails, one the user declined (the program's entry holds the decision that refused it, so the call never ran), one the
   user stopped while it ran, one refused with nothing said of whether it ran (no answer on the page refused it), and one
   whose result is only the program's line for a stop, with nothing said of why, each call's result after it as the
   program gives it, then starts a last command whose result has not come when the turn ends. No words come before the
   calls, so that the turn's rows fit in the window's log without scrolling. */

const ROWS = Object.freeze({
  silent: Object.freeze({ command: 'true', description: 'Run a no-op command' }),
  failed: Object.freeze({ command: 'ls /no/such/folder', description: 'List a missing folder' }),
  declined: Object.freeze({ command: 'touch notes.txt', description: 'Create an empty file' }),
  stopped: Object.freeze({ command: "python3 -c 'import time; time.sleep(90)'", description: 'Sleep for 90 seconds' }),
  cut: Object.freeze({ command: 'rm -rf build', description: 'Clear the build folder' }),
  interrupted: Object.freeze({ command: 'sleep 60', description: 'Wait a minute' }),
  left: Object.freeze({ command: 'sleep 30', description: 'Wait half a minute' }),
  done: 'Ran the commands.',
});
/* What the program tells the model of a call the user declined, of one stopped while it ran, of one interrupted, and of
   a command that failed, and its account of the first two. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOPPED = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`;
const INTERRUPTED = '[Request interrupted by user for tool use]';
const FAILED = "Exit code 2\nls: cannot access '/no/such/folder': No such file or directory";
const REJECTED = 'User rejected tool use';

async function play(ctx) {
  const call = (name, input) => {
    const id = ctx.id('toolu');
    ctx.answer([{ type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  /* The error result of call `id`, `meta` the program's account of it and `entry` its entry in tool_result_meta. */
  const failed = (id, content, meta, entry) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), ...(meta ? { tool_use_result: meta } : {}), ...(entry ? { tool_result_meta: [{ id, ...entry }] } : {}) });

  const silent = call('Bash', ROWS.silent);
  ctx.result(silent, '(Bash completed with no output)', { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: true });
  failed(call('Bash', ROWS.failed), FAILED, `Error: ${FAILED}`);
  failed(call('Bash', ROWS.declined), DECLINED, REJECTED, { non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } });
  failed(call('Bash', ROWS.stopped), STOPPED, REJECTED);
  failed(call('Bash', ROWS.cut), DECLINED, REJECTED);
  failed(call('Bash', ROWS.interrupted), INTERRUPTED);
  call('Bash', ROWS.left);
  ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
  ctx.end(ROWS.done);
}

module.exports = { play, ROWS };
