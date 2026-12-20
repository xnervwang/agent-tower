// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's link to the conversation host for the host's modules (src/agent-host/remote.js connectWindow), as the
 * Scheduled tasks view uses it (src/scheduled-tasks/client.js): its calls, a module request with its name and plain
 * arguments, and the host's notifications handed to the listeners of onNotification(), apart from the window actions
 * it answers itself.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const remote = require(path.join(root, 'src', 'agent-host', 'remote.js'));
  /* A client of client.js as connectWindow uses it: the requests it is asked, and a notification the test sends. */
  const fakeClient = () => {
    const asked = [], notes = new Set();
    const c = {
      connected: true,
      request: async (method, params) => { asked.push([method, params]); return { ok: method }; },
      onNotification(fn) { notes.add(fn); return { dispose: () => notes.delete(fn) }; },
      onDisconnect: () => ({ dispose() {} }),
      nudge() {}, close() { c.closed = true; },
      asked, note: (method, params) => { for (const fn of [...notes]) fn(method, params); },
    };
    return c;
  };
  let client = null;
  const link = remote.connectWindow({ makeClient: () => { client = fakeClient(); return client; }, dirs: { socket: '/nowhere' }, version: 't' });
  eq(['running', 'request', 'module', 'onConnect', 'onDisconnect', 'nudge', 'dispose'].filter((k) => typeof link[k] !== 'function'), [],
    'the link has its calls');
  eq(await link.module('schedules.list', { folder: '/w/a', skip: undefined }), { ok: 'module' }, 'a module request answers with the host\'s answer');
  await link.module('schedules.pauseAll');
  eq(client.asked, [['module', { name: 'schedules.list', args: { folder: '/w/a' } }], ['module', { name: 'schedules.pauseAll', args: null }]],
    'and goes as `module { name, args }`, the arguments as plain values, none as null');

  /* ── The host's notifications ── */
  eq(typeof link.onNotification, 'function', 'the link lets a window hear the host\'s notifications');
  const heard = [];
  const sub = link.onNotification((method, params) => heard.push([method, params]));
  client.note('schedules.changed', { id: 'a1b2c3d4e5f6' });
  client.note('windowAction', { id: 'x', name: 'reveal', args: {} });
  sub.dispose();
  client.note('schedules.changed', { id: 'ffffffffffff' });
  eq(heard, [['schedules.changed', { id: 'a1b2c3d4e5f6' }]], 'a listener hears the notifications other than the window actions, until it is disposed');
  const late = [];
  link.dispose();
  link.onNotification((m) => late.push(m));
  client.note('schedules.changed', { id: 'a1b2c3d4e5f6' });
  eq([late, client.closed], [[], true], 'a link that was disposed closes its client and hands nothing on');
};
