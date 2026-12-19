// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the Claude engine tells a page of a call's end where Claude Code's panel words the row by what the program
 * says of the call (src/engines/claude/mapper.js resultOutcome, edit-patch.js uncountedWrite, history.js):
 *  - A declined call whose entry says why it did not run (non_execution_kind, toolDenialKind in a transcript) is
 *    declined where the user said no to it on the page (the mapper's declinedHere()) or the transcript holds the
 *    decision that refused it (permissionDecision); one whose entry does not (a transcript an older program wrote) is
 *    declined and `unrecorded`.
 *  - A Write that ended done with an account that tells no lines it added or removed, or with none, is `uncounted`;
 *    one whose account says it made the file, or that gives the lines it changed, is not.
 * The program's output and transcript records are shaped as Claude Code 2.1.35x writes them; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const EP = require(path.join(root, 'src', 'engines', 'claude', 'edit-patch.js'));
  const S = '5d6e7f80-91a2-4b3c-8d4e-5f6a7b8c9d0e';
  let clock = Date.parse('2026-12-18T08:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const NO = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';
  const TEXT = '# Notes\n\nOne line.\n';
  const call = (id, name, input) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, isError, extra = {}) => ({ type: 'user', parent_tool_use_id: null, ...extra,
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } });
  const of = (evs, id) => {
    const r = evs.find((e) => e.type === 'toolResult' && e.id === id);
    return r ? [r.outcome || '', r.unrecorded === true, r.uncounted === true, !!(r.display && r.display.patch)] : null;
  };

  eq([M.resultOutcome(NO, { isError: true, tool: 'Edit', entry: { non_execution_kind: 'user-rejected' } }),
    M.resultOutcome(NO, { isError: true, tool: 'Bash', entry: { non_execution_kind: 'permission-rule' } }),
    M.resultOutcome(NO, { isError: true, tool: 'Edit', entry: null }),
    M.resultOutcome(NO, { isError: true, tool: 'Read', meta: 'User rejected tool use', entry: {} })],
  [{ outcome: 'declined' }, { outcome: 'declined' }, { outcome: 'declined', unrecorded: true }, { outcome: 'declined', unrecorded: true }],
  'a declined call is unrecorded only where the program\'s entry does not say why it did not run, whatever its account says');

  eq([EP.uncountedWrite('Write', {}, null), EP.uncountedWrite('Write', null, null), EP.uncountedWrite('Write', { type: 'update', structuredPatch: [] }, null),
    EP.uncountedWrite('Write', { type: 'create', content: TEXT, structuredPatch: [] }, null), EP.uncountedWrite('Write', { type: 'update' }, { rows: [] }),
    EP.uncountedWrite('Edit', {}, null)],
  [true, true, true, false, false, false],
  'a Write is uncounted without an account that says it made the file or gives the lines it changed, and only a Write');

  /* While the conversation runs. */
  {
    const m = mapper();
    m.startTurn('t1');
    feedAll(m, [call('tu-said', 'Edit', { file_path: '/p/a.js', old_string: 'a', new_string: 'b' })]);
    m.declinedHere('tu-said');
    const evs = feedAll(m, [
      result('tu-said', NO, true, { tool_use_result: 'User rejected tool use', tool_result_meta: [{ id: 'tu-said', non_execution_kind: 'user-rejected' }] }),
      call('tu-bare', 'Edit', { file_path: '/p/a.js', old_string: 'a', new_string: 'b' }), result('tu-bare', NO, true),
      call('tu-none', 'Write', { file_path: '/p/notes.md', content: TEXT }), result('tu-none', 'File created successfully at: /p/notes.md', false, { tool_use_result: {} }),
      call('tu-made', 'Write', { file_path: '/p/notes.md', content: TEXT }),
      result('tu-made', 'File created successfully at: /p/notes.md', false, { tool_use_result: { type: 'create', filePath: '/p/notes.md', content: TEXT, structuredPatch: [], originalFile: null } }),
      call('tu-over', 'Write', { file_path: '/p/notes.md', content: TEXT }),
      result('tu-over', 'The file /p/notes.md has been updated.', false, { tool_use_result: { type: 'update', filePath: '/p/notes.md', content: TEXT,
        structuredPatch: [{ oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ['-Two lines.', '+One line.'] }], originalFile: '# Notes\n\nTwo lines.\n' } }),
      call('tu-fail', 'Write', { file_path: '/p/notes.md', content: TEXT }), result('tu-fail', '<tool_use_error>File has not been read yet. Read it first before writing to it.</tool_use_error>', true),
    ]);
    eq(['tu-said', 'tu-bare', 'tu-none', 'tu-made', 'tu-over', 'tu-fail'].map((id) => of(evs, id)),
      [['declined', false, false, false], ['declined', true, false, false], ['', false, true, false], ['', false, false, false], ['', false, false, true], ['', false, false, false]],
      'live: a decline the program says why of is declined, one it does not is unrecorded too; a Write with no account is uncounted, one that made the file or gives its lines is not, nor a failed one');
  }

  /* Opened again from the transcript. */
  {
    const dir = tmp('claude-end-words');
    const R = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
    const file = path.join(dir, `${R}.jsonl`);
    const at = (s) => `2026-12-18T08:10:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/p', ...o });
    let s = 0;
    const lines = [rec({ type: 'user', uuid: 'u-0', timestamp: at(s++), message: { role: 'user', content: [{ type: 'text', text: 'Write the notes.' }] } })];
    const turn = (id, name, input, content, isError, fields) => {
      lines.push(rec({ type: 'assistant', uuid: `a-${id}`, timestamp: at(s++),
        message: { id: `m-${id}`, model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id, name, input }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }));
      lines.push(rec({ type: 'user', uuid: `r-${id}`, timestamp: at(s++), ...fields,
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } }));
    };
    turn('tu-h-said', 'Bash', { command: 'git push' }, NO, true, { toolUseResult: 'User rejected tool use', toolDenialKind: 'user-rejected',
      permissionDecision: { decision: 'reject', source: 'user_reject' } });
    turn('tu-h-bare', 'Bash', { command: 'git push' }, NO, true, { toolUseResult: {} });
    turn('tu-h-none', 'Write', { file_path: '/p/notes.md', content: TEXT }, 'File created successfully at: /p/notes.md', false, { toolUseResult: {} });
    turn('tu-h-made', 'Write', { file_path: '/p/notes.md', content: TEXT }, 'File created successfully at: /p/notes.md', false,
      { toolUseResult: { type: 'create', filePath: '/p/notes.md', content: TEXT, structuredPatch: [], originalFile: null } });
    fs.writeFileSync(file, lines.join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    eq(['tu-h-said', 'tu-h-bare', 'tu-h-none', 'tu-h-made'].map((id) => of(replayed, id)),
      [['declined', false, false, false], ['declined', true, false, false], ['', false, true, false], ['', false, false, false]],
      'opened again: a decline the transcript says why of is declined, one it does not is unrecorded too; a Write with no account is uncounted, one that made the file is not');
  }

  /* The stand-in claude program of the window tests says why a declined call did not run, as the program does. */
  {
    const SI = require(path.join(root, 'test', 'vscode', 'chat', 'helper', 'claude-stand-in.js'));
    const msg = result('tu-s', NO, true);
    eq([SI.withDenialKind(msg).tool_result_meta, [SI.withDenialKind(msg, true).toolDenialKind, SI.withDenialKind(msg, true).permissionDecision],
      SI.withDenialKind({ ...msg, tool_result_meta: [] }).tool_result_meta, SI.withDenialKind(result('tu-s', 'Error: no', true)).tool_result_meta,
      SI.withDenialKind({ ...msg, parent_tool_use_id: 'tu-agent' }).tool_result_meta],
    [[{ id: 'tu-s', non_execution_kind: 'user-rejected' }], ['user-rejected', { decision: 'reject', source: 'user_reject' }], [], undefined, undefined],
    'the stand-in adds the program\'s word for a declined call alone in its message, and in the transcript the decision that refused it, not over a turn\'s own, nor to another result or a subagent\'s');
  }
};
