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
 * from the engine's name: whether the host can continue the conversation with no window (resumesWithoutWindow) or
 * start a new one (startsWithoutWindow), and what the conversation does with a message that comes during a turn
 * (midTurnMessage).
 *
 * In order, a run:
 *   0. Is skipped, no-window, when no VS Code window is open and the task is kept to one being open: set to run only
 *      while VS Code is open (whenClosed false), or any task once the user chose to run the tasks only so
 *      (opts.onlyWhileOpen()), or the host cannot continue a conversation of its engine without one; agent-unknown for an
 *      engine the registry does not have (the core leaves such a task alone already).
 *   1. Has the engines loaded. A host no window has configured loads them without one (host.js loadWithoutWindow()):
 *      a load that failed is failed, env-failed; one that loaded an engine or a channel short of what it needs
 *      (`incomplete`, engines-config.js loadable()) fails a run of a conversation of that engine or on that channel,
 *      env-incomplete, naming what it lacks.
 *   2. Has the conversation open in the host, opened with the task's engine alone (host.js open() `engine`), so that an
 *      id the router would give another engine, its default among them, is not opened (open-failed): one temporary
 *      with its tab closed and its deletion counting down (closed-temps.js) is gone (skipped, target-gone, which pauses
 *      a task that sends a prompt and gives up a command's results), and so is one its agent says it has no
 *      conversation of as it is opened (the error's `absent`, src/engines/contract.js: Claude Code and Antigravity by
 *      where they keep their conversations, Codex by its app-server's answer, OpenCode by its whole list), whatever the
 *      session table could tell of it; one archived in a window's session list is opened and sent to as any other; one another process
 *      has open (a terminal, Claude Code's own panel) is skipped, target-busy-elsewhere; with no engines it is failed,
 *      engines-not-loaded.
 *   3. Waits while a turn runs, and SETTLE_MS more once it ends, as a wake-up does (src/engines/codex/wakeup.js); one
 *      that waits for the user to approve or answer something is not sent to (waiting-approval).
 *   4. Looks at the folder and the permission mode: a folder whose real path is not there, or is not the one the task
 *      was made for (task.trust.realPath; on Windows compared without regard to case, folder-key.js sameFolder(), as
 *      VS Code gives a drive letter in lower case and the real path has it as the disk keeps it), is folder-changed;
 *      one the windows marked not trusted (trust.js trustOf) is untrusted; a conversation whose permission mode now lets
 *      more run without asking than when the task was made (task.permission.recorded, src/schedules/permission.js) is
 *      permission-widened. Each pauses the task. A task made while the mode could not be read takes the mode the first
 *      run finds (onRecorded), unless that mode runs every tool unasked.
 *   5. Sends the prompt under the scheduled task's first line (chat/src/timer-line.js), which says the schedule sent it,
 *      not the user, answering nothing; what an engine adds to such a message is the host's delivery's (codex-deliver.js
 *      extra(): Codex's turnTrigger agent_tower_schedule). A turn begun since the wait ended is waited for again where
 *      the conversation would take the message into it (midTurnMessage 'steer'), up to TRIES times; where it keeps the
 *      message for a turn of its own ('queue'), the message is sent and the run's turn is the one after the running
 *      one. A message a window answers `drafted` for (one of an earlier build put it in the message box while Claude
 *      Code did not trust the folder there) is failed, drafted; one whose taking is not known is unknown.
 *   6. Waits for the turn to end: failed when it ended in an error, done otherwise, with the turn's reply as the summary
 *      (the core takes its first paragraph and leaves out what looks like a credential). A Claude Code conversation
 *      whose mode could not be read before the message read wider after it pauses the task (permission-widened).
 *      The error is turn-failed with what the agent said, except where macOS held the agent's program back: on macOS,
 *      with no VS Code window open as the prompt was sent, the task's folder one macOS asks the user about before a
 *      program may use it (src/schedules/protected-folder.js), and the turn ended with the agent's program not started
 *      (the error kind notStarted) after START_WAIT_MS or more, or with macOS refusing it (EPERM, "Operation not
 *      permitted"), the run is failed, protected-folder. From a host the LaunchAgent started, macOS asks in the name of
 *      the program the host runs with as the agent's program starts there, and that program waits for the answer;
 *      with nobody at the screen, the agent's own wait for its program runs out first, and that alone would read as
 *      the agent not answering.
 *
 * The message of a task that runs a command, to the conversation it wakes (run.wake true, src/schedules/scheduler.js),
 * goes as a prompt run's does, with three differences: it does not wait for a turn to end (3), but answers skipped,
 * turn-running, for the core to try again once the turn has ended and so give its place to another run meanwhile; it
 * calls run.onHanding() just before the message is handed over (5), which writes that down so that it goes at most once,
 * and does not hand it over when that answers false; and run.onSubmitted() once the conversation has taken it. The
 * folder of the task (its trust) is its command's, so the conversation's is only looked at for being there and trusted.
 * A wake to a new conversation each time goes as a run of a task that starts one does (below), with the same two calls;
 * one not to be handed over lets go of the conversation it started, unsent.
 *
 * A task that starts a new conversation each time (target kind 'new', SPEC) runs so, each run starting one:
 *   0. Is skipped, no-window, when no VS Code window is open and the task is kept to one being open, as above, or the
 *      host cannot start a conversation of its engine without one; agent-unknown as above.
 *   1. Has the engines loaded, as above.
 *   2. Looks at the folder as above (folder-changed, untrusted), and at the conversation the task's latest run started
 *      (run.previousKey): while it still runs (a turn, a wait for the user, work in the background) the run is skipped,
 *      previous-running.
 *   3. Starts the conversation in the task's folder with its engine, model, effort and mode (moduleApi create(), no
 *      tab), and hands its key to the core at once (run.onConversation). The mode and the effort are the values of the
 *      conversation's own mode and effort options: one it starts in otherwise is set as its page's menu sets it, and
 *      one it does not offer fails the run, settings-refused, before anything is sent; the conversation is let go,
 *      unsent.
 *   4. Reads its permission mode: one that runs every tool without asking, which the user did not confirm when making
 *      the task (task.permission.unasked), or one wider than the mode a run of the task found before
 *      (task.permission.recorded), is permission-widened, which pauses the task, the conversation let go unsent; else
 *      the task keeps the mode it found, as above.
 *   5. Sends the prompt and waits for its turn as for an existing conversation (5 and 6 above).
 *   6. Names the conversation the task's name and the day of the run in the task's zone ("Morning triage
 *      2026-12-21"), once the turn has ended, so that its agent's own title for a first message does not come after.
 *
 * One whose new conversations are temporary (target `temporary`) runs so with three more steps, with opts.temps, the
 * host's keeper of those conversations (schedule-temps.js):
 *   0. Fails, temporary-unsupported, for an agent that cannot delete its conversations (registry.js deletes), before
 *      starting anything; for one whose program deletes only from some version on (deletesFrom), also once the engines
 *      are loaded, when the program the host would run is older or its version cannot be read (api.deleteRefusal).
 *   2. Is held back by the conversation the task's latest run started as the keeper says (temps.blocks(): while its
 *      turn runs or it waits for the user, or it is the user's and still runs; never once it is counted down, deleted
 *      or kept), not by its record alone.
 *   3. Hands the conversation to the keeper as soon as it is started (temps.add(): it is registered as temporary then),
 *      and, once the run is over here, tells it whether the prompt went (temps.settled()): one sent nothing is deleted
 *      at once; one sent to is counted down from the end of its turn.
 *
 * opts: api (the module API), temps (schedule-temps.js), settleMs, pollMs (how often a wait looks again at what no event tells), now(), trustOf,
 * closedTemporary(engine, sessionId), realpath(path), onRecorded(task, mode), log,
 * platform and home (the system and the user's home folder, which say whether macOS asks about a folder),
 * onlyWhileOpen() (true once the user chose to run the tasks only while VS Code is open).
 *
 * No editor API here.
 */
const fs = require('fs');
const os = require('os');
const { scheduledPrefix } = require('../../chat/src/timer-line');
const permissionModes = require('../schedules/permission');
const registry = require('../engines/registry');
const { SETTLE_MS } = require('../engines/codex/wakeup');
const { wallOf } = require('../schedules/time');
const { placeOf } = require('../schedules/protected-folder');
const { sameFolder } = require('./folder-key');

const POLL_MS = 5000;
/* How long a program that did not start must have been waited for to be taken for one macOS held back at its prompt:
   the engines' own waits for their programs are 20 s (OpenCode), 30 s (Codex) and 60 s (Claude Code), and a program
   that is missing or quits at once fails in well under this. */
const START_WAIT_MS = 15000;
/* What a program macOS refused a folder to says (errno EPERM). */
const REFUSED = /\bEPERM\b|Operation not permitted/i;
/* How many times a run waits again for a turn begun as it was about to send. */
const TRIES = 20;
/* send()'s answer when a turn began as it was about to send, to a conversation that would take the message into it. */
const AGAIN = Symbol('again');

/* The states of a conversation that still runs: a turn, a wait for the user, work in the background. */
const STILL_RUNS = Object.freeze(['working', 'waiting', 'background']);
/* The reasons of a run whose message the conversation did not take. */
const NOT_TAKEN = Object.freeze(['not-received', 'drafted', 'target-busy-elsewhere', 'waiting-approval', 'uncertain']);
/* The title of the conversation a run starts: the task's name and the day of the run in the task's zone. */
function titleOf(task, at) {
  const w = wallOf(Number(at) || Date.now(), String(task.tz || 'UTC'));
  const pad = (n) => String(n).padStart(2, '0');
  return `${String(task.name || 'Scheduled task').replace(/\s+/g, ' ').trim().slice(0, 100)} ${w.year}-${pad(w.month)}-${pad(w.day)}`;
}

/* A run's answer. */
const out = (outcome, reason, more = {}) => Object.assign({ outcome, reason: reason || null }, more);
const said = (e) => String((e && e.message) || e || '').replace(/\s+/g, ' ').slice(0, 200);

function create(opts = {}) {
  const api = opts.api;
  const now = opts.now || Date.now;
  /* The clock under a name of its own, as send() and settle() each have a `now` of their own. */
  const clock = () => now();
  const settleMs = Number.isFinite(opts.settleMs) ? opts.settleMs : SETTLE_MS;
  const pollMs = Number.isFinite(opts.pollMs) && opts.pollMs > 0 ? opts.pollMs : POLL_MS;
  const say = (l) => { try { if (opts.log) opts.log(`scheduled tasks: ${l}`); } catch (_) { /* not logged */ } };
  const trustOf = opts.trustOf || ((p) => require('./trust').trustOf(p, opts.base ? { base: opts.base } : {}));
  const closedTemporary = opts.closedTemporary || ((engine, id) => require('./closed-temps').closedTemporary(engine, id));
  const realpath = opts.realpath || ((p) => fs.realpathSync.native(p));
  const where = { platform: opts.platform || process.platform, home: opts.home === undefined ? os.homedir() : opts.home };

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
    if (closedTemporary(t.engine, t.sessionId)) return out('skipped', 'target-gone: its conversation is temporary and waits to be deleted');
    let rec = api.record(t.key);
    if (rec) return rec;
    try { await api.open(t.sessionId, { engine: t.engine }); } catch (e) {
      const code = e && e.code;
      /* Its agent has no conversation of that id (src/engines/contract.js `absent`). */
      if (e && e.absent === true) {
        say(`the conversation ${t.key} is gone: ${said(e)}`);
        return out('skipped', `target-gone: ${registry.labelOf(String(t.engine || '')) || 'its agent'} has no such conversation`);
      }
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

  /* 3, for a command's wake: the record once no turn runs, else a run's answer at once. */
  function idleNow(key) {
    const rec = api.record(key);
    if (!rec) return out('failed', 'not-received: the conversation host let go of the conversation');
    if (rec.status === 'waiting') return out('waiting-approval', `waiting-approval: ${rec.waitingKind === 'question' ? 'it waits for the user to answer its question' : `it waits for the user to approve ${rec.waitingTool || 'a tool'}`}`);
    if (rec.status === 'working') return out('skipped', 'turn-running: its conversation is in a turn');
    return { rec };
  }

  /* 4. The folder and the permission mode: a run's answer when it is not to be sent, else ''. */
  function folderWhy(task, rec) {
    const cwd = String((task.target && task.target.cwd) || rec.cwd || '');
    if (!cwd) return '';
    let real = '';
    try { real = realpath(cwd); } catch (_) { return out('skipped', `folder-changed: its folder ${cwd} is not there`); }
    const was = task.trust && typeof task.trust.realPath === 'string' ? task.trust.realPath : '';
    if (was && !sameFolder(real, was, { platform: where.platform })) return out('skipped', `folder-changed: its folder ${cwd} is ${real} now, not ${was}`);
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

  /* 6. Where macOS held back the agent's program of a run sent with no window, `took` ms after it was sent: the
     folder and the place it is in, else ''. */
  function fencedWhy(task, rec, e, took) {
    if (where.platform !== 'darwin' || !e || e.kind !== 'notStarted') return '';
    if (!(took >= START_WAIT_MS || REFUSED.test(String(e.message || '')))) return '';
    const cwd = String((task.target && task.target.cwd) || rec.cwd || '');
    let real = '';
    try { real = cwd ? realpath(cwd) : ''; } catch (_) { real = ''; }
    for (const p of [cwd, rec.cwd, real, task.trust && task.trust.realPath]) {
      const place = typeof p === 'string' && p ? placeOf(p, where) : null;
      if (place) return `${cwd || p} is in ${place.where}`;
    }
    return '';
  }

  /* A task made while its conversation's mode could not be read keeps the one found now. */
  function keep(task, rec) {
    const recorded = String((task.permission && task.permission.recorded) || '');
    if (recorded || !rec || !rec.permission || !rec.permission.mode || typeof opts.onRecorded !== 'function') return;
    try { opts.onRecorded(task, rec.permission.mode); } catch (err) { say(`keeping the permission mode of task ${task.id}: ${said(err)}`); }
  }

  /* 5 and 6. `desc` the engine's description; hooks.handing() just before the message is handed over (false keeps it),
     hooks.submitted() once the conversation has taken it. */
  async function send(task, run, rec, desc, hooks = {}) {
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
    /* Whether a window is there to answer what macOS asks as the program starts, and when it was asked to. */
    const alone = windowsNow() === 0;
    const sentAt = clock();
    if (typeof hooks.handing === 'function') {
      let go = true;
      try { go = hooks.handing() !== false; } catch (_) { go = false; }
      if (!go) { ended.cancel(); return out('skipped', 'host-stopped: it was not to be sent any more', { conversationKey: key }); }
    }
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
    if (typeof hooks.submitted === 'function') { try { hooks.submitted(); } catch (_) { /* told already */ } }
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
      const msg = String(e.message || e.kind || 'the turn ended in an error').replace(/\s+/g, ' ').slice(0, 200);
      const fenced = alone ? fencedWhy(task, rec, e, clock() - sentAt) : '';
      /* Refused, what the program printed as it ended (the tail of a crash) says nothing a reader can follow: the
         reason says it in a sentence. Timed out, the agent's own words say what it waited for. */
      const detail = REFUSED.test(String(e.message || '')) ? 'macOS did not let the agent\'s program use the folder (EPERM)' : msg;
      if (fenced) return out('failed', `protected-folder: ${fenced}; ${detail}`, { ...base, summary: reply });
      return out('failed', `turn-failed: ${msg}`, { ...base, summary: reply });
    }
    if (widened) return out('done', widened.reason, { ...base, summary: reply });
    return out('done', end.reason === 'aborted' ? 'aborted: the turn was stopped before it ended' : null, { ...base, summary: reply });
  }

  /* How many VS Code windows the host has; none when it does not say. */
  const windowsNow = () => { try { return typeof api.windows === 'function' ? Number(api.windows()) || 0 : 0; } catch (_) { return 0; } };

  /* 3. The value `value` of option `id` set on new conversation `key`: '' once it has it, else a run's answer. */
  async function settle(key, id, value) {
    const offered = () => (typeof api.options === 'function' ? api.options(key) : []).find((o) => o.id === id) || null;
    const o = offered();
    if (o && o.value === value) return '';
    const what = id === 'mode' ? 'mode' : id;
    if (!o || !o.values.some((v) => v.value === value && !v.disabledBy)) return out('failed', `settings-refused: its new conversation does not offer the ${what} "${value}" now`, { conversationKey: key });
    const r = typeof api.setOption === 'function' ? await api.setOption(key, id, value) : { outcome: 'refused', reason: 'the host cannot change it' };
    const now = offered();
    if (r.outcome !== 'set' || !now || now.value !== value) return out('failed', `settings-refused: the ${what} "${value}" was not set on its new conversation${r.reason ? ` (${r.reason})` : ''}`, { conversationKey: key });
    return '';
  }
  /* 4. For a new conversation: what the task allows it to run unasked. */
  function newPermissionWhy(task, rec) {
    const nowMode = rec.permission && rec.permission.mode;
    if (!nowMode) return '';
    const recorded = String((task.permission && task.permission.recorded) || '');
    const confirmed = !!(task.permission && task.permission.unasked === true);
    if (!recorded && confirmed) return '';
    if (permissionModes.wider(rec.engine, nowMode, recorded)) {
      return out('skipped', `permission-widened: its new conversation runs in ${nowMode}${recorded ? `, which lets more run without asking than ${recorded}, as its runs found before` : ', which runs every tool without asking, and that was not confirmed for the task'}`);
    }
    return '';
  }
  /* Lets go of a conversation a run started and sent nothing. */
  const letGo = (key) => { try { if (typeof api.close === 'function') api.close(key, {}); } catch (_) { /* let go already */ } };

  /* A run of a task that starts a new conversation (above). */
  async function startNew(task, run, desc) {
    const t = task.target;
    if (!desc.startsWithoutWindow && windowsNow() === 0) return out('skipped', `no-window: ${desc.label} cannot start a conversation while no VS Code window is open`);
    const temp = t.temporary === true;
    if (temp && !desc.deletes) return out('failed', `temporary-unsupported: ${desc.label} cannot start temporary conversations`);
    const temps = temp && opts.temps ? opts.temps : null;
    const e = await engines(t.engine);
    if (e.why) return e.why;
    /* One whose program deletes only from some version on (registry.js deletesFrom), as agy from 1.5.19: the one the host
       would run says now, once the engines are loaded. */
    if (temp && desc.deletesFrom) {
      let why = '';
      try { why = typeof api.deleteRefusal === 'function' ? String((await api.deleteRefusal(t.engine)) || '') : registry.deleteRefusal(t.engine, null); } catch (err) { why = said(err); }
      /* The run's line reads "its agent cannot start temporary conversations (<why>)" (src/scheduled-tasks/words.js). */
      if (why) return out('failed', `temporary-unsupported: ${why}`);
    }
    let dir = false;
    try { dir = fs.statSync(t.cwd).isDirectory(); } catch (_) { dir = false; }
    if (!dir) return out('skipped', `folder-changed: its folder ${t.cwd} is not there`);
    const fw = folderWhy(task, { cwd: t.cwd });
    if (fw) return fw;
    const prev = String(run.previousKey || '');
    const before = prev ? api.record(prev) : null;
    /* The keeper's word on a temporary one, else its record's. */
    let held = null;
    try { held = prev && opts.temps && typeof opts.temps.blocks === 'function' ? opts.temps.blocks(prev) : null; } catch (_) { held = null; }
    if (held === true || (held !== false && before && STILL_RUNS.includes(before.state))) return out('skipped', `previous-running: the conversation its latest run started (${prev}) still runs`);
    const st = t.settings || {};
    let made;
    try {
      made = await api.create(t.cwd, Object.assign({ engine: t.engine }, st.model ? { model: st.model } : {}, st.effort ? { effort: st.effort } : {}, st.permissionMode ? { permissionMode: st.permissionMode } : {}));
    } catch (err) {
      if (err && err.code === 'notConfigured') return out('failed', 'engines-not-loaded: the conversation host has no engines loaded');
      return out('failed', `start-failed: ${said(err)}`);
    }
    const key = made.key;
    if (temps) { try { temps.add(task, run, { key, id: String(made.id || key.slice(key.indexOf(':') + 1)), engine: String(made.engine || t.engine), cwd: t.cwd }); } catch (err) { say(`task ${task.id}: keeping ${key} as temporary: ${said(err)}`); } }
    if (typeof run.onConversation === 'function') { try { run.onConversation(key); } catch (_) { /* the core's own */ } }
    say(`task ${task.id}: started ${key} in ${t.cwd}${temps ? ', a temporary conversation' : ''}`);
    let sent = false;
    try { return await sendNew(task, run, desc, e, t, key, () => { sent = true; }); } finally {
      if (temps) { try { temps.settled(key, { sent }); } catch (err) { say(`task ${task.id}: settling ${key}: ${said(err)}`); } }
    }
  }
  /* The rest of a run that started conversation `key`, from its settings on. */
  async function sendNew(task, run, desc, e, t, key, submitted) {
    const st = t.settings || {};
    const lacking = (e.channels || []).find((x) => x.channel && x.channel === ((api.record(key) || {}).channel || ''));
    if (lacking) { letGo(key); return out('failed', `env-incomplete: ${lackOf(lacking)}`, { conversationKey: key }); }
    for (const [id, value] of [['mode', String(st.permissionMode || '')], ['effort', String(st.effort || '')]]) {
      if (!value) continue;
      const why = await settle(key, id, value);
      if (why) { letGo(key); return why; }
    }
    const rec = api.record(key);
    if (!rec) return out('failed', `start-failed: the host has no conversation ${key}`, { conversationKey: key });
    const pw = newPermissionWhy(task, rec);
    if (pw) { letGo(key); return Object.assign(pw, { conversationKey: key }); }
    keep(task, rec);
    /* A command's wake writes down when it hands the message over, and when the conversation took it. */
    const wake = run.wake === true;
    const hooks = { submitted: () => { submitted(); if (wake && typeof run.onSubmitted === 'function') run.onSubmitted(); }, ...(wake ? { handing: run.onHanding } : {}) };
    const r = await send(task, run, rec, Object.assign({}, desc, { midTurnMessage: 'queue' }), hooks);
    if (r === AGAIN) return out('failed', 'not-received: its new conversation began a turn of its own', { conversationKey: key });
    if (wake && String(r.reason || '').split(':')[0].trim() === 'host-stopped') { letGo(key); return r; }
    if (!NOT_TAKEN.includes(String(r.reason || '').split(':')[0].trim())) {
      try {
        const named = typeof api.rename === 'function' ? await api.rename(key, titleOf(task, run.slot), { by: 'user' }) : null;
        if (named && named.outcome !== 'done') say(`task ${task.id}: ${key} keeps its own title: ${named.reason || named.outcome}`);
      } catch (err) { say(`task ${task.id}: naming ${key}: ${said(err)}`); }
    }
    return r;
  }

  /* Why a run waits for a VS Code window although its agent could go on without one, or '': the task is set to run only
     while VS Code is open, or the user chose that for every task. */
  function keptToWindows(task) {
    if (task.whenClosed === false) return 'the task runs only while VS Code is open';
    let only = false;
    try { only = typeof opts.onlyWhileOpen === 'function' && opts.onlyWhileOpen() === true; } catch (_) { only = false; }
    return only ? 'the scheduled tasks run only while VS Code is open, as the user chose' : '';
  }

  return async function dispatch(task, run) {
    const t = task.target || {};
    /* 0. */
    const desc = registry.byId(t.engine);
    if (!desc) return out('skipped', `agent-unknown: ${JSON.stringify(String(t.engine || ''))} is no agent this version of Agent Tower knows`);
    const kept = keptToWindows(task);
    if (kept && windowsNow() === 0) return out('skipped', `no-window: ${kept}`);
    if (t.kind === 'new') return startNew(task, run, desc);
    if (!desc.resumesWithoutWindow && windowsNow() === 0) return out('skipped', `no-window: ${desc.label} cannot continue a conversation while no VS Code window is open`);
    const e = await engines(t.engine);
    if (e.why) return e.why;
    const o = await opened(t);
    if (!o || o.outcome) return o;
    const key = o.key;
    const lacking = (e.channels || []).find((x) => x.channel && x.channel === o.channel);
    if (lacking) return out('failed', `env-incomplete: ${lackOf(lacking)}`, { conversationKey: key });
    /* A command's wake writes down when it hands the message over, and when the conversation took it. */
    const hooks = run.wake === true ? { handing: run.onHanding, submitted: run.onSubmitted } : {};
    for (let i = 0; i < TRIES; i++) {
      const w = run.wake === true ? idleNow(key) : await idle(key);
      if (w.outcome) return Object.assign(w, { conversationKey: key });
      const rec = w.rec;
      const why = folderWhy(task, rec) || permissionWhy(task, rec);
      if (why) return Object.assign(why, { conversationKey: key });
      keep(task, rec);
      const r = await send(task, run, rec, desc, hooks);
      if (r !== AGAIN) return r;
    }
    return out('failed', 'not-received: the conversation never stopped its turns long enough', { conversationKey: key });
  };
}

module.exports = { create, titleOf, POLL_MS, TRIES };
