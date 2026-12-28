// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* The long run's reading of a CPU profile (cpuprofile.js): self and total time by function, and two profiles side by
   side, on a made-up profile. */
const test = require('node:test');
const assert = require('node:assert');
const C = require('./cpuprofile');

const frame = (functionName, url = '', lineNumber = 0) => ({ functionName, url, lineNumber, columnNumber: 0, scriptId: '1' });

/* root -> main -> { scan -> scan (recursion), idle }; the samples: scan (inner) twice, scan (outer) once, main once,
   (idle) twice; each 1 ms apart, the profile 6 ms long. */
function profile({ scanMs = 1 } = {}) {
  const url = 'file:///home/u/.vscode/extensions/xnervwang.agent-tower-2.6.0/src/agent-host/ring.js';
  return {
    nodes: [
      { id: 1, callFrame: frame('(root)'), children: [2, 5] },
      { id: 2, callFrame: frame('main', 'file:///w/agent-tower/src/agent-host/main.js', 9), children: [3] },
      { id: 3, callFrame: frame('scan', url, 88), children: [4] },
      { id: 4, callFrame: frame('scan', url, 88), children: [] },
      { id: 5, callFrame: frame('(idle)'), children: [] },
    ],
    startTime: 0,
    endTime: 3000 + 3000 * scanMs,
    samples: [4, 4, 3, 2, 5, 5],
    timeDeltas: [0, scanMs * 1000, scanMs * 1000, scanMs * 1000, 1000, 1000],
  };
}

test('a file is named from the extension folder or the repository on', () => {
  assert.strictEqual(C.label('file:///home/u/.vscode/extensions/xnervwang.agent-tower-2.6.0/src/agent-host/ring.js'), 'src/agent-host/ring.js');
  assert.strictEqual(C.label('file:///w/agent-tower/test/longhaul/run.js'), 'test/longhaul/run.js');
  assert.strictEqual(C.label('node:internal/timers'), 'node:internal/timers');
  assert.strictEqual(C.key(frame('since', 'file:///x/extensions/e-1/src/a.js', 88)), 'since src/a.js:89');
  assert.strictEqual(C.key(frame('', '')), '(anonymous)');
});

test('self time goes to the running function, total time once to each function on the stack', () => {
  const s = C.summarize(profile());
  assert.strictEqual(s.ms, 6);
  const by = Object.fromEntries(s.functions.map((f) => [f.key, f]));
  assert.deepStrictEqual(by['scan src/agent-host/ring.js:89'], { key: 'scan src/agent-host/ring.js:89', self: 3, total: 3 });
  assert.deepStrictEqual(by['main src/agent-host/main.js:10'], { key: 'main src/agent-host/main.js:10', self: 1, total: 4 });
  assert.deepStrictEqual(by['(idle)'], { key: '(idle)', self: 2, total: 2 });
  assert.ok(!by['(root)'], 'the root is not a function');
  assert.strictEqual(s.functions[0].key, 'scan src/agent-host/ring.js:89');
});

test('two profiles side by side give each function as a share of a core', () => {
  const rows = C.compare(C.summarize(profile()), C.summarize(profile({ scanMs: 3 })), 5);
  const scan = rows.find((r) => r.key === 'scan src/agent-host/ring.js:89');
  assert.deepStrictEqual(scan, { key: 'scan src/agent-host/ring.js:89', a: { self: 50, total: 50 }, b: { self: 75, total: 75 } });
  assert.strictEqual(rows[0].key, scan.key, 'the heaviest in the second profile comes first');
  assert.ok(rows.some((r) => r.key === '(idle)'));
});

test('a frame of a bundle is named by the place its source map gives', () => {
  /* Line 0 column 0 of page.js is ../media/chat.js line 4 (from 0), named makeRows. */
  const resolve = C.resolver([{ bundle: 'page.js', dir: 'chat/bundle', map: { version: 3, sources: ['../media/chat.js'], names: ['makeRows'], mappings: 'AAIAA' } }]);
  const url = 'vscode-webview://abc/chat/bundle/page.js?b%3D1798';
  assert.deepStrictEqual(resolve({ url, lineNumber: 0, columnNumber: 3, functionName: 'ke' }), { name: 'makeRows', file: 'chat/media/chat.js', line: 4 });
  assert.strictEqual(resolve({ url: 'file:///x/other.js', lineNumber: 0, columnNumber: 0 }), null);
  const s = C.summarize({ nodes: [{ id: 1, callFrame: frame('(root)'), children: [2] }, { id: 2, callFrame: { functionName: 'ke', url, lineNumber: 0, columnNumber: 3 }, children: [] }],
    startTime: 0, endTime: 2000, samples: [2, 2], timeDeltas: [0, 1000] }, { resolve });
  assert.strictEqual(s.functions[0].key, 'makeRows chat/media/chat.js:5');
  assert.strictEqual(C.label(url), 'chat/bundle/page.js', 'the query is left out');
});

test('the time is split into idle, the stand-ins and the product', () => {
  const p = profile();
  /* main calls the fake backend's read once: a stand-in's frame on the stack. */
  p.nodes[1].children = [3, 6];
  p.nodes.push({ id: 6, callFrame: frame('read', 'file:///w/agent-tower/chat/test/vscode/fake-backend.js', 756), children: [] });
  p.samples = [4, 4, 3, 6, 5, 5];
  assert.deepStrictEqual(C.summarize(p).buckets, { idle: 2, gc: 0, program: 0, standins: 1, product: 3 });
  const run = { ...profile(), nodes: [...profile().nodes.slice(0, 4), { id: 5, callFrame: frame('tick', 'file:///w/agent-tower/test/longhaul/run.js', 9), children: [] }] };
  assert.strictEqual(C.summarize(run).buckets.standins, 0, 'the long run\'s own scripts are not stand-ins');
});

test('an empty or missing profile gives no functions', () => {
  assert.deepStrictEqual(C.summarize(null), { ms: 0, buckets: { idle: 0, gc: 0, program: 0, standins: 0, product: 0 }, functions: [] });
  assert.deepStrictEqual(C.compare(null, {}), []);
});

test('the report reads the profiles run.json lists, and says which were not taken', () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const zlib = require('zlib');
  const report = require('./report');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'longhaul-profiles-'));
  try {
    fs.writeFileSync(path.join(dir, 'cpu-host-warmup.cpuprofile.gz'), zlib.gzipSync(JSON.stringify(profile())));
    fs.writeFileSync(path.join(dir, 'cpu-host-end.cpuprofile.gz'), zlib.gzipSync(JSON.stringify(profile({ scanMs: 3 }))));
    const run = { profiles: [
      { who: 'host', name: 'warmup', file: 'cpu-host-warmup.cpuprofile.gz', minute: 20, ms: 6, samples: 6 },
      { who: 'host', name: 'end', file: 'cpu-host-end.cpuprofile.gz', minute: 139, ms: 12, samples: 6 },
      { who: 'pages', name: 'warmup', file: 'cpu-pages-warmup.cpuprofile.gz', minute: 20, error: 'no chat page is open' },
    ] };
    const p = report.profiles(dir, run, 5);
    assert.deepStrictEqual(Object.keys(p), ['host', 'pages']);
    assert.deepStrictEqual(p.host.rows.find((r) => r.key.startsWith('scan ')).b, { self: 75, total: 75 });
    assert.deepStrictEqual(p.pages.rows, []);
    assert.strictEqual(p.pages.warmup.error, 'no chat page is open');
    assert.deepStrictEqual(report.profiles(dir, {}), {});
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
