// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stopping the old process of a conversation that two or more processes run, as Claude Code Plus's Supervisor panel
 * does (its src/duplicates.js): the chat pages offer a way to stop one of the processes their engine started
 * (chat/index.js, when the Claude Code engine has stopProcess()), and the Supervisor panel and the supervisors in a
 * window use it (src/supervisors/view.js, window.js). The conversation host stops one with its engines' own
 * stopProcess() (src/agent-host/host-supervisors.js). Nothing outside this extension reaches this module.
 *
 *   offer(fn, { can, sourceId })
 *                          fn(sessionId, proc) -> Promise<boolean>, proc a row's process ({ pid, startedAt, ... }); `can()`
 *                          says whether it can stop one now (the engine that has the process is loaded), `sourceId` the
 *                          source whose conversations' processes it stops (any when not given); { dispose }
 *   available(sourceId?)   whether a way to stop one is offered and can stop one now, of a conversation of `sourceId`
 *                          when that is given
 *   stop(sessionId, proc, sourceId?)
 *                          -> Promise<{ stopped, reason, work, inbox? }>; the offered fn returns true, or { stopped, work,
 *                          inbox? } with `work` the background work [{ id, type, description, command }] that ran in the
 *                          process and `inbox` the inbox socket of a process that still has the conversation open and that
 *                          its engine does not run (src/engines/claude/process-stop.js inboxOf)
 *   describe(p, windows, key)  "pid 4242, started 2026-03-01 09:12 UTC, in an extension host whose window is gone"
 *   tellAbout(how, ctx)    after a stop: tells the lead of the conversation and, when background work stopped with the
 *                          process, the conversation itself. how 'auto' or 'button'; ctx { key, title, proc, windows,
 *                          work, inbox, leadOf(key) -> lead key or '', tell(lead, text), send(key, text) -> what the
 *                          service's send answers ({ outcome, reason }), post? (post()'s stand-in for the checks) }
 *   post(address, text, opts?)  -> Promise<boolean>: `text` written to inbox socket `address` as one line
 *   oldOne(procs, windows, key)  the process the button stops: when the processes run copies of the transcript in
 *                          different folders (a row's `copy`), the one on the old copy, and none while no copy is old,
 *                          as Claude Code Plus does; else the first whose extension host has no window (no live entry
 *                          beside the supervisors' table names it), else the one that started first; null for fewer
 *                          than two
 *   windowless(p, windows, key)  whether process `p` of conversation `key` runs in an extension host whose window is
 *                          gone
 *   autoStop(opts)         the stop by itself of an idle process whose window is gone, for whichever carries the
 *                          supervisors' requests out: a window or the conversation host (below)
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { withEnd } = require('../../chat/src/notices');
const windowEntries = require('../../chat/src/shared/window-entries');
const { ownDomain } = require('../../chat/src/claude-workplan/pythons');

let offered = null, can = null, only = '';

function offer(fn, opts = {}) {
  if (typeof fn !== 'function') return { dispose() {} };
  offered = fn;
  can = typeof opts.can === 'function' ? opts.can : null;
  only = typeof opts.sourceId === 'string' ? opts.sourceId : '';
  return { dispose: () => { if (offered === fn) { offered = null; can = null; only = ''; } } };
}

const available = (sourceId) => {
  try { return typeof offered === 'function' && (!sourceId || !only || sourceId === only) && (!can || can() === true); } catch (_) { return false; }
};

const net = require('net');

const MAX_WORK = 20, WORK_TEXT = 200, MAX_ADDRESS = 1024;
const clip = (s, n = WORK_TEXT) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 3) + '...' : t; };

/* What a way to stop a process answered (true, or { stopped, reason, work }), as stop() gives it; never throws. */
async function outcomeOf(answer) {
  try {
    const r = await answer;
    const stopped = r === true || (!!r && r.stopped === true);
    const work = stopped && r && Array.isArray(r.work) ? r.work.filter((w) => w && typeof w === 'object').slice(0, MAX_WORK) : [];
    const inbox = stopped && r && typeof r.inbox === 'string' && r.inbox && r.inbox.length <= MAX_ADDRESS ? r.inbox : '';
    return stopped ? { stopped: true, reason: '', work, ...(inbox ? { inbox } : {}) } : { stopped: false, reason: 'the process was not stopped', work: [] };
  } catch (e) { return { stopped: false, reason: String((e && e.message) || e).slice(0, 200), work: [] }; }
}

async function stop(sessionId, proc, sourceId) {
  if (!available(sourceId)) return { stopped: false, reason: 'this window cannot stop a process of the conversation', work: [] };
  return outcomeOf(Promise.resolve().then(() => offered(String(sessionId || ''), proc)));
}

const utc = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

function describe(p, windows = [], key = '') {
  const at = p && p.startedAt ? utc(p.startedAt) : 'at an unknown time';
  const where = windowless(p, windows, key) ? 'in an extension host whose window is gone' : `in ${(p && (p.where || p.label)) || 'another program'}`;
  return `pid ${p && p.pid}, started ${at}, ${where}`;
}

/*
 * Writes `text` to the inbox socket `address` (a path, or 'uds:' and a path, as a session record's messagingSocketPath
 * gives it) as one line, as Claude Code Plus does (its src/stewards.js post()): Claude Code documents the socket for
 * scripts posting into a session, not the line it reads; this is the shape Claude Code takes, and an idle session starts
 * a turn with it. Not on native Windows, where a connection first has to give a token only the session itself holds.
 * Promise of whether the socket took the line; never rejects.
 */
const POST_MS = 3000;
function post(address, text, { from = 'agent-tower', timeoutMs = POST_MS, platform = process.platform, connect = (p) => net.connect(p) } = {}) {
  return new Promise((resolve) => {
    if (platform === 'win32' || typeof address !== 'string' || !address) { resolve(false); return; }
    const where = address.startsWith('uds:') ? address.slice(4) : address;
    let done = false, sock = null;
    const finish = (ok) => { if (!done) { done = true; clearTimeout(timer); resolve(ok); } };
    const timer = setTimeout(() => { try { if (sock) sock.destroy(); } catch (_) { /* gone */ } finish(false); }, timeoutMs);
    try { sock = connect(where); } catch (_) { finish(false); return; }
    sock.on('error', () => finish(false));
    sock.on('connect', () => { sock.end(JSON.stringify({ type: 'user', message: { content: String(text) }, from }) + '\n', () => finish(true)); });
  });
}

/* Whether what the service's send() answered leaves the message delivered: only an answer that says it was not (an
   outcome other than 'submitted', as deliver() gives one) counts as not delivered, so that a send that answers
   nothing is not taken for a refusal and the message is not written a second time. */
const took = (r) => !(r === false || (!!r && typeof r === 'object' && typeof r.outcome === 'string' && r.outcome !== 'submitted'));

/* As Claude Code Plus says it: the lead learns which process was stopped and why; the conversation learns which of
   its background work stopped with the old process, so that it starts again what it still needs. That goes through
   the service's send(), which reaches a conversation whose program Agent Tower runs; where another program runs it,
   as claude in a terminal, which Agent Tower does not send to, it goes to the inbox socket of the process that still
   runs it (ctx.inbox), as Claude Code Plus posts into a conversation's inbox. When it reaches neither, the lead is told
   that it did not. */
async function tellAbout(how, ctx = {}) {
  const p = ctx.proc || {}, name = ctx.title ? `"${ctx.title}"` : 'a conversation';
  const lead = typeof ctx.leadOf === 'function' ? ctx.leadOf(ctx.key) : '';
  if (lead && typeof ctx.tell === 'function') {
    await Promise.resolve(ctx.tell(lead, `- ${name} (${ctx.key}): Agent Tower stopped its process ${describe(p, ctx.windows, ctx.key)}, `
      + `${how === 'auto' ? 'as it was idle and its window was gone' : 'from the Stop the old process button'}.`)).catch(() => {});
  }
  const work = Array.isArray(ctx.work) ? ctx.work : [];
  if (!work.length || typeof ctx.send !== 'function') return;
  const lines = [`Process ${p.pid}${windowless(p, ctx.windows, ctx.key) ? ' whose window was gone' : ''}, stopped ${utc(Date.now())}:`];
  for (const w of work) {
    const what = [w.description ? clip(w.description) : '', w.command ? '`' + clip(w.command) + '`' : ''].filter(Boolean).join(': ');
    lines.push(`- ${w.type || 'task'} ${w.id || ''}${what ? ' - ' + what : ''}`.replace(/ +-/, ' -'));
  }
  /* Its last line says where it ends (withEnd), as a notice the program may join with words the user typed meanwhile. */
  const text = withEnd('Agent Tower notice, not a message from the user: another process was also running this '
    + 'conversation and has been stopped. The background work below was running in it and stopped with it; this process '
    + `does not have it. Start again whatever is still needed.\n${lines.join('\n')}`);
  const sent = await Promise.resolve().then(() => ctx.send(ctx.key, text)).catch((e) => ({ outcome: 'notReceived', reason: String((e && e.message) || e) }));
  if (took(sent)) return;
  const inbox = typeof ctx.inbox === 'string' ? ctx.inbox : '';
  const posting = typeof ctx.post === 'function' ? ctx.post : post;
  if (inbox && await Promise.resolve().then(() => posting(inbox, text)).catch(() => false) === true) return;
  if (!lead || typeof ctx.tell !== 'function') return;
  const why = process.platform === 'win32' && inbox && posting === post ? 'Agent Tower does not post into a conversation\'s inbox on Windows'
    : inbox ? 'its inbox did not take it' : (sent && typeof sent.reason === 'string' && sent.reason.trim()) || 'it could not be delivered';
  await Promise.resolve(ctx.tell(lead, `- ${name} (${ctx.key}): the message listing the background work that stopped with its old process `
    + `${p.pid} did not reach it (${clip(why)}). It may not know that work stopped:\n${lines.join('\n')}`)).catch(() => {});
}

/* A process runs where its window is gone when the extension host it names has no live entry. The engine's own process
   of the conversation (kind 'here') is the one any window that shows the conversation reaches, so it also has a window
   while an entry lists conversation `key`: a tab VS Code put back after a reload is listed before its page is built,
   and until that page attaches the process still names the extension host of the window before the reload. A process
   another extension host drives (kind 'vscode') is that host's alone. */
const listedIn = (windows, key) => !!key && windows.some((w) => w && Array.isArray(w.sessions) && w.sessions.includes(key));
function windowless(p, windows = [], key = '') {
  const ws = Array.isArray(windows) ? windows : [];
  if (!p || (p.kind !== 'here' && p.kind !== 'vscode') || !(Number(p.host) > 0)) return false;
  if (ws.some((w) => w && Number(w.pid) === Number(p.host))) return false;
  return !(p.kind === 'here' && listedIn(ws, String(key || '')));
}

/* Whether the processes `procs` run copies of the transcript in different folders, so that only the one on the old
   copy (its row's `copy` 'stale', sessions.js processRow) is old. */
const onCopies = (procs) => procs.some((p) => p && (p.copy === 'stale' || p.copy === 'current'));
function oldOne(procs, windows = [], key = '') {
  if (!Array.isArray(procs) || procs.length < 2) return null;
  if (onCopies(procs)) return procs.find((p) => p && p.copy === 'stale') || null;
  return procs.find((p) => windowless(p, windows, key)) || procs[0];
}

/* The windows of this machine beside the supervisors' table in `dir`, those of the window that asks among them: a
   process's extension host is named by its pid, which another machine reuses. */
function windowsHere(dir) {
  const own = ownDomain();
  try { return windowEntries.others(dir, { self: -1, domain: own }).filter((e) => windowEntries.checkable(e.domain, own)); } catch (_) { return []; }
}

/* The processes of session table `sessions` to stop by themselves, [{ c, p }]: of a conversation two or more processes
   run, one of which has a window, each idle one whose window is gone; of processes on copies of the transcript in
   different folders only the one on the old copy (oldOne). */
function idleWindowless(sessions, windows) {
  const out = [];
  for (const c of Array.isArray(sessions) ? sessions : []) {
    const procs = c && Array.isArray(c.procs) ? c.procs : [];
    if (procs.length < 2 || !procs.some((p) => !windowless(p, windows, c.key))) continue;
    const copies = onCopies(procs);
    for (const p of procs) if (windowless(p, windows, c.key) && p.idle === true && (!copies || p.copy === 'stale')) out.push({ c, p });
  }
  return out;
}

const CLAIMS = 'process-stops';
const CLAIM_MS = 24 * 3600000;
const procId = (p) => `${p.pid}:${p.startedAt || 0}`;
const claimName = (p) => `${Number(p.pid) || 0}-${Number(p.startedAt) || 0}-${String(ownDomain() || 'local').replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120)}.json`;

/*
 * The stop by itself of an old process, as Claude Code Plus does it: a conversation that two or more processes run, one
 * of them idle in an extension host whose window is gone (its row's `idle`, which its engine gives once the process has
 * done nothing for two minutes) while another has a window, has that one stopped, and its lead is told (tellAbout
 * 'auto'). Whichever carries the supervisors' requests out runs it after each pass: a window (window.js) or the
 * conversation host (src/agent-host/host-supervisors.js), each with its own way to stop a process.
 *
 * A process is tried once. Whoever stops it claims it first: a file of its own under <dir>/process-stops/, named by its
 * pid, its start and this machine, which only one process can create. So a window and the host, or two windows, that
 * both find it never both stop it, and one whose stop failed is not tried again by the next to carry the requests out.
 * Claims older than CLAIM_MS are removed as a new one is made.
 *
 * opts: dir (the supervisors' folder), stop(c, p) (Promise of what stop() or an engine's stopProcess() answers, for
 * process `p` of row `c`), can(c) (whether a process of `c` can be stopped now; only then is it claimed), fresh()
 * (optional: Promise of the session table read anew, for a table that may be some seconds old; a process is then stopped
 * only while that one still has it idle with its window gone), log(line). Returns { run(sessions, svc) }, with
 * `sessions` the session table and `svc` the service's leadOf, tell and send; a run asked for while one runs is skipped.
 */
function autoStop(opts = {}) {
  const dir = String(opts.dir || '');
  const log = (l) => { try { if (opts.log) opts.log(l); } catch (_) { /* not logged */ } };
  const can = (c) => { try { return typeof opts.can !== 'function' || opts.can(c) === true; } catch (_) { return false; } };
  const tried = new Set();
  let busy = false;

  const prune = (folder) => {
    let names = [];
    try { names = fs.readdirSync(folder); } catch (_) { return; }
    for (const n of names) {
      const f = path.join(folder, n);
      try { if (Date.now() - fs.statSync(f).mtimeMs > CLAIM_MS) fs.unlinkSync(f); } catch (_) { /* removed by another */ }
    }
  };
  /* '' once process `p` is claimed here; else why it is not: another claimed it, or the claim could not be written. */
  const claim = (p) => {
    const folder = path.join(dir, CLAIMS);
    try { fs.mkdirSync(folder, { recursive: true }); } catch (e) { return `its claim could not be written: ${(e && e.code) || e}`; }
    prune(folder);
    try {
      fs.writeFileSync(path.join(folder, claimName(p)), JSON.stringify({ pid: p.pid, startedAt: p.startedAt || 0, by: process.pid, at: Date.now() }) + '\n', { flag: 'wx' });
      return '';
    } catch (e) { return e && e.code === 'EEXIST' ? 'a window or the conversation host has claimed it' : `its claim could not be written: ${(e && e.code) || e}`; }
  };
  const pick = (sessions, windows) => idleWindowless(sessions, windows).filter(({ c, p }) => !tried.has(procId(p)) && can(c));

  async function run(sessions, svc = {}) {
    if (busy || !dir) return;
    busy = true;
    try {
      let windows = windowsHere(dir);
      let found = pick(sessions, windows);
      if (found.length && typeof opts.fresh === 'function') {
        const again = await Promise.resolve().then(() => opts.fresh()).catch(() => []);
        windows = windowsHere(dir);
        found = pick(again, windows);
      }
      for (const { c, p } of found) {
        if (tried.has(procId(p))) continue;
        tried.add(procId(p));
        const not = claim(p);
        if (not) { log(`supervisors: the old process ${p.pid} of ${c.key} is not stopped here: ${not}`); continue; }
        const r = await outcomeOf(Promise.resolve().then(() => opts.stop(c, p)));
        log(`supervisors: the old process ${p.pid} of ${c.key} ${r.stopped ? 'was stopped' : `was not stopped: ${r.reason}`}`);
        if (r.stopped) await tellAbout('auto', { key: c.key, title: c.title, proc: p, windows, work: r.work, inbox: r.inbox, leadOf: svc.leadOf, tell: svc.tell, send: svc.send });
      }
    } finally { busy = false; }
  }
  return { run };
}

module.exports = { offer, available, stop, oldOne, windowless, idleWindowless, describe, tellAbout, post, autoStop, CLAIMS };
