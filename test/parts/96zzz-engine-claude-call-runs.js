// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a refused call made by the conversation itself ends, depending on whether it ran, as Claude Code's panel works
 * that out (src/engines/claude/call-end.js createCallRuns, mapper.js ranOutcome, history.js):
 *  - A call whose kind is user-rejected and whose result is the sentence the program gives for a refusal with no
 *    reason ran (the program's correction follows the sentence), did not run (the entry says before_run, or holds the
 *    decision that refused it), or may have run. One that may have run, and that the user did not say no to on the
 *    page (declinedHere()), ends Interrupted (`cut`).
 *  - A call cancelled together with another call of its reply ends Stopped. That happens when the user said no on the
 *    page to the other call, when the other call ran, when the other did not run and this one may have, or when this
 *    call is not the first of the reply and either it or the first is a change or a command.
 *  - While the conversation runs, a later result can change how an earlier call of the same reply ended; a toolEnd
 *    reports the change.
 *  - With no kind, a result that is one of the sentences the program writes for a call it cut short (its stop line
 *    among them) is declined and unrecorded: the panel writes nothing at the row's end.
 * The program's output and transcript records are shaped as Claude Code 2.1.3xx writes them; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const CE = require(path.join(root, 'src', 'engines', 'claude', 'call-end.js'));
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const S = '6a7b8c9d-0e1f-4a2b-9c3d-4e5f6a7b8c9d';
  let clock = Date.parse('2026-12-18T20:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const NO = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const RAN = `${NO} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
  const STOP_LINE = '[Request interrupted by user for tool use]';
  const REFUSED = { non_execution_kind: 'user-rejected' };
  const edit = { file_path: '/p/a.js', old_string: 'return 1;', new_string: 'return 2;' };
  /* The calls of one reply as the program streams them: one message per block, each with the reply's id. */
  const reply = (msgId, calls) => calls.map(([id, name, input]) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: msgId, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } }));
  const result = (id, content, meta) => ({ type: 'user', parent_tool_use_id: null, tool_use_result: 'User rejected tool use',
    ...(meta ? { tool_result_meta: [{ id, ...meta }] } : {}), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] } });
  const ends = (evs, ids) => ids.map((id) => {
    const r = evs.find((e) => e.type === 'toolResult' && e.id === id);
    return r ? [id, r.outcome || '', r.cut === true] : [id, null];
  });
  const updates = (evs) => evs.filter((e) => e.type === 'toolEnd').map((e) => [e.id, e.outcome, e.cut === true]);

  /* Whether each call ran, and how that ends the other calls of its reply. */
  {
    const runs = CE.createCallRuns();
    const add = (reply, calls) => calls.forEach(([id, name]) => runs.call(id, name, reply));
    add('r1', [['a1', 'Edit'], ['a2', 'Bash']]);
    add('r2', [['b1', 'Read'], ['b2', 'Read']]);
    add('r3', [['c1', 'Read'], ['c2', 'Read']]);
    add('r4', [['d1', 'Read'], ['d2', 'Read']]);
    add('r5', [['e1', 'Read'], ['e2', 'Read']]);
    add('r6', [['f1', 'Read'], ['f2', 'Read']]);
    runs.result('a1', { text: NO, entry: REFUSED }); runs.result('a2', { text: NO, entry: REFUSED });
    runs.result('b1', { text: NO, entry: REFUSED }); runs.result('b2', { text: NO, entry: REFUSED });
    runs.result('c1', { text: RAN, entry: REFUSED }); runs.result('c2', { text: NO, entry: REFUSED });
    runs.result('d1', { text: NO, entry: { ...REFUSED, before_run: true } }); runs.result('d2', { text: NO, entry: REFUSED });
    runs.declined('e2'); runs.result('e1', { text: NO, entry: REFUSED }); runs.result('e2', { text: NO, entry: REFUSED });
    runs.result('f1', { text: NO, entry: { non_execution_kind: 'permission-rule' } }); runs.result('f2', { text: NO, entry: REFUSED });
    eq(['a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'd1', 'd2', 'e1', 'e2', 'f2'].map((id) => [id, runs.endOf(id)]),
      [['a1', 'cut'], ['a2', 'cancelled'], ['b1', 'cut'], ['b2', 'cut'], ['c1', 'cancelled'], ['c2', 'cancelled'], ['d1', ''], ['d2', 'cancelled'],
        ['e1', 'cancelled'], ['e2', ''], ['f2', 'cancelled']],
      'the first of a reply\'s calls that may have run is cut, and a later change or command is cancelled with it while a later Read is not; a call that ran, one the user answered No to on the page and one refused for a kind of its own cancel the others, and one that did not run cancels one that may have');
    runs.result('g', { text: NO, entry: { ...REFUSED, permission_decision: { decision: 'reject', source: 'user_reject' } } });
    runs.result('h', { text: `${NO}\n\nNote: more`, entry: REFUSED });
    runs.result('i', { text: 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: no', entry: REFUSED });
    runs.result('j', { text: NO, entry: { non_execution_kind: 'interrupted' } });
    eq([runs.endOf('g'), runs.endOf('h'), runs.tracked('i'), runs.tracked('j')], ['', 'cut', false, false],
      'a call the decision refused did not run; one with the note after the sentence may have; for one with the user\'s words, or of another kind, whether it ran is not tracked');
  }

  /* While the conversation runs: two calls of one reply, both refused, their results in order. */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = feedAll(m, [...reply('m-two', [['tu-e', 'Edit', edit], ['tu-b', 'Bash', { command: 'npm test' }]]), result('tu-e', NO, REFUSED), result('tu-b', NO, REFUSED)]);
    eq([ends(evs, ['tu-e', 'tu-b']), updates(evs)], [[['tu-e', 'interrupted', true], ['tu-b', 'interrupted', false]], []],
      'live, the first of two refused calls of a reply may have run (Interrupted) and the second was cancelled with it (Stopped)');
  }
  /* The same, with the user answering No to the second call on the page. */
  {
    const m = mapper();
    m.startTurn('t2');
    const asked = feedAll(m, reply('m-said', [['tu-e2', 'Edit', edit], ['tu-b2', 'Bash', { command: 'npm test' }]]));
    m.declinedHere('tu-b2');
    const evs = [...asked, ...feedAll(m, [result('tu-e2', NO, REFUSED), result('tu-b2', NO, REFUSED)])];
    eq(ends(evs, ['tu-e2', 'tu-b2']), [['tu-e2', 'interrupted', false], ['tu-b2', 'declined', false]],
      'live, the call the user said no to on the page is declined, and the reply\'s other call was cancelled with it');
  }
  /* Results that come out of order, and one that ran after one that may have run. */
  {
    const m = mapper();
    m.startTurn('t3');
    const evs = feedAll(m, [...reply('m-late', [['tu-l1', 'Edit', edit], ['tu-l2', 'Edit', edit]]), result('tu-l2', NO, REFUSED), result('tu-l1', NO, REFUSED)]);
    eq([ends(evs, ['tu-l1', 'tu-l2']), updates(evs)], [[['tu-l1', 'interrupted', true], ['tu-l2', 'interrupted', true]], [['tu-l2', 'interrupted', false]]],
      'live, when the result of an earlier call of the reply comes after a later call\'s result, a toolEnd marks the later call cancelled');
    const m2 = mapper();
    m2.startTurn('t4');
    const evs2 = feedAll(m2, [...reply('m-ran', [['tu-r1', 'Read', { file_path: '/p/a.js' }], ['tu-r2', 'Bash', { command: 'make' }]]), result('tu-r1', NO, REFUSED),
      result('tu-r2', RAN, { ...REFUSED, call_ended: 'stopped_during_run' })]);
    eq([ends(evs2, ['tu-r1', 'tu-r2']), updates(evs2)], [[['tu-r1', 'interrupted', true], ['tu-r2', 'interrupted', false]], [['tu-r1', 'interrupted', false]]],
      'live, a call that may have run is cancelled once another call of the same reply turns out to have run');
  }
  /* Two results in one message; a subagent's calls are not tracked. */
  {
    const m = mapper();
    m.startTurn('t5');
    const one = { type: 'user', parent_tool_use_id: null, tool_result_meta: [{ id: 'tu-o2', ...REFUSED }, { id: 'tu-o1', ...REFUSED }],
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-o2', content: NO, is_error: true }, { type: 'tool_result', tool_use_id: 'tu-o1', content: NO, is_error: true }] } };
    const evs = feedAll(m, [...reply('m-one', [['tu-o1', 'Write', { file_path: '/p/b.js', content: 'x' }], ['tu-o2', 'Write', { file_path: '/p/c.js', content: 'y' }]]), one]);
    eq([ends(evs, ['tu-o1', 'tu-o2']), updates(evs)], [[['tu-o1', 'interrupted', true], ['tu-o2', 'interrupted', false]], []],
      'two results in one message are read together, so no toolEnd is needed: the first call may have run and the second was cancelled');
  }

  /* No kind: the program's own sentences. */
  eq([M.resultOutcome(STOP_LINE, { isError: true, tool: 'Bash', entry: null }),
    M.resultOutcome(STOP_LINE, { isError: true, tool: 'Write', entry: {} }),
    M.resultOutcome(STOP_LINE, { isError: true, tool: 'Bash', entry: { non_execution_kind: 'interrupted' } }),
    M.resultOutcome(STOP_LINE, { isError: true, tool: 'AskUserQuestion', entry: null }),
    M.resultOutcome(RAN, { isError: true, tool: 'Bash', entry: null }),
    M.resultOutcome(RAN, { isError: true, tool: 'Bash', entry: REFUSED }),
    M.resultOutcome('Permission for this tool use was denied. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). Try a different approach or report the limitation to complete your task.', { isError: true, tool: 'Read', entry: null }),
    M.resultOutcome('[Request interrupted by user]', { isError: true, tool: 'Bash', entry: null })],
  [{ outcome: 'declined', unrecorded: true }, { outcome: 'declined', unrecorded: true }, { outcome: 'interrupted' }, null,
    { outcome: 'declined', unrecorded: true }, { outcome: 'interrupted' }, { outcome: 'declined', unrecorded: true }, null],
  'with no kind, the stop line, the correction and a subagent\'s refusal are unrecorded, a question excepted; with a kind, they end as the kind says; other words match none of these');

  /* Opened again from the transcript, as a 2.1.3xx program wrote it. */
  {
    const dir = tmp('claude-call-runs');
    const R = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e';
    const file = path.join(dir, `${R}.jsonl`);
    let s = 0;
    const at = () => `2026-12-18T20:10:${String(s++).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/p', entrypoint: 'claude-vscode', version: '2.1.300', ...o });
    const lines = [];
    const said = (text) => lines.push(rec({ type: 'user', uuid: `u-${s}`, timestamp: at(), message: { role: 'user', content: text } }));
    const asked = (msgId, id, name, input) => lines.push(rec({ type: 'assistant', uuid: `a-${id}`, timestamp: at(),
      message: { id: msgId, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }));
    const answered = (id, text, fields) => lines.push(rec({ type: 'user', uuid: `r-${id}`, timestamp: at(), ...fields,
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: true }] } }));
    const rejected = { toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected' };
    said('Build it.');
    asked('m-c', 'tu-h-c', 'Bash', { command: 'npm run build' });
    answered('tu-h-c', STOP_LINE, { toolUseResult: `Error: ${STOP_LINE}` });
    said(STOP_LINE);
    said('Edit and test.');
    asked('m-b', 'tu-h-b1', 'Edit', edit);
    asked('m-b', 'tu-h-b2', 'Bash', { command: 'npm test' });
    answered('tu-h-b1', NO, rejected);
    answered('tu-h-b2', NO, rejected);
    said(STOP_LINE);
    said('Push.');
    asked('m-a', 'tu-h-a', 'Bash', { command: 'git push' });
    answered('tu-h-a', NO, rejected);
    asked('m-d', 'tu-h-d', 'Bash', { command: 'git push' });
    answered('tu-h-d', NO, { ...rejected, permissionDecision: { decision: 'reject', source: 'user_reject' } });
    asked('m-f', 'tu-h-f', 'Bash', { command: 'git push' });
    answered('tu-h-f', NO, { ...rejected, toolDenialBeforeRun: true });
    asked('m-w', 'tu-h-w', 'Write', { file_path: '/p/new.js', content: 'x' });
    answered('tu-h-w', STOP_LINE, {});
    fs.writeFileSync(file, lines.join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    eq(['tu-h-c', 'tu-h-b1', 'tu-h-b2', 'tu-h-a', 'tu-h-d', 'tu-h-f', 'tu-h-w'].map((id) => {
      const r = replayed.find((e) => e.id === id) || {};
      return [id, r.outcome || '', r.cut === true, r.unrecorded === true, r.beforeRun === true];
    }), [['tu-h-c', 'declined', false, true, false], ['tu-h-b1', 'interrupted', true, false, false], ['tu-h-b2', 'interrupted', false, false, false],
      ['tu-h-a', 'interrupted', true, false, false], ['tu-h-d', 'declined', false, false, false], ['tu-h-f', 'declined', false, false, false],
      ['tu-h-w', 'declined', false, true, false]],
    'opened again: a refusal for which the transcript does not say whether it ran may have run (Interrupted), the second of a reply\'s two calls was cancelled (Stopped), one refused by the decision or never run is declined, and a result that is only the stop line is unrecorded');
  }
};
