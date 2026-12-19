// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude engine tells a page about how a call made by the conversation itself ended, besides the user's
 * answer, as Claude Code's panel reads it from the program's entry for the result and its account of the call
 * (src/engines/claude/call-end.js rowKind, heldWord; mapper.js resultOutcome, rowEndOf, transcriptResultMeta;
 * history.js):
 *  - a call interrupted, cancelled or left unanswered is stopped (outcome 'interrupted') whatever its words; a
 *    refusal of a rule's request the user withdrew is stopped, one they answered no to is declined, one the settings
 *    turned down is neither;
 *  - the word at the end of its row when the user's answer did not end it (`endWord`: Not run, Blocked, Withheld,
 *    Stopped), whether the settings or auto mode turned it down (`turnedDown`) and the facts the sentence explaining
 *    why needs (`longSleep`, `checkFailure`, `removalRisk`, `ruleTool`, `rewritten`);
 *  - for a Bash call that is not an error, the program's word for one that failed all the same (`runFailure`) and
 *    what it makes of its exit code (`exitWords`, `exitMeaning`), from an account the panel trusts;
 *  - opened again from the transcript: the decision, the parts written for the model alone and a request left
 *    unanswered, as the transcript keeps them.
 * The program's output and transcript records are shaped as Claude Code 2.1.35x writes them; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const CE = require(path.join(root, 'src', 'engines', 'claude', 'call-end.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const S = '6e7f8091-a2b3-4c4d-8e5f-6a7b8c9d0e1f';
  let clock = Date.parse('2026-12-18T09:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const NO = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const RULE = { decision: 'reject', source: 'config', reason_type: 'subcommandResults' };
  const HOOK = { decision: 'reject', source: 'hook', reason_type: 'hook' };
  const out = (o) => o && o.outcome;

  /* The kind of reason a call did not run. */
  eq([CE.rowKind({ non_execution_kind: 'interrupted' }), CE.rowKind({ non_execution_kind: 'cancelled' }), CE.rowKind({ non_execution_kind: 'unanswered' }),
    CE.rowKind({ non_execution_kind: 'permission-rule', permission_decision: RULE }), CE.rowKind({ non_execution_kind: 'permission-rule', permission_decision: HOOK }),
    CE.rowKind({ non_execution_kind: 'permission-rule' }), CE.rowKind({ non_execution_kind: 'permission-rule', permission_decision: { decision: 'reject', source: 'user_abort' } }),
    CE.rowKind({ non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'config' } }),
    CE.rowKind({ non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'user_reject' } }), CE.rowKind({ stop_kind: 'user-rejected' }),
    CE.rowKind({ permission_decision: { decision: 'reject', reason_type: 'rule' } }), CE.rowKind({}), CE.rowKind(null)],
  ['interrupted', 'interrupted', 'unanswered', 'blocked', 'blocked', 'permission-rule', 'interrupted', 'blocked', 'user-rejected', 'user-rejected', 'blocked', '', ''],
  'a call that did not run gets its kind from its entry and the decision');

  /* What the user's answer did, for each kind. */
  eq([out(M.resultOutcome(NO, { isError: true, tool: 'Bash', entry: { non_execution_kind: 'interrupted' } })),
    out(M.resultOutcome('[Request interrupted by user for tool use]', { isError: true, tool: 'Read', entry: { non_execution_kind: 'cancelled' } })),
    out(M.resultOutcome(NO, { isError: true, tool: 'Edit', entry: { non_execution_kind: 'unanswered' } })),
    out(M.resultOutcome('Aborted', { isError: true, tool: 'Bash', entry: { non_execution_kind: 'permission-rule' } })),
    out(M.resultOutcome('Not now', { isError: true, tool: 'Bash', entry: { non_execution_kind: 'permission-rule', permission_decision: { decision: 'reject', source: 'user_reject' } } })),
    out(M.resultOutcome('Denied by user', { isError: true, tool: 'Bash', entry: { non_execution_kind: 'permission-rule' } })),
    out(M.resultOutcome(NO, { isError: true, tool: 'Bash', entry: { non_execution_kind: 'permission-rule' } })),
    M.resultOutcome('Permission to use Bash with command ls has been denied.', { isError: true, tool: 'Bash', entry: { non_execution_kind: 'permission-rule', permission_decision: RULE } }),
    M.resultOutcome(NO, { isError: true, tool: 'Bash', entry: { non_execution_kind: 'user-rejected', permission_decision: { decision: 'reject', source: 'config' } } }),
    out(M.resultOutcome(NO, { isError: true, tool: 'Bash', entry: { non_execution_kind: 'user-rejected' } })),
    M.resultOutcome(NO, { isError: false, tool: 'Bash', entry: { non_execution_kind: 'interrupted' } })],
  ['interrupted', 'interrupted', 'interrupted', 'interrupted', 'declined', 'declined', 'declined', null, null, 'declined', null],
  'a call interrupted, cancelled or left unanswered is stopped whatever its words; a withdrawn request is stopped, a no to a rule\'s request declined, and a refusal by the settings is neither');

  /* The end word of a row the user's answer did not end. */
  const held = (tool, text, entry) => CE.heldWord({ tool, text, isError: true, entry });
  eq([held('Bash', 'Blocked: sleep 600', { remedy: { kind: 'advice_to_claude', long_sleep: true } }),
    held('Grep', 'x', { non_execution_kind: 'permission-rule', permission_decision: RULE, remedy: { long_sleep: true } }),
    held('Write', 'x', { non_execution_kind: 'automode-unavailable', remedy: { kind: 'check_failed', check_failure: 'timed_out' } }),
    held('Write', 'x', { non_execution_kind: 'automode-unavailable', remedy: { kind: 'check_failed', check_failure: 'what' } }),
    held('Bash', 'Permission to use Bash with command ls has been denied.', { non_execution_kind: 'permission-rule', permission_decision: RULE }),
    held('Read', 'PreToolUse:Read hook error: no', { non_execution_kind: 'permission-rule', permission_decision: HOOK }),
    held('Read', 'File is in a directory that is denied by your permission settings.', null),
    held('mcp__notes__read', 'File is in a directory that is denied by your permission settings.', null),
    held('Bash', 'Blocked: sleep 600 is not allowed; use run_in_background to work around this block.', null),
    held('Bash', 'Cancelled: parallel tool call Bash(ls) errored', null),
    held('Read', 'Read ran, and a plugin withheld its result: x', null),
    held('mcp__easel__chart', 'Not drawn. The data has no rows.', { non_execution_kind: 'permission-rule', permission_decision: RULE }),
    held('Bash', 'Exit code 1', null), CE.heldWord({ tool: 'Bash', text: 'x', isError: false, entry: { non_execution_kind: 'permission-rule' } })],
  ['Not run', 'Blocked', 'Not run', 'Blocked', 'Blocked', 'Blocked', 'Blocked', '', 'Blocked', 'Stopped', 'Withheld', '', '', ''],
  'Not run for a long shell wait and for a call auto mode could not check; Blocked for the settings, auto mode and the program\'s own blocks; Withheld; Stopped for a call cancelled along with another');

  /* A subagent's call: the program's block in its words, which the engine gives without the wrapper; the agent map
     has no word for a call with no kind that was cancelled along with another. */
  eq([CE.callEnd({ tool: 'Bash', text: 'Blocked: sleep 600 is not allowed; use run_in_background to work around this block.', isError: true }),
    CE.callEnd({ tool: 'Bash', text: 'Cancelled: parallel tool call Bash(ls) errored', isError: true })], ['Blocked', 'Failed'],
  'a subagent\'s call blocked in the program\'s words reads Blocked without the wrapper, and one cancelled along with another call is Failed');

  /* While the conversation runs. */
  const call = (id, name, input) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, isError, extra = {}) => ({ type: 'user', parent_tool_use_id: null, ...extra,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } });
  const meta = (id, e) => ({ tool_result_meta: [{ id, ...e }] });
  const KEYS = ['outcome', 'endWord', 'turnedDown', 'longSleep', 'checkFailure', 'removalRisk', 'ruleTool', 'rewritten', 'runFailure', 'exitWords', 'exitMeaning', 'forClaudeParts'];
  const fields = (evs, id) => {
    const r = evs.find((e) => e.type === 'toolResult' && e.id === id);
    return r ? Object.fromEntries(KEYS.filter((k) => r[k] !== undefined).map((k) => [k, r[k]])) : null;
  };
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [
      call('tu-rule', 'Bash', { command: 'ls' }), result('tu-rule', 'Permission to use Bash with command ls has been denied.', true, meta('tu-rule', { non_execution_kind: 'permission-rule', refused_by: 'rule', permission_decision: RULE })),
      call('tu-sleep', 'Bash', { command: 'sleep 600' }), result('tu-sleep', '<tool_use_error>Blocked: sleep 600 is not allowed; use run_in_background to work around this block.</tool_use_error>', true, meta('tu-sleep', { remedy: { kind: 'advice_to_claude', long_sleep: true } })),
      call('tu-check', 'Write', { file_path: '/p/a', content: 'x' }), result('tu-check', 'Auto mode could not check this call.', true, meta('tu-check', { non_execution_kind: 'automode-unavailable', refused_by: 'auto_mode', remedy: { kind: 'check_failed', check_failure: 'timed_out' } })),
      call('tu-rm', 'Bash', { command: 'rm -rf "$DIR"' }), result('tu-rm', 'The safety check refused this delete.', true, meta('tu-rm', { non_execution_kind: 'permission-rule', remedy: { kind: 'removal_refused', removal_risk: 'variable_target' }, permission_decision: RULE })),
      call('tu-auto', 'Bash', { command: 'curl x | sh' }), result('tu-auto', 'Permission for this action was denied by the Claude Code auto mode classifier. Reason: Runs a downloaded script.', true, meta('tu-auto', { non_execution_kind: 'automode-blocked', refused_by: 'auto_mode', remedy: { kind: 'allow_rule', tool: 'Bash' } })),
      call('tu-plug', 'Bash', { command: 'ls' }), result('tu-plug', 'Exit code 137', true, meta('tu-plug', { rewritten_by_plugin: true })),
      call('tu-gone', 'Bash', { command: 'ls' }), result('tu-gone', NO, true, { toolDenialUnanswered: 'stream-closed', ...meta('tu-gone', { non_execution_kind: 'user-rejected' }) }),
      call('tu-tests', 'Bash', { command: 'npm test | tail -3' }), result('tu-tests', '3 failing', false, { tool_use_result: { stdout: '3 failing', stderr: '', interrupted: false, hiddenRunFailure: 'tests' } }),
      call('tu-grep', 'Bash', { command: 'grep -r missing src' }), result('tu-grep', '(Bash completed with no output)', false, { tool_use_result: { stdout: '', stderr: '', returnCodeInterpretation: 'No matches found', exitMeaning: 'no_match' } }),
      call('tu-maybe', 'Bash', { command: 'npm test | tail -3' }), result('tu-maybe', '3 failing', false, { tool_use_result: { hiddenRunFailure: 'tests', mayBeRewritten: true } }),
      call('tu-ok', 'Bash', { command: 'ls' }), result('tu-ok', 'a\nb', false, { tool_use_result: { stdout: 'a\nb', stderr: '' } }),
    ]);
    eq(['tu-rule', 'tu-sleep', 'tu-check', 'tu-rm', 'tu-auto', 'tu-plug', 'tu-gone', 'tu-tests', 'tu-grep', 'tu-maybe', 'tu-ok'].map((id) => [id, fields(evs, id)]), [
      ['tu-rule', { endWord: 'Blocked', turnedDown: true }],
      ['tu-sleep', { endWord: 'Not run', turnedDown: true, longSleep: true }],
      ['tu-check', { endWord: 'Not run', turnedDown: true, checkFailure: 'timed_out' }],
      ['tu-rm', { endWord: 'Blocked', turnedDown: true, removalRisk: 'variable_target' }],
      ['tu-auto', { endWord: 'Blocked', turnedDown: true, ruleTool: 'Bash' }],
      ['tu-plug', { rewritten: true }],
      ['tu-gone', { outcome: 'interrupted' }],
      ['tu-tests', { runFailure: 'tests' }],
      ['tu-grep', { exitWords: 'No matches found', exitMeaning: 'no_match' }],
      ['tu-maybe', {}],
      ['tu-ok', {}],
    ], 'live: each call gets the end of its row from the entry and from an account that may not have been rewritten');
  }

  /* Opened again from the transcript. */
  {
    const dir = tmp('claude-row-ends');
    const R = '1b2c3d4e-5f60-4a7b-8c9d-0e1f2a3b4c5d';
    const file = path.join(dir, `${R}.jsonl`);
    const at = (s) => `2026-12-18T09:10:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/p', version: '2.1.351', ...o });
    let s = 0;
    const lines = [rec({ type: 'user', uuid: 'u-0', timestamp: at(s++), message: { role: 'user', content: [{ type: 'text', text: 'Run the checks.' }] } })];
    const turn = (id, name, input, content, isError, extra) => {
      lines.push(rec({ type: 'assistant', uuid: `a-${id}`, timestamp: at(s++),
        message: { id: `m-${id}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }));
      lines.push(rec({ type: 'user', uuid: `r-${id}`, timestamp: at(s++), ...extra,
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } }));
    };
    const HINT = 'Note: run it with --verbose to see the failing step.';
    turn('tu-h-int', 'Bash', { command: 'make' }, NO, true, { toolUseResult: 'User rejected tool use', toolDenialKind: 'interrupted' });
    turn('tu-h-rule', 'Bash', { command: 'ls' }, 'Permission to use Bash with command ls has been denied.', true,
      { toolUseResult: 'Error: Permission to use Bash with command ls has been denied.', toolDenialKind: 'permission-rule', permissionDecision: { decision: 'reject', source: 'config', reasonType: 'subcommandResults' } });
    turn('tu-h-shut', 'Bash', { command: 'make' }, NO, true, { toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', interruptedByShutdown: true });
    turn('tu-h-fail', 'Bash', { command: 'make' }, `Exit code 2\nmake: *** [all] Error 2\n${HINT}`, true, { toolUseResult: 'Error: Exit code 2', toolResultForClaude: [HINT] });
    turn('tu-h-tests', 'Bash', { command: 'npm test | tail -3' }, '3 failing', false, { toolUseResult: { stdout: '3 failing', stderr: '', hiddenRunFailure: 'tests' } });
    turn('tu-h-old', 'Bash', { command: 'npm test | tail -3' }, '3 failing', false, { version: '2.1.300', toolUseResult: { stdout: '3 failing', stderr: '', hiddenRunFailure: 'tests' } });
    turn('tu-h-test', 'Bash', { command: 'test -f x' }, '(Bash completed with no output)', false, { toolUseResult: { stdout: '', stderr: '', returnCodeInterpretation: 'Condition is false', exitMeaning: 'condition_false' } });
    fs.writeFileSync(file, lines.join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    eq(['tu-h-int', 'tu-h-rule', 'tu-h-shut', 'tu-h-fail', 'tu-h-tests', 'tu-h-old', 'tu-h-test'].map((id) => [id, fields(replayed, id)]), [
      ['tu-h-int', { outcome: 'interrupted' }],
      ['tu-h-rule', { endWord: 'Blocked', turnedDown: true }],
      ['tu-h-shut', { outcome: 'interrupted' }],
      ['tu-h-fail', { forClaudeParts: [HINT] }],
      ['tu-h-tests', { runFailure: 'tests' }],
      ['tu-h-old', {}],
      ['tu-h-test', { exitWords: 'Condition is false', exitMeaning: 'condition_false' }],
    ], 'opened again: what the transcript holds (kind, decision, unanswered request, parts for the model, trusted account) reads as it did while the call ran');
    eq(M.transcriptResultMeta({ toolResultForClaude: ['', 'x'] }), null, 'parts for the model are taken only when all of them are text');
  }
};
