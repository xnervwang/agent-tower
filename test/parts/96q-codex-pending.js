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
  const until = async (f, ms = 5000) => { const end = Date.now() + ms; while (!f() && Date.now() < end) await wait(10); return f(); };
  const terminals = path.join(tmp('codex-pending'), 'terminals.txt');
  fs.writeFileSync(terminals, 'sleep 600\n');
  const extraItems = new Map();
  const part = { create: () => ({ pending: (id) => extraItems.get(id) || [] }) };
  features.push(part);
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_TERMINALS: terminals } }],
    env: process.env, pendingCheckMs: 50 });
  try {
    const conv = await engine.createSession('/w');
    const pend = [];
    conv.on((ev) => { if (ev.type === 'pending') pend.push(ev.items); });
    await conv.send('hello');
    await until(() => pend.length >= 1);
    eq([engine.reportsPending, pend[0]], [true, [{ kind: 'command', label: 'sleep 600' }]],
      'the engine reports pending, and a turn that leaves a command running in a background terminal ends with it pending');
    extraItems.set(conv.id, [{ kind: 'timer', label: 'a reminder' }]);
    await until(() => pend.length >= 2);
    eq(pend[1], [{ kind: 'command', label: 'sleep 600' }, { kind: 'timer', label: 'a reminder' }],
      'an item another part of the engine gives is added, and the changed list is sent again while the conversation is idle');
    /* One change at a time: a check reads the background terminals and then the parts, so with both changed at once it
       could send the list with only one of them left out. */
    extraItems.delete(conv.id);
    await until(() => pend.length >= 3);
    eq(pend[2], [{ kind: 'command', label: 'sleep 600' }], 'an item the part no longer gives leaves the list');
    fs.writeFileSync(terminals, '');
    await until(() => pend.length >= 4);
    const count = pend.length;
    await wait(200);
    eq([pend[3], pend.length === count], [[], true], 'once nothing is left the list is sent empty, and not again while it stays the same');
  } finally {
    await engine.dispose();
    features.splice(features.indexOf(part), 1);
  }
};
