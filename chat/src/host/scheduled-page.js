// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The scheduled tasks on a chat page, every agent's alike, as Agent Tower's core has them for this window (src/host.js
 * scheduledTasks, handed here as core.scheduledTasks; src/scheduled-tasks/page.js says what each part holds): the tasks
 * that send their prompt to the page's conversation, which its agent map lists (agent-map.js, through the panel's
 * `schedules` option), and whether the map shows their section, with the tasks that wait for the user's approval, which
 * the page draws in a card over its message box (media/scheduled-tasks.js).
 *
 *   keyOf(engine, sessionId)   the conversation's key as a task's target names it, `<engine>:<session id>`: an OpenCode
 *                              conversation's with engine 'opencode'; '' without a session id
 *   mapPart(tasks, key)        the panel's `schedules` option, { schedules(), act(entry, action), onDidChange(fn) }:
 *                              the tasks of conversation `key`, and a card's button done for the task's revision;
 *                              undefined without the core's scheduledTasks or a key
 *   page(tasks, { key, post, webview })
 *                              posts MESSAGE { on, asks } to the page each time it changes, at once when the section
 *                              shows, and again once the page has loaded ('ready' from webview). The page's NEW_TASK
 *                              opens the form for this conversation; its ANSWER { id, revision, answer } answers the card
 *                              of task `id` with 'approve' or 'reject' for that revision, once the page has been shown a
 *                              card for that task, and the page gets ANSWERED { id, ok }. Returns the function that stops
 *                              listening.
 *   alarms(tasks, { engineOf })
 *                              the conversations a scheduled task will send to, as the core names them (tasks.targets(),
 *                              which src/scheduled-tasks/alarms.js decides), for the alarm clock before their tab titles:
 *                              is(id) for conversation `id`, of the engine engineOf(id) gives, or of any engine while it
 *                              gives none; onDidChange(fn) fires once they changed, which follows each change the core
 *                              tells; dispose(). Without the core's targets() no conversation has it.
 */
const MESSAGE = 'scheduling';
const NEW_TASK = 'scheduleTask';
const ANSWER = 'taskAnswer';
const ANSWERED = 'taskAnswered';
/* The message type the page posts once it has loaded (chat/media/chat.js). */
const PAGE_READY = 'ready';
const ANSWERS = Object.freeze(['approve', 'reject']);

function keyOf(engine, sessionId) {
  const id = typeof sessionId === 'string' ? sessionId : '';
  return id ? `${typeof engine === 'string' && engine ? engine : 'opencode'}:${id}` : '';
}

const usable = (tasks) => !!tasks && typeof tasks === 'object' && typeof tasks.of === 'function';
/* What the core says the page of conversation `key` shows, or null. */
const read = (tasks, key) => {
  try { const p = tasks.of(key); return p && typeof p === 'object' ? p : null; } catch (_) { return null; }
};
const listen = (tasks, fn) => {
  try { return typeof tasks.onDidChange === 'function' ? tasks.onDidChange(fn) : null; } catch (_) { return null; }
};

function mapPart(tasks, key) {
  if (!usable(tasks) || typeof key !== 'string' || !key) return undefined;
  return {
    schedules: () => { const p = read(tasks, key); return p && Array.isArray(p.tasks) ? p.tasks : []; },
    act: (entry, action) => Promise.resolve().then(() => tasks.act(String((entry && entry.id) || ''), action, entry && entry.revision)),
    onDidChange: (fn) => listen(tasks, fn) || { dispose() {} },
  };
}

function page(tasks, { key, post, webview } = {}) {
  if (!usable(tasks) || typeof key !== 'string' || !key) return () => {};
  const now = () => {
    const p = read(tasks, key);
    return { on: !!p && p.on === true, asks: p && Array.isArray(p.asks) ? p.asks : [] };
  };
  let said = JSON.stringify(now());
  const say = (force) => {
    const v = now();
    const k = JSON.stringify(v);
    if (!force && k === said) return;
    said = k;
    try { post({ type: MESSAGE, ...v }); } catch (_) { /* the page has gone */ }
  };
  if (now().on) say(true);
  const subs = [];
  const heard = listen(tasks, () => say(false));
  if (heard) subs.push(heard);
  try {
    if (webview && typeof webview.onDidReceiveMessage === 'function') {
      subs.push(webview.onDidReceiveMessage((m) => {
        if (!m || typeof m !== 'object') return;
        if (m.type === PAGE_READY) { say(true); return; }
        if (m.type === NEW_TASK) {
          try { if (typeof tasks.schedule === 'function') tasks.schedule(key); } catch (_) { /* the core says what failed */ }
          return;
        }
        if (m.type !== ANSWER || typeof m.id !== 'string' || !Number.isInteger(m.revision) || !ANSWERS.includes(m.answer)) return;
        if (!now().asks.some((a) => a && a.id === m.id)) return;
        const id = m.id;
        Promise.resolve().then(() => tasks.act(id, m.answer, m.revision)).then((ok) => ok === true, () => false).then((ok) => {
          try { post({ type: ANSWERED, id, ok }); } catch (_) { /* the page has gone */ }
        });
      }));
    }
  } catch (_) { /* the page has gone */ }
  return () => { for (const s of subs.splice(0)) if (s && typeof s.dispose === 'function') { try { s.dispose(); } catch (_) { /* gone */ } } };
}

function alarms(tasks, { engineOf = () => '' } = {}) {
  const can = !!tasks && typeof tasks === 'object' && typeof tasks.targets === 'function';
  const read = () => {
    try { const v = can ? tasks.targets() : []; return Array.isArray(v) ? v.filter((k) => typeof k === 'string' && k.indexOf(':') > 0) : []; } catch (_) { return []; }
  };
  let keys = new Set(read());
  let sig = [...keys].sort().join('\n');
  const heard = new Set();
  const sub = can ? listen(tasks, () => {
    const now = read();
    const s = [...now].sort().join('\n');
    if (s === sig) return;
    sig = s;
    keys = new Set(now);
    for (const fn of [...heard]) { try { fn(); } catch (_) { /* the others still run */ } }
  }) : null;
  return {
    is(id) {
      if (typeof id !== 'string' || !id || !keys.size) return false;
      let engine = '';
      try { engine = String(engineOf(id) || ''); } catch (_) { engine = ''; }
      if (engine) return keys.has(keyOf(engine, id));
      for (const k of keys) if (k.slice(k.indexOf(':') + 1) === id) return true;
      return false;
    },
    onDidChange(fn) {
      if (typeof fn !== 'function') return { dispose() {} };
      heard.add(fn);
      return { dispose: () => { heard.delete(fn); } };
    },
    dispose() {
      heard.clear();
      if (sub && typeof sub.dispose === 'function') { try { sub.dispose(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { keyOf, mapPart, page, alarms, MESSAGE, NEW_TASK, ANSWER, ANSWERED, ANSWERS };
