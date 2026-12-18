// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How a Claude Code transcript says that a call ran with input other than its own, read as Claude Code's panel 2.1.352
 * reads it when it opens a conversation from its transcript (src/engines/claude/mapper.js transcriptResultMeta()). The
 * executedInput on the record of the call's result names the sources of the change: a list of one or more, each a mod,
 * a settings hook or the user's answer to the permission request. The program writes only that list there,
 * { sources: [...] }; any other executedInput is no change. The records are shaped as Claude Code 2.1.352 writes them;
 * ids are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ENGINES = path.join(__dirname, '..', '..', '..', 'src', 'engines', 'claude');
const M = require(path.join(ENGINES, 'mapper.js'));
const H = require(path.join(ENGINES, 'history.js'));

const changed = (executedInput) => (M.transcriptResultMeta({ executedInput }) || {}).input_changed === true;

test('a transcript\'s executedInput counts as changed input only for the sources Claude Code\'s panel knows', () => {
  for (const sources of [['settings-hook'], ['permission-answer'], ['mod'], ['settings-hook', 'permission-answer']]) {
    assert.equal(changed({ sources }), true, `sources ${JSON.stringify(sources)}`);
  }
  for (const [x, what] of [[{ sources: [] }, 'no source'], [{ sources: ['plugin-hook'] }, 'a source the panel does not know'],
    [{ sources: ['settings-hook', 'plugin-hook'] }, 'a source it does not know beside one it knows'], [{ sources: 'settings-hook' }, 'a source not in a list'],
    [{ command: 'ls -la' }, 'the input alone, with no sources'], [{}, 'an empty one'], [true, 'true'], ['settings-hook', 'a string']]) {
    assert.equal(changed(x), false, what);
  }
  assert.equal(M.transcriptResultMeta({ executedInput: { sources: ['plugin-hook'] } }), null, 'with nothing else on the record, it gets no result metadata');
});

test('which replayed calls are marked as having run with other input', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exec-input-'));
  try {
    const R = 'b7c1d2e3-f4a5-4b6c-8d7e-9f0a1b2c3d4e';
    const file = path.join(dir, `${R}.jsonl`);
    const at = (s) => `2026-12-18T08:00:${String(s).padStart(2, '0')}.000Z`;
    const rec = (o) => JSON.stringify({ sessionId: R, cwd: '/w', version: '2.1.352', ...o });
    const call = (uuid, s, id, command) => rec({ type: 'assistant', uuid, timestamp: at(s), message: { id: `m-${uuid}`, model: 'claude-x', role: 'assistant',
      content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }], stop_reason: 'tool_use', usage: { input_tokens: 1, output_tokens: 1 } } });
    const result = (uuid, s, id, out, extra) => rec({ type: 'user', uuid, timestamp: at(s), ...extra, toolUseResult: { stdout: out, stderr: '', interrupted: false, isImage: false },
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: out, is_error: false }] } });
    fs.writeFileSync(file, [
      rec({ type: 'user', uuid: 'u0', timestamp: at(0), message: { role: 'user', content: [{ type: 'text', text: 'Print the four words.' }] } }),
      call('a1', 1, 'tu-hook', 'echo alpha'),
      result('u1', 2, 'tu-hook', 'beta', { executedInput: { sources: ['settings-hook'] }, permissionDecision: { decision: 'accept', source: 'hook', reasonType: 'hook' } }),
      call('a2', 3, 'tu-answer', 'touch gamma.txt'),
      result('u2', 4, 'tu-answer', '', { executedInput: { sources: ['permission-answer'] }, permissionDecision: { decision: 'accept', source: 'user_temporary' } }),
      call('a3', 5, 'tu-plain', 'touch epsilon.txt'),
      result('u3', 6, 'tu-plain', '', { permissionDecision: { decision: 'accept', source: 'user_temporary' } }),
      call('a4', 7, 'tu-later', 'echo zeta'),
      result('u4', 8, 'tu-later', 'eta', { executedInput: { sources: ['plugin-hook'] } }),
      call('a5', 9, 'tu-old', 'echo theta'),
      result('u5', 10, 'tu-old', 'theta', { executedInput: { command: 'echo theta' } }),
      rec({ type: 'assistant', uuid: 'a6', timestamp: at(11), message: { id: 'm-a6', model: 'claude-x', role: 'assistant', content: [{ type: 'text', text: 'Done.' }],
        stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 } } }),
    ].join('\n') + '\n');
    const replayed = (await H.historyOf(file)).filter((e) => e.type === 'toolResult');
    assert.deepEqual(replayed.map((e) => [e.id, e.inputChanged === true]),
      [['tu-hook', true], ['tu-answer', true], ['tu-plain', false], ['tu-later', false], ['tu-old', false]]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
