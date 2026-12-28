// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The arithmetic behind the idle-cpu window step (lib/idle-cpu.js): how a process's CPU time is read on Linux and
   macOS, the average share of a core over a run of reads and the share in the busiest interval, and when a process
   goes over its ceiling. */
const test = require('node:test');
const assert = require('node:assert');
const I = require('./lib/idle-cpu');

test('a /proc stat line gives its utime and stime in milliseconds, whatever its process name holds', () => {
  const fields = (utime, stime) => `S 1 2 3 0 -1 4194560 100 0 0 0 ${utime} ${stime} 0 0 20 0 11 0 12345 0 0`;
  assert.strictEqual(I.fromStat(`4242 (node) ${fields(150, 50)}`, 100), 2000);
  assert.strictEqual(I.fromStat(`4242 (MainThread (x) y) ${fields(150, 50)}`, 100), 2000, 'a name with spaces and parentheses');
  assert.strictEqual(I.fromStat(`4242 (node) ${fields(3, 1)}`, 1000), 4, 'counted in the machine\'s ticks');
  assert.strictEqual(I.fromStat('garbage', 100), null);
});

test('a CPU time as ps prints it on macOS is read as milliseconds', () => {
  assert.strictEqual(I.fromClock('0:01.25'), 1250);
  assert.strictEqual(I.fromClock('12:00.50'), 720500);
  assert.strictEqual(I.fromClock('1:02:03.00'), 3723000);
  assert.strictEqual(I.fromClock('2-01:00:00'), 176400000);
  assert.strictEqual(I.fromClock('n/a'), null);
});

test('the reads of a group give its average share of one core and its share in the busiest interval; a process missing from a read is left out of that interval', () => {
  const samples = [
    { at: 0, cpu: { 1: 1000, 2: 500 } },
    { at: 10000, cpu: { 1: 1100, 2: 500 } },
    { at: 20000, cpu: { 1: 1400, 2: 600 } },
    { at: 30000, cpu: { 1: 1500, 2: 600, 3: 9999 } },
  ];
  const f = I.figures(samples, [1, 2]);
  assert.strictEqual(f.wall, 30000);
  assert.strictEqual(f.ms, 600);
  assert.strictEqual(f.average, 2, '600 ms over 30 s is 2% of a core');
  assert.strictEqual(f.highest, 4, '400 ms in the second 10 s');
  assert.strictEqual(I.figures(samples, [1, 2, 3]).average, 2, 'a process that came in the last read adds nothing before it');
  const gone = [{ at: 0, cpu: { 1: 0 } }, { at: 10000, cpu: {} }, { at: 20000, cpu: {} }];
  assert.strictEqual(I.figures(gone, [1]).average, 0);
  assert.strictEqual(I.figures(samples.slice(0, 1), [1]).average, null, 'one read gives no figures');
  assert.strictEqual(I.figures(samples, []).average, null);
});

test('the host and the extension host each go over their own ceiling, and missing figures fail', () => {
  const at = (x) => ({ average: x });
  const L = I.LIMITS;
  const quiet = { count: 70, lines: 190, methods: { 'thread/list': 46, 'thread/backgroundTerminals/list': 18 } };
  assert.deepStrictEqual(I.overLimits({ host: at(L.host), extensionHost: at(L.extensionHost) }, quiet), []);
  assert.match(I.overLimits({ host: at(L.host + 0.5), extensionHost: at(0) }, quiet).join('\n'), /the conversation host took/);
  assert.match(I.overLimits({ host: at(0), extensionHost: at(L.extensionHost + 0.5) }, quiet).join('\n'), /the extension host took/);
  assert.deepStrictEqual(I.overLimits({ host: at(null), extensionHost: at(0) }, quiet), ['the conversation host has no figures']);
  assert.deepStrictEqual(I.overLimits({}, quiet), ['the conversation host has no figures', 'the extension host has no figures']);
});

test('a window that keeps asking Codex for its list while idle goes over, whatever the machine', () => {
  const fine = { host: { average: 0.2 }, extensionHost: { average: 0.5 } };
  const L = I.LIMITS;
  assert.deepStrictEqual(I.overLimits(fine, { count: L.codexRequests, lines: 200, methods: { 'thread/list': L.codexList } }), []);
  /* Every 300 ms for three minutes, as a window did while something else kept writing Codex's state database. */
  const polling = { count: 620, lines: 700, methods: { 'thread/list': 600, 'thread/backgroundTerminals/list': 20 } };
  const over = I.overLimits(fine, polling).join('\n');
  assert.match(over, /600 thread\/list requests while idle, over/);
  assert.match(over, /620 requests while idle, over/);
  assert.match(I.overLimits(fine, { count: L.codexRequests + 1, lines: 200, methods: { 'thread/read': L.codexRequests + 1 } }).join('\n'), /requests while idle, over/, 'any kind of request counts toward the total');
  assert.deepStrictEqual(I.overLimits(fine, { count: 0, lines: 0, methods: {} }), ['the Codex stand-in wrote no requests'], 'a stand-in that logged nothing means the count did not work');
});

test('the Codex stand-in\'s log gives the requests after a line, by method, skipping a broken line', () => {
  const text = ['{"method":"initialize"}', '{"method":"thread/list"}', 'not json', '{"method":"thread/list"}', '{"method":"thread/goal/get"}', ''].join('\n');
  assert.deepStrictEqual(I.requestsOf(text), { count: 4, lines: 5, methods: { initialize: 1, 'thread/list': 2, 'thread/goal/get': 1 } });
  assert.deepStrictEqual(I.requestsOf(text, 2), { count: 2, lines: 5, methods: { 'thread/list': 1, 'thread/goal/get': 1 } });
  assert.deepStrictEqual(I.requestsOf(''), { count: 0, lines: 0, methods: {} });
});

test('the process reader leaves out pids that are gone', () => {
  const r = I.cpuTimes([process.pid, 0, -1]);
  assert.ok(r[process.pid] >= 0, 'this process has a CPU time');
  assert.deepStrictEqual(Object.keys(r), [String(process.pid)]);
});

test('the step is not run where AGENT_TOWER_IDLE_CPU_SKIP is set, and says why; elsewhere it runs', () => {
  assert.strictEqual(I.skipReason({}), null);
  assert.strictEqual(I.skipReason({ AGENT_TOWER_IDLE_CPU_SKIP: '' }), null);
  assert.strictEqual(I.skipReason({ AGENT_TOWER_IDLE_CPU_SKIP: '0' }), null);
  assert.match(I.skipReason({ AGENT_TOWER_IDLE_CPU_SKIP: '1' }), /^idle-cpu: not run here .*idles above the ceiling whatever the commit.*GitHub's hosted runners/);
});
