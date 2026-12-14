// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A tool call's namespace, as Codex gives one for a dynamic tool, is kept on its item in the view model, so that the
 * page can tell apart two tools of the same name in different namespaces.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('../../src/ui/view-model');

test("a tool call's namespace goes on its item; a call without one, or with an empty one, has none", () => {
  const s = vm.reduceAll([{ type: 'ui.agent', engine: 'codex' }, { type: 'turnStart', turnId: 't1', at: 1000 },
    { type: 'toolCall', id: 'c1', name: 'lookup', namespace: 'docs', input: {}, at: 1000 },
    { type: 'toolCall', id: 'c2', name: 'lookup', namespace: 'tickets', input: {}, at: 1001 },
    { type: 'toolCall', id: 'c3', name: 'lookup', input: {}, at: 1002 },
    { type: 'toolCall', id: 'c4', name: 'lookup', namespace: '', input: {}, at: 1003 },
    { type: 'toolCall', id: 'c5', name: 'lookup', namespace: 7, input: {}, at: 1004 }], vm.initialState(), 1004);
  const tools = s.items.filter((it) => it.kind === 'tool');
  assert.deepEqual(tools.map((it) => [it.toolId, 'namespace' in it ? it.namespace : null]),
    [['c1', 'docs'], ['c2', 'tickets'], ['c3', null], ['c4', null], ['c5', null]]);
});
