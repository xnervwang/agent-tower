// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a host module may call (src/agent-host/host.js moduleApi) and what a window's other link to the host gives
 * (src/agent-host/remote.js connectWindow), pinned so that a call is not dropped as others are added; and a module's
 * event reaching every connected window that listens for it, and none that does not.
 */
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const until = async (f, ms = 3000, step = 20) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) return v; await wait(step); } };

  const base = tmp('host-module-events');
  const d = dirs(base);
  let api = null;
  const host = createHost({ d, version: 't', log: () => {}, idleHostMs: 60000, actionMs: 400,
    makeBackend: () => null, modules: [(a) => { api = a; return { dispose() {} }; }] });
  eq(await host.listen(), { listening: true }, 'the host listens');

  const had = ['canStopProcess', 'close', 'conversations', 'create', 'deliver', 'engineOfSource', 'events', 'handle', 'hostKeyOf', 'log', 'onEvent', 'open',
    'record', 'relist', 'rename', 'send', 'sessionKeyOf', 'sessions', 'setModel', 'sourceIdOf', 'stopProcess', 'windowAction', 'windows'];
  eq(had.filter((k) => typeof api[k] !== 'function'), [], 'a module gets every call it had');

  const w1 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  const w2 = remote.connectWindow({ dirs: d, version: 't', reconnectMs: 100 });
  eq([await w1.running(), await w2.running()], [true, true], 'two windows connect');
  eq(['running', 'request', 'module', 'onConnect', 'onDisconnect', 'nudge', 'dispose'].filter((k) => typeof w1[k] !== 'function'), [],
    "a window's link keeps every call it had");

  /* A module's event goes to every window that listens; a window that does not listen is not troubled by it. */
  eq(typeof api.emit, 'function', 'a module can send an event to the windows');
  eq(typeof w1.onModuleEvent, 'function', "a window's link can listen for the modules' events");
  const heard = [];
  const sub = w1.onModuleEvent((name, params) => heard.push([name, params]));
  api.emit('test.changed', { id: 'abc' });
  api.emit('test.changed', undefined);
  await until(() => heard.length >= 2);
  eq(heard, [['test.changed', { id: 'abc' }], ['test.changed', null]], 'the listening window hears each event with its name and parameters');
  sub.dispose();
  api.emit('test.changed', { id: 'later' });
  const h = api.handle('echo', (args) => ({ args }));
  eq(await w2.module('echo', { a: 1 }), { args: { a: 1 } }, 'a window that does not listen still gets its module answers');
  await wait(50);
  eq(heard.length, 2, 'and one that stopped listening hears no more');
  h.dispose();

  w1.dispose();
  w2.dispose();
  await host.close({});
};
