// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A conversation's first message from the user, which an engine's row gives when its title is another (`prompt`,
 * src/engines/contract.js listSessions): the window's backend keeps it (backend.js normInfo) and the chat pages' source
 * passes it to the session list (engine-source.js toSession), for the history list's search; not when it is the title.
 */
const test = require('node:test');
const assert = require('node:assert');
const { normInfo } = require('../../src/host/backend');
const { toSession } = require('../../src/host/engine-source');

test('a row\'s first message goes from the engine to the session list, cut and on one line, and not when it is the title', () => {
  const row = (o) => toSession(normInfo(Object.assign({ id: 'a', cwd: '/w', createdAt: 1000, lastActiveAt: 2000 }, o)), null, {});
  assert.strictEqual(normInfo({ id: 'a', title: 'Budget', prompt: 'Check the numbers' }).prompt, 'Check the numbers');
  assert.strictEqual(row({ title: 'Budget', prompt: 'Check the   quarterly\nbudget numbers' }).prompt, 'Check the quarterly budget numbers');
  assert.strictEqual(row({ title: 'Budget', prompt: 'x'.repeat(400) }).prompt.length, 300);
  assert.strictEqual('prompt' in row({ title: 'Fix the test', prompt: 'Fix the test' }), false, 'the same as its title: not given');
  assert.strictEqual('prompt' in row({ title: 'Budget' }), false, 'none from the engine: none');
  assert.strictEqual('prompt' in row({ title: 'Budget', prompt: 7 }), false);
});
