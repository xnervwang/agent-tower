// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A thinking block the model wrote as narration, its words to the user between its steps, as the Claude Code panel
 * reads it from the block's signature: Claude Code's engine marks its reasoning event `narration` (src/engines/claude/
 * mapper.js thoughtMarkOf, live and replayed by history.js), the view model keeps the mark on the row, and Focus view's
 * folds (media/focus-folds.js) leave such a thought out, a row they keep, which ends the fold before it and starts
 * another after it, as the panel keeps a narration out of its folds. Any other thought, one of a signature alone as
 * Amazon Bedrock gives it too, folds as before. Messages are shaped like those of Claude Code on Amazon Bedrock; ids,
 * words and signatures are made up.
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
const SID = '3c2b1a09-8f7e-4d6c-9b5a-493827160514';
const T0 = Date.parse('2026-12-19T09:00:00.000Z');
const iso = (s) => new Date(T0 + s * 1000).toISOString();

/* A signature as the panel reads one: base64 of a protobuf message whose field 2 holds a message whose field 1 holds
   a message whose field 8 is the mark; other fields around them, as a real one has. */
const bytes = (field, b) => Buffer.concat([Buffer.from([(field << 3) | 2, b.length]), b]);
const signed = (mark) => Buffer.concat([bytes(1, Buffer.from('fake-key')),
  bytes(2, Buffer.concat([bytes(3, Buffer.from('x')), bytes(1, Buffer.concat([Buffer.from([0x08, 0x96, 0x01]), bytes(8, Buffer.from(mark))]))])),
  bytes(4, Buffer.from('fake-digest'))]).toString('base64');
const NARRATION = signed('narration');
const THINKING = signed('thinking');

let n = 0;
const reply = (id, content, s, more = {}) => ({ type: 'assistant', message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null,
  usage: { input_tokens: 2, output_tokens: 5 } }, parent_tool_use_id: null, session_id: SID, uuid: `as-${++n}`, timestamp: iso(s), ...more });
const stream = (id, event) => ({ type: 'stream_event', event, parent_tool_use_id: null, session_id: SID, uuid: `se-${++n}`, api_message_id: id });
const mapped = (msgs) => {
  const m = M.createMapper({ now: () => T0, durable: () => [], newTurnId: () => `own-${++n}`, claudeDir: () => '' });
  m.startTurn('t1');
  return msgs.flatMap((x) => m.feed(x));
};
const thoughts = (evs) => evs.filter((e) => e.type === 'reasoning').map((e) => [String(e.delta).trim(), e.narration === true]);
const rows = (evs) => vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => T0).items.filter((it) => it.kind === 'reasoning');

test('a thinking block whose signature marks it narration is a reasoning event marked narration; the others are not', () => {
  const evs = mapped([
    reply('msg_a', [{ type: 'thinking', thinking: 'I will read the client first.', signature: NARRATION }], 1),
    reply('msg_a', [{ type: 'thinking', thinking: '', signature: THINKING }], 2, { thinking_duration_ms: 2400 }),
    reply('msg_b', [{ type: 'thinking', thinking: 'Weighing the two caps.', signature: THINKING }], 3),
    reply('msg_b', [{ type: 'thinking', thinking: 'A signature that does not read.', signature: 'bm90IGEgbWVzc2FnZQ==' }], 4),
  ]);
  assert.deepEqual(thoughts(evs), [['I will read the client first.', true], ['', false], ['Weighing the two caps.', false], ['A signature that does not read.', false]]);
  assert.deepEqual(rows(evs).filter((it) => it.narration === true).map((it) => it.text), ['I will read the client first.'], 'the row keeps the mark');
});

test('a narration whose words streamed gets its mark from the message of its block, on the row of those words', () => {
  const evs = mapped([
    stream('msg_c', { type: 'message_start', message: { model: 'claude-fake-1', id: 'msg_c', type: 'message', role: 'assistant', content: [], usage: { input_tokens: 2, output_tokens: 5 } } }),
    stream('msg_c', { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }),
    stream('msg_c', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: 'Now I run' } }),
    stream('msg_c', { type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: ' the tests.' } }),
    stream('msg_c', { type: 'content_block_delta', index: 0, delta: { type: 'signature_delta', signature: NARRATION } }),
    reply('msg_c', [{ type: 'thinking', thinking: 'Now I run the tests.', signature: NARRATION }], 2),
    stream('msg_c', { type: 'content_block_stop', index: 0 }),
  ]);
  const r = rows(evs);
  assert.deepEqual(r.map((it) => [it.text, it.narration === true]), [['Now I run the tests.', true]], 'one row, marked once the block is whole');
});

test('replayed, a narration is marked as it is live', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'narration-'));
  const ID = (k) => `00000000-6666-4666-8666-${String(k).padStart(12, '0')}`;
  const rec = (o) => `${JSON.stringify({ isSidechain: false, userType: 'external', entrypoint: 'sdk-cli', cwd: '/w', sessionId: SID, version: '2.1.353', ...o })}\n`;
  const kept = (uuid, parent, id, content, s) => rec({ parentUuid: parent, type: 'assistant', uuid, timestamp: iso(s),
    message: { model: 'claude-fake-1', id, type: 'message', role: 'assistant', content, stop_reason: null, usage: { input_tokens: 2, output_tokens: 5 } } });
  const f = path.join(dir, `${SID}.jsonl`);
  fs.writeFileSync(f, [
    rec({ parentUuid: null, type: 'user', message: { role: 'user', content: 'Check the retries.' }, uuid: ID(1), timestamp: iso(0), permissionMode: 'default' }),
    kept(ID(2), ID(1), 'msg_d', [{ type: 'thinking', thinking: 'I will read the client first.', signature: NARRATION }], 1),
    kept(ID(3), ID(2), 'msg_d', [{ type: 'thinking', thinking: '', signature: THINKING }], 2),
    kept(ID(4), ID(3), 'msg_d', [{ type: 'text', text: 'It retries once.' }], 3),
  ].join(''));
  const evs = await historyOf(f);
  assert.deepEqual(thoughts(evs), [['I will read the client first.', true], ['', false]]);
});

test("a narration stays out of Focus view's folds: the steps before it are one fold, those after it another", () => {
  const call = (id, at) => ({ id, kind: 'tool', turn: 't1', name: 'Bash', state: 'done', input: { command: 'npm test' }, at, doneAt: at + 1000 });
  const items = [
    { id: 'u1', kind: 'user', turn: 't1', text: 'Check the retries.', at: 1000 },
    { id: 'k1', kind: 'reasoning', turn: 't1', text: 'Weighing the two caps.', at: 2000 },
    call('c1', 3000),
    { id: 'k2', kind: 'reasoning', turn: 't1', text: 'I will run the tests next.', narration: true, at: 5000 },
    call('c2', 6000),
    { id: 'k3', kind: 'reasoning', turn: 't1', text: '', durationMs: 3000, at: 8000 },
    { id: 'x1', kind: 'text', turn: 't1', text: 'They pass.', at: 12000 },
  ];
  const hidden = FF.folded(items, P.focusHidden(items));
  assert.ok(!hidden.has('k2'), 'the narration is not folded away');
  assert.ok(hidden.has('k1') && hidden.has('k3'), 'the other thoughts are');
  const lines = FF.lines(items, hidden);
  assert.deepEqual([...lines.values()].map((l) => l.rows), [['k1', 'c1'], ['c2', 'k3']], 'two folds, the narration between them');
  assert.match(PAGE, /\(!!focusOut && focusOut\.has\(e\.item\.id\)\)\)\n\s*&& !\(\(e\.item\.narration === true \|\| e\.item\.besideWords === true\) && P\.thoughtSaid\(e\.item\)\);/,
    'nor is it hidden from its first drawing on a page that folds the thinking');
  assert.equal(P.sideChanged({ kind: 'reasoning', text: 'x' }, { kind: 'reasoning', text: 'x', narration: true }, false, false), true,
    'a row that becomes a narration lays Focus view out again');
});
