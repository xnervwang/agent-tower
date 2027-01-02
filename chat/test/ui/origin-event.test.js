// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn Claude Code began for an event from outside the conversation (turnStart origin 'event': a channel's message, a
 * timer, a check-in) ends without a chime, says what began it, and shows the event's words folded under it rather than
 * as the user's message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

const T0 = Date.UTC(2026, 10, 23, 12, 0, 0);
function run(events) {
  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  let t = T0;
  for (const ev of events) { t += 1000; s = vm.reduce(s, ev, t); }
  return s;
}
const shown = (s) => s.items.filter((i) => i.hidden !== true);

test('an outside event begins a quiet turn whose line says so, and its words fold under it', () => {
  const begun = run([{ type: 'turnStart', turnId: 'e1', at: T0, unsolicited: true, origin: 'event' }]);
  assert.equal(vm.head(begun).byMessage, true, 'the turn is not the user\'s, so it ends without a chime');
  assert.deepEqual(shown(begun).map((i) => [i.kind, i.text]), [['notice', 'Claude Code started this turn on its own, for an event from outside the conversation.']]);
  const s = run([
    { type: 'turnStart', turnId: 'e1', at: T0, unsolicited: true, origin: 'event' },
    { type: 'userMessage', text: '<channel source="ci">Build 12 failed</channel>', at: T0, synthetic: true, origin: 'event' },
    { type: 'text', delta: 'Looking at the build.' },
    { type: 'turnEnd', turnId: 'e1', reason: 'endTurn', at: T0 + 5 },
  ]);
  assert.equal(s.items.filter((i) => i.kind === 'user').length, 0, 'not drawn as the user\'s message');
  const aside = shown(s).find((i) => i.kind === 'aside');
  assert.deepEqual(aside && [aside.label, aside.text, aside.origin, aside.system], ['Message from channel @ci', 'Build 12 failed', 'event', true],
    'a channel\'s message named by its channel and its words without the <channel> tags, as the Claude Code panel names it, a line of the program\'s');
  assert.equal(vm.head(s).byMessage, true, 'and it ends without a chime');
});
