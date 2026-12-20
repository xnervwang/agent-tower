// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A thought with words that came in one message with words of the model's, as a transcript record of more than one
 * block holds them: the Claude Code panel draws each message as one row and its Focus view keeps a message that holds
 * words whole, its thinking block drawn as a Thought row in it, as it keeps a call there. Claude Code's engine marks
 * such a reasoning event `besideWords` (src/engines/claude/mapper.js besideWordsOf, live and replayed by history.js),
 * the view model keeps the mark on the row, also on one whose words streamed before the whole message came, and Focus
 * view's folds (media/focus-folds.js) leave the thought out, a row they keep. The same thought in a record of its own
 * folds as before, and so does a thinking block of a signature alone. Ids, words and signatures are made up.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const M = require('../../../src/engines/claude/mapper.js');
const { historyOf } = require('../../../src/engines/claude/history.js');
const vm = require('../../src/ui/view-model.js');
const P = require('../../media/chat.js');
const FF = require('../../media/focus-folds.js');

const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
const SID = '5e4d3c2b-1a09-4f8e-9d7c-6b5a49382716';
const T0 = Date.parse('2026-12-20T09:00:00.000Z');
const iso = (s) => new Date(T0 + s * 1000).toISOString();
const THOUGHT = 'The deploy started an hour ago, so it should be done.';

let n = 0;
const reply = (id, content, s) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null,
  usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: null, session_id: SID, uuid: `as-${++n}`, timestamp: iso(s) });
const stream = (id, event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SID, uuid: `se-${++n}`, api_message_id: id });
const mapped = (msgs) => {
  const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
  m.startTurn('t1');
  return msgs.flatMap((x) => m.feed(x));
};
const thoughts = (evs) => evs.filter((e) => e.type === 'reasoning').map((e) => [String(e.delta).trim(), e.besideWords === true]);
const rows = (evs) => vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items;

test('a thought with words in a message that holds words of the model\'s is a reasoning event marked besideWords; alone, or of a signature alone, it is not', () => {
  const evs = mapped([
    reply('msg_a', [{ type: 'thinking', thinking: THOUGHT, signature: 'fake-sig' }, { type: 'text', text: 'The deploy is done.' }], 1),
    reply('msg_b', [{ type: 'thinking', thinking: 'Weighing the two caps.', signature: 'fake-sig' }], 2),
    reply('msg_b', [{ type: 'text', text: 'The lower cap it is.' }], 3),
    reply('msg_c', [{ type: 'thinking', thinking: '', signature: 'fake-sig' }, { type: 'text', text: 'Twelve tests pass.' }], 4),
    reply('msg_d', [{ type: 'thinking', thinking: 'Now the tests.', signature: 'fake-sig' }, { type: 'tool_use', id: 'toolu_fake_1', name: 'Bash', input: { command: 'npm test' } }], 5),
  ]);
  assert.deepEqual(thoughts(evs), [[THOUGHT, true], ['Weighing the two caps.', false], ['', false], ['Now the tests.', false]]);
  const marked = rows(evs).filter((it) => it.kind === 'reasoning' && it.besideWords === true).map((it) => it.text);
  assert.deepEqual(marked, [THOUGHT], 'the row keeps the mark');
});

test('a thought whose words streamed, then the words of the same message, gets the mark on its row when the whole message comes', () => {
  const evs = mapped([
    stream('msg_e', { type: 'message_start', message: { model: 'claude-fake-1', id: 'msg_e', type: 'message', role: 'assistant', content: [], usage: { input_tokens: 2, output_tokens: 5 } } }),
    stream('msg_e', { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }),
    stream('msg_e', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'The deploy started an hour ago,' } }),
    stream('msg_e', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: ' so it should be done.' } }),
    stream('msg_e', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: 'fake-sig' } }),
    stream('msg_e', { type: 'content_block_stop', index: 0 }),
    stream('msg_e', { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } }),
    stream('msg_e', { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: 'The deploy is done.' } }),
    reply('msg_e', [{ type: 'thinking', thinking: THOUGHT, signature: 'fake-sig' }, { type: 'text', text: 'The deploy is done.' }], 2),
    stream('msg_e', { type: 'content_block_stop', index: 1 }),
  ]);
  const r = rows(evs).filter((it) => it.kind === 'reasoning' || it.kind === 'text');
  assert.deepEqual(r.map((it) => [it.kind, it.text, it.besideWords === true]), [['reasoning', THOUGHT, true], ['text', 'The deploy is done.', false]],
    'one thought row, marked, then the words');
});

test('replayed, a record that holds a thought and words marks the thought; a thought in a record of its own is not marked', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'beside-words-'));
  const ID = (k) => `00000000-7777-4777-8777-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.353', ...o })}\n`;
  const kept = (uuid, parent, id, content, s) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null, usage: { input_tokens: 2, output_tokens: 5 } } });
  const f = path.join(dir, `${SID}.jsonl`);
  fs.writeFileSync(f, [
    rec({ parentUuid: null, type: 'user', message: { role: 'user', content: 'Look at the deploy again.' }, uuid: ID(1), timestamp: iso(0), permissionMode: 'default' }),
    kept(ID(2), ID(1), 'msg_f', [{ type: 'thinking', thinking: THOUGHT, signature: 'fake-sig' }, { type: 'text', text: 'The deploy is done.' }], 1),
    rec({ parentUuid: ID(2), type: 'user', message: { role: 'user', content: 'And the tests?' }, uuid: ID(3), timestamp: iso(2), permissionMode: 'default' }),
    kept(ID(4), ID(3), 'msg_g', [{ type: 'thinking', thinking: 'They ran after the deploy.', signature: 'fake-sig' }], 3),
    kept(ID(5), ID(4), 'msg_g', [{ type: 'text', text: 'They pass.' }], 4),
  ].join(''));
  const evs = await historyOf(f);
  assert.deepEqual(thoughts(evs), [[THOUGHT, true], ['They ran after the deploy.', false]]);
});

test("a thought that came with the model's words stays out of Focus view's folds, the same thought in a record of its own folds", () => {
  const call = (id, at) => ({ id, kind: 'tool', turn: 't1', name: 'Bash', state: 'done', input: { command: 'npm test' }, at, doneAt: at + 1000 });
  const items = [
    { id: 'u1', kind: 'user', turn: 't1', text: 'Look at the deploy again.', at: 1000 },
    call('c1', 2000),
    { id: 'k1', kind: 'reasoning', turn: 't1', text: THOUGHT, besideWords: true, at: 4000 },
    { id: 'x1', kind: 'text', turn: 't1', text: 'The deploy is done.', at: 5000 },
    { id: 'u2', kind: 'user', turn: 't2', text: 'And the tests?', at: 6000 },
    { id: 'k2', kind: 'reasoning', turn: 't2', text: 'They ran after the deploy.', at: 7000 },
    { id: 'x2', kind: 'text', turn: 't2', text: 'They pass.', at: 8000 },
  ];
  const hidden = FF.folded(items, P.focusHidden(items));
  assert.ok(!hidden.has('k1'), 'the thought beside the words is not folded away');
  assert.ok(hidden.has('k2') && hidden.has('c1'), 'the thought in a record of its own and the call are');
  const lines = FF.lines(items, hidden);
  assert.deepEqual([...lines.values()].map((l) => l.rows), [['c1'], ['k2']], 'the call is one fold, which the thought beside the words ends; the other thought one of its own');
  assert.match(PAGE, /\(!!focusOut && focusOut\.has\(e\.item\.id\)\)\)\n\s*&& !\(\(e\.item\.narration === true \|\| e\.item\.besideWords === true\) && P\.thoughtSaid\(e\.item\)\);/,
    'nor is it hidden from its first drawing on a page that folds the thinking');
  assert.equal(P.sideChanged({ kind: 'reasoning', text: 'x' }, { kind: 'reasoning', text: 'x', besideWords: true }, false, false), true,
    'a thought that gets the mark lays Focus view out again');
});
