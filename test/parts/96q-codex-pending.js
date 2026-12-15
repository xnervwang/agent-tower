// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation still waits for once its turn is over (src/engines/codex/pending.js): the engine says it
 * reports it, each turn ends with a pending event, the commands Codex's background terminals still run are on it, a
 * part of the engine may add items, a change is sent again while the conversation is idle, and an empty list once
 * nothing is left.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const features = require(path.join(dir, 'features.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'pending.js');
  /* Waits for a condition a correct engine reaches; the time is only a bound, for a run that never gets there. */
  const until = async (f, ms = 20000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await wait(10); return f(); };
  const terminals = path.join(tmp('codex-pending'), 'terminals.txt');
  fs.writeFileSync(terminals, 'sleep 600\n');
  const extraItems = new Map();
  /* Asked on every look the engine takes at the list, which is how the checks below know that looks went by. */
  let looks = 0;
  const part = { create: () => ({ pending: (id) => { looks++; return extraItems.get(id) || []; } }) };
  features.push(part);
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_TERMINALS: terminals } }],
    env: process.env, pendingCheckMs: 50 });
  const SLEEP = { kind: 'command', label: 'sleep 600' };
  try {
    const conv = await engine.createSession('/w');
    const pend = [];
    /* How many pending events had come when the turn ended. Before the first turn the conversation is idle and has
       nothing pending, and a look then may send an empty list: what counts is the list the turn ends with. */
    let atEnd = -1;
    conv.on((ev) => {
      if (ev.type === 'pending') pend.push(ev.items);
      if (ev.type === 'turnEnd' && atEnd < 0) atEnd = pend.length;
    });
    const last = () => JSON.stringify(pend[pend.length - 1]);
    const lastIs = (want) => () => last() === JSON.stringify(want);
    /* turn/start is held until the engine has looked at the list while the first turn was starting, as happens when the
       app-server answers late: the conversation is still idle then, and Codex has not written its thread down. */
    const lookedBefore = looks;
    const server = conv._server;
    const request = server.request.bind(server);
    server.request = async (method, params, o) => { if (method === 'turn/start') await until(() => looks > lookedBefore); return request(method, params, o); };
    await conv.send('hello');
    await until(() => atEnd >= 0 && pend.length > atEnd);
    eq([engine.reportsPending, pend.slice(0, atEnd).every((items) => items.length === 0), pend[atEnd]], [true, true, [SLEEP]],
      'the engine reports pending; a look before the first turn finds nothing; and a turn that leaves a command running in a background terminal ends with it pending');
    extraItems.set(conv.id, [{ kind: 'timer', label: 'a reminder' }]);
    await until(lastIs([SLEEP, { kind: 'timer', label: 'a reminder' }]));
    eq(pend[pend.length - 1], [SLEEP, { kind: 'timer', label: 'a reminder' }],
      'an item another part of the engine gives is added, and the changed list is sent again while the conversation is idle');
    /* One change at a time: a check reads the background terminals and then the parts, so with both changed at once it
       could send the list with only one of them left out. */
    extraItems.delete(conv.id);
    await until(lastIs([SLEEP]));
    eq(pend[pend.length - 1], [SLEEP], 'an item the part no longer gives leaves the list');
    fs.writeFileSync(terminals, '');
    await until(lastIs([]));
    const count = pend.length;
    /* Three more looks, each of which finds the same empty list. */
    const seen = looks;
    await until(() => looks >= seen + 3);
    eq([pend[pend.length - 1], looks >= seen + 3, pend.length === count], [[], true, true],
      'once nothing is left the list is sent empty, and not again while it stays the same');
  } finally {
    await engine.dispose();
    features.splice(features.indexOf(part), 1);
  }
};
