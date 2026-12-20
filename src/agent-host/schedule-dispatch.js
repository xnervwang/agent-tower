// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a scheduled task's run does in the conversation host: it sends the task's prompt to the task's conversation as a
 * message the conversation's own send path takes (module-api.js deliver), as a wake-up's goes, and waits for the turn
 * it starts to end. src/agent-host/schedules.js gives it to the core (src/schedules/scheduler.js setDispatch), which
 * has written the run's record as dispatched already, runs one run at a time for a conversation, and ends a run that
 * takes longer than the task's maxRunMinutes as a timeout; the answer here is { outcome, reason, conversationKey,
 * summary }, `reason` a fixed word, a colon and what happened, as the core keeps it.
 *
 * What a run does by its conversation's engine it reads from the engine's description (src/engines/registry.js), never
 * from the engine's name: whether the host can continue the conversation with no window (resumesWithoutWindow), and
 * what the conversation does with a message that comes during a turn (midTurnMessage).
 *
 * In order, a run:
 *   0. Is skipped, no-window, when no VS Code window is open and the host cannot continue a conversation of its engine
 *      without one; agent-unknown for an engine the registry does not have (the core leaves such a task alone already).
 *   1. Has the engines loaded. A host no window has configured loads them without one (host.js loadWithoutWindow()):
 *      a load that failed is failed, env-failed; one that loaded an engine or a channel short of what it needs
 *      (`incomplete`, engines-config.js loadable()) fails a run of a conversation of that engine or on that channel,
 *      env-incomplete, naming what it lacks.
 *   2. Has the conversation open in the host, opened with the task's engine alone (host.js open() `engine`), so that an
 *      id the router would give another engine, its default among them, is not opened (open-failed): one archived in a
 *      window's session list, or temporary with its tab closed and its deletion counting down (closed-temps.js), is
 *      gone (skipped, target-gone, which pauses the task); one another process has open (a terminal, Claude Code's own
 *      panel) is skipped, target-busy-elsewhere; with no engines it is failed, engines-not-loaded.
 *   3. Waits while a turn runs, and SETTLE_MS more once it ends, as a wake-up does (src/engines/codex/wakeup.js); one
 *      that waits for the user to approve or answer something is not sent to (waiting-approval).
 *   4. Looks at the folder and the permission mode: a folder whose real path is not there, or is not the one the task
 *      was made for (task.trust.realPath), is folder-changed; one the windows marked not trusted (trust.js trustOf) is
 *      untrusted; a conversation whose permission mode now lets more run without asking than when the task was made
 *      (task.permission.recorded, src/schedules/permission.js) is permission-widened. Each pauses the task. A task made
 *      while the mode could not be read takes the mode the first run finds (onRecorded), unless that mode runs every
 *      tool unasked.
 *   5. Sends the prompt under the scheduled task's first line (chat/src/timer-line.js), which says the schedule sent it,
 *      not the user, answering nothing; what an engine adds to such a message is the host's delivery's (codex-deliver.js
 *      extra(): Codex's turnTrigger agent_tower_schedule). A turn begun since the wait ended is waited for again where
 *      the conversation would take the message into it (midTurnMessage 'steer'), up to TRIES times; where it keeps the
 *      message for a turn of its own ('queue'), the message is sent and the run's turn is the one after the running
 *      one. A message the window keeps in its message box (`drafted`: Claude Code does not trust the folder there) is
 *      failed, drafted; one whose taking is not known is unknown.
 *   6. Waits for the turn to end: failed when it ended in an error, done otherwise, with the turn's reply as the summary
 *      (the core takes its first paragraph and leaves out what looks like a credential). A Claude Code conversation
 *      whose mode could not be read before the message read wider after it pauses the task (permission-widened).
 *
 * opts: api (the module API), settleMs, pollMs (how often a wait looks again at what no event tells), now(), trustOf,
 * archived(engine, sessionId), closedTemporary(engine, sessionId), realpath(path), onRecorded(task, mode), log.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const { scheduledPrefix } = require('../../chat/src/timer-line');
const permissionModes = require('../schedules/permission');
const registry = require('../engines/registry');
const { SETTLE_MS } = require('../engines/codex/wakeup');

const POLL_MS = 5000;
/* How many times a run waits again for a turn begun as it was about to send. */
const TRIES = 20;
/* send()'s answer when a turn began as it was about to send, to a conversation that would take the message into it. */
const AGAIN = Symbol('again');

/* A run's answer. */
const out = (outcome, reason, more = {}) => Object.assign({ outcome, reason: reason || null }, more);
const said = (e) => String((e && e.message) || e || '').replace(/\s+/g, ' ').slice(0, 200);

/* Archived in a window's session list, as the host reads every project's record (host-supervisors.js archivedOn). */
function archivedIn(sourceId, sessionId) {
  try {
    const sessionStore = require('../session-store');
    const { sharedHome } = require('../files');
    return sessionStore.archivedIn(path.join(sharedHome(), sessionStore.STORE_DIR)).has(sessionStore.storeKey(sourceId, sessionId));
  } catch (_) { return false; }
}

function create(opts = {}) {
  const api = opts.api;
  const now = opts.now || Date.now;
  const settleMs = Number.isFinite(opts.settleMs) ? opts.settleMs : SETTLE_MS;
  const pollMs = Number.isFinite(opts.pollMs) && opts.pollMs > 0 ? opts.pollMs : POLL_MS;
  const say = (l) => { try { if (opts.log) opts.log(`scheduled tasks: ${l}`); } catch (_) { /* not logged */ } };
  const trustOf = opts.trustOf || ((p) => require('./trust').trustOf(p, opts.base ? { base: opts.base } : {}));
  const archived = opts.archived || ((engine, id) => archivedIn(api.sourceIdOf(engine), id));
  const closedTemporary = opts.closedTemporary || ((engine, id) => require('./closed-temps').closedTemporary(engine, id));
  const realpath = opts.realpath || ((p) => fs.realpathSync.native(p));

  /* Resolves the first of the events of conversation `key` that `pick(ev)` takes (truthy), or null after `ms`, when
     `gone()` says what it waits for will not come, or when cancel() is called; the promise carries cancel(). */
  function nextEvent(key, pick, { ms = 0, gone = () => false } = {}) {
    let finish = () => {};
    const p = new Promise((resolve) => {
      let done = false;
      finish = (v) => { if (done) return; done = true; sub.dispose(); clearInterval(poll); if (limit) clearTimeout(limit); resolve(v); };
      const sub = api.onEvent((x) => { if (x && x.key === key) { const v = pick(x.ev); if (v) finish(v); } });
      const poll = setInterval(() => { if (gone()) finish(null); }, pollMs);
      if (poll.unref) poll.unref();
      const limit = ms > 0 ? setTimeout(() => finish(null), ms) : null;
      if (limit && limit.unref) limit.unref();
    });
    p.cancel = () => finish(null);
    return p;
  }

  /* 1. The engines, loaded with or without a window: a reason the run cannot go on, or ''. */
  async function engines(engine) {
    if (typeof api.noWindowLoad !== 'function') return { why: '' };
    let s = api.noWindowLoad() || {};
    if (['waiting', 'none', 'reading'].includes(s.state) && typeof api.loadWithoutWindow === 'function') s = (await api.loadWithoutWindow()) || api.noWindowLoad() || {};
    if (s.state === 'failed') return { why: out('failed', `env-failed: ${s.detail || s.reason || 'the engines could not be loaded with no window'}`) };
    const lacking = s.state === 'loaded' && Array.isArray(s.incomplete) ? s.incomplete.filter((x) => x && x.engine === engine) : [];
    const whole = lacking.find((x) => !x.channel);
    if (whole) return { why: out('failed', `env-incomplete: ${lackOf(whole)}`) };
    return { why: '', channels: lacking };
  }
  const lackOf = (x) => `${x.engine}${x.channel ? ` channel "${x.channel}"` : ''} lacks ${[...(x.missing || []), ...(x.withheld || [])].join(', ') || 'part of its settings'} with no window`;

  /* 2. The conversation, opened in the host when it is not: its record, or a run's answer. */
  async function opened(t) {
    if (archived(t.engine, t.sessionId)) return out('skipped', 'target-gone: its conversation was archived');
    if (closedTemporary(t.engine, t.sessionId)) return out('skipped', 'target-gone: its conversation is temporary and waits to be deleted');
    let rec = api.record(t.key);
    if (rec) return rec;
    try { await api.open(t.sessionId, { engine: t.engine }); } catch (e) {
      const code = e && e.code;
      if (code === 'elsewhere') return out('skipped', `target-busy-elsewhere: ${said(e)}`);
      if (code === 'notConfigured') return out('failed', 'engines-not-loaded: the conversation host has no engines loaded');
      return out('failed', `open-failed: ${said(e)}`);
    }
    rec = api.record(t.key);
    return rec || out('failed', `open-failed: the host opened no conversation ${t.key}`);
  }

  /* 3. Once no turn runs, and the settling time after the last one has passed: the record, or a run's answer. */
  async function idle(key) {
    for (let i = 0; i < 1000; i++) {
      const rec = api.record(key);
      if (!rec) return out('failed', 'not-received: the conversation host let go of the conversation');
      if (rec.status === 'waiting') return out('waiting-approval', `waiting-approval: ${rec.waitingKind === 'question' ? 'it waits for the user to answer its question' : `it waits for the user to approve ${rec.waitingTool || 'a tool'}`}`);
      if (rec.status !== 'working') return { rec };
      const ended = await nextEvent(key, (ev) => ev && ev.type === 'turnEnd', { gone: () => !api.record(key) || api.record(key).status !== 'working' });
      if (!ended && !api.record(key)) return out('failed', 'not-received: the conversation host let go of the conversation');
      if (settleMs > 0) {
        /* A turn that starts meanwhile is waited for again. */
        const started = await nextEvent(key, (ev) => ev && ev.type === 'turnStart', { ms: settleMs });
        if (started) continue;
      }
    }
    return out('failed', 'not-received: the conversation never stopped its turns long enough');
  }

  /* 4. The folder and the permission mode: a run's answer when it is not to be sent, else ''. */
  function folderWhy(task, rec) {
    const cwd = String((task.target && task.target.cwd) || rec.cwd || '');
    if (!cwd) return '';
    let real = '';
    try { real = realpath(cwd); } catch (_) { return out('skipped', `folder-changed: its folder ${cwd} is not there`); }
    const was = task.trust && typeof task.trust.realPath === 'string' ? task.trust.realPath : '';
    if (was && real !== was) return out('skipped', `folder-changed: its folder ${cwd} is ${real} now, not ${was}`);
    let tr = null;
    try { tr = trustOf(cwd); } catch (_) { tr = null; }
    if (tr && tr.state === 'untrusted') return out('skipped', `untrusted: VS Code does not trust its folder ${tr.realPath || real}`);
    return '';
  }
  function permissionWhy(task, rec) {
    const recorded = String((task.permission && task.permission.recorded) || '');
    const nowMode = rec.permission && rec.permission.mode;
    if (!nowMode) return '';
    if (permissionModes.wider(rec.engine, nowMode, recorded)) {
      return out('skipped', `permission-widened: it runs in ${nowMode} now${recorded ? `, which lets more run without asking than ${recorded}, as it was when the task was made` : ', which runs every tool without asking'}`);
    }
    return '';
  }

  /* A task made while its conversation's mode could not be read keeps the one found now. */
  function keep(task, rec) {
    const recorded = String((task.permission && task.permission.recorded) || '');
    if (recorded || !rec || !rec.permission || !rec.permission.mode || typeof opts.onRecorded !== 'function') return;
    try { opts.onRecorded(task, rec.permission.mode); } catch (err) { say(`keeping the permission mode of task ${task.id}: ${said(err)}`); }
  }

  /* 5 and 6. `desc` the engine's description. */
  async function send(task, run, rec, desc) {
    const key = rec.key;
    /* A turn begun since the wait ended: the message would go into it, or wait behind it. */
    const now = api.record(key);
    const behind = !!now && now.status === 'working';
    if (behind && desc.midTurnMessage !== 'queue') return AGAIN;
    const text = `${scheduledPrefix(task.name)}${run.prompt}`;
    const parts = [];
    let mine = false;
    let gap = false;
    /* The turn that runs as the message is sent is not the run's, whose turn comes once that one has ended. */
    let ahead = behind;
    const ended = nextEvent(key, (ev) => {
      if (!ev) return null;
      if (ahead) { if (ev.type === 'turnEnd') ahead = false; return null; }
      if (ev.type === 'userMessage' && typeof ev.text === 'string' && ev.text.replace(/\r\n/g, '\n').startsWith(text.slice(0, text.indexOf('\n') + 1))) { mine = true; return null; }
      if (ev.type === 'turnStart') { mine = true; return null; }
      if (!mine) return null;
      if (ev.type === 'text' && typeof ev.delta === 'string') {
        if (gap && parts.length) parts.push('\n\n');
        gap = false;
        parts.push(ev.delta);
        return null;
      }
      if (ev.type === 'turnEnd') return ev;
      /* Text after a call or a thought is a part of its own: it starts a paragraph. */
      if (ev.type === 'toolCall' || ev.type === 'toolResult' || ev.type === 'reasoning' || ev.type === 'textEnd') gap = true;
      return null;
    }, { gone: () => !api.record(key) });
    let got;
    try { got = await api.deliver(key, text); } catch (e) { got = { outcome: 'failed', reason: said(e) }; }
    const r = got && typeof got === 'object' ? got : {};
    const base = { conversationKey: key };
    if (r.outcome !== 'submitted') {
      /* No turn comes for it: the wait for one ends. */
      ended.cancel();
      if (r.outcome === 'drafted') return out('failed', `drafted: the message waits in its message box in a VS Code window${r.reason ? ` (${r.reason})` : ''}`, base);
      if (r.outcome === 'uncertain') return out('unknown', `uncertain: ${r.reason || 'whether the conversation took the message is not known'}`, base);
      if (r.outcome === 'notReceived' && r.elsewhere) return out('skipped', `target-busy-elsewhere: ${r.reason}`, base);
      if (r.outcome === 'notReceived' && r.waiting) return out('waiting-approval', `waiting-approval: ${r.reason}`, base);
      return out('failed', `not-received: ${r.reason || r.outcome || 'the conversation did not take the message'}`, base);
    }
    say(`task ${task.id}: sent its prompt to ${key}`);
    const end = await ended;
    const reply = parts.join('');
    if (!end) return out('unknown', 'host-let-go: the conversation host let go of the conversation before its turn ended', { ...base, summary: reply });
    /* A mode that could not be read before the message, as a Claude Code conversation's before its program has said, is
       read now: wider pauses the task; else a task made without one keeps it. */
    const after = !(rec.permission && rec.permission.mode) ? api.record(key) : null;
    const widened = after ? permissionWhy(task, after) : '';
    if (after && !widened) keep(task, after);
    if (end.reason === 'error') {
      const e = end.error || {};
      return out('failed', `turn-failed: ${String(e.message || e.kind || 'the turn ended in an error').replace(/\s+/g, ' ').slice(0, 200)}`, { ...base, summary: reply });
    }
    if (widened) return out('done', widened.reason, { ...base, summary: reply });
    return out('done', end.reason === 'aborted' ? 'aborted: the turn was stopped before it ended' : null, { ...base, summary: reply });
  }

  /* How many VS Code windows the host has; none when it does not say. */
  const windowsNow = () => { try { return typeof api.windows === 'function' ? Number(api.windows()) || 0 : 0; } catch (_) { return 0; } };

  return async function dispatch(task, run) {
    const t = task.target || {};
    /* 0. */
    const desc = registry.byId(t.engine);
    if (!desc) return out('skipped', `agent-unknown: ${JSON.stringify(String(t.engine || ''))} is no agent this version of Agent Tower knows`);
    if (!desc.resumesWithoutWindow && windowsNow() === 0) return out('skipped', `no-window: ${desc.label} cannot continue a conversation while no VS Code window is open`);
    const e = await engines(t.engine);
    if (e.why) return e.why;
    const o = await opened(t);
    if (!o || o.outcome) return o;
    const key = o.key;
    const lacking = (e.channels || []).find((x) => x.channel && x.channel === o.channel);
    if (lacking) return out('failed', `env-incomplete: ${lackOf(lacking)}`, { conversationKey: key });
    for (let i = 0; i < TRIES; i++) {
      const w = await idle(key);
      if (w.outcome) return Object.assign(w, { conversationKey: key });
      const rec = w.rec;
      const why = folderWhy(task, rec) || permissionWhy(task, rec);
      if (why) return Object.assign(why, { conversationKey: key });
      keep(task, rec);
      const r = await send(task, run, rec, desc);
      if (r !== AGAIN) return r;
    }
    return out('failed', 'not-received: the conversation never stopped its turns long enough', { conversationKey: key });
  };
}

module.exports = { create, POLL_MS, TRIES };
