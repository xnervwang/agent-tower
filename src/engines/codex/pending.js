// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation still waits for once its turn is over, sent as `pending` events (src/engines/contract.js,
 * "In the conversation host"): its wake-up (wakeup.js) while a window shows it, the only time one is sent, so that a
 * conversation no window shows is not kept open for its wake-up alone; an active goal, which Codex goes on working
 * toward by itself while the conversation is loaded (goals.js); the commands still running in Codex's background
 * terminals; and its sub-agents that still run, whose turns end with its app-server (subagentsOf()). The
 * list is sent after each turn and again whenever it changes; the host closes an idle conversation only once it is
 * empty. A change of the goal (paused, cleared, achieved, stopped by Codex) or of the conversation's wake-up (set,
 * cleared, sent, or a window coming to show it or no longer showing it) reads the list again at once, so that an idle
 * conversation does not go on showing work left for it. Another part of the engine may add items of its own by
 * giving pending(id), an array of PendingItems.
 */

const { unstarted, notLoaded } = require('./unstarted');

/* How often the list is read again while a conversation is open and idle, to catch a change no event announces. */
const CHECK_MS = 10000;
const LABEL_MAX = 80;

const firstLine = (text) => {
  const line = String(text || '').split('\n').map((l) => l.trim()).find(Boolean) || '';
  return line.length > LABEL_MAX ? `${line.slice(0, LABEL_MAX - 1)}…` : line;
};

/* The commands still running in `conv`'s background terminals, [] when Codex does not say. One whose first turn has
   not started runs none, and Codex is not asked (unstarted.js). */
async function commandsOf(conv, log) {
  const s = conv._server;
  /* An app-server that has exited runs no commands of it any more. */
  if (!s || typeof s.request !== 'function' || s.exited || unstarted(conv)) return [];
  try {
    const r = await s.request('thread/backgroundTerminals/list', { threadId: conv.id });
    return ((r && r.data) || []).map((t) => ({ kind: 'command', label: firstLine(t && t.command) || 'a command' }));
  } catch (e) {
    if (!notLoaded(e)) log(`thread/backgroundTerminals/list of ${conv.id}: ${e.message}`);
    return [];
  }
}

/* The sub-agents of `conv` that still run, as its events say (conversation.js _subagentsRunning), each checked against
   what Codex lists of them: one Codex lists as no longer active is dropped (_subagentEnded); one it does not list, or a
   list that cannot be read, is kept. Their turns run in the conversation's app-server, which the host must not stop. */
async function subagentsOf(conv, api) {
  const running = typeof conv._subagentsRunning === 'function' ? conv._subagentsRunning() : [];
  if (!running.length) return [];
  const s = conv._server;
  if (!s || s.exited) return [];
  let listed = null;
  try { listed = typeof api.subAgentThreadsOf === 'function' ? await api.subAgentThreadsOf(s, conv.id) : null; } catch (_) { listed = null; }
  const out = [];
  for (const r of running) {
    const t = Array.isArray(listed) ? listed.find((x) => x.id === r.id) : null;
    if (t && !t.running) { if (typeof conv._subagentEnded === 'function') conv._subagentEnded(r.id); continue; }
    out.push({ kind: 'subagent', label: firstLine(r.title || (t && t.title)) || 'a subagent' });
  }
  return out;
}

function create(api) {
  const engineOf = () => Object.assign({}, ...api.features.map((f) => f.engine || {}));
  async function itemsOf(conv) {
    const items = [];
    const eng = engineOf();
    try {
      for (const w of typeof eng.wakeups === 'function' ? eng.wakeups(conv.id) || [] : []) {
        if (w.open === false) continue;
        items.push({ kind: 'wakeUp', ...(w.nextAt > 0 ? { until: w.nextAt } : {}), label: firstLine(w.prompt) || 'a wake-up', prompt: String(w.prompt || ''), firedAt: Number(w.firedAt) || 0, armed: w.armed === true });
      }
    } catch (e) { api.log(`pending wake-ups of ${conv.id}: ${e.message}`); }
    try {
      const g = typeof conv.goal === 'function' ? conv.goal() : null;
      if (g && g.status === 'active') items.push({ kind: 'goal', label: firstLine(g.objective) || 'a goal' });
    } catch (e) { api.log(`pending goal of ${conv.id}: ${e.message}`); }
    items.push(...await commandsOf(conv, api.log));
    items.push(...await subagentsOf(conv, api));
    for (const f of api.features) {
      if (typeof f.pending !== 'function') continue;
      try { for (const it of f.pending(conv.id) || []) if (it && it.kind && it.label) items.push(it); } catch (e) { api.log(`pending: ${e.message}`); }
    }
    return items;
  }
  return {
    conversation(conv) {
      let last = null;
      let timer = null;
      let busy = false;
      /* A look asked for while one runs, which may have read what it waits for before the change that asked. */
      let again = false;
      const check = async () => {
        if (typeof conv._isDisposed === 'function' && conv._isDisposed()) { clearInterval(timer); off(); if (woken) woken.dispose(); woken = null; return; }
        if (busy) { again = true; return; }
        if ((conv.status !== 'idle' && conv.turnRunning !== false) || typeof conv._emit !== 'function') return;
        busy = true;
        try {
          const items = await itemsOf(conv);
          const key = JSON.stringify(items);
          if (key !== last && (conv.status === 'idle' || conv.turnRunning === false)) { last = key; conv._emit({ type: 'pending', items }); }
        } finally { busy = false; }
        if (again) { again = false; await check(); }
      };
      const off = conv.on((ev) => {
        if (ev.type === 'turnEnd' || ev.type === 'goal') setImmediate(() => { check().catch(() => {}); });
        if (ev.type === 'turnStart') last = null;
      });
      let woken = null;
      const eng = engineOf();
      if (typeof eng.onDidChangeWakeups === 'function') {
        try { woken = eng.onDidChangeWakeups((ev) => { if (ev && ev.sessionId === conv.id) setImmediate(() => { check().catch(() => {}); }); }); } catch (_) { woken = null; }
      }
      timer = setInterval(() => { check().catch(() => {}); }, Number(api.ctx.pendingCheckMs) > 0 ? Number(api.ctx.pendingCheckMs) : CHECK_MS);
      if (timer.unref) timer.unref();
      return {
        /* What it waits for now, as the next pending event would list it. */
        pendingItems: () => itemsOf(conv),
      };
    },
  };
}

module.exports = { create, CHECK_MS };
