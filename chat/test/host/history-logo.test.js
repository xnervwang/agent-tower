// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
const { historyFor } = require('../../src/host/history');
const { logoFiles } = require('../../src/host/logo');

test('history: records pass, events are replayed with the time before them, messages become records', () => {
  const h = historyFor([
    { kind: 'meta', format: 1, id: 's', cwd: '/w', createdAt: 1, providerId: 'p', modelId: 'm' },
    { type: 'turnStart', turnId: 't', at: 100 },
    { type: 'text', delta: 'Hi' },
    { type: 'turnEnd', turnId: 't', reason: 'endTurn', at: 200 },
    { type: 'text', delta: 'later' },
    { role: 'user', content: [{ type: 'text', text: 'q' }], at: 300 },
    { role: 'assistant', content: [{ type: 'text', text: 'a' }] },
    null, 'x', { other: true },
  ]);
  assert.deepStrictEqual(h.records, [
    { kind: 'meta', format: 1, id: 's', cwd: '/w', createdAt: 1, providerId: 'p', modelId: 'm' },
    { kind: 'message', at: 300, message: { role: 'user', content: [{ type: 'text', text: 'q' }] } },
    { kind: 'message', at: 0, message: { role: 'assistant', content: [{ type: 'text', text: 'a' }] } },
  ]);
  assert.deepStrictEqual(h.events.map((e) => [e.type, e.at]), [['turnStart', 100], ['text', 100], ['turnEnd', 200], ['text', 200]]);
  assert.deepStrictEqual(historyFor(undefined), { records: [], events: [] });
});

test("OpenCode's conversations' logo is its official logo packed with Agent Tower, the light theme's file and the dark one's, as they are", () => {
  const ROOT = path.join(__dirname, '..', '..');
  assert.deepStrictEqual(logoFiles(ROOT), { light: path.join(ROOT, 'images', 'logos', 'opencode-light.svg'), dark: path.join(ROOT, 'images', 'logos', 'opencode-dark.svg') });
  assert.strictEqual(logoFiles(path.join(os.tmpdir(), 'na-logo-nothing')), null);
});
