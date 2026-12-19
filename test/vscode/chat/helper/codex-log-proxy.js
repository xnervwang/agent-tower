// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window step test/vscode/chat/lib/corpus-cx-list.js sets this proxy as a Codex channel's program. The proxy starts
 * codex from OpenAI's Codex extension installed for the step and passes its own arguments to codex. The codex program
 * is the newest openai.chatgpt-* folder's bin/<platform>/codex under CODEX_PROXY_EXTS. The proxy forwards every message
 * between Agent Tower and codex unchanged and logs each request and answer as a separate JSON line in the file named by
 * CODEX_PROXY_LOG:
 *
 *   { dir: 'in', id, method, threadId }        each request Agent Tower sent (with `params` for thread/list)
 *   { dir: 'out', id, method, threads, times } the answer to a thread/list, with the ids of the threads in it and the
 *                                              updatedAt Codex gave each, in the same order
 *   { dir: 'out', id, method, error? }         the answer to any other request
 *   { dir: 'held', id, threadId }              a thread/turns/list kept back (below)
 *   { dir: 'released', count }                 the ones kept back, sent once the gate (below) is open
 *
 * The session list (src/engines/codex/session-list.js) uses thread/turns/list with itemsView set to summary to read
 * when a conversation's last turn ended. With CODEX_PROXY_HOLD_AFTER=<n>, the proxy counts distinct threads in the
 * order these requests first name them. It holds summary requests for threads after the first <n> until the file named
 * by CODEX_PROXY_GATE exists; without CODEX_PROXY_GATE nothing is held. The session list reads the last turn end times
 * for its newest <n> conversations before it answers and for the rest after it answers. Holding the later requests lets
 * the step inspect the list before codex answers them.
 */
const cp = require('child_process');
const fs = require('fs');
const path = require('path');

const exts = process.env.CODEX_PROXY_EXTS || '';
const logFile = process.env.CODEX_PROXY_LOG || '';
const holdAfter = Number(process.env.CODEX_PROXY_HOLD_AFTER) >= 0 && process.env.CODEX_PROXY_HOLD_AFTER !== '' ? Number(process.env.CODEX_PROXY_HOLD_AFTER) : Infinity;
const summaries = [];
const gate = process.env.CODEX_PROXY_GATE || '';
/* How often to check for the gate file while requests are held. */
const GATE_EVERY_MS = 100;

const note = (o) => { if (logFile) { try { fs.appendFileSync(logFile, `${JSON.stringify({ at: Date.now(), proxy: process.pid, ...o })}\n`); } catch (_) { /* a lost log line does not stop the proxy */ } } };

function codexProgram() {
  let dirs = [];
  try { dirs = fs.readdirSync(exts).filter((n) => n.startsWith('openai.chatgpt-')).sort().reverse(); } catch (_) { dirs = []; }
  for (const d of dirs) {
    let subs = [];
    try { subs = fs.readdirSync(path.join(exts, d, 'bin')); } catch (_) { subs = []; }
    for (const s of subs) {
      const f = path.join(exts, d, 'bin', s, process.platform === 'win32' ? 'codex.exe' : 'codex');
      if (fs.existsSync(f)) return f;
    }
  }
  return '';
}

const real = codexProgram();
if (!real) { note({ error: `no codex program under ${exts}` }); process.stderr.write(`codex-log-proxy: no codex program under ${exts}\n`); process.exit(1); }
const child = cp.spawn(real, process.argv.slice(2), { stdio: ['pipe', 'pipe', 'inherit'], env: process.env });
const methods = new Map();
let held = [];
const gateOpen = () => !gate || fs.existsSync(gate);
const toCodex = (line) => { try { child.stdin.write(`${line}\n`); } catch (_) { /* gone */ } };

let fromTower = '';
process.stdin.on('data', (d) => {
  fromTower += d;
  for (let i = fromTower.indexOf('\n'); i >= 0; i = fromTower.indexOf('\n')) {
    const line = fromTower.slice(0, i);
    fromTower = fromTower.slice(i + 1);
    let m = null;
    try { m = JSON.parse(line); } catch (_) { m = null; }
    if (m && typeof m.method === 'string' && m.id !== undefined) {
      const threadId = String((m.params && m.params.threadId) || '');
      methods.set(String(m.id), m.method);
      note({ dir: 'in', id: m.id, method: m.method, threadId, ...(m.method === 'thread/list' ? { params: m.params } : {}) });
      if (m.method === 'thread/turns/list' && m.params && m.params.itemsView === 'summary') {
        if (!summaries.includes(threadId)) summaries.push(threadId);
        if (summaries.indexOf(threadId) >= holdAfter && !gateOpen()) { held.push(line); note({ dir: 'held', id: m.id, threadId }); continue; }
      }
    }
    toCodex(line);
  }
});
process.stdin.on('end', () => { try { child.stdin.end(); } catch (_) { /* gone */ } });

let fromCodex = '';
child.stdout.on('data', (d) => {
  process.stdout.write(d);
  fromCodex += d;
  for (let i = fromCodex.indexOf('\n'); i >= 0; i = fromCodex.indexOf('\n')) {
    const line = fromCodex.slice(0, i);
    fromCodex = fromCodex.slice(i + 1);
    let m = null;
    try { m = JSON.parse(line); } catch (_) { m = null; }
    if (!m || m.id === undefined || m.method || !methods.has(String(m.id))) continue;
    const method = methods.get(String(m.id));
    methods.delete(String(m.id));
    if (method === 'thread/list' && m.result) {
      const data = (m.result && m.result.data) || [];
      note({ dir: 'out', id: m.id, method, threads: data.map((t) => t && t.id), times: data.map((t) => (t && t.updatedAt !== undefined ? t.updatedAt : null)) });
    }
    else note({ dir: 'out', id: m.id, method, ...(m.error ? { error: String(m.error.message || '').slice(0, 200) } : {}) });
  }
});

const timer = gate ? setInterval(() => {
  if (!held.length || !gateOpen()) return;
  const go = held;
  held = [];
  for (const l of go) toCodex(l);
  note({ dir: 'released', count: go.length });
}, GATE_EVERY_MS) : null;
child.on('exit', (code) => { if (timer) clearInterval(timer); process.exit(code === null ? 1 : code); });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { try { child.kill(sig); } catch (_) { /* gone */ } });
