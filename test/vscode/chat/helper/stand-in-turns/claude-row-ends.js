// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-row-ends]`, for the window test of
   how a Claude Code page ends the row of a call the user did not refuse, and what the call's box says
   (lib/claude-row-ends.js). Each call's result comes after it as Claude Code 2.1.352 gives it, with the program's entry
   for it (tool_result_meta) and its account of the call (tool_use_result), and is kept in the transcript as the program
   writes it there (toolDenialKind, permissionDecision, toolResultRemedy, toolResultForClaude, toolUseResult):
     stop     a Bash call whose permission request was cut off when the turn was stopped
     killed   a Bash command killed, its result "Exit code 137" alone
     slow     a Bash command run under timeout that timed out, "Exit code 124" alone
     ps       a PowerShell command that failed, its first line its exit code
     tests    a Bash command whose tests failed though it ended with 0 (hiddenRunFailure)
     grep     a Bash grep that found nothing (returnCodeInterpretation)
     sleep    a Bash wait the program refused as a long one
     lint     a Bash command that failed, its result ending in a note written for the model alone (for_claude)
     hook     a Read refused by a PreToolUse hook
     rule     a Bash command refused by a deny rule
     cancel   a Bash call cancelled because a call made beside it failed
   The turn ends with ROWS.done. */
const ROWS = Object.freeze({
  opening: 'I will run each check once.',
  stop: Object.freeze({ command: 'make build', description: 'Build the parser' }),
  killed: Object.freeze({ command: 'node server.js', description: 'Start the server' }),
  slow: Object.freeze({ command: 'timeout 5 npm run bench', description: 'Run the benchmark' }),
  ps: Object.freeze({ command: 'Get-Item notes.txt', description: 'Find the notes' }),
  tests: Object.freeze({ command: 'npm test 2>&1 | tail -3', description: 'Run the parser tests' }),
  grep: Object.freeze({ command: 'grep -rn "TODO" src', description: 'Find the open tasks' }),
  sleep: Object.freeze({ command: 'sleep 600', description: 'Wait for the build' }),
  lint: Object.freeze({ command: 'npm run lint', description: 'Lint the sources' }),
  hook: Object.freeze({ file_path: 'secrets.txt' }),
  rule: Object.freeze({ command: 'rm -rf build', description: 'Clear the build folder' }),
  cancel: Object.freeze({ command: 'ls dist', description: 'List the output' }),
  psOut: 'Exit code 1\nGet-Item: Cannot find path \'notes.txt\' because it does not exist.',
  testsOut: '  12 passing\n  3 failing\n\nnpm ERR! Test failed.',
  lintOut: 'Exit code 2\nsrc/parse.js: 3 problems',
  lintNote: '\n\nNote: run the linter with --fix to correct the spacing problems.',
  hookOut: 'PreToolUse:Read hook error: [/w/hooks/guard.sh]: Reading the secrets file is not allowed.',
  ruleOut: 'Permission to use Bash with command rm -rf build has been denied.',
  sleepOut: '<tool_use_error>Blocked: sleep 600 is not allowed; use run_in_background to work around this block.</tool_use_error>',
  cancelOut: '<tool_use_error>Cancelled: parallel tool call Bash(npm run lint) errored</tool_use_error>',
  done: 'Each check ran once.',
});
/* What the program tells the model of the `stop` call. */
const DECLINED = "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

async function play(ctx) {
  const call = (name, input, words) => {
    const id = ctx.id('toolu');
    ctx.answer([...(words ? [{ type: 'text', text: words }] : []), { type: 'tool_use', id, name, input }], 'tool_use');
    return id;
  };
  /* The result of call `id` as the program sends it, with `meta` as its tool_result_meta entry, and as the program
     keeps it in the transcript, with `kept` as the record's own fields. */
  const give = (id, content, isError, account, meta = null, kept = {}) => {
    const message = { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] };
    ctx.out({ type: 'user', message, parent_tool_use_id: null, ...ctx.base(), tool_use_result: account, tool_result_meta: meta ? [{ id, ...meta }] : [] });
    ctx.keep({ type: 'user', message, toolUseResult: account, ...kept });
  };
  const ran = (out) => ({ stdout: out, stderr: '', interrupted: false, isImage: false });

  give(call('Bash', ROWS.stop, ROWS.opening), DECLINED, true, 'User rejected tool use', { non_execution_kind: 'interrupted' }, { toolDenialKind: 'interrupted' });
  give(call('Bash', ROWS.killed), 'Exit code 137', true, 'Error: Exit code 137');
  give(call('Bash', ROWS.slow), 'Exit code 124', true, 'Error: Exit code 124');
  give(call('PowerShell', ROWS.ps), ROWS.psOut, true, `Error: ${ROWS.psOut}`);
  give(call('Bash', ROWS.tests), ROWS.testsOut, false, { ...ran(ROWS.testsOut), hiddenRunFailure: 'tests' });
  give(call('Bash', ROWS.grep), '(Bash completed with no output)', false, { ...ran(''), returnCodeInterpretation: 'No matches found', exitMeaning: 'no_match' });
  const LONG = { kind: 'advice_to_claude', long_sleep: true };
  give(call('Bash', ROWS.sleep), ROWS.sleepOut, true, `Error: ${ROWS.sleepOut}`, { remedy: LONG }, { toolResultRemedy: LONG });
  give(call('Bash', ROWS.lint), `${ROWS.lintOut}${ROWS.lintNote}`, true, `Error: ${ROWS.lintOut}`, { for_claude: [ROWS.lintNote] }, { toolResultForClaude: [ROWS.lintNote] });
  give(call('Read', ROWS.hook), ROWS.hookOut, true, `Error: ${ROWS.hookOut}`,
    { non_execution_kind: 'permission-rule', refused_by: 'hook', permission_decision: { decision: 'reject', source: 'hook', reason_type: 'hook' } },
    { toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'hook', reasonType: 'hook' } });
  give(call('Bash', ROWS.rule), ROWS.ruleOut, true, `Error: ${ROWS.ruleOut}`,
    { non_execution_kind: 'permission-rule', refused_by: 'rule', permission_decision: { decision: 'reject', source: 'config', reason_type: 'subcommandResults' } },
    { toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'config', reasonType: 'subcommandResults', ruleSource: 'localSettings' } });
  give(call('Bash', ROWS.cancel), ROWS.cancelOut, true, `Error: ${ROWS.cancelOut}`);
  ctx.answer([{ type: 'text', text: ROWS.done }], 'end_turn');
  ctx.end(ROWS.done);
}

module.exports = { play, ROWS, DECLINED };
