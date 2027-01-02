// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The sub-agents of each conversation open in this window, for its agent map: every sub-agent Codex spawned for it and
 * has not archived, the finished ones too, with the nickname Codex gave each one, what it is doing and when it last did
 * anything. Codex lists a conversation's sub-agents only when asked for its descendants (thread/list with
 * ancestorThreadId, as src/engines/codex/session-list.js reads them); the direct ones are those whose parent it is.
 *
 * A sub-agent's `dot`:
 *   working     Codex reports it active
 *   waiting     active, and waiting for an approval or an answer
 *   background  idle, with a command it started still running: one Codex runs for it after its turn
 *               (src/engines/codex/subagent-work.js), or one outside Codex (the reading of /proc in
 *               src/engines/codex/background.js, which covers every conversation on the machine)
 *   stopped     otherwise
 * `lastActiveMs` is the later of when Codex last recorded something of it and when this window last saw its status
 * change.
 *
 * A reading is kept until Codex reports a new sub-agent of the conversation or a change in one (thread/started,
 * thread/status/changed, thread/name/updated, thread/archived, thread/deleted, a subagent event of the conversation's),
 * or READ_MS passes; each of those also fires onDidChangeSubagents for the conversation.
 *
 * Engine method:
 *   onDidChangeSubagents(fn)   fn({ sessionId }) when what subagents() gives for an open conversation may have changed;
 *                              { dispose }
 * Conversation method:
 *   subagents()                Promise of [{ id, title, name, dot, lastActiveMs, createdMs }], oldest first; [] when Codex
 *                              cannot list them. `title` is what the card shows, the name Codex's background agents
 *                              panel gives the sub-agent (shownNameOf); `name` is Codex's
 *                              own name of the sub-agent's thread, '' when it has none, which a card shows apart
 */
const { sessionInfoOf, agentNameOf } = require('./mapper');
const { DESCENDANT_SOURCES } = require('./session-list');

const READ_MS = 30000;
const PAGES = 2;
const LIMIT = 100;

/* The conversation that spawned thread `t`, from its listing or from thread/started, or ''. */
function parentOf(t) {
  if (!t || typeof t !== 'object') return '';
  const src = t.source && typeof t.source === 'object' ? t.source : null;
  const spawn = src && src.subAgent && typeof src.subAgent === 'object' ? src.subAgent.thread_spawn : null;
  return String(t.parentThreadId || (spawn && spawn.parent_thread_id) || '');
}

/* The name Codex's background agents panel gives sub-agent thread `t`: for one Codex gave an agent path, the name it
   makes of that path ('Verify totals' for /root/verify_totals); else its nickname; '' for neither. Its approvals name it
   the same (subagentName). */
function shownNameOf(t) {
  if (!t || typeof t !== 'object') return '';
  const src = t.source && typeof t.source === 'object' ? t.source : null;
  const spawn = src && src.subAgent && typeof src.subAgent === 'object' ? src.subAgent.thread_spawn : null;
  const nickname = String(t.agentNickname || (spawn && spawn.agent_nickname) || '').replace(/\s+/g, ' ').trim().replace(/^@/, '');
  const fromPath = spawn && spawn.agent_path ? agentNameOf(spawn.agent_path) : '';
  return fromPath || nickname;
}

/* What a sub-agent's card shows of `info` (a session list row of it, with `threadName`, Codex's name of the thread),
   `live` (the status this window last saw, with when) and `left` (whether work it started still runs outside Codex). */
function cardOf(info, live, left) {
  const status = live ? live.status : info.status;
  const dot = status === 'waiting' ? 'waiting' : status === 'working' ? 'working' : left ? 'background' : 'stopped';
  return { id: info.id, title: info.shown || info.title, name: String(info.threadName || ''), dot, lastActiveMs: Math.max(Number(info.lastActiveAt) || 0, live ? live.at : 0),
    createdMs: Number(info.createdAt) || 0 };
}

/* Codex's own name of thread `t`, its first line, '' for none. */
const threadNameOf = (t) => (t && typeof t.name === 'string' ? t.name.trim().split('\n')[0].trim().slice(0, 200) : '');

/* A thread status as a session list row's status: 'working', 'waiting' or 'idle'. */
function statusOf(st) {
  const s = st && typeof st === 'object' ? st : {};
  if (s.type !== 'active') return 'idle';
  const flags = Array.isArray(s.activeFlags) ? s.activeFlags : [];
  return flags.includes('waitingOnApproval') || flags.includes('waitingOnUserInput') ? 'waiting' : 'working';
}

function create(api) {
  const now = typeof (api.ctx || {}).now === 'function' ? api.ctx.now : Date.now;
  /* Per open conversation: { at, rows: [session list rows of its sub-agents], stale }. */
  const readings = new Map();
  /* Per sub-agent: its parent, the name its card shows (shownNameOf), and { status, at } as this window last saw it. */
  const parents = new Map();
  const names = new Map();
  const noteName = (id, t) => { const n = shownNameOf(t); if (id && n) names.set(String(id), n); };
  const live = new Map();
  const listeners = new Set();

  const fire = (parentId) => {
    if (!parentId || !api.open.has(parentId)) return;
    const r = readings.get(parentId);
    if (r) r.stale = true;
    for (const fn of [...listeners]) { try { fn({ sessionId: parentId }); } catch (e) { api.log(`sub-agents listener: ${e.message}`); } }
  };
  const leftOf = (id) => {
    const bg = (api.features || []).find((f) => f && typeof f.leftRunningOf === 'function');
    const work = (api.features || []).find((f) => f && typeof f.hasWork === 'function');
    try { return !!(bg && bg.leftRunningOf(id)) || !!(work && work.hasWork(id)); } catch (_) { return false; }
  };
  /* What a card adds of the background agents panel's: role, model and its latest turn's lines (subagent-cards.js). */
  const cardsPart = () => (api.features || []).find((f) => f && typeof f.cardExtras === 'function') || null;

  async function read(conv) {
    const id = String(conv.id);
    const s = conv._server;
    if (!s || typeof s.request !== 'function') return [];
    const rows = [];
    let cursor = null;
    for (let page = 0; page < PAGES; page++) {
      const r = await s.request('thread/list', { ancestorThreadId: id, sourceKinds: DESCENDANT_SOURCES, limit: LIMIT, ...(cursor ? { cursor } : {}) });
      for (const t of (r && Array.isArray(r.data) ? r.data : [])) {
        const info = sessionInfoOf(t);
        if (!info || info.kind !== 'subagent' || info.parentId !== id || info.id === id) continue;
        if (cardsPart()) cardsPart().noteListed(info.id, t);
        parents.set(info.id, id);
        noteName(info.id, t);
        rows.push({ ...info, threadName: threadNameOf(t), shown: shownNameOf(t) });
      }
      cursor = r && r.nextCursor;
      if (!cursor) break;
    }
    return rows;
  }

  return {
    engine: {
      onDidChangeSubagents(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    },
    conversation(conv) {
      const id = String(conv.id);
      conv.on((ev) => {
        /* A message sent to a sub-agent, or to the parent, changes no card. */
        if (ev.type !== 'subagent' || !ev.childId || ev.sent) return;
        parents.set(String(ev.childId), id);
        fire(id);
      });
      return {
        async subagents() {
          let r = readings.get(id);
          if (!r || r.stale || now() - r.at > READ_MS) {
            try {
              r = { at: now(), rows: await read(conv), stale: false };
              readings.set(id, r);
            } catch (e) {
              api.log(`thread/list of the sub-agents of ${id}: ${e.message}`);
              if (!r) return [];
            }
          }
          /* Each card with role, model and, when there are some, linesAdded and linesRemoved. */
          const cards = cardsPart();
          if (cards) await cards.ready(conv, r.rows.map((info) => info.id));
          return r.rows.map((info) => ({ ...cardOf(info, live.get(info.id), leftOf(info.id)), ...(cards ? cards.cardExtras(info.id) : {}) }))
            .sort((a, b) => a.createdMs - b.createdMs || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
        },
      };
    },
    onNotification(method, p) {
      if (!p || typeof p !== 'object') return;
      if (method === 'thread/started' && p.thread) {
        const parent = parentOf(p.thread);
        if (!parent || !api.open.has(parent)) return;
        const child = String(p.thread.id || '');
        if (child) { parents.set(child, parent); noteName(child, p.thread); live.set(child, { status: statusOf(p.thread.status), at: now() }); }
        fire(parent);
        return;
      }
      const child = String(p.threadId || '');
      const parent = child && parents.get(child);
      if (!parent) return;
      /* A sub-agent's turn changed the lines its card shows; the reading of the sub-agents stands. */
      if (cardsPart() && cardsPart().heardChild(method, p) && api.open.has(parent)) {
        for (const fn of [...listeners]) { try { fn({ sessionId: parent }); } catch (e) { api.log(`sub-agents listener: ${e.message}`); } }
      }
      if (method === 'thread/status/changed') live.set(child, { status: statusOf(p.status), at: now() });
      if (['thread/status/changed', 'thread/name/updated', 'thread/archived', 'thread/unarchived', 'thread/deleted'].includes(method)) fire(parent);
    },
    /* The name the card of sub-agent `childId` shows, as this window last read or heard it; '' before it has. */
    subagentName: (childId) => names.get(String(childId || '')) || '',
    dispose() { listeners.clear(); readings.clear(); parents.clear(); names.clear(); live.clear(); },
  };
}

module.exports = { create, cardOf, statusOf, parentOf, shownNameOf, READ_MS };
