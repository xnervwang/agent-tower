// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host closing idle conversations (src/agent-host/host.js): with no window and an empty pending list,
 * the host closes a conversation after the idle time even while its program and helpers are running. A conversation
 * with both a background command and a detached command in its pending list stays open past the idle time, and is
 * closed once both have ended and the list is empty. The program the test starts has three helper processes, each
 * running until its input closes, like an MCP server on stdio.
 */
const cp = require('child_process');
const path = require('path');

const HELPER = "process.stdin.on('end', () => process.exit(0)).on('error', () => process.exit(0)).resume();";
const PROGRAM = `
const cp = require('child_process');
let up = 0;
for (let i = 0; i < 3; i++) {
  cp.spawn(process.execPath, ['-e', ${JSON.stringify(HELPER)}], { stdio: ['pipe', 'ignore', 'ignore'] })
    .on('spawn', () => { if (++up === 3) console.log('ready'); });
}
setInterval(() => {}, 1e9);
`;

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const until = async (f, ms = 5000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const program = cp.spawn(process.execPath, ['-e', PROGRAM], { stdio: ['ignore', 'pipe', 'ignore'] });
  let said = '';
  program.stdout.on('data', (b) => { said += b; });
  const base = tmp('idle-helpers');
  const d = dirs(base);
  const logs = [];
  const fake = createFakeEngine({ processId: () => program.pid });
  const host = createHost({ d, version: 't', log: (l) => logs.push(l), idleConversationMs: 300, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { opencode: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => fake.engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', build: '', reconnectMs: 100, connectMs: 5000, start: () => {},
    engines: { opencode: { channels: () => [], storageDir: base } } });
  const emit = (events) => `emit ${JSON.stringify(events)}`;
  const commands = (status) => [
    { type: 'background', id: 'call_5', kind: 'shell', title: 'sleep 600', status },
    { type: 'background', id: 'detached:905:1', kind: 'detached', title: 'nohup ./serve.sh', pid: 905, startedAt: 1, status },
  ];
  try {
    eq(!!(await until(() => said.includes('ready'), 10000)), true, 'the program has started its three helpers');

    const a = await w.createSession(base, {});
    await a.history();
    await a.send('unpend');
    a.dispose();
    const closed = await until(() => !host.records.has(`opencode:${a.id}`), 3000);
    eq([!!closed, logs.some((l) => l.startsWith(`keeping opencode:${a.id}`))], [true, false],
      'with nothing pending and no window showing it, a conversation is closed after the idle time though its program still runs helpers of its own');

    const b = await w.createSession(base, {});
    await b.history();
    await b.send(emit([...commands('running'), { type: 'pending', items: [{ kind: 'command', label: 'sleep 600' }, { kind: 'command', label: 'nohup ./serve.sh' }] }]));
    b.dispose();
    await wait(900);
    eq(host.records.has(`opencode:${b.id}`), true,
      'one whose engine reports a command it runs in the background and one it left detached stays open past the idle time');
    const b2 = await w.session(b.id);
    await b2.history();
    await b2.send(emit([...commands('done'), { type: 'pending', items: [] }]));
    b2.dispose();
    const closedB = await until(() => !host.records.has(`opencode:${b.id}`), 3000);
    eq(!!closedB, true, 'and once both have ended and nothing is pending, it is closed after the idle time');
  } finally {
    await w.dispose();
    await host.close();
    program.kill();
  }
};
