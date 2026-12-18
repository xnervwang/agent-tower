// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's part for cx-jumps (test/fake-codex/jumps.js), outside a window: a turn says it started
 * (turn/started) at once, and the one that starts after a `slowstart <ms>` line says so that much later, once, as an
 * app-server on a slow machine can, which the step's queue case uses so that the page draws frames between a held
 * message given back and its turn's start on every machine.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const J = require('../../fake-codex/jumps');

/* A stand-in app-server's side as handle() uses it, keeping what it sends with the time it sent it. */
function fakeServer() {
  const sent = [];
  let n = 0;
  return { sent, reply: () => {}, send: (m) => sent.push({ at: Date.now(), ...m }), uuid: () => `u${++n}`, ask: async () => ({}) };
}
const until = async (fn, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { const x = fn(); if (x) return x; await new Promise((r) => setTimeout(r, 5)); } return null; };

test('a turn starts at once, and the next after a slowstart line starts that many milliseconds late, once', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cx-jumps-stand-in-'));
  const ctl = path.join(dir, 'turn.txt');
  fs.writeFileSync(ctl, '');
  const was = process.env.FAKE_CODEX_JUMPS;
  process.env.FAKE_CODEX_JUMPS = ctl;
  const fake = fakeServer();
  /* Asks for a turn; the time it was asked for. */
  const start = () => {
    const asked = Date.now();
    assert.equal(J.handle('turn/start', { threadId: 'th', input: [{ type: 'text', text: `${J.WORD}, a turn` }] }, fake), true);
    return asked;
  };
  try {
    const firstAsked = start();
    const first = await until(() => fake.sent.find((m) => m.method === 'turn/started'));
    assert.ok(first, 'the first turn says it started');
    assert.ok(first.at - firstAsked < 100, `at once (${first.at - firstAsked}ms)`);
    fs.appendFileSync(ctl, 'slowstart 300\nend\n');
    assert.ok(await until(() => fake.sent.find((m) => m.method === 'turn/completed' && m.params.turnId === first.params.turnId)), 'the first turn ends');
    const slowAsked = start();
    const slow = await until(() => fake.sent.filter((m) => m.method === 'turn/started')[1]);
    assert.ok(slow && slow.at - slowAsked >= 280, `the next turn says it started 300ms late (${slow && slow.at - slowAsked}ms)`);
    fs.appendFileSync(ctl, 'end\n');
    assert.ok(await until(() => fake.sent.find((m) => m.method === 'turn/completed' && m.params.turnId === slow.params.turnId)), 'that turn ends');
    const againAsked = start();
    const again = await until(() => fake.sent.filter((m) => m.method === 'turn/started')[2]);
    assert.ok(again && again.at - againAsked < 100, `the turn after it starts at once again (${again && again.at - againAsked}ms)`);
    fs.appendFileSync(ctl, 'end\n');
    assert.ok(await until(() => fake.sent.find((m) => m.method === 'turn/completed' && m.params.turnId === again.params.turnId)), 'and ends');
  } finally {
    if (was === undefined) delete process.env.FAKE_CODEX_JUMPS; else process.env.FAKE_CODEX_JUMPS = was;
  }
});
