// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host opening a conversation whose engine sends events while history() reads (src/agent-host/host.js
 * makeRecord, chat/src/host/history-from.js): a background command that still runs, as Codex reports one when it opens
 * a conversation again, is in the record's background work and in what a window reads; a tool call that the history has
 * already, sent again in that time, is there once. With the fake engine of test/fake-host-engine.js.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const base = tmp('open-events');
  const d = dirs(base);
  const running = { type: 'background', id: 'call_7', kind: 'shell', title: 'sleep 600', status: 'running', at: 2 };
  const call = { type: 'toolCall', id: 'call_1', name: 'shell', input: { command: 'ls' }, at: 1 };
  const fake = createFakeEngine({ duringHistory: async ({ emit }) => { emit(running); emit(call); await wait(10); } });
  fake.records.set('ses_open1', { cwd: base, title: 'Earlier', events: [{ type: 'userMessage', text: 'list the files', at: 1 }, call,
    { type: 'toolResult', id: 'call_1', content: 'a.txt', isError: false, at: 1 }] });
  const host = createHost({ d, version: 't', log: () => {}, descendants: async () => 0, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  try {
    const conv = await w.session('ses_open1');
    const events = await conv.history();
    const rec = host.records.get('opencode:ses_open1');
    eq([events.filter((e) => e.type === 'background' && e.id === 'call_7').length, !!rec && rec.background.has('command:call_7')], [1, true],
      'a background command the engine reports while the history is read is in the record\'s background work and in what a window reads');
    eq(events.filter((e) => e.type === 'toolCall' && e.id === 'call_1').length, 1, 'a tool call the history has already, sent again while it is read, is there once');
  } finally {
    await w.dispose();
    await host.close();
  }
};
