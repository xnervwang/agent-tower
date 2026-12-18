// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How long the Claude Code engine takes to list a folder with many transcripts, and how much it reads to do it:
 *
 *   node test/claude-list-bench.js [--count N] [--below N] [--mb MEAN] [--dir DIR] [--seed S] [--wait SECONDS] [--scan]
 *
 * It makes a Claude Code folder in DIR (a new temporary folder by default) with N transcripts (default 1200) in the
 * project folder of a window folder, a third of them `claude -p` runs, and `--below` more in project folders of folders
 * below the window folder. Their sizes follow a long tail with a mean of about MEAN megabytes (default 2): most a few
 * hundred kilobytes, some tens of megabytes. One in ten is renamed early on, far from its end. Then it lists the window
 * folder with a fresh engine, twice, and prints one JSON line per listing: { listing, ms, rows, bytes, opens, reads,
 * longestTurnMs }, `bytes` read from the Claude Code folder by the engine's reads, `opens` files opened there, and
 * `longestTurnMs` the longest the event loop went without a turn while the listing ran. When the engine then says the
 * list changed, within --wait seconds (default 120), as it does once it has read what a listing left for later, it
 * lists once more and prints that too. The ids are made up.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : dflt; };
const COUNT = Number(opt('count', 1200));
const BELOW = Number(opt('below', 0));
const MEAN_MB = Number(opt('mb', 2));
const WAIT_S = Number(opt('wait', 120));
let seed = Number(opt('seed', 7)) >>> 0;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const base = opt('dir', '') || fs.mkdtempSync(path.join(os.tmpdir(), 'claude-list-bench-'));

const root = path.join(__dirname, '..');
const S = require(path.join(root, 'src', 'engines', 'claude', 'sessions.js'));
const config = path.join(base, 'config');
const work = path.join(base, 'work', 'app');
fs.mkdirSync(path.join(config, 'sessions'), { recursive: true });
fs.mkdirSync(work, { recursive: true });

const ID = (n) => `${String(n).padStart(8, '0')}-5ec0-4000-8000-${String(n).padStart(12, '0')}`;
const T0 = Date.parse('2026-10-01T00:00:00.000Z');
/* A size in bytes from a long tail whose mean is about MEAN_MB megabytes. */
const sizeOf = () => Math.max(8 * 1024, Math.round(-Math.log(1 - rand() * 0.999) * MEAN_MB * (1 << 20)));

function writeTranscript(cwd, n, { background = false, renamed = false } = {}) {
  const id = ID(n);
  const dir = path.join(config, 'projects', S.projectName(cwd));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.jsonl`);
  const want = sizeOf();
  const head = background ? { entrypoint: 'sdk-cli', turnOrigin: 'sdk' } : { entrypoint: 'cli', origin: { kind: 'human' } };
  let at = T0 + n * 60000, i = 0, parent = null;
  const out = [];
  let size = 0;
  const push = (o) => { const l = JSON.stringify(o) + '\n'; out.push(l); size += Buffer.byteLength(l); };
  const uuid = () => `${String(n).padStart(8, '0')}-0000-4000-8000-${String(++i).padStart(12, '0')}`;
  const ts = () => new Date((at += 1000)).toISOString();
  const first = uuid();
  push({ parentUuid: null, isSidechain: false, cwd, sessionId: id, version: '2.1.346', type: 'user', message: { role: 'user', content: `Task ${n}` }, uuid: first, timestamp: ts(), ...head });
  parent = first;
  if (renamed) push({ type: 'custom-title', customTitle: `Renamed ${n}`, sessionId: id });
  while (size < want) {
    const a = uuid();
    /* A tool call and its result of a few to some tens of kilobytes, as long turns write them. */
    const body = 'x'.repeat(2000 + Math.floor(rand() * 30000));
    push({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, type: 'assistant', message: { role: 'assistant', model: 'claude-x', content: [{ type: 'tool_use', id: `t${i}`, name: 'Bash', input: { command: 'ls' } }] }, uuid: a, timestamp: ts() });
    const u = uuid();
    push({ parentUuid: a, isSidechain: false, cwd, sessionId: id, type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: `t${i}`, content: body }] }, uuid: u, timestamp: ts() });
    parent = u;
    if (i % 40 === 0) push({ type: 'ai-title', aiTitle: `Generated ${n}`, sessionId: id });
  }
  push({ parentUuid: parent, isSidechain: false, cwd, sessionId: id, type: 'assistant', message: { role: 'assistant', model: 'claude-x', content: [{ type: 'text', text: 'Done.' }], stop_reason: 'end_turn' }, uuid: uuid(), timestamp: ts() });
  fs.writeFileSync(file, out.join(''));
  const when = new Date(at);
  fs.utimesSync(file, when, when);
  return size;
}

/* Counts what is read under the Claude Code folder through the synchronous reads the engine uses. */
function countReads() {
  const got = { bytes: 0, opens: 0, reads: 0 };
  const mine = new Set();
  const under = (p) => typeof p === 'string' && path.resolve(p).startsWith(config + path.sep);
  const { openSync, closeSync, readSync, readFileSync } = fs;
  fs.openSync = function (p, ...rest) { const fd = openSync.call(fs, p, ...rest); if (under(p)) { mine.add(fd); got.opens++; } return fd; };
  fs.closeSync = function (fd) { mine.delete(fd); return closeSync.call(fs, fd); };
  fs.readSync = function (fd, ...rest) { const n = readSync.call(fs, fd, ...rest); if (mine.has(fd)) { got.bytes += n; got.reads++; } return n; };
  fs.readFileSync = function (p, ...rest) { const d = readFileSync.call(fs, p, ...rest); if (under(p)) { got.bytes += Buffer.byteLength(d); got.opens++; got.reads++; } return d; };
  return { got, reset() { got.bytes = 0; got.opens = 0; got.reads = 0; } };
}

(async () => {
  let total = 0;
  if (!fs.existsSync(path.join(base, 'made'))) {
    for (let n = 1; n <= COUNT; n++) total += writeTranscript(work, n, { background: n % 3 === 0, renamed: n % 10 === 1 });
    for (let n = 1; n <= BELOW; n++) total += writeTranscript(path.join(work, `sub${n % 50}`), COUNT + n, { background: n % 3 === 0 });
    fs.writeFileSync(path.join(base, 'made'), String(total));
  } else total = Number(fs.readFileSync(path.join(base, 'made'), 'utf8'));
  console.log(JSON.stringify({ made: { dir: base, transcripts: COUNT + BELOW, below: BELOW, megabytes: Math.round(total / (1 << 20)) } }));
  const counter = countReads();
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const storageDir = path.join(base, 'storage');
  /* The scan of the machine's processes for what conversations left running, a minute apart, is not the listing's: it
     is left out unless --scan is given. */
  const scan = args.includes('--scan') ? {} : { leftRunning: { scan: async () => ({ jobs: [], workers: [] }) } };
  const engine = createEngine({ env, storageDir, channels: () => [{ name: 'Bench', program: process.execPath, args: ['-e', ''], env: {} }], log: () => {}, ...scan });
  let changes = 0;
  engine.onDidChangeSessions(() => { changes++; });
  for (const listing of [1, 2]) {
    counter.reset();
    let longest = 0, last = Date.now(), ticking = true;
    const tick = () => { const now = Date.now(); longest = Math.max(longest, now - last); last = now; if (ticking) setImmediate(tick); };
    setImmediate(tick);
    const t0 = Date.now();
    const rows = await engine.listSessions({ folders: [work] });
    const ms = Date.now() - t0;
    ticking = false;
    longest = Math.max(longest, Date.now() - last);
    console.log(JSON.stringify({ listing, ms, rows: rows.length, user: rows.filter((r) => r.kind !== 'background').length, bytes: counter.got.bytes, opens: counter.got.opens, reads: counter.got.reads, longestTurnMs: longest, changes }));
  }
  /* What a listing left for after its answer, read until the engine says the list changed. */
  const t1 = Date.now();
  while (Date.now() - t1 < WAIT_S * 1000 && changes === 0) await new Promise((r) => setTimeout(r, 50));
  if (changes) {
    counter.reset();
    const t2 = Date.now();
    const rows = await engine.listSessions({ folders: [work] });
    console.log(JSON.stringify({ listing: 'after the change', afterMs: t2 - t1, ms: Date.now() - t2, rows: rows.length, user: rows.filter((r) => r.kind !== 'background').length, bytes: counter.got.bytes }));
  }
  await engine.dispose();
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
