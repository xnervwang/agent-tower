// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-state]`, for the window test of the
   words at the end of a Claude Code page's call rows (lib/claude-row-state.js). The model runs a command that prints
   nothing, fetches a page, runs a command the user declined and one the user stopped while it ran, each call's result
   after it as the program gives it, then starts a last command whose result has not come when the turn ends. */

const ROWS = Object.freeze({
  opening: 'I will run a few commands and fetch a page.',
  silent: Object.freeze({ command: 'true', description: 'Run a no-op command' }),
  fetch: Object.freeze({ url: 'https://example.com/', prompt: 'What is the page title?', answer: 'The page title is "Example Domain".' }),
  declined: Object.freeze({ command: 'touch notes.txt', description: 'Create an empty file' }),
  stopped: Object.freeze({ command: "python3 -c 'import time; time.sleep(90)'", description: 'Sleep for 90 seconds' }),
  left: Object.freeze({ command: 'sleep 30', description: 'Wait half a minute' }),
  done: 'Ran the commands and fetched the page.',
});
/* What the program tells the model of a call the user declined, and of one stopped while it ran, and its account of both. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOPPED = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`;
const REJECTED = 'User rejected tool use';

async function play(ctx) {
  const call = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  const refused = (id, content) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: REJECTED });

  const silent = call('Bash', ROWS.silent, ROWS.opening);
  ctx.result(silent, '(Bash completed with no output)', { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: true });
  const fetch = call('WebFetch', { url: ROWS.fetch.url, prompt: ROWS.fetch.prompt });
  ctx.result(fetch, ROWS.fetch.answer, { bytes: 528, code: 200, codeText: 'OK', result: ROWS.fetch.answer, durationMs: 120, url: ROWS.fetch.url });
  refused(call('Bash', ROWS.declined), DECLINED);
  refused(call('Bash', ROWS.stopped), STOPPED);
  call('Bash', ROWS.left);
  ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
  ctx.end(ROWS.done);
}

module.exports = { play, ROWS };
