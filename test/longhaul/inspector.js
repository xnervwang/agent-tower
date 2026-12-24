// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's JavaScript heap, for the long run (test/longhaul/run.js), through Node's inspector. The host
 * is started by the extension, not by the run, so its inspector is opened the way Node opens one in a running process:
 * SIGUSR1 (Linux and macOS), after which it listens on 127.0.0.1:PORT. The run then reads, through the DevTools protocol
 * over a WebSocket (Node 22's own), V8's heap statistics (used, total and the limit) and nothing else; a heap snapshot is
 * taken only when snapshot() is asked for, and a CPU profile only when profile() is, at the moments the run keeps one.
 *
 * attach(pid) opens it once per process; a host that was replaced (another pid) is attached afresh. The target is the
 * one whose url names src/agent-host/main.js, so that another Node with an inspector on the port is not read.
 *
 * heapSnapshotTo(s, file, ms) and cpuProfileTo(s, file, opts) do the same through any DevTools protocol session s,
 * { send(method, params, ms), on(method, fn) } with on() returning the function that stops the listening: the host's
 * here, and a chat page's renderer the run reaches through the window's own protocol connection (probes.js).
 */
const fs = require('fs');
const http = require('http');
const zlib = require('zlib');

const PORT = 9229;

function getJson(url, ms = 3000) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: ms }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve(JSON.parse(body)); } catch (_) { resolve(null); } });
    });
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* A DevTools protocol session on `wsUrl`: { send(method, params, ms), on(method, fn), close() }. */
function session(wsUrl) {
  return new Promise((resolve, reject) => {
    if (typeof WebSocket !== 'function') { reject(new Error('this Node has no WebSocket (Node 22 or later has one)')); return; }
    const ws = new WebSocket(wsUrl);
    let next = 0;
    const waiting = new Map();
    const listeners = new Map();
    ws.onmessage = (e) => {
      let m = null;
      try { m = JSON.parse(typeof e.data === 'string' ? e.data : Buffer.from(e.data).toString('utf8')); } catch (_) { return; }
      if (m.id && waiting.has(m.id)) {
        const w = waiting.get(m.id);
        waiting.delete(m.id);
        clearTimeout(w.timer);
        if (m.error) w.reject(new Error(m.error.message || 'inspector error')); else w.resolve(m.result);
      } else if (m.method && listeners.has(m.method)) for (const fn of listeners.get(m.method)) fn(m.params);
    };
    ws.onerror = () => reject(new Error(`no inspector session at ${wsUrl}`));
    ws.onclose = () => { for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error('the inspector session closed')); } waiting.clear(); };
    ws.onopen = () => resolve({
      send: (method, params = {}, ms = 30000) => new Promise((ok, no) => {
        const id = ++next;
        const timer = setTimeout(() => { waiting.delete(id); no(new Error(`${method}: no answer in ${ms / 1000} s`)); }, ms);
        waiting.set(id, { resolve: ok, reject: no, timer });
        ws.send(JSON.stringify({ id, method, params }));
      }),
      /* Calls `fn` with each event `method`'s params until the function it returns is called. */
      on: (method, fn) => {
        if (!listeners.has(method)) listeners.set(method, []);
        listeners.get(method).push(fn);
        return () => listeners.set(method, listeners.get(method).filter((x) => x !== fn));
      },
      close: () => { try { ws.close(); } catch (_) { /* closed */ } },
    });
  });
}

/* The inspector of process `pid` (the conversation host): { pid, heap(), snapshot(file), close() }, or { pid, error }. */
async function attach(pid, { port = PORT, match = /agent-host[\\/]+main\.js/ } = {}) {
  let list = await getJson(`http://127.0.0.1:${port}/json/list`);
  if (!Array.isArray(list) || !list.some((t) => match.test(String(t.url || '')))) {
    try { process.kill(Number(pid), 'SIGUSR1'); } catch (e) { return { pid, error: `SIGUSR1 to ${pid}: ${e.message}` }; }
    for (let i = 0; i < 20; i++) {
      await sleep(250);
      list = await getJson(`http://127.0.0.1:${port}/json/list`);
      if (Array.isArray(list) && list.some((t) => match.test(String(t.url || '')))) break;
    }
  }
  const target = Array.isArray(list) ? list.find((t) => match.test(String(t.url || ''))) : null;
  if (!target || !target.webSocketDebuggerUrl) return { pid, error: `no inspector target for the host on port ${port}` };
  let s;
  try { s = await session(target.webSocketDebuggerUrl); } catch (e) { return { pid, error: e.message }; }
  /* V8's heap statistics in the host, as v8.getHeapStatistics() gives them, with process.memoryUsage(). */
  const heap = async () => {
    const r = await s.send('Runtime.evaluate', { expression: 'JSON.stringify({ v8: require("v8").getHeapStatistics(), mem: process.memoryUsage(), pid: process.pid })',
      includeCommandLineAPI: true, returnByValue: true });
    const v = r && r.result && r.result.value ? JSON.parse(r.result.value) : null;
    if (!v) throw new Error('the host gave no heap statistics');
    return { pid: v.pid, used: v.v8.used_heap_size, total: v.v8.total_heap_size, limit: v.v8.heap_size_limit, external: v.mem.external, arrayBuffers: v.mem.arrayBuffers };
  };
  /* A heap snapshot of the host, written gzipped to `file`; resolves to its size in bytes before compression. */
  const snapshot = (file, ms = 600000) => heapSnapshotTo(s, file, ms);
  /* A CPU profile of the host (cpuProfileTo). */
  const profile = (file, opts) => cpuProfileTo(s, file, opts);
  return { pid: Number(pid), heap, snapshot, profile, close: () => s.close() };
}

/* A heap snapshot through session `s`, written gzipped to `file`; resolves to its size in bytes before compression. */
async function heapSnapshotTo(s, file, ms = 600000) {
  const gz = zlib.createGzip();
  const out = fs.createWriteStream(file);
  gz.pipe(out);
  let bytes = 0;
  const off = s.on('HeapProfiler.addHeapSnapshotChunk', (p) => { bytes += Buffer.byteLength(p.chunk); gz.write(p.chunk); });
  try {
    await s.send('HeapProfiler.enable');
    await s.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false }, ms);
  } finally {
    off();
    await new Promise((r) => { out.on('close', r); gz.end(); });
  }
  return bytes;
}

/* A CPU profile through session `s`: V8's sampling profiler started, a sample every `intervalUs` microseconds, and
   stopped `seconds` later; the profile (Profiler.stop's, as Chrome DevTools saves a .cpuprofile) is written gzipped to
   `file`. Resolves to { bytes, samples, ms }: its size before compression, its samples and its length in
   milliseconds. `wait(ms)` is how the seconds pass (a promise), by default a timer. */
async function cpuProfileTo(s, file, { seconds = 60, intervalUs = 1000, wait = sleep } = {}) {
  await s.send('Profiler.enable');
  let started = false;
  try {
    await s.send('Profiler.setSamplingInterval', { interval: Math.max(50, Math.round(intervalUs)) });
    await s.send('Profiler.start');
    started = true;
    await wait(seconds * 1000);
    const r = await s.send('Profiler.stop', {}, 120000);
    started = false;
    const p = (r && r.profile) || {};
    const text = JSON.stringify(p);
    fs.writeFileSync(file, zlib.gzipSync(text));
    return { bytes: Buffer.byteLength(text), samples: Array.isArray(p.samples) ? p.samples.length : 0, ms: Math.round(((Number(p.endTime) || 0) - (Number(p.startTime) || 0)) / 1000) };
  } finally {
    if (started) await s.send('Profiler.stop', {}, 30000).catch(() => {});
    await s.send('Profiler.disable', {}, 30000).catch(() => {});
  }
}

module.exports = { attach, heapSnapshotTo, cpuProfileTo, PORT };
