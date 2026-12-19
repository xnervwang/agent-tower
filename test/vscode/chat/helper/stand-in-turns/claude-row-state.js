// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-state]`, for the window test of the
   words at the end of a Claude Code page's call rows and what their boxes show (lib/claude-row-state.js). The model runs
   a command that prints nothing, fetches a page, runs a command the user declined, one the user stopped while it ran
   whose result is in words other than the program's own sentence for that (STOPPED), and one stopped while it ran
   whose result is that sentence (RAN), each call's result after it, then enters plan mode twice, its result once in
   other words than the program's (PLAN_OTHER) and once in the program's own (PLAN_OWN), then starts a last command
   whose result has not come when the turn ends. */

const ROWS = Object.freeze({
  opening: 'I will run a few commands and fetch a page.',
  silent: Object.freeze({ command: 'true', description: 'Run a no-op command' }),
  fetch: Object.freeze({ url: 'https://example.com/', prompt: 'What is the page title?', answer: 'The page title is "Example Domain".' }),
  declined: Object.freeze({ command: 'touch notes.txt', description: 'Create an empty file' }),
  stopped: Object.freeze({ command: "python3 -c 'import time; time.sleep(90)'", description: 'Sleep for 90 seconds' }),
  ran: Object.freeze({ command: 'npm test', description: 'Run the tests' }),
  left: Object.freeze({ command: 'sleep 30', description: 'Wait half a minute' }),
  done: 'Ran the commands and fetched the page.',
});
/* What the program tells the model of a call the user declined, of one stopped while it ran in other words than its own
   (STOPPED) and in its own (RAN), and its account of each. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";
const STOPPED = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran.`;
const RAN = `${DECLINED} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
const REJECTED = 'User rejected tool use';
/* EnterPlanMode's result in words of its own, and in the program's own words for entering plan mode. */
const PLAN_OTHER = 'Plan mode is on. Read the code and write the plan before changing anything.';
const PLAN_OWN = 'Entered plan mode. You should now focus on exploring the codebase and designing an implementation approach.\n\nIn plan mode, you should:\n1. Explore the code.\n\nRemember: DO NOT write or edit any files yet. This is a read-only exploration and planning phase.';

async function play(ctx) {
  const call = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  /* Sends a refused call's result. With `decided`, it also has a tool_result_meta entry with the reject decision, so
     the page knows the call never ran. */
  const refused = (id, content, decided = false) => ctx.out({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] },
    parent_tool_use_id: null, ...ctx.base(), tool_use_result: REJECTED,
    ...(decided ? { tool_result_meta: [{ id, non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }] } : {}) });

  const silent = call('Bash', ROWS.silent, ROWS.opening);
  ctx.result(silent, '(Bash completed with no output)', { stdout: '', stderr: '', interrupted: false, isImage: false, noOutputExpected: true });
  const fetch = call('WebFetch', { url: ROWS.fetch.url, prompt: ROWS.fetch.prompt });
  ctx.result(fetch, ROWS.fetch.answer, { bytes: 528, code: 200, codeText: 'OK', result: ROWS.fetch.answer, durationMs: 120, url: ROWS.fetch.url });
  refused(call('Bash', ROWS.declined), DECLINED, true);
  refused(call('Bash', ROWS.stopped), STOPPED);
  refused(call('Bash', ROWS.ran), RAN);
  ctx.result(call('EnterPlanMode', {}), PLAN_OTHER);
  ctx.result(call('EnterPlanMode', {}), PLAN_OWN);
  call('Bash', ROWS.left);
  ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
  ctx.end(ROWS.done);
}

module.exports = { play, ROWS, DECLINED, STOPPED, RAN, PLAN_OTHER, PLAN_OWN };
