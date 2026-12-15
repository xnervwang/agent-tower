// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stopping the old process of a conversation that two or more processes run, as Claude Code Plus's Supervisor panel
 * does (its src/duplicates.js): the chat pages offer a way to stop one of the processes their engine started
 * (chat/index.js, when the Claude Code engine has stopProcess()), and the Supervisor panel and the supervisors in a
 * window use it (src/supervisors/view.js, window.js). Nothing outside this extension reaches this module.
 *
 *   offer(fn, { can })     fn(sessionId, proc) -> Promise<boolean>, proc a row's process ({ pid, startedAt, ... }); `can()`
 *                          says whether it can stop one now (the engine that has the process is loaded); { dispose }
 *   available()            whether a way to stop one is offered and can stop one now
 *   stop(sessionId, proc)  -> Promise<{ stopped, reason, work }>; the offered fn returns true, or { stopped, work } with
 *                          `work` the background work [{ id, type, description, command }] that ran in the process
 *   describe(p, windows)   "pid 4242, started 2026-03-01 09:12 UTC, in an extension host whose window is gone"
 *   tellAbout(how, ctx)    after a stop: tells the lead of the conversation and, when background work stopped with the
 *                          process, the conversation itself. how 'auto' or 'button'; ctx { key, title, proc, windows,
 *                          work, leadOf(key) -> lead key or '', tell(lead, text), send(key, text) }
 *   oldOne(procs, windows) the process the button stops: the first whose extension host has no window (no live entry
 *                          beside the supervisors' table names it), else the one that started first; null for fewer than two
 *   windowless(p, windows) whether process `p` runs in an extension host whose window is gone
 *
 * No editor API here.
 */
const { withEnd } = require('../../chat/src/notices');

let offered = null, can = null;

function offer(fn, opts = {}) {
  if (typeof fn !== 'function') return { dispose() {} };
  offered = fn;
  can = typeof opts.can === 'function' ? opts.can : null;
  return { dispose: () => { if (offered === fn) { offered = null; can = null; } } };
}

const available = () => { try { return typeof offered === 'function' && (!can || can() === true); } catch (_) { return false; } };

const MAX_WORK = 20, WORK_TEXT = 200;
const clip = (s, n = WORK_TEXT) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 3) + '...' : t; };

async function stop(sessionId, proc) {
  if (!available()) return { stopped: false, reason: 'this window cannot stop a process of the conversation', work: [] };
  try {
    const r = await offered(String(sessionId || ''), proc);
    const stopped = r === true || (!!r && r.stopped === true);
    const work = stopped && r && Array.isArray(r.work) ? r.work.filter((w) => w && typeof w === 'object').slice(0, MAX_WORK) : [];
    return stopped ? { stopped: true, reason: '', work } : { stopped: false, reason: 'the process was not stopped', work: [] };
  } catch (e) { return { stopped: false, reason: String((e && e.message) || e).slice(0, 200), work: [] }; }
}

const utc = (t) => new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

function describe(p, windows = []) {
  const at = p && p.startedAt ? utc(p.startedAt) : 'at an unknown time';
  const where = windowless(p, windows) ? 'in an extension host whose window is gone' : `in ${(p && (p.where || p.label)) || 'another program'}`;
  return `pid ${p && p.pid}, started ${at}, ${where}`;
}

/* As Claude Code Plus says it: the lead learns which process was stopped and why; the conversation learns which of
   its background work stopped with the old process, so that it starts again what it still needs. */
async function tellAbout(how, ctx = {}) {
  const p = ctx.proc || {}, name = ctx.title ? `"${ctx.title}"` : 'a conversation';
  const lead = typeof ctx.leadOf === 'function' ? ctx.leadOf(ctx.key) : '';
  if (lead && typeof ctx.tell === 'function') {
    await Promise.resolve(ctx.tell(lead, `- ${name} (${ctx.key}): Agent Tower stopped its process ${describe(p, ctx.windows)}, `
      + `${how === 'auto' ? 'as it was idle and its window was gone' : 'from the Stop the old process button'}.`)).catch(() => {});
  }
  const work = Array.isArray(ctx.work) ? ctx.work : [];
  if (!work.length || typeof ctx.send !== 'function') return;
  const lines = [`Process ${p.pid}${windowless(p, ctx.windows) ? ' whose window was gone' : ''}, stopped ${utc(Date.now())}:`];
  for (const w of work) {
    const what = [w.description ? clip(w.description) : '', w.command ? '`' + clip(w.command) + '`' : ''].filter(Boolean).join(': ');
    lines.push(`- ${w.type || 'task'} ${w.id || ''}${what ? ' - ' + what : ''}`.replace(/ +-/, ' -'));
  }
  /* Its last line says where it ends (withEnd), as a notice the program may join with words the user typed meanwhile. */
  await Promise.resolve(ctx.send(ctx.key, withEnd('Agent Tower notice, not a message from the user: another process was also running this '
    + 'conversation and has been stopped. The background work below was running in it and stopped with it; this process '
    + `does not have it. Start again whatever is still needed.\n${lines.join('\n')}`))).catch(() => {});
}

const windowless = (p, windows = []) => !!p && (p.kind === 'here' || p.kind === 'vscode') && Number(p.host) > 0
  && !(Array.isArray(windows) ? windows : []).some((w) => w && Number(w.pid) === Number(p.host));

function oldOne(procs, windows = []) {
  if (!Array.isArray(procs) || procs.length < 2) return null;
  return procs.find((p) => windowless(p, windows)) || procs[0];
}

module.exports = { offer, available, stop, oldOne, windowless, describe, tellAbout };
