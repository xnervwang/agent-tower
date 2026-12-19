// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A call whose permission request was still waiting when the user stopped the turn ends Interrupted, not declined,
 * though the program words its result as it words a refusal: nothing says whether it ran, and the user did not say no
 * to it on the page (src/engines/claude/mapper.js ranOutcome, `cut`); `beforeRun` marks the program's call_ended
 * stopped_before_run. One the user said no to on the page (the mapper's declinedHere()) is declined. A conversation
 * opened again ends it declined, as Claude Code's panel does there: the transcript says the call never ran
 * (toolDenialBeforeRun, before_run by transcriptResultMeta, history.js). A refusal with words, a call stopped while it
 * ran, a plan kept and a subagent's call keep what they were. The program's output is shaped like Claude Code 2.1.347
 * run with stream-json; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const S = '7b6a5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
  let clock = Date.parse('2026-12-15T11:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const NO = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const RAN = `${NO} Correction to the text above: this call was stopped while running, not refused before it ran. It may have run in part or in full, and its changes may have been written. No permission prompt was involved. Work it started elsewhere (a remote command, a background process) may still be running, so check before starting the same work again. The instruction to stop and wait still stands.`;
  const WHY = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). The user provided the following reason for the rejection: keep the old name';
  const edit = { file_path: '/p/total.js', old_string: 'return a + b;', new_string: 'return a + b + 0;' };
  const call = (id, name, input, parent = null) => ({ type: 'assistant', parent_tool_use_id: parent,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, meta, parent = null) => ({ type: 'user', parent_tool_use_id: parent, tool_use_result: 'User rejected tool use',
    ...(meta ? { tool_result_meta: [{ id, ...meta }] } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: true }] } });
  const STOPPED = { non_execution_kind: 'user-rejected', call_ended: 'stopped_before_run' };
  const REFUSED = { non_execution_kind: 'user-rejected' };
  const cases = [
    ['tu-stop', 'Edit', edit, NO, STOPPED],
    ['tu-no', 'Edit', edit, NO, REFUSED],
    ['tu-refused', 'Edit', edit, NO, { non_execution_kind: 'user-rejected', call_ended: 'refused' }],
    ['tu-elsewhere', 'Edit', edit, NO, { non_execution_kind: 'user-rejected', call_ended: 'refused' }],
    ['tu-why', 'Edit', edit, WHY, REFUSED],
    ['tu-ran', 'Bash', { command: 'make' }, RAN, { non_execution_kind: 'user-rejected', call_ended: 'stopped_during_run' }],
    ['tu-plan', 'ExitPlanMode', { plan: '# Plan' }, NO, STOPPED],
    ['tu-other', 'Edit', edit, NO, { non_execution_kind: 'permission-rule', call_ended: 'stopped_before_run' }],
    ['tu-bare', 'Write', { file_path: '/p/new.js', content: 'x' }, NO, null],
  ];
  const how = (evs, id) => {
    const r = evs.find((e) => e.type === 'toolResult' && e.id === id);
    return r ? [r.outcome, r.beforeRun === true, r.reason || '', r.cut === true] : null;
  };
  /* The calls the user answered No to on the page before their results arrived. */
  const SAID_NO = new Set(['tu-no', 'tu-refused']);
  const WANT = [
    ['tu-stop', ['interrupted', true, '', true]],
    ['tu-no', ['declined', false, '', false]],
    ['tu-refused', ['declined', false, '', false]],
    ['tu-elsewhere', ['interrupted', false, '', true]],
    ['tu-why', ['declined', false, 'keep the old name', false]],
    ['tu-ran', ['interrupted', false, '', false]],
    ['tu-plan', ['kept', false, '', false]],
    ['tu-other', ['declined', false, '', false]],
    ['tu-bare', ['declined', false, '', false]],
  ];
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = cases.flatMap(([id, name, input, text, meta]) => {
      const asked = feedAll(m, [call(id, name, input)]);
      if (SAID_NO.has(id)) m.declinedHere(id);
      return [...asked, ...feedAll(m, [result(id, text, meta)])];
    });
    eq(cases.map(([id]) => [id, how(evs, id)]), WANT,
      'a call stopped while its request waited, and one refused without the user answering No on the page, may have run (Interrupted); one the user answered No to, or refused with words, stays declined, a call stopped while it ran is interrupted, a plan is kept, and an entry of another kind or none changes nothing');
  }

  /* The same stop on a subagent's call gives no outcome, as no subagent's result does. */
  {
    const m = mapper();
    m.startTurn('t2');
    const evs = feedAll(m, [call('tu-agent', 'Task', { description: 'look', prompt: 'look' }), call('tu-sub', 'Edit', edit, 'tu-agent'), result('tu-sub', NO, STOPPED, 'tu-agent')]);
    const sub = evs.map((e) => (e.type === 'subagent' && e.event ? e.event : e)).filter((e) => e.type === 'toolResult' && e.id === 'tu-sub');
    eq(sub.map((e) => [e.isError, e.outcome, e.beforeRun]), [[true, undefined, undefined]],
      'a subagent\'s stopped call carries no outcome, as no subagent\'s result does');
  }

  /* Two results in one message: each reads its own entry. */
  {
    const m = mapper();
    m.startTurn('t3');
    const evs = feedAll(m, [
      { type: 'assistant', parent_tool_use_id: null, message: { model: 'claude-x', id: 'm-two', role: 'assistant',
        content: [{ type: 'tool_use', id: 'tu-a', name: 'Edit', input: edit }, { type: 'tool_use', id: 'tu-b', name: 'Edit', input: edit }] } },
      { type: 'user', parent_tool_use_id: null, tool_result_meta: [{ id: 'tu-b', ...STOPPED }, { id: 'tu-a', ...REFUSED }],
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-a', content: NO, is_error: true },
          { type: 'tool_result', tool_use_id: 'tu-b', content: NO, is_error: true }] } },
    ]);
    eq([how(evs, 'tu-a'), how(evs, 'tu-b')], [['interrupted', false, '', true], ['interrupted', false, '', false]],
      'of two calls of one reply refused in one message, neither answered No on the page, the first may have run (Interrupted) and the second, an edit, was cancelled with it (Stopped)');
  }

  /* What the transcript keeps of them. */
  eq([
    M.transcriptResultMeta({ toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolDenialBeforeRun: true, toolCallEnded: 'stopped_before_run' }),
    M.transcriptResultMeta({ toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected', toolDenialBeforeRun: true }),
    M.transcriptResultMeta({ toolDenialKind: '', toolCallEnded: 7 }),
  ], [
    { non_execution_kind: 'user-rejected', before_run: true, call_ended: 'stopped_before_run' },
    { non_execution_kind: 'user-rejected', before_run: true },
    null,
  ], 'a transcript record gives why the call did not run, that it never ran and how it ended, as the program\'s history reader and Claude Code\'s panel read it');

  /* A conversation opened again ends both declined: the transcript says neither call ran. */
  {
    const dir = tmp('claude-stopped-request');
    const R = 'd2e3f4a5-b6c7-4d8e-9f0a-1b2c3d4e5f60';
    const file = path.join(dir, `${R}.jsonl`);
    const at = (s) => `2026-12-03T09:00:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/p', ...o });
    const asked = (uuid, s, id, name, input) => rec({ type: 'assistant', uuid, timestamp: at(s),
      message: { id: `m-${id}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } });
    const answered = (uuid, s, id, text, fields) => rec({ type: 'user', uuid, timestamp: at(s), toolUseResult: 'User rejected tool use', ...fields,
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: true }] } });
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u1', timestamp: at(0), message: { role: 'user', content: [{ type: 'text', text: 'Change it.' }] } }),
      asked('a1', 1, 'tu-h-no', 'Edit', edit),
      answered('u2', 2, 'tu-h-no', NO, { toolDenialKind: 'user-rejected', toolDenialBeforeRun: true }),
      rec({ type: 'user', uuid: 'u3', timestamp: at(3), message: { role: 'user', content: [{ type: 'text', text: 'Try again.' }] } }),
      asked('a2', 4, 'tu-h-stop', 'Edit', edit),
      answered('u4', 5, 'tu-h-stop', NO, { toolDenialKind: 'user-rejected', toolDenialBeforeRun: true, toolCallEnded: 'stopped_before_run' }),
      rec({ type: 'user', uuid: 'u5', timestamp: at(6), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } }),
    ].join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    eq(replayed.map((e) => [e.id, e.outcome, e.beforeRun === true]), [['tu-h-no', 'declined', false], ['tu-h-stop', 'declined', false]],
      'a replayed call stopped while its request waited is declined, as Claude Code\'s panel ends it once the conversation is opened again, and a replayed refusal stays declined');
  }
};
