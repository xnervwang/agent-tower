// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's chat tab gives its agent map (src/host/agent-map.js) beyond what the session manager has:
 * the panel options (src/ui/chat-panel.js) `detached`, `stop` and `mapExtras`, all from the conversation and its engine
 * (src/engines/codex/: background.js, goals.js, wakeup.js), never from OpenCode's /proc scan.
 *
 *   detached   the conversation's detached(): the commands that left Codex and its `codex exec`s, which carry the
 *              conversation's CODEX_THREAD_ID
 *   stop       a command Codex still runs after its turn goes to stopBackground(id); a detached command, a
 *              `codex exec` or a `claude -p` worker to stopDetached({ pid, startedAt }), which checks the process is still
 *              the one found; a `claude --bg` session to stopDetached({ pid, job }), which runs `claude stop <job>`
 *   mapExtras  the goal (goal(), and its Pause, Resume and Clear), the wake-up (the engine's wakeups(id) and
 *              removeWakeup(id)), its subagents (subagents(), every one Codex has not archived, with its nickname and
 *              dot), and their changes: onGoal, onDidChangeWakeups, onDidChangeSubagents, and onDidChangeLeftRunning,
 *              after which the panel looks for the detached work again
 *
 * Each is left out when the conversation or the engine does not have what it needs, as with an older Codex engine.
 */

const GOAL_METHODS = Object.freeze({ pause: 'pauseGoal', resume: 'resumeGoal', clear: 'clearGoal' });
const NO_STOP = 'It cannot be stopped from here.';

const has = (o, name) => !!o && typeof o[name] === 'function';
const toOff = (d) => () => {
  try { if (typeof d === 'function') d(); else if (d && typeof d.dispose === 'function') d.dispose(); } catch (_) { /* gone */ }
};

/* `conversation` is the chat tab's Conversation, `engine` the Codex engine (backend.engine('codex')) or null. `unread`,
   when given, says which sub-agents have a reply nobody has read, as Codex Plus marks them with an envelope:
   { of(ids) -> the ids of those, onDidChange(fn) -> { dispose } }, Agent Tower's session list's (src/host.js
   unreadOf). Null for a conversation of another engine. */
function codexMap({ conversation: conv, engine = null, unread = null } = {}) {
  if (!conv || conv.engine !== 'codex') return null;
  const id = String(conv.id || '');
  /* The engine names a conversation by its thread id, which the scan of /proc reads in lower case. */
  const mine = (ev) => !ev || !ev.sessionId || String(ev.sessionId).toLowerCase() === id.toLowerCase();
  const stopsCommands = has(conv, 'stopBackground');
  const stopsProcesses = has(conv, 'stopDetached');

  /* A `claude -p` worker the conversation started (kind claudeWorker) goes to stopDetached({ pid, startedAt }), which
     checks the process is still the one found; a busy `claude --bg` session (kind claudeBg) to stopDetached({ pid, job }),
     which runs `claude stop <job>`; a session without its job cannot be told apart and is not stopped. */
  async function stopClaude(e) {
    if (!stopsProcesses || (e.kind === 'claudeBg' && !e.job)) return { ok: false, said: NO_STOP };
    const r = e.kind === 'claudeBg' ? await conv.stopDetached({ pid: Number(e.pid) || 0, job: String(e.job) })
      : await conv.stopDetached({ pid: Number(e.pid) || 0, startedAt: Number(e.startMs) || 0 });
    return { ok: !!(r && r.ok === true), said: String((r && r.said) || '') };
  }

  async function stop(entry) {
    const e = entry && typeof entry === 'object' ? entry : {};
    let r = null;
    if (e.kind === 'claudeWorker' || e.kind === 'claudeBg') return stopClaude(e);
    if (e.kind === 'command' && stopsCommands) r = await conv.stopBackground(String(e.id || ''));
    else if ((e.kind === 'detached' || e.kind === 'codexExec' || e.kind === 'worker') && stopsProcesses) r = await conv.stopDetached({ pid: Number(e.pid) || 0, startedAt: Number(e.startMs) || 0 });
    else if (e.kind === 'session' && stopsProcesses && e.job) r = await conv.stopDetached({ pid: Number(e.pid) || 0, job: String(e.job) });
    else return { ok: false, said: NO_STOP };
    return { ok: !!(r && r.ok === true), said: String((r && r.said) || '') };
  }

  /* The sub-agents the map last listed, and which of them it showed unread. */
  let listed = [];
  let shown = '';
  const unreadNow = () => {
    if (!listed.length || !unread || typeof unread.of !== 'function') return [];
    try { const r = unread.of(listed); return Array.isArray(r) ? r : []; } catch (_) { return []; }
  };

  const mapExtras = {
    engine: stopsCommands || stopsProcesses,
    goal: has(conv, 'goal') ? () => conv.goal() : undefined,
    subagents: has(conv, 'subagents') ? () => {
      /* Each one with `unseen` where the session list has a reply of it nobody has read. */
      const mark = (list) => {
        const all = Array.isArray(list) ? list : [];
        listed = all.map((x) => String((x && x.id) || '')).filter(Boolean);
        const set = new Set(unreadNow());
        shown = [...set].sort().join('\n');
        return all.map((x) => (x && set.has(String(x.id)) ? { ...x, unseen: true } : x));
      };
      const r = conv.subagents();
      return r && typeof r.then === 'function' ? r.then(mark) : mark(r);
    } : undefined,
    /* An engine in the conversation host answers with a promise. */
    wakeups: has(engine, 'wakeups') ? () => {
      const own = (l) => (Array.isArray(l) ? l : []).filter((w) => w && mine(w));
      const r = engine.wakeups(id);
      return r && typeof r.then === 'function' ? r.then(own) : own(r);
    } : undefined,
    act(entry, action) {
      if (entry && entry.kind === 'goal' && GOAL_METHODS[action] && has(conv, GOAL_METHODS[action])) return conv[GOAL_METHODS[action]]();
      if (entry && entry.kind === 'wakeup' && action === 'remove') {
        if (has(conv, 'removeWakeup')) return conv.removeWakeup();
        if (has(engine, 'removeWakeup')) return engine.removeWakeup(id);
      }
      return Promise.reject(new Error('This Codex cannot do that from here.'));
    },
    onDidChange(fn) {
      const offs = [];
      if (has(conv, 'onGoal')) offs.push(toOff(conv.onGoal(() => fn())));
      if (has(engine, 'onDidChangeWakeups')) offs.push(toOff(engine.onDidChangeWakeups((ev) => { if (mine(ev)) fn(); })));
      if (has(engine, 'onDidChangeSubagents')) offs.push(toOff(engine.onDidChangeSubagents((ev) => { if (mine(ev)) fn(); })));
      if (has(engine, 'onDidChangeLeftRunning')) offs.push(toOff(engine.onDidChangeLeftRunning((ev) => { if (mine(ev)) fn('work'); })));
      /* The session list changes often; the map is read again only when the sub-agents it last listed changed which are
         unread. */
      if (has(unread, 'onDidChange')) offs.push(toOff(unread.onDidChange(() => { if (listed.length && [...unreadNow()].sort().join('\n') !== shown) fn(); })));
      return { dispose: () => { for (const off of offs.splice(0)) off(); } };
    },
  };
  return {
    detached: has(conv, 'detached') ? () => conv.detached() : undefined,
    stop: mapExtras.engine ? stop : undefined,
    mapExtras,
  };
}

module.exports = { codexMap, GOAL_METHODS };
