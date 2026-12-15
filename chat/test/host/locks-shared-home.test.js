// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations' locks in a folder that two machines share, as with a home on NFS: each machine is a lock set of
 * its own pid domain, and both are given the same pid, so that only the domain tells them apart. A machine checks no
 * pid of the other's, never takes the other's lock or answer for its own, and asks before taking a lock over.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createLocks } = require('../../src/host/locks');

const ID = '0f9c8e7d-6b5a-4c3d-9e2f-1a0b9c8d7e6f';
const OTHER = '1e2d3c4b-5a69-4788-9a0b-c1d2e3f4a5b6';
const A = 'linux:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa:pid:[4026531836]', B = 'linux:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb:pid:[4026531836]';
const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-locks-shared-')));
const silent = () => ({ close() {} });
/* A machine whose processes all look gone, as another machine's pids do from here. */
const machine = (dir, domain, more = {}) => createLocks({ dir, pid: 111, domain, alive: () => false, watch: silent, ...more });

test('a lock of another machine is not taken as gone, nor as this process\'s own when the pids are the same', (t) => {
  const dir = tmp();
  const a = machine(dir, A), b = machine(dir, B);
  t.after(() => { a.dispose(); b.dispose(); });
  assert.deepEqual(a.acquire(ID), { ok: true });
  assert.equal(JSON.parse(fs.readFileSync(a.file(ID), 'utf8')).domain, A);
  assert.deepEqual(b.acquire(ID), { ok: false, pid: 111 }, 'not stolen, and not taken for its own');
  assert.equal(b.holder(ID), 111);
  assert.equal(a.holder(ID), 0, 'its own lock is not another holder');
  assert.deepEqual(b.held(), []);
  b.release(ID);
  assert.ok(fs.existsSync(a.file(ID)), 'releasing does not delete the other machine\'s lock of the same pid');
});

test('a lock written before this machine last booted is still live when another machine wrote it', (t) => {
  const dir = tmp();
  const a = machine(dir, A, { now: () => 1000 });
  t.after(() => a.dispose());
  a.acquire(ID);
  const b = machine(dir, B, { booted: () => 1e12 });
  t.after(() => b.dispose());
  assert.equal(b.holder(ID), 111);
  const later = machine(dir, A, { pid: 222, booted: () => 1e12, alive: () => true });
  t.after(() => later.dispose());
  assert.equal(later.holder(ID), 0, 'on its own machine, a lock from before the boot is taken over as before');
});

test('a lock without a domain, as an earlier build wrote it, is checked by its pid as before', (t) => {
  const dir = tmp();
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${ID}.lock`), JSON.stringify({ pid: 333, at: Date.now(), host: 'h' }));
  const b = createLocks({ dir, pid: 111, domain: B, alive: (pid) => pid === 333, watch: silent });
  t.after(() => b.dispose());
  assert.equal(b.holder(ID), 333);
  const c = createLocks({ dir, pid: 111, domain: B, alive: () => false, watch: silent });
  t.after(() => c.dispose());
  assert.deepEqual(c.acquire(ID), { ok: true });
});

test('a holder answers another machine\'s takeover request without a file event, and the asker then takes the lock', async (t) => {
  const dir = tmp();
  const a = machine(dir, A);
  t.after(() => a.dispose());
  const asked = [];
  a.onTakeover((id, req) => { asked.push([id, req.domain]); });
  a.acquire(ID);
  a.acquire(OTHER);
  const b = machine(dir, B);
  t.after(() => b.dispose());
  assert.equal(await b.requestTakeover(ID, { timeoutMs: 6000 }), 'released');
  assert.deepEqual([asked, a.held()], [[[ID, B]], [OTHER]]);
  assert.deepEqual(b.acquire(ID), { ok: true });
  assert.equal(JSON.parse(fs.readFileSync(b.file(ID), 'utf8')).domain, B);
});

test('an answer to the same pid on another machine is not taken for this one\'s', async (t) => {
  const dir = tmp();
  /* Machine B's lock, written as its lock set writes one, with no lock set of B's here to answer the request itself. */
  fs.writeFileSync(path.join(dir, `${ID}.lock`), JSON.stringify({ pid: 555, domain: B, at: Date.now(), host: 'b' }));
  /* The request looks at the answers on each event of its folder, which the check gives here by hand. */
  let changed = () => {};
  const a = createLocks({ dir, pid: 111, domain: A, alive: () => true, watch: (d, fn) => { changed = fn; return { close() {} }; } });
  t.after(() => a.dispose());
  const waiting = a.requestTakeover(ID, { timeoutMs: 700 });
  fs.writeFileSync(path.join(dir, `${ID}.letgo`), JSON.stringify({ pid: 555, domain: B, for: 111, forDomain: 'linux:cccccccccccccccccccccccccccccccc:pid:[1]', at: Date.now() }));
  changed();
  assert.equal(await waiting, 'timeout', 'the answer names another machine\'s process 111, so the request waits out its time');
});

test('a request of this machine still waits for the file event, as before, while another machine\'s is looked for on a timer', async (t) => {
  const dir = tmp();
  const holder = createLocks({ dir, pid: 111, domain: A, alive: () => true, watch: silent });
  t.after(() => holder.dispose());
  const asked = [];
  holder.onTakeover((id) => { asked.push(id); });
  holder.acquire(ID);
  fs.writeFileSync(path.join(dir, `${ID}.takeover`), JSON.stringify({ pid: 222, domain: A, at: Date.now() }));
  await new Promise((r) => setTimeout(r, 1300));
  assert.deepEqual(asked, [], 'no event came, and the request is this machine\'s');
  fs.writeFileSync(path.join(dir, `${ID}.takeover`), JSON.stringify({ pid: 222, domain: B, at: Date.now() }));
  /* Answered on the holder's next look; the bound only ends a run that hangs. */
  for (const end = Date.now() + 60000; !asked.length && Date.now() < end;) await new Promise((r) => setTimeout(r, 50));
  assert.deepEqual(asked, [ID]);
});
