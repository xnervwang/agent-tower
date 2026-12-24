// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The long run's reading of /proc (procs.js), on made-up text and a made-up process table. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const P = require('./procs');

const statLine = ({ pid = 42, name = 'node', state = 'S', ppid = 1, utime = 150, stime = 50, start = 12345 } = {}) =>
  `${pid} (${name}) ${state} ${ppid} ${pid} ${pid} 0 -1 4194560 100 0 0 0 ${utime} ${stime} 0 0 20 0 11 0 ${start} 1000000 2000 18446744073709551615`;

test('a stat line gives the state, the parent, the start and the CPU time, a name with spaces and parentheses too', () => {
  assert.deepStrictEqual(P.parseStat(statLine(), 100), { state: 'S', ppid: 1, startTicks: 12345, cpuMs: 2000 });
  const odd = P.parseStat(statLine({ name: 'a (b) c', state: 'Z', ppid: 7, utime: 3, stime: 1 }), 100);
  assert.deepStrictEqual([odd.state, odd.ppid, odd.cpuMs], ['Z', 7, 40]);
  assert.strictEqual(P.parseStat('garbage'), null);
});

test('a status file gives VmRSS in kB and the threads; a zombie has no VmRSS', () => {
  const text = 'Name:\tnode\nState:\tS (sleeping)\nVmPeak:\t 999 kB\nVmRSS:\t  204800 kB\nThreads:\t11\n';
  assert.deepStrictEqual(P.parseStatus(text), { rssKb: 204800, threads: 11 });
  assert.deepStrictEqual(P.parseStatus('Name:\tx\nState:\tZ (zombie)\nThreads:\t1\n'), { rssKb: null, threads: 1 });
});

test('a command line is its words joined', () => {
  assert.strictEqual(P.parseCmdline('/usr/bin/node\0/x/main.js\0--home\0/h\0'), '/usr/bin/node /x/main.js --home /h');
});

test('the program a command line runs: a Node script by its name, anything else by its program', () => {
  assert.strictEqual(P.programOf('/usr/local/bin/node /w/test/vscode/chat/helper/claude-stand-in.js --input-format stream-json'), 'node claude-stand-in.js');
  assert.strictEqual(P.programOf('/bin/bash -c sleep 5'), 'bash');
  assert.strictEqual(P.programOf('python3 -B /x/message-tool.py'), 'python3 message-tool.py');
});

test('a process table: descendants, zombies among them, and the figures of a group', () => {
  const procs = new Map([
    [1, { pid: 1, ppid: 0, state: 'S', cpuMs: 10, rssKb: 100, threads: 1, args: '/sbin/init' }],
    [10, { pid: 10, ppid: 1, state: 'S', cpuMs: 5000, rssKb: 200000, threads: 12, args: 'node /x/src/agent-host/main.js --home /h' }],
    [11, { pid: 11, ppid: 10, state: 'S', cpuMs: 300, rssKb: 50000, threads: 7, args: 'node /x/src/agent-host/runner.js' }],
    [12, { pid: 12, ppid: 11, state: 'S', cpuMs: 100, rssKb: 40000, threads: 7, args: 'node /w/claude-stand-in.js' }],
    [13, { pid: 13, ppid: 11, state: 'Z', cpuMs: 1, rssKb: null, threads: 1, args: '' }],
    [20, { pid: 20, ppid: 1, state: 'S', cpuMs: 9000, rssKb: 300000, threads: 20, args: 'code --type=renderer' }],
  ]);
  assert.deepStrictEqual(P.descendants(procs, 10).map((p) => p.pid), [11, 12, 13]);
  const f = P.figuresOf(procs, 10, { fdOf: (pid) => pid * 2 });
  assert.deepStrictEqual(f, { pid: 10, rssKb: 200000, cpuMs: 5000, fds: 20, threads: 12, children: 3, zombies: 1,
    programs: { 'node runner.js': 1, 'node claude-stand-in.js': 1, '(Z)': 1 } });
  assert.strictEqual(P.figuresOf(procs, 99), null);
  const g = P.groupOf(procs, [20, 10, 99], { fdOf: () => 30, kindOf: (a) => (/renderer/.test(a) ? 'renderer' : '') });
  assert.deepStrictEqual([g.count, g.rssKb, g.cpuMs, g.fds, g.threads], [2, 500000, 14000, 60, 32]);
  assert.deepStrictEqual(g.list.map((x) => [x.pid, x.kind]), [[20, 'renderer'], [10, '']]);
});

test('the share of a core between two reads of one process, and none across two processes', () => {
  assert.strictEqual(P.cpuShare({ pid: 5, cpuMs: 1000 }, { pid: 5, cpuMs: 4000 }, 0, 300000), 1);
  assert.strictEqual(P.cpuShare({ pid: 5, cpuMs: 1000 }, { pid: 6, cpuMs: 4000 }, 0, 300000), null);
  assert.strictEqual(P.cpuShare(null, { pid: 6, cpuMs: 4000 }, 0, 300000), null);
});

test('table() reads a folder laid out as /proc', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'longhaul-proc-'));
  try {
    fs.mkdirSync(path.join(dir, '77', 'fd'), { recursive: true });
    fs.writeFileSync(path.join(dir, '77', 'stat'), statLine({ pid: 77, ppid: 3 }));
    fs.writeFileSync(path.join(dir, '77', 'status'), 'VmRSS:\t 1024 kB\nThreads:\t4\n');
    fs.writeFileSync(path.join(dir, '77', 'cmdline'), 'node\0a.js\0');
    for (const n of ['0', '1', '2']) fs.writeFileSync(path.join(dir, '77', 'fd', n), '');
    fs.mkdirSync(path.join(dir, 'self'));
    const t = P.table({ proc: dir });
    assert.deepStrictEqual([...t.keys()], [77]);
    assert.deepStrictEqual(t.get(77), { pid: 77, state: 'S', ppid: 3, startTicks: 12345, cpuMs: 2000, rssKb: 1024, threads: 4, args: 'node a.js' });
    assert.strictEqual(P.fdCount(77, dir), 3);
    assert.strictEqual(P.fdCount(78, dir), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
