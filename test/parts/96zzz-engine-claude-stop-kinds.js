// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How each way of leaving a waiting permission request ends its call, as Claude Code 2.1.347 reports it and its panel
 * words it (src/engines/claude/mapper.js resultOutcome, transcriptResultMeta; history.js):
 *  - Stop pressed while the request waits: the engine sends only an interrupt, the program withdraws the request and
 *    says user-rejected, call_ended stopped_before_run: the row ends in Interrupted.
 *  - Esc (in the deny box, on the card or in the message box): the request is answered no on the page, with the turn
 *    interrupted (the mapper's declinedHere()); the program says user-rejected, call_ended refused: Declined.
 *  - The conversation opened again: the transcript says of each such call that it never ran (toolDenialBeforeRun),
 *    and each ends in Declined, as on the panel; a transcript without that field says nothing of whether the call ran,
 *    and the panel ends it in Interrupted (`cut`).
 * The program's output and transcript records are shaped as that version wrote them; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const S = '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f';
  let clock = Date.parse('2026-12-16T08:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const NO = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const bash = (n) => ({ command: `mkdir -p notes/s${n} && touch notes/s${n}/a.txt`, description: `Create notes/s${n}` });
  const call = (id, input) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input }] } });
  const result = (id, meta) => ({ type: 'user', parent_tool_use_id: null, tool_use_result: 'User rejected tool use', tool_result_meta: [{ id, ...meta }],
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: NO, is_error: true }] } });
  const how = (evs, id) => {
    const r = evs.find((e) => e.type === 'toolResult' && e.id === id);
    return r ? [r.outcome, r.beforeRun === true] : null;
  };

  /* While the conversation runs. */
  {
    const m = mapper();
    m.startTurn('t1');
    const evs = [
      ...feedAll(m, [call('tu-stop', bash(1)), result('tu-stop', { non_execution_kind: 'user-rejected', call_ended: 'stopped_before_run' }), call('tu-esc', bash(3))]),
      ...(m.declinedHere('tu-esc'), feedAll(m, [result('tu-esc', { non_execution_kind: 'user-rejected', call_ended: 'refused' })])),
      ...feedAll(m, [call('tu-said', bash(5)), result('tu-said', { non_execution_kind: 'user-rejected', before_run: true, call_ended: 'stopped_before_run' })]),
    ];
    eq([how(evs, 'tu-stop'), how(evs, 'tu-esc'), how(evs, 'tu-said')], [['interrupted', true], ['declined', false], ['declined', false]],
      'a request Stop withdrew ends interrupted before it ran, one Esc answered no ends declined, and one the program says never ran ends declined however it ended');
  }

  /* Opened again: the records as the program writes them for those calls. */
  {
    const dir = tmp('claude-stop-kinds');
    const R = '9e8d7c6b-5a49-4382-a170-6f5e4d3c2b1a';
    const file = path.join(dir, `${R}.jsonl`);
    const at = (s) => `2026-12-16T08:10:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/p', ...o });
    let s = 0;
    const lines = [];
    const turn = (n, id, fields) => {
      lines.push(rec({ type: 'user', uuid: `u-${id}`, timestamp: at(s++), message: { role: 'user', content: [{ type: 'text', text: `Make notes/s${n}.` }] } }));
      lines.push(rec({ type: 'assistant', uuid: `a-${id}`, timestamp: at(s++),
        message: { id: `m-${id}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: bash(n) }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }));
      lines.push(rec({ type: 'user', uuid: `r-${id}`, timestamp: at(s++), toolUseResult: 'User rejected tool use', ...fields,
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: NO, is_error: true }] } }));
      lines.push(rec({ type: 'user', uuid: `i-${id}`, timestamp: at(s++), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } }));
    };
    turn(1, 'tu-h-stop', { toolDenialKind: 'user-rejected', toolDenialBeforeRun: true, toolCallEnded: 'stopped_before_run' });
    turn(3, 'tu-h-esc', { toolDenialKind: 'user-rejected', toolDenialBeforeRun: true, toolCallEnded: 'refused' });
    turn(7, 'tu-h-older', { toolDenialKind: 'user-rejected', toolCallEnded: 'stopped_before_run' });
    fs.writeFileSync(file, lines.join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    eq(replayed.map((e) => [e.id, e.outcome, e.cut === true, e.beforeRun === true]), [['tu-h-stop', 'declined', false, false], ['tu-h-esc', 'declined', false, false],
      ['tu-h-older', 'interrupted', true, false]],
      'opened again, a call the transcript says never ran is declined, as is the call Stop withdrew; a call whose record lacks that field may have run');
  }
};
