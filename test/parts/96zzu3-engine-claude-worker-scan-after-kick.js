// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * On Linux one reading of /proc serves every conversation's tracker for a moment (left-running.js createScanner), but a
 * scan a conversation asks for after a Bash call has to see what that call started: a reading that began before the
 * ask, finished or still in progress, does not answer it. Without that a `claude -p` worker a Bash call starts while
 * another reading is fresh is never listed, since a tracker with nothing listed scans again only when asked. A
 * recheck of what is listed may still take the shared reading. With a stand-in for the reading and a clock of the
 * check's own.
 */
const path = require('path');

const OWN = '0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e';
const WORKER = '7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d';
const OTHER = '2b3c4d5e-6f70-4182-9a3b-4c5d6e7f8091';

module.exports = async ({ eq, root }) => {
  const L = require(path.join(root, 'src', 'engines', 'claude', 'left-running.js'));
  let clock = 1797000000000;
  const now = () => clock;
  const HOME = '/home/u/.claude';
  const worker = { id: WORKER, pid: 4242, start: '777', startedAt: clock, launcher: OWN, name: 'Summarize the changelog', status: 'busy', procStart: '777', command: 'claude -p' };
  /* Lets the promises run that are waiting, as an event loop turn does. */
  const flush = () => new Promise((r) => setImmediate(r));
  const setup = () => {
    let running = false;
    let readings = 0;
    const held = [];
    /* A reading sees the worker when it began after the worker started, and ends when released. */
    const take = () => {
      readings += 1;
      const seen = running;
      return new Promise((resolve) => held.push(() => resolve({ at: now(), jobs: [], workers: seen ? [worker] : [] })));
    };
    const scanner = L.createScanner({ platform: 'linux', now, take });
    const trackerOf = (sid) => L.createTracker({ sessionId: sid, home: HOME, now, platform: 'linux', proc: '/nonexistent-proc', scan: (h, since) => scanner.scan(h, since) });
    const release = async () => { while (held.length) held.shift()(); await flush(); };
    return { tracker: trackerOf(OWN), trackerOf, scanner, release, start: () => { running = true; }, readings: () => readings };
  };
  const workers = (evs) => evs.filter((e) => e.kind === 'worker').map((e) => [e.sessionId, e.status]);

  /* Another conversation's reading still in progress when this conversation's Bash call started the worker. */
  {
    const s = setup();
    const other = s.trackerOf(OTHER);
    other.kick(0);
    other.check();
    await flush();
    eq(s.readings(), 1, 'another conversation\'s tracker starts a reading');
    clock += 100;
    s.start();
    s.tracker.kick();
    clock += L.SOON_MS;
    s.tracker.check();
    await flush();
    eq(s.readings(), 2, 'the scan this conversation asks for after its Bash call does not take the reading that was in progress before it');
    await s.release();
    eq(workers(s.tracker.check()), [[WORKER, 'running']], 'and it lists the worker the Bash call started');
  }

  /* This conversation's own reading, ended just before the Bash call's result came and still fresh by KEEP_MS. */
  {
    const s = setup();
    s.tracker.kick(0);
    s.tracker.check();
    await flush();
    await s.release();
    eq(workers(s.tracker.check()), [], 'the first reading finds nothing');
    clock += 100;
    s.start();
    s.tracker.kick();
    clock += L.SOON_MS;
    eq(L.SOON_MS + 100 < L.KEEP_MS, true, 'the scan comes while the first reading would still serve other callers');
    s.tracker.check();
    await flush();
    eq(s.readings(), 2, 'the scan asked for after the Bash call reads again rather than take the fresh reading from before it');
    await s.release();
    eq(workers(s.tracker.check()), [[WORKER, 'running']], 'and it lists the worker');
  }

  /* Callers that ask for nothing newer still share one reading. */
  {
    const s = setup();
    const a = s.scanner.scan(HOME);
    const b = s.scanner.scan(HOME);
    const c = s.scanner.scan(HOME, now() - 1);
    await flush();
    eq([s.readings(), a === b, b === c], [1, true, true], 'two scans at once, and one that asks for a reading begun after a moment before it began, share one reading');
    clock += 50;
    const d = s.scanner.scan(HOME, now());
    await flush();
    eq([s.readings(), d !== a], [2, true], 'one that asks for a reading begun after it began gets a reading of its own');
    await s.release();
  }
};
