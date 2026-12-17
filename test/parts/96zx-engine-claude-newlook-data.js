// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Two things the Claude engine gives the chat page's new look, while a conversation runs and when it is replayed:
 * the lines an Edit, MultiEdit or Write call changed, numbered as in the file, from the program's structuredPatch
 * (`display.patch` on the call's toolResult, src/engines/claude/edit-patch.js), and the summary a compaction carries
 * the conversation on with, on its `compaction` event, the message that brings it shown nowhere else. Ids are made
 * up; the messages are shaped like those of Claude Code 2.1.346.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const C = path.join(root, 'src', 'engines', 'claude');
  const M = require(path.join(C, 'mapper.js'));
  const H = require(path.join(C, 'history.js'));
  const P = require(path.join(C, 'edit-patch.js'));
  const SID = '7c6b5a49-3827-4615-a4b3-c2d1e0f9a8b7';
  const T = '2026-12-14T09:30:00.000Z';
  const AT = Date.parse(T);
  const feedAll = (m, msgs) => msgs.flatMap((x) => m.feed(x));
  const mapper = () => M.createMapper({ now: () => AT, jobs: null, durable: () => [] });

  const FILE = '/work/proj/a.txt';
  const ONE_HUNK = [{ oldStart: 2, oldLines: 7, newStart: 2, newLines: 7, lines: [' line2', ' line3', ' line4', '-line5', '+LINE FIVE', ' line6', ' line7', ' line8'] }];
  const ROWS = [
    { k: ' ', t: 'line2', o: 2, n: 2 }, { k: ' ', t: 'line3', o: 3, n: 3 }, { k: ' ', t: 'line4', o: 4, n: 4 },
    { k: '-', t: 'line5', o: 5 }, { k: '+', t: 'LINE FIVE', n: 5 },
    { k: ' ', t: 'line6', o: 6, n: 6 }, { k: ' ', t: 'line7', o: 7, n: 7 }, { k: ' ', t: 'line8', o: 8, n: 8 },
  ];
  const editResult = { filePath: FILE, oldString: 'line5', newString: 'LINE FIVE', originalFile: 'line1\n', structuredPatch: ONE_HUNK, userModified: false, replaceAll: false };
  /* Two hunks, the second one inserting a line and ending at a last line with no line end. */
  const TWO_HUNKS = [
    { oldStart: 1, oldLines: 2, newStart: 1, newLines: 2, lines: ['-a', '+A', ' b'] },
    { oldStart: 20, oldLines: 2, newStart: 20, newLines: 3, lines: [' y', '-z', '\\ No newline at end of file', '+Z', '+Z2', '\\ No newline at end of file'] },
  ];
  const multiResult = { filePath: FILE, edits: [{ old_string: 'a', new_string: 'A' }, { old_string: 'z', new_string: 'Z\nZ2' }], originalFileContents: 'a\n', structuredPatch: TWO_HUNKS, userModified: false };
  const TWO_ROWS = [
    { k: '-', t: 'a', o: 1 }, { k: '+', t: 'A', n: 1 }, { k: ' ', t: 'b', o: 2, n: 2 }, { k: '@', t: '' },
    { k: ' ', t: 'y', o: 20, n: 20 }, { k: '-', t: 'z', o: 21 }, { k: '+', t: 'Z', n: 21 }, { k: '+', t: 'Z2', n: 22 },
  ];
  const call = (id, name, input, parent = null) => ({ type: 'assistant', message: { id: `msg-${id}`, role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id, name, input }] },
    parent_tool_use_id: parent, session_id: SID, timestamp: T });
  const result = (id, text, meta, { isError = false, parent = null } = {}) => ({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, ...(isError ? { is_error: true } : {}) }] },
    parent_tool_use_id: parent, session_id: SID, timestamp: T, ...(meta !== undefined ? { tool_use_result: meta } : {}) });
  const updated = `The file ${FILE} has been updated successfully.`;
  const DECLINED = 'The user doesn\'t want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.';

  /* ---------- the lines an edit changed, while the conversation runs ---------- */
  {
    eq(P.patchOf('Edit', editResult), { path: FILE, rows: ROWS, added: 1, removed: 1 },
      'an Edit\'s structuredPatch becomes its rows, each numbered in the file before (o) and after (n) the edit');
    eq(P.patchOf('MultiEdit', multiResult), { path: FILE, rows: TWO_ROWS, added: 3, removed: 2 },
      'a MultiEdit\'s hunks follow one another with a separator row between them, and a "No newline" mark is no line of the file');
    eq([P.patchOf('Write', { type: 'update', filePath: FILE, content: 'x\n', originalFile: 'y\n', structuredPatch: ONE_HUNK }), P.patchOf('Write', { type: 'create', filePath: FILE, content: 'x\n', structuredPatch: [] })],
      [{ path: FILE, rows: ROWS, added: 1, removed: 1, written: 'x\n' }, null], 'a Write that replaced a file gives the lines it changed and the text it wrote; one that made the file gives none');
    eq([P.patchOf('Read', { filePath: FILE, structuredPatch: ONE_HUNK }), P.patchOf('Edit', { filePath: FILE, structuredPatch: [] }),
      P.patchOf('Edit', 'User rejected tool use'), P.patchOf('Edit', { filePath: FILE }), P.patchOf('Edit', { filePath: FILE, structuredPatch: [{ lines: ['-a'] }] })],
    [null, null, null, null, null], 'no rows for another tool\'s call, an empty patch, a declined edit, an account with no patch or a hunk that does not say where it starts');
    const big = { filePath: FILE, structuredPatch: [{ oldStart: 1, oldLines: 0, newStart: 1, newLines: P.MAX_ROWS + 5, lines: Array.from({ length: P.MAX_ROWS + 5 }, (_, i) => `+l${i}`) }] };
    const cut = P.patchOf('Edit', big);
    eq([cut.rows.length, cut.more, cut.added, cut.rows[cut.rows.length - 1].n], [P.MAX_ROWS, 5, P.MAX_ROWS + 5, P.MAX_ROWS],
      'a patch past MAX_ROWS rows gives that many, with `more` counting the lines left out and `added` all of them');
  }
  {
    const m = mapper();
    const evs = feedAll(m, [
      call('ed1', 'Edit', { file_path: FILE, old_string: 'line5', new_string: 'LINE FIVE' }), result('ed1', updated, editResult),
      call('me1', 'MultiEdit', { file_path: FILE, edits: multiResult.edits }), result('me1', updated, multiResult),
      call('ed2', 'Edit', { file_path: FILE, old_string: 'line7', new_string: 'x' }), result('ed2', DECLINED, 'User rejected tool use', { isError: true }),
      call('wr1', 'Write', { file_path: FILE, content: 'x\n' }), result('wr1', updated, { type: 'update', filePath: FILE, content: 'x\n', structuredPatch: ONE_HUNK }),
      call('ed3', 'Edit', { file_path: FILE, old_string: 'q', new_string: 'r' }), result('ed3', updated, { filePath: FILE, oldString: 'q', newString: 'r' }),
    ]);
    const res = evs.filter((e) => e.type === 'toolResult');
    eq(res.map((e) => [e.id, e.display ? e.display.patch.rows.length : 0]), [['ed1', 8], ['me1', 8], ['ed2', 0], ['wr1', 8], ['ed3', 0]],
      'live, an Edit\'s, a MultiEdit\'s and a Write\'s results carry display.patch; a declined edit and a result with no structuredPatch carry none');
    eq([res[0].display.patch, res[2].outcome], [{ path: FILE, rows: ROWS, added: 1, removed: 1 }, 'declined'],
      'the live patch numbers each row as the file has it, and the declined edit still says it was declined');
  }
  {
    /* An Edit of a subagent: its result comes as the subagent's step, and the step carries the rows. */
    const m = mapper();
    const evs = feedAll(m, [
      call('ag1', 'Agent', { description: 'Fix it', prompt: 'Fix a.txt' }),
      call('sed1', 'Edit', { file_path: FILE, old_string: 'line5', new_string: 'LINE FIVE' }, 'ag1'), result('sed1', updated, editResult, { parent: 'ag1' }),
    ]);
    const step = evs.find((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult');
    eq(step && step.event.display && step.event.display.patch.rows, ROWS, 'a subagent\'s Edit result carries the numbered rows in its step');
  }

  /* ---------- the summary of a compaction, while the conversation runs ---------- */
  const SUMMARY = 'This session is being continued from a previous conversation that ran out of context. The summary below covers the earlier portion of the conversation.\n\nSummary:\n1. Primary Request and Intent:\n   The user asked me to remember a word.';
  const boundary = (uuid) => ({ type: 'system', subtype: 'compact_boundary', session_id: SID, uuid, compact_metadata: { trigger: 'manual', pre_tokens: 18682, post_tokens: 2821, duration_ms: 4929 } });
  const summaryMsg = { type: 'user', message: { role: 'user', content: SUMMARY }, session_id: SID, parent_tool_use_id: null, uuid: 'sum-1', timestamp: T, isReplay: false, isSynthetic: true };
  const compactedEcho = { type: 'user', message: { role: 'user', content: '<local-command-stdout>Compacted </local-command-stdout>' }, session_id: SID, parent_tool_use_id: null,
    uuid: 'echo-1', timestamp: T, isReplay: true, local_command_run: { command: 'compact', args: '' } };
  let live = null;
  {
    const m = mapper();
    m.startTurn('turn-compact');
    const evs = feedAll(m, [
      { type: 'system', subtype: 'status', status: 'compacting', session_id: SID },
      { type: 'system', subtype: 'status', status: null, compact_result: 'success', session_id: SID },
      boundary('cb-1'), summaryMsg, compactedEcho,
      { type: 'result', subtype: 'success', is_error: false, num_turns: 0, stop_reason: null, total_cost_usd: 0.05, usage: {}, session_id: SID },
    ]);
    const done = evs.filter((e) => e.type === 'compaction' && e.status === 'completed');
    live = done[0];
    eq([done.length, done[0] && done[0].summary, done[0] && [done[0].id, done[0].trigger, done[0].preTokens, done[0].postTokens]],
      [1, SUMMARY, ['cb-1', 'manual', 18682, 2821]], 'live, the compaction is completed once, carrying the summary the message after its boundary brings');
    eq(evs.filter((e) => e.type === 'userMessage' || (e.type === 'other' && e.kind === 'localCommand')).length, 0,
      'the summary\'s message is not shown as a message of the user\'s, and /compact\'s own word is no line of its own');
    eq(evs.map((e) => e.type).filter((t) => t === 'compaction' || t === 'turnEnd'), ['compaction', 'compaction', 'turnEnd'], 'the compaction ends before the turn of /compact does');
  }
  {
    /* No summary after the boundary: the compaction goes before what came, without one; and one the program never
       followed ends with its process. */
    const m = mapper();
    const evs = feedAll(m, [boundary('cb-2'), { type: 'system', subtype: 'api_retry', attempt: 1, retry_delay_ms: 1000, timestamp: T }]);
    eq(evs.map((e) => [e.type, e.summary === undefined]), [['compaction', true], ['retry', true]], 'a compaction followed by anything but its summary comes first, with no summary');
    const n = mapper();
    eq([feedAll(n, [boundary('cb-3')]).length, n.processEnded().filter((e) => e.type === 'compaction').map((e) => e.id)], [0, ['cb-3']],
      'a compaction waits for the next message, and one still waiting when the program exits is given then');
  }

  /* ---------- the same, replayed from the transcript ---------- */
  {
    const dir = tmp('claude-newlook-data');
    const proj = path.join(dir, 'projects', '-work-proj');
    const R = '3e2d1c0b-9a8f-47e6-95d4-c3b2a1f0e9d8';
    fs.mkdirSync(path.join(proj, R, 'subagents'), { recursive: true });
    let n = 0;
    const iso = (ms) => new Date(AT + ms).toISOString();
    const rec = (ms, o) => JSON.stringify({ sessionId: R, cwd: '/work/proj', uuid: `r-${++n}`, timestamp: iso(ms), ...o });
    const asst = (ms, id, blocks, stop = 'end_turn') => rec(ms, { type: 'assistant', message: { id, model: 'claude-x', role: 'assistant', content: blocks, stop_reason: stop,
      usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 10, cache_creation_input_tokens: 0 } } });
    const user = (ms, content, o = {}) => rec(ms, { type: 'user', message: { role: 'user', content }, ...o });
    const tr = (id, text, isError = false) => [{ type: 'tool_result', tool_use_id: id, content: text, ...(isError ? { is_error: true } : {}) }];
    fs.writeFileSync(path.join(proj, R, 'subagents', 'agent-s1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Fix it', toolUseId: 'ag1', finished: true }));
    fs.writeFileSync(path.join(proj, R, 'subagents', 'agent-s1.jsonl'), [
      user(1100, [{ type: 'text', text: 'Fix a.txt' }], { isSidechain: true }),
      asst(1200, 's1', [{ type: 'tool_use', id: 'sed1', name: 'Edit', input: { file_path: FILE, old_string: 'line5', new_string: 'LINE FIVE' } }], 'tool_use'),
      user(1300, tr('sed1', updated), { isSidechain: true, toolUseResult: editResult }),
      asst(1400, 's2', [{ type: 'text', text: 'Fixed.' }]),
    ].join('\n') + '\n');
    fs.writeFileSync(path.join(proj, `${R}.jsonl`), [
      user(0, [{ type: 'text', text: 'Edit the file.' }], { origin: { kind: 'human' } }),
      asst(500, 'h1', [{ type: 'tool_use', id: 'ed1', name: 'Edit', input: { file_path: FILE, old_string: 'line5', new_string: 'LINE FIVE' } }], 'tool_use'),
      user(600, tr('ed1', updated), { toolUseResult: editResult }),
      asst(700, 'h2', [{ type: 'tool_use', id: 'me1', name: 'MultiEdit', input: { file_path: FILE, edits: multiResult.edits } }], 'tool_use'),
      user(800, tr('me1', updated), { toolUseResult: multiResult }),
      asst(900, 'h3', [{ type: 'tool_use', id: 'ed2', name: 'Edit', input: { file_path: FILE, old_string: 'line7', new_string: 'x' } }], 'tool_use'),
      user(950, tr('ed2', DECLINED, true), { toolUseResult: 'User rejected tool use' }),
      asst(1000, 'h4', [{ type: 'tool_use', id: 'ag1', name: 'Agent', input: { description: 'Fix it', prompt: 'Fix a.txt' } }], 'tool_use'),
      user(1500, tr('ag1', 'Fixed.'), { toolUseResult: { status: 'completed' } }),
      asst(1600, 'h5', [{ type: 'tool_use', id: 'ed3', name: 'Edit', input: { file_path: FILE, old_string: 'q', new_string: 'r' } }], 'tool_use'),
      user(1700, tr('ed3', updated), { toolUseResult: { filePath: FILE, oldString: 'q', newString: 'r' } }),
      asst(1800, 'h6', [{ type: 'text', text: 'Done.' }]),
      user(5000, [{ type: 'text', text: '<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args></command-args>' }], { origin: { kind: 'human' } }),
      rec(9000, { type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata: { trigger: 'manual', preTokens: 18682, postTokens: 2821 } }),
      user(9001, SUMMARY, { isCompactSummary: true, isVisibleInTranscriptOnly: true }),
      user(9100, '<local-command-stdout>Compacted </local-command-stdout>', {}),
    ].join('\n') + '\n');
    /* Opened from its compaction, as Claude Code's panel opens it, with the page before it in front. */
    const opened = await H.historyOf(path.join(proj, `${R}.jsonl`));
    eq(opened[0] && opened[0].type, 'earlierHistory', 'replayed, the conversation opens from its compaction');
    const evs = [...await H.historyOf(path.join(proj, `${R}.jsonl`), { before: opened[0].before }), ...opened.slice(1)];
    const res = evs.filter((e) => e.type === 'toolResult');
    eq(res.map((e) => [e.id, e.display ? e.display.patch.rows.length : 0]), [['ed1', 8], ['me1', 8], ['ed2', 0], ['ag1', 0], ['ed3', 0]],
      'replayed, an Edit\'s and a MultiEdit\'s results carry display.patch; a declined edit and a result with no structuredPatch carry none');
    eq([res[0].display.patch, res[1].display.patch.rows], [{ path: FILE, rows: ROWS, added: 1, removed: 1 }, TWO_ROWS],
      'the replayed rows are those the running conversation gives');
    const step = evs.find((e) => e.type === 'subagent' && e.event && e.event.type === 'toolResult');
    eq(step && step.event.display && step.event.display.patch.rows, ROWS, 'a replayed subagent\'s Edit result carries the numbered rows in its step');
    const comp = evs.filter((e) => e.type === 'compaction');
    eq([comp.length, comp[0] && comp[0].summary, evs.some((e) => e.type === 'userMessage' && e.text === SUMMARY)], [1, SUMMARY, false],
      'replayed, the compaction carries its summary, which is no message of its own');
    eq(live && live.summary, comp[0] && comp[0].summary, 'the summary a compaction carries live is the one its replay carries');
  }
};
