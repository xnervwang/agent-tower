// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How much CPU Agent Tower takes while nobody uses it, for test/vscode/chat/run.js. Step idle-cpu: with
 * agentTower.chat.runInBackground on, a Codex page (the stand-in app-server, after a first turn), a Claude Code page
 * (the stand-in claude program) and an OpenCode page (the fake backend) are open in tabs, as lib/typing-lag.js opens
 * them, the Conversations sidebar showing; nothing is typed or clicked. After SETTLE_MS the step reads, every
 * SAMPLE_MS for IDLE_MS, the CPU time (user and system) of the conversation host (src/agent-host/main.js), of this
 * window's extension host (whose pid a call() gives), and, for the record only, of the host's runners and the agents'
 * stand-in programs. Each one's average over IDLE_MS, as a share of one core, must stay under its ceiling in LIMITS;
 * the share of each interval between two reads is recorded too. The requests the Codex stand-in got while idle are
 * counted by method (requestsOf()), and its thread/list requests and all of them must stay under their ceilings too,
 * which hold on any machine, since they count what was asked rather than what it cost. Everything goes to
 * <out>/idle-cpu/idle-cpu.json.
 *
 * CPU time comes from /proc/<pid>/stat on Linux, from ps on macOS and from Get-Process on Windows (cpuTimes()).
 */
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hostProcesses, processesWith } = require('./agent-host');

const SETTLE_MS = 30000;
const IDLE_MS = 180000;
const SAMPLE_MS = 15000;
const EDITOR = '#workbench\\.parts\\.editor';

/*
 * The ceilings of step idle-cpu. `host` and `extensionHost` are the average share of one core over IDLE_MS, in
 * percent: on three Linux test machines (c7a.2xlarge, 8 cores, AMD EPYC 9R14, Ubuntu 24.04, xvfb) with the three
 * pages open and idle, the host took 0.20 to 0.21% and the extension host 0.49 to 0.52%, every 15 s between 0.07 and
 * 0.33% and between 0.27 and 1.07%; the ceilings leave room for slower machines. `codexList` and `codexRequests` are
 * how many thread/list requests, and requests of any kind, the Codex stand-in may get over IDLE_MS: 45 and 48, and 69
 * and 72, on two of those machines. A window that asks Codex for its list of conversations every few hundred
 * milliseconds, as one did when something else kept writing Codex's state database, asks hundreds of times.
 */
const LIMITS = Object.freeze({ host: 1.5, extensionHost: 3, codexList: 100, codexRequests: 150 });

/* The CPU time, in milliseconds, of a /proc/<pid>/stat line: its utime and stime (fields 14 and 15), counted in
   `tick` ticks a second. The process name, in parentheses, may hold spaces and parentheses itself. */
function fromStat(text, tick = 100) {
  const s = String(text || '');
  const end = s.lastIndexOf(')');
  if (end < 0) return null;
  const f = s.slice(end + 2).trim().split(/\s+/);
  const utime = Number(f[11]), stime = Number(f[12]);
  return Number.isFinite(utime) && Number.isFinite(stime) ? ((utime + stime) * 1000) / tick : null;
}

/* The milliseconds of a CPU time as ps prints it on macOS: [[dd-]hh:]mm:ss[.cc]. */
function fromClock(text) {
  const m = /^\s*(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)\s*$/.exec(String(text || ''));
  if (!m) return null;
  const [, d = 0, h = 0, min, sec] = m;
  return Math.round((((Number(d) * 24 + Number(h)) * 60 + Number(min)) * 60 + Number(sec)) * 1000);
}

let ticks = 0;
function tick() {
  if (!ticks) {
    const r = cp.spawnSync('getconf', ['CLK_TCK'], { encoding: 'utf8' });
    ticks = Number(String(r.stdout || '').trim()) || 100;
  }
  return ticks;
}

/* The CPU time in milliseconds of each of `pids`: { [pid]: ms }, a pid that is gone left out. */
function cpuTimes(pids) {
  const list = [...new Set(pids.filter((p) => Number(p) > 0).map(Number))];
  const out = {};
  if (!list.length) return out;
  if (process.platform === 'linux') {
    for (const pid of list) {
      try { const ms = fromStat(fs.readFileSync(`/proc/${pid}/stat`, 'utf8'), tick()); if (ms !== null) out[pid] = ms; } catch (_) { /* gone */ }
    }
  } else if (process.platform === 'win32') {
    const r = cp.spawnSync('powershell', ['-NoProfile', '-Command',
      `Get-Process -Id ${list.join(',')} -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Id) $($_.TotalProcessorTime.TotalMilliseconds)" }`], { encoding: 'utf8', windowsHide: true });
    for (const l of String(r.stdout || '').split(/\r?\n/)) { const m = /^\s*(\d+)\s+([\d.]+)/.exec(l); if (m) out[Number(m[1])] = Number(m[2]); }
  } else {
    const r = cp.spawnSync('ps', ['-o', 'pid=,time=', '-p', list.join(',')], { encoding: 'utf8' });
    for (const l of String(r.stdout || '').split('\n')) { const m = /^\s*(\d+)\s+(\S+)/.exec(l); if (m) { const ms = fromClock(m[2]); if (ms !== null) out[Number(m[1])] = ms; } }
  }
  return out;
}

/*
 * The figures of one group of processes from the reads `samples` ([{ at, cpu: { [pid]: ms } }], in order) of the
 * processes `pids`: the average share of one core between the first read and the last, in percent, and the highest
 * share of an interval between two reads; a process missing from a read counts from the reads that have it.
 */
function figures(samples, pids) {
  const ids = pids.map(Number);
  const sumAt = (s) => ids.reduce((a, p) => a + (s.cpu[p] === undefined ? 0 : s.cpu[p]), 0);
  if (samples.length < 2 || !ids.length) return { average: null, highest: null, ms: null, wall: null };
  const first = samples[0], last = samples[samples.length - 1];
  const wall = last.at - first.at;
  let used = 0, highest = 0;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    const d = ids.reduce((x, p) => x + (a.cpu[p] !== undefined && b.cpu[p] !== undefined ? Math.max(0, b.cpu[p] - a.cpu[p]) : 0), 0);
    used += d;
    if (b.at > a.at) highest = Math.max(highest, (d * 100) / (b.at - a.at));
  }
  const round = (x) => Math.round(x * 100) / 100;
  return { average: wall > 0 ? round((used * 100) / wall) : null, highest: round(highest), ms: Math.round(used), wall, total: Math.round(sumAt(last)) };
}

/* The requests of the Codex stand-in's log `text` (one JSON line { method, params } each) after its first `from`
   lines, counted by method: { count, lines, methods: { [method]: n } }. */
function requestsOf(text, from = 0) {
  const lines = String(text || '').split('\n').filter(Boolean);
  const methods = {};
  for (const l of lines.slice(from)) {
    let m = '';
    try { m = String(JSON.parse(l).method || ''); } catch (_) { continue; }
    if (m) methods[m] = (methods[m] || 0) + 1;
  }
  return { count: Object.values(methods).reduce((a, b) => a + b, 0), lines: lines.length, methods };
}

/* Which of LIMITS the figures `r` ({ host, extensionHost }, each figures()'s) and the Codex stand-in's requests
   `codex` (requestsOf()'s) break, as sentences; empty when none. */
function overLimits(r, codex, limits = LIMITS) {
  const out = [];
  for (const [key, name] of [['host', 'the conversation host'], ['extensionHost', 'the extension host']]) {
    const x = r && r[key];
    if (!x || x.average === null) out.push(`${name} has no figures`);
    else if (x.average > limits[key]) out.push(`${name} took ${x.average}% of a core on average while idle, over ${limits[key]}%`);
  }
  if (!codex || !codex.lines) out.push('the Codex stand-in wrote no requests');
  else {
    const list = codex.methods['thread/list'] || 0;
    if (list > limits.codexList) out.push(`the Codex stand-in got ${list} thread/list requests while idle, over ${limits.codexList}`);
    if (codex.count > limits.codexRequests) out.push(`the Codex stand-in got ${codex.count} requests while idle, over ${limits.codexRequests}`);
  }
  return out;
}

/*
 * Why step idle-cpu is not run in the environment `env`, or null to run it. A test fleet whose machines' extension host
 * idles above the ceiling whatever the commit, unlike the Linux test machines the ceilings were measured on and GitHub's
 * hosted runners, sets AGENT_TOWER_IDLE_CPU_SKIP for its runs, and the step says why it did not run instead of failing
 * there; the vscode workflow and the Linux test machines run it as before.
 */
function skipReason(env = process.env) {
  const v = String((env && env.AGENT_TOWER_IDLE_CPU_SKIP) || '').trim();
  if (!v || v === '0') return null;
  return "idle-cpu: not run here (AGENT_TOWER_IDLE_CPU_SKIP is set): on these machines the extension host idles above the ceiling whatever the commit, so the step runs on GitHub's hosted runners and the Linux test machines instead";
}

/* Step idle-cpu. t: { page, call, check, shot, until, sleep, frameWith, folder, root, out, reload, home } */
async function run(t) {
  const skip = skipReason();
  if (skip) { console.log(`  note  ${skip}`); return; }
  const { call, check, shot, until, sleep, out, reload, home } = t;
  const { setting } = require('./window').helpers(call);
  const { CHAT } = require('./window');
  const lag = require('./typing-lag');
  const base = path.join(home, '.agent-tower');
  const reloaded = async () => { await reload(); return until(() => call(`${CHAT} return !!(api && api.test);`).catch(() => null), 60000); };
  const opened = [];
  const logDir = fs.mkdtempSync(path.join(os.tmpdir(), 'idle-cpu-'));
  await setting('agentTower.chat.runInBackground', true);
  await reloaded();
  try {
    check(await call(`${CHAT} return api.test.usesHost();`).catch(() => false) === true, 'idle-cpu: with agentTower.chat.runInBackground on, the chat pages use the conversation host');
    await call('await vscode.commands.executeCommand("workbench.action.closeAuxiliaryBar"); await vscode.commands.executeCommand("workbench.action.editorLayoutSingle"); return true;').catch(() => {});
    const codexLog = path.join(logDir, 'codex.jsonl');
    const readLog = () => { try { return fs.readFileSync(codexLog, 'utf8'); } catch (_) { return ''; } };
    for (const agent of ['Codex', 'Claude Code', 'OpenCode']) {
      const o = await lag.openPage(t, agent, { codexEnv: { FAKE_CODEX_LOG: codexLog } });
      if (o) opened.push(o);
    }
    check(opened.length === 3, 'idle-cpu: a Codex, a Claude Code and an OpenCode page are open', opened.length);
    await call('await vscode.commands.executeCommand("agentTower.sessions.focus"); return true;').catch(() => {});
    const hosts = await until(() => { const h = hostProcesses(base); return h.length ? h : null; }, 30000) || [];
    const ext = Number(await call('return process.pid;').catch(() => 0));
    check(hosts.length === 1 && ext > 0, 'idle-cpu: the conversation host and the extension host are found', { hosts, ext });
    await sleep(SETTLE_MS);
    const groups = () => ({
      host: hostProcesses(base).map((p) => p.pid),
      extensionHost: ext ? [ext] : [],
      runners: processesWith(base).filter((p) => /runner\.js/.test(p.args)).map((p) => p.pid),
      agents: [...processesWith('fake-codex-app-server.js'), ...processesWith('claude-stand-in.js')].map((p) => p.pid),
    });
    const g = groups();
    const all = [...new Set(Object.values(g).flat())];
    const samples = [];
    const before = requestsOf(readLog()).lines;
    const start = Date.now();
    for (let i = 0; i <= Math.ceil(IDLE_MS / SAMPLE_MS); i++) {
      if (i) await sleep(SAMPLE_MS);
      samples.push({ at: Date.now(), cpu: cpuTimes(all) });
    }
    const codex = requestsOf(readLog(), before);
    const r = Object.fromEntries(Object.entries(g).map(([k, pids]) => [k, { pids, ...figures(samples, pids) }]));
    const intervals = samples.slice(1).map((s, i) => ({ s: Math.round((s.at - start) / 1000),
      ...Object.fromEntries(Object.entries(g).map(([k, pids]) => [k, figures([samples[i], s], pids).average])) }));
    const data = { platform: `${process.platform} ${process.arch}`, cpus: os.cpus().length, model: (os.cpus()[0] || {}).model || '', settleMs: SETTLE_MS, idleMs: IDLE_MS, sampleMs: SAMPLE_MS, limits: LIMITS, pages: opened.length, figures: r, intervals, codexRequests: codex };
    fs.mkdirSync(path.join(out, 'idle-cpu'), { recursive: true });
    fs.writeFileSync(path.join(out, 'idle-cpu', 'idle-cpu.json'), JSON.stringify(data, null, 2));
    for (const [k, x] of Object.entries(r)) console.log(`  note  idle-cpu: ${k} (${x.pids.join(', ') || 'none'}): ${x.average}% of a core on average over ${Math.round((x.wall || 0) / 1000)} s, the busiest ${SAMPLE_MS / 1000} s ${x.highest}%`);
    console.log(`  note  idle-cpu: the Codex stand-in got ${codex.count} requests while idle: ${JSON.stringify(codex.methods)}`);
    await shot('idle-cpu-01-idle', { features: ['idle-cpu'], part: EDITOR,
      expect: 'A new OpenCode chat tab in front after three minutes of nothing happening, its welcome and its empty message box, no notice or error over it; the tab bar also holds a Codex tab and a Claude Code tab.' });
    const over = overLimits(r, codex);
    check(!over.length, `idle-cpu: while idle the conversation host takes at most ${LIMITS.host}% of a core and the extension host ${LIMITS.extensionHost}%, on average over ${IDLE_MS / 60000} minutes, and the Codex stand-in gets at most ${LIMITS.codexList} thread/list requests and ${LIMITS.codexRequests} in all`, over);
  } finally {
    for (const o of opened.reverse()) await o.close().catch(() => {});
    await setting('agentTower.chat.runInBackground', false).catch(() => {});
    await reloaded();
    fs.rmSync(logDir, { recursive: true, force: true });
  }
}

module.exports = { run, skipReason, fromStat, fromClock, figures, requestsOf, overLimits, cpuTimes, LIMITS, IDLE_MS };
