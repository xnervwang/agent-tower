// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The commands each open conversation's sub-agents run, counted as background work of the conversation itself, as the
 * conversation's background pill counts them ("1 agent · 1 terminal") and its agent map lists them, and stopped with
 * its own.
 *
 * Its sub-agents are all its descendants, at any depth, finished ones too: the ones its subagent events name (its
 * turns' subAgentActivity items), the ones a descendant's subAgentActivity item names, and, for a conversation that
 * already had turns when it was opened, the ones Codex lists under it (thread/list with ancestorThreadId). Codex sends
 * this window every notification of a sub-agent's thread, though no thread/started of it. A command a descendant runs
 * through Codex's unified exec (an item of source unifiedExecStartup) counts from its item/started to its
 * item/completed, whether the descendant's turn still runs or is over: Codex completes the item when the process exits
 * or is stopped. thread/backgroundTerminals/list of a descendant gives the same commands, during its turn and after
 * it; it is read when the conversation is opened and each time the conversation is checked (its checkBackground()),
 * for the descendants that have commands or a turn running, so that a command whose end did not come here, and one
 * started before this window knew of its descendant, are settled.
 *
 * Each such command is a `background` event of the conversation, with an id of its own, `subagent:<thread>:<item>`,
 * which names no call the conversation drew, and `subagent`, { childId, title } of the descendant that runs it. Through
 * the conversation (conversation.js, _familyWork): backgroundWork() lists them too, each with `threadId` and
 * `subagent`; stopBackground(id) stops one with thread/backgroundTerminals/terminate on its descendant's thread; and
 * stopAllBackground(), which the page's "Stop all background terminals" and the stop of the background conversations
 * (stop-left.js) call, stops them all with thread/backgroundTerminals/clean of each descendant that runs any, besides
 * the conversation's own.
 *
 * For the other parts: kinOf(id) gives the descendants of open conversation `id` (for the commands that left Codex,
 * background.js), hasWork(thread) whether a descendant runs such a command (for its dot, subagents.js).
 */
const { scriptOf } = require('./conversation');
const { sessionInfoOf, agentNameOf } = require('./mapper');
const { DESCENDANT_SOURCES } = require('./session-list');
const { notLoaded } = require('./unstarted');

const PREFIX = 'subagent:';
/* Descendants of a conversation followed at most, commands of each conversation kept at most, and how many ends are
   remembered so that a list read before an end does not bring the command back. */
const KIN_MAX = 500;
const WORK_MAX = 100;
const ENDED_KEPT = 200;
/* Descendants whose terminals one check reads at most, newest first; pages of each list and of the descendants. */
const READ_MAX = 20;
const TERMINAL_PAGES = 5;
const KIN_PAGES = 2;
const KIN_LIMIT = 100;
const UNKNOWN_METHOD = /unknown (?:method|variant)|method not found/i;
const unknownMethod = (e) => !!e && (e.code === -32601 || UNKNOWN_METHOD.test(String(e.message || '')));
const posMs = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);
const keyOf = (thread, item) => `${PREFIX}${thread}:${item}`;

/* ctx.now() may stand in for Date.now(), for the checks. */
function create(api) {
  const ctx = api.ctx || {};
  const now = typeof ctx.now === 'function' ? ctx.now : Date.now;
  /* Per open conversation: { conv, kin: Map(thread -> { title, active, seenMs }), work: Map(key -> command), ended }. */
  const roots = new Map();
  /* The app-servers that answered that they have no thread/backgroundTerminals/list. */
  const noTerminals = new WeakSet();

  const live = (r) => roots.get(String(r.conv.id)) === r && !(typeof r.conv._isDisposed === 'function' && r.conv._isDisposed());
  const emit = (r, ev) => { if (live(r) && typeof r.conv._emit === 'function') r.conv._emit(ev); };
  const eventOf = (r, e, status) => ({ type: 'background', id: e.key, kind: 'shell', title: e.command, status, at: status === 'running' ? e.startedMs : now(),
    subagent: { childId: e.thread, title: (r.kin.get(e.thread) || {}).title || '' } });

  function adopt(r, thread, title = '') {
    const t = String(thread || '');
    if (!t || t === String(r.conv.id)) return null;
    let k = r.kin.get(t);
    if (!k) {
      if (r.kin.size >= KIN_MAX) r.kin.delete(r.kin.keys().next().value);
      k = { title: '', active: false, seenMs: now() };
      r.kin.set(t, k);
    }
    if (title) k.title = String(title);
    return k;
  }
  function add(r, e) {
    if (r.work.has(e.key) || r.ended.has(e.key)) return;
    if (r.work.size >= WORK_MAX) return;
    r.work.set(e.key, e);
    emit(r, eventOf(r, e, 'running'));
  }
  function end(r, key) {
    const e = r.work.get(key);
    r.ended.delete(key);
    r.ended.add(key);
    while (r.ended.size > ENDED_KEPT) r.ended.delete(r.ended.values().next().value);
    if (!e) return;
    r.work.delete(key);
    emit(r, eventOf(r, e, 'done'));
  }
  const settleAll = (r) => { for (const key of [...r.work.keys()]) end(r, key); };
  const serverOf = (r) => r.conv._server;
  const exited = (r) => { const s = serverOf(r); return !s || s.exited === true; };

  /* The commands Codex lists for descendant `thread` now: the ones it no longer lists that were known before the list was
     asked for end, the ones it lists that are not known start. */
  async function readTerminals(r, thread) {
    const s = serverOf(r);
    if (!s || noTerminals.has(s) || typeof s.request !== 'function') return;
    const asked = now();
    const listed = new Map();
    try {
      let cursor = null;
      for (let i = 0; i < TERMINAL_PAGES; i++) {
        const res = await s.request('thread/backgroundTerminals/list', { threadId: thread, ...(cursor ? { cursor } : {}) });
        for (const t of (res && Array.isArray(res.data) ? res.data : [])) if (t && t.itemId) listed.set(String(t.itemId), t);
        cursor = res && res.nextCursor;
        if (!cursor) break;
      }
    } catch (e) {
      if (unknownMethod(e)) noTerminals.add(s);
      /* A descendant the app-server has not loaded runs nothing there (unstarted.js). */
      else if (!notLoaded(e)) api.log(`codex thread/backgroundTerminals/list of sub-agent ${thread}: ${e.message}`);
      return;
    }
    if (!live(r)) return;
    for (const [key, e] of [...r.work]) if (e.thread === thread && !listed.has(e.item) && e.heardMs <= asked) end(r, key);
    for (const [item, t] of listed) {
      const key = keyOf(thread, item);
      const known = r.work.get(key);
      if (known) { if (!known.processId && t.processId) known.processId = String(t.processId); continue; }
      add(r, { key, thread, item, command: String(t.command || ''), cwd: String(t.cwd || ''), processId: String(t.processId || ''), startedMs: now(), heardMs: now() });
    }
  }

  /* Reads the terminals of the descendants that have commands or a turn running, newest first, at most READ_MAX. */
  async function check(r) {
    if (!live(r)) return;
    if (exited(r)) { settleAll(r); return; }
    const busy = new Set([...r.work.values()].map((e) => e.thread));
    const which = [...r.kin].filter(([t, k]) => busy.has(t) || k.active).sort((a, b) => b[1].seenMs - a[1].seenMs).slice(0, READ_MAX).map(([t]) => t);
    await Promise.all(which.map((t) => readTerminals(r, t)));
  }

  /* A conversation opened with turns behind it: the descendants Codex lists, and the commands they still run. */
  async function discover(r) {
    const s = serverOf(r);
    if (!s || typeof s.request !== 'function') return;
    const found = [];
    try {
      let cursor = null;
      for (let page = 0; page < KIN_PAGES; page++) {
        const res = await s.request('thread/list', { ancestorThreadId: String(r.conv.id), sourceKinds: DESCENDANT_SOURCES, limit: KIN_LIMIT, ...(cursor ? { cursor } : {}) });
        for (const t of (res && Array.isArray(res.data) ? res.data : [])) {
          const info = sessionInfoOf(t);
          if (!info || info.kind !== 'subagent' || info.id === String(r.conv.id)) continue;
          found.push({ id: info.id, title: info.title, active: !!(t.status && t.status.type === 'active'), at: Number(info.lastActiveAt) || 0 });
        }
        cursor = res && res.nextCursor;
        if (!cursor) break;
      }
    } catch (e) {
      api.log(`codex thread/list of the sub-agents of ${r.conv.id}: ${e.message}`);
      return;
    }
    if (!live(r) || !found.length) return;
    for (const f of found) { const k = adopt(r, f.id, f.title); if (k) k.active = f.active; }
    await Promise.all(found.sort((a, b) => b.at - a.at).slice(0, READ_MAX).map((f) => readTerminals(r, f.id)));
  }

  /* The engine's reading of /proc as it is now (background.js), after a descendant's command or turn ended: a command
     it started that left Codex is found then. */
  let rescanning = false;
  const rescan = () => {
    if (rescanning) return;
    rescanning = true;
    setImmediate(() => {
      rescanning = false;
      const f = (api.features || []).find((x) => x && x.engine && typeof x.engine.scanLeftRunning === 'function');
      if (f) Promise.resolve().then(() => f.engine.scanLeftRunning()).catch(() => {});
    });
  };

  return {
    conversation(conv) {
      const id = String(conv.id);
      const r = { conv, kin: new Map(), work: new Map(), ended: new Set() };
      roots.set(id, r);
      conv.on((ev) => {
        if (!ev || ev.type !== 'subagent' || !ev.childId) return;
        const k = adopt(r, ev.childId, ev.title || '');
        if (k && ev.status) k.active = ev.status === 'running';
      });
      if (typeof conv._familyWork === 'function') {
        conv._familyWork({
          list: () => [...r.work.values()].map((e) => ({ id: e.key, command: e.command, cwd: e.cwd, processId: e.processId, startedMs: e.startedMs, threadId: e.thread,
            subagent: (r.kin.get(e.thread) || {}).title || '' })),
          owns: (key) => typeof key === 'string' && key.startsWith(PREFIX),
          async stop(key) {
            const e = r.work.get(String(key || ''));
            if (!e) return { ok: false, said: 'It has already ended.' };
            if (!e.processId) return { ok: false, said: 'Codex named no process for this command, so it cannot be stopped from here.' };
            try {
              const res = await serverOf(r).request('thread/backgroundTerminals/terminate', { threadId: e.thread, processId: e.processId });
              if (res && res.terminated) return { ok: true, said: '' };
            } catch (err) {
              return { ok: false, said: unknownMethod(err) ? 'This Codex cannot stop a command it left running.' : `Codex could not stop it: ${err.message}` };
            }
            await readTerminals(r, e.thread);
            return { ok: false, said: 'It had already ended.' };
          },
          async stopAll() {
            if (exited(r)) { settleAll(r); return { ok: true, said: '' }; }
            const threads = [...new Set([...r.work.values()].map((e) => e.thread))];
            const said = [];
            await Promise.all(threads.map(async (t) => {
              try {
                await serverOf(r).request('thread/backgroundTerminals/clean', { threadId: t });
              } catch (err) {
                said.push(unknownMethod(err) ? 'This Codex cannot stop the commands its sub-agents left running.' : `Codex could not stop the commands of a sub-agent: ${err.message}`);
                return;
              }
              await readTerminals(r, t);
            }));
            return { ok: !said.length, said: [...new Set(said)].join(' ') };
          },
          check: () => check(r),
        });
      }
      if (typeof conv.hasThread === 'function' && conv.hasThread()) setImmediate(() => { if (live(r)) discover(r).catch(() => {}); });
      return {};
    },
    onNotification(method, p) {
      if (!p || typeof p !== 'object') return;
      const thread = String(p.threadId || '');
      if (!thread) return;
      for (const r of [...roots.values()]) {
        if (!live(r)) { if (roots.get(String(r.conv.id)) === r) roots.delete(String(r.conv.id)); continue; }
        const mine = thread === String(r.conv.id);
        const k = mine ? null : r.kin.get(thread);
        if (!mine && !k) continue;
        const item = p.item && typeof p.item === 'object' ? p.item : null;
        if (item && item.type === 'subAgentActivity' && item.agentThreadId && !mine) {
          adopt(r, item.agentThreadId, agentNameOf(item.agentPath));
          continue;
        }
        if (mine) continue;
        if (method === 'thread/status/changed') { k.active = !!(p.status && p.status.type === 'active'); k.seenMs = now(); continue; }
        if (method === 'turn/started') { k.active = true; k.seenMs = now(); continue; }
        if (method === 'turn/completed') { k.active = false; k.seenMs = now(); rescan(); continue; }
        if (method === 'thread/deleted' || method === 'thread/archived') {
          for (const [key, e] of [...r.work]) if (e.thread === thread) end(r, key);
          continue;
        }
        if (!item || item.type !== 'commandExecution' || !item.id) continue;
        const key = keyOf(thread, String(item.id));
        if (method === 'item/completed') { end(r, key); rescan(); continue; }
        if (method !== 'item/started' || item.source !== 'unifiedExecStartup') continue;
        k.seenMs = now();
        add(r, { key, thread, item: String(item.id), command: scriptOf(item.command), cwd: String(item.cwd || ''), processId: String(item.processId || ''),
          startedMs: posMs(p.startedAtMs) || posMs(item.startedAtMs) || now(), heardMs: now() });
      }
    },
    kinOf(id) {
      const r = roots.get(String(id || ''));
      return r && live(r) ? [...r.kin.keys()] : [];
    },
    hasWork(thread) {
      const t = String(thread || '');
      for (const r of roots.values()) if (live(r)) for (const e of r.work.values()) if (e.thread === t) return true;
      return false;
    },
    dispose() { roots.clear(); },
  };
}

module.exports = { create, PREFIX, keyOf };
