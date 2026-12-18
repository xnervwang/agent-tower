// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Why a file tool turned a call down, as the conversation's mapper (src/engines/claude/mapper.js fileRefusalOf,
 * failureOf) reads it from the program's tool_result_meta for a page to say in a sentence: the reason, with the count
 * of a text found more than once, the size of a file too large and the path the program may have meant; and whether the
 * call ran with input other than its own. A failed result carries them, one that did not fail carries no reason but
 * still whether its input was changed (a command the user changed before allowing it, which its row then says), and a
 * reason not known or without the figure it needs is left out. A conversation opened again replays the same from its
 * transcript (history.js). The program's output is replayed as a stand-in program's stream would give it, shaped like
 * Claude Code 2.1.347 run with stream-json; the ids are made up.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, root, tmp }) => {
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));

  eq([
    M.fileRefusalOf({ file_refusal: { reason: 'text_not_found' } }),
    M.fileRefusalOf({ file_refusal: { reason: 'text_repeated', matches: 3 } }),
    M.fileRefusalOf({ file_refusal: { reason: 'text_repeated', matches: 1 } }),
    M.fileRefusalOf({ file_refusal: { reason: 'text_repeated' } }),
    M.fileRefusalOf({ file_refusal: { reason: 'too_large', bytes: 4096, matches: 2 } }),
    M.fileRefusalOf({ file_refusal: { reason: 'too_large', bytes: -1 } }),
    M.fileRefusalOf({ file_refusal: { reason: 'file_not_found', suggestion: 'src/app.js' } }),
    M.fileRefusalOf({ file_refusal: { reason: 'path_not_found', suggestion: 7 } }),
    M.fileRefusalOf({ file_refusal: { reason: 'not_read', suggestion: 'src/app.js' } }),
    M.fileRefusalOf({ file_refusal: { reason: 'a_new_reason' } }),
    M.fileRefusalOf({ file_refusal: 'not_read' }),
    M.fileRefusalOf(null),
  ], [
    { reason: 'text_not_found' }, { reason: 'text_repeated', matches: 3 }, null, null, { reason: 'too_large', bytes: 4096 }, null,
    { reason: 'file_not_found', suggestion: 'src/app.js' }, { reason: 'path_not_found' }, { reason: 'not_read' }, null, null, null,
  ], 'a refusal keeps its reason and only the figure that reason has: a count over one, a size of no fewer than none, a path for a path not found; a reason not known is left out');

  const S = '7b6a5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
  let clock = Date.parse('2026-12-16T09:00:00.000Z');
  let seq = 0;
  const mapper = () => M.createMapper({ now: () => clock, durable: () => [], newTurnId: () => `own-${++seq}`, claudeDir: () => '' });
  const feedAll = (m, msgs) => msgs.flatMap((x) => { clock += 100; return m.feed({ session_id: S, ...x }); });
  const call = (id, name, input) => ({ type: 'assistant', parent_tool_use_id: null,
    message: { model: 'claude-x', id: `m-${id}`, role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (id, content, { isError = true, meta } = {}) => ({ type: 'user', parent_tool_use_id: null, tool_use_result: isError ? `Error: ${content}` : content,
    ...(meta ? { tool_result_meta: [{ id, ...meta }] } : {}),
    message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: isError ? `<tool_use_error>${content}</tool_use_error>` : content, is_error: isError }] } });
  const m = mapper();
  m.startTurn('t1');
  const evs = feedAll(m, [
    call('tu-nf', 'Edit', { file_path: '/p/a.js', old_string: 'const z = 9;', new_string: 'const z = 10;' }),
    result('tu-nf', 'String to replace not found in file.\nString: const z = 9;', { meta: { file_refusal: { reason: 'text_not_found' } } }),
    call('tu-rep', 'Edit', { file_path: '/p/b.js', old_string: 'x();', new_string: 'y();' }),
    result('tu-rep', 'Found 2 matches of the string to replace, but replace_all is false.', { meta: { file_refusal: { reason: 'text_repeated', matches: 2 } } }),
    call('tu-dir', 'Read', { file_path: '/p/src' }),
    result('tu-dir', "EISDIR: illegal operation on a directory, read '/p/src'", { meta: { file_refusal: { reason: 'is_folder' } } }),
    call('tu-chg', 'Edit', { file_path: '/p/c.js', old_string: 'a', new_string: 'b' }),
    result('tu-chg', 'File does not exist.', { meta: { file_refusal: { reason: 'file_not_found' }, input_changed: true } }),
    call('tu-ok', 'Read', { file_path: '/p/a.js' }),
    result('tu-ok', '1\tconst a = 1;', { isError: false, meta: { file_refusal: { reason: 'is_folder' }, input_changed: true } }),
    call('tu-none', 'Edit', { file_path: '/p/d.js', old_string: 'a', new_string: 'b' }),
    result('tu-none', 'Something else went wrong.', {}),
  ]).filter((e) => e.type === 'toolResult');
  eq(evs.map((e) => [e.id, e.fileRefusal || null, e.inputChanged === true]), [
    ['tu-nf', { reason: 'text_not_found' }, false],
    ['tu-rep', { reason: 'text_repeated', matches: 2 }, false],
    ['tu-dir', { reason: 'is_folder' }, false],
    ['tu-chg', { reason: 'file_not_found' }, true],
    ['tu-ok', null, true],
    ['tu-none', null, false],
  ], 'a failed call\'s result carries the program\'s refusal and whether its input was changed; a result that did not fail carries only whether its input was changed, and one with no entry neither');
  eq(evs.find((e) => e.id === 'tu-nf').content, 'String to replace not found in file.\nString: const z = 9;', 'the result\'s words are the program\'s, without the error tags');

  /* Of two results in one message, each finds its own entry. */
  const m2 = mapper();
  m2.startTurn('t2');
  const two = feedAll(m2, [
    { type: 'assistant', parent_tool_use_id: null, message: { model: 'claude-x', id: 'm-two', role: 'assistant',
      content: [{ type: 'tool_use', id: 'tu-a', name: 'Read', input: { file_path: '/p/x' } }, { type: 'tool_use', id: 'tu-b', name: 'Read', input: { file_path: '/p/y' } }] } },
    { type: 'user', parent_tool_use_id: null, tool_result_meta: [{ id: 'tu-b', file_refusal: { reason: 'not_text' } }],
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-a', content: 'File does not exist.', is_error: true },
        { type: 'tool_result', tool_use_id: 'tu-b', content: 'This file is binary.', is_error: true }] } },
  ]).filter((e) => e.type === 'toolResult');
  eq(two.map((e) => [e.id, e.fileRefusal || null]), [['tu-a', null], ['tu-b', { reason: 'not_text' }]], 'only the result the entry names carries its refusal');

  /* What the transcript keeps: the refusal of a record of one result, nothing of it once a plugin rewrote the result. */
  eq([
    M.failureOf(M.transcriptResultMeta({ toolResultFileRefusal: { reason: 'text_repeated', matches: 4 } }), true),
    M.failureOf(M.transcriptResultMeta({ toolResultFileRefusal: { reason: 'not_read' }, toolResultRewritten: true }), true),
    M.failureOf(M.transcriptResultMeta({ toolResultFileRefusal: { reason: 'not_read' }, executedInput: { sources: ['settings-hook'] } }), true),
    M.failureOf(M.transcriptResultMeta({ toolResultFileRefusal: { reason: 'not_read' } }), false),
  ], [{ fileRefusal: { reason: 'text_repeated', matches: 4 } }, null, { fileRefusal: { reason: 'not_read' }, inputChanged: true }, null],
  'a transcript record gives a replayed result the refusal it had while it ran, none once a plugin rewrote it, and none for a result that did not fail');

  /* A conversation opened again replays them from its transcript. */
  const dir = tmp('claude-file-refusal-replay');
  const R = 'd2e3f4a5-b6c7-4d8e-9f0a-1b2c3d4e5f6a';
  const file = path.join(dir, `${R}.jsonl`);
  const at = (s) => `2026-12-16T09:10:${String(s).padStart(2, '0')}.000Z`;
  const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/w', ...o });
  fs.writeFileSync(file, [
    rec({ type: 'user', uuid: 'u1', timestamp: at(0), message: { role: 'user', content: [{ type: 'text', text: 'Raise the limit.' }] } }),
    rec({ type: 'assistant', uuid: 'a1', timestamp: at(1), message: { id: 'm1', model: 'claude-x', role: 'assistant', content: [{ type: 'tool_use', id: 'tu-e', name: 'Edit',
      input: { file_path: '/w/limit.js', old_string: 'const limit = 9;', new_string: 'const limit = 12;' } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } }),
    rec({ type: 'user', uuid: 'u2', timestamp: at(2), toolResultFileRefusal: { reason: 'text_not_found' }, toolUseResult: 'Error: String to replace not found in file.\nString: const limit = 9;',
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tu-e', content: '<tool_use_error>String to replace not found in file.\nString: const limit = 9;</tool_use_error>', is_error: true }] } }),
    rec({ type: 'assistant', uuid: 'a2', timestamp: at(3), message: { id: 'm2', model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'The text was not there.' }], stop_reason: 'end_turn',
      usage: { input_tokens: 1, output_tokens: 1 } } }),
  ].join('\n') + '\n');
  const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
  eq(replayed.map((e) => [e.id, e.fileRefusal || null, e.inputChanged === true]), [['tu-e', { reason: 'text_not_found' }, false]],
    'a replayed failed edit carries the refusal it had while it ran');
};
