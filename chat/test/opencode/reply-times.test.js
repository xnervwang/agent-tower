// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The time a live reply's text came, which a page drawn again from the events a conversation host kept (a window
 * reloaded while the host ran the conversation) shows it at, as the page that saw it come did.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createMapper } = require('../../src/opencode/mapper');
const { historyFor } = require('../../src/host/history');
const vm = require('../../src/ui/view-model');

const chunk = (kind, messageId, text) => ({ sessionUpdate: kind, ...(messageId ? { messageId } : {}), content: { type: 'text', text } });

test('a reply drawn again from the events a conversation host kept shows the time it came', () => {
  let t = Date.parse('2026-12-01T10:00:00.000Z');
  const sent = t;
  const m = createMapper({ now: () => t });
  const live = [];
  const feed = (ms, give) => { t = sent + ms; for (const ev of give()) live.push({ ev, at: t }); };
  feed(0, () => m.begin('t1', 'one sentence please', sent));
  feed(20000, () => m.update(chunk('agent_thought_chunk', 'msg_A1:reasoning:0', 'One sentence.')));
  feed(25000, () => m.update(chunk('agent_message_chunk', 'msg_A1', 'Here is one sentence.')));
  feed(26000, () => m.end({ stopReason: 'end_turn' }));
  let shown = vm.reduce(null, { type: 'ui.agent', engine: 'opencode' });
  for (const { ev, at } of live) shown = vm.reduce(shown, ev, at);
  const again = vm.reduceAll([{ type: 'ui.agent', engine: 'opencode' }, ...historyFor(live.map((x) => x.ev)).events], null, sent + 600000);
  const at = (s, kind) => s.items.find((it) => it.kind === kind).at;
  assert.equal(at(shown, 'text'), sent + 25000);
  assert.equal(at(again, 'text'), at(shown, 'text'));
  assert.equal(at(again, 'reasoning'), sent + 20000);
});
