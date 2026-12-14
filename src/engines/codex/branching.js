// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Going on from one turn of a Codex conversation, as Codex's own panel does it.
 *
 * Engine methods (src/engines/contract.js names them where the chat pages already use them):
 *   forkBefore(id, messageId), canForkBefore()   a new conversation with the history before the user message
 *                                                `messageId` (a replayed userMessage's), by thread/fork's beforeTurnId:
 *                                                Promise of { id, cwd, title }
 *   rewindStage(id, messageId), rewindCommit(id), rewindClear(id), canRewind()
 *                                                taking the conversation back to before a user message, as Codex's
 *                                                panel does when a message is edited and sent again: thread/revert
 *                                                drops that message's turn and every later one from the history. Codex
 *                                                leaves the files as they are, so stage changes nothing and answers
 *                                                { messageId, tracked: false, files: [] }; commit reverts
 * Conversation methods:
 *   forkThrough(turnId)        Codex's "Branch in new chat" under a reply: a new conversation with the history up to
 *                              and with turn `turnId`, by thread/fork's lastTurnId, named as Codex's panel names it
 *                              (forkTitle): Promise of { id, cwd, title }
 *
 * Codex 0.177 measured: thread/fork with lastTurnId gives the turns through that one, with beforeTurnId those before
 * it; a fork reports config.toml's sandbox, not the source's; a conversation with forks cannot be deleted while they
 * are ("forked history still references it"); thread/revert keeps the files on disk as they are.
 */
const { readWhole } = require('./history-read');
const { MODE_SETTINGS } = require('./conversation');
const { EngineError } = require('../contract');

/* Codex's panel numbers a fork "<title> (n)", n from 2, the whole at most TITLE_MAX characters. */
const NUMBERED = /^(.*) \((\d+)\)$/u;
const TITLE_MAX = 60;

function numberOf(title) {
  const m = NUMBERED.exec(String(title || '').trim());
  const k = m ? Number(m[2]) : 0;
  return m && k >= 2 ? { base: m[1], number: k } : null;
}
function numbered(base, k) {
  const suffix = ` (${k})`;
  const room = TITLE_MAX - suffix.length;
  const b = base.length > room ? `${base.slice(0, room - 1).trimEnd()}…` : base;
  return `${b}${suffix}`;
}
/* The title of a fork of a conversation titled `title`, beside conversations titled `others`: the source is the
   first of its family, its forks numbered from 2, and the new one takes the number after the highest. '' for an
   untitled source. */
function forkTitle(title, others = []) {
  const own = String(title || '').trim();
  if (!own) return '';
  const n = numberOf(own);
  const base = n ? n.base : own;
  let top = n ? n.number : 1;
  for (const t of others) {
    const m = numberOf(t);
    if (m && m.base === base) top = Math.max(top, m.number);
  }
  return numbered(base, top + 1);
}

function create(api) {
  const { log } = api;
  /* The turns of `id` on handle `s`, oldest first. */
  async function turnsOf(s, id) {
    const r = await readWhole(s, id);
    return (r && r.thread && Array.isArray(r.thread.turns) ? r.thread.turns : []);
  }
  async function turnOfMessage(s, id, messageId) {
    const turn = (await turnsOf(s, id)).find((t) => (t.items || []).some((i) => i && i.type === 'userMessage' && String(i.id) === String(messageId)));
    if (!turn) throw new EngineError('unsupported', 'Codex has no turn that begins with that message.');
    return turn;
  }

  /* The approval settings of the open conversation `id` in a mode of its own: a fork takes them, as Codex's panel
     gives a fork the source's when it opens it; Codex would give it config.toml's. */
  const modeSettingsOf = (id) => {
    const open = api.open.get(id);
    const m = open && typeof open.options === 'function' ? ((open.options() || []).find((o) => o && o.id === 'mode') || {}).value : '';
    return MODE_SETTINGS[m] || null;
  };
  /* thread/fork of `id` at `at` ({ lastTurnId } or { beforeTurnId }), named after the source as Codex's panel names a
     fork: { id, cwd, title }. */
  async function fork(s, id, at, { title = '', cwd = '' } = {}) {
    const config = await api.openConfig(s, await api.modelOf(s, id));
    const r = await s.request('thread/fork', { threadId: id, ...at, excludeTurns: true, ...(cwd ? { cwd } : {}), ...(config ? { config } : {}), ...(modeSettingsOf(id) || {}) });
    const t = (r && r.thread) || {};
    const newId = String(t.id || '');
    if (!newId) throw new Error('Codex did not return the new conversation.');
    let source = title;
    if (!source) {
      try { const h = await s.request('thread/read', { threadId: id, includeTurns: false }); source = String((h && h.thread && (h.thread.name || h.thread.preview)) || '').split('\n')[0]; } catch (_) { /* untitled */ }
    }
    let name = '';
    if (source) {
      let others = [];
      try {
        const l = await s.request('thread/list', { limit: 100, ...(t.cwd || cwd ? { cwd: String(t.cwd || cwd) } : {}) });
        others = ((l && l.data) || []).map((x) => x && x.name).filter(Boolean);
      } catch (e) { log(`thread/list for the fork's title: ${e.message}`); }
      name = forkTitle(source, others);
      if (name) {
        try { await s.request('thread/name/set', { threadId: newId, name }); } catch (e) { log(`naming the fork ${newId}: ${e.message}`); name = ''; }
      }
    }
    api.fireSessions({});
    return { id: newId, cwd: String(t.cwd || cwd || ''), title: name || String(t.name || '') };
  }

  /* The rewind staged for each conversation: the turn to revert from. */
  const staged = new Map();

  return {
    engine: {
      canForkBefore: () => true,
      async forkBefore(id, messageId) {
        const s = await api.server();
        const turn = await turnOfMessage(s, id, messageId);
        const open = api.open.get(id);
        return fork(s, id, { beforeTurnId: String(turn.id) }, { title: open ? open.title : '', cwd: open ? open.cwd : '' });
      },
      canRewind: () => true,
      async rewindStage(id, messageId) {
        const s = api.open.get(id) ? api.open.get(id)._server : await api.server();
        const turn = await turnOfMessage(s, id, messageId);
        staged.set(id, String(turn.id));
        return { messageId: String(messageId), tracked: false, files: [] };
      },
      async rewindCommit(id) {
        const before = staged.get(id);
        if (!before) throw new EngineError('unsupported', 'No rewind is staged for this conversation.');
        const open = api.open.get(id);
        if (open && open.status !== 'idle' && open.turnRunning !== false) throw new Error('Stop the turn or wait for it to end before rewinding.');
        const s = open ? open._server : await api.server();
        await s.request('thread/revert', { threadId: id, beforeTurnId: before });
        staged.delete(id);
        api.fireSessions({ sessionId: id });
      },
      async rewindClear(id) { staged.delete(id); },
    },
    conversation(conv) {
      return {
        async forkThrough(turnId) {
          if (!turnId) throw new EngineError('unsupported', 'That reply has no turn to branch from.');
          return fork(conv._server, conv.id, { lastTurnId: String(turnId) }, { title: conv.title, cwd: conv.cwd });
        },
      };
    },
    dispose() { staged.clear(); },
  };
}

module.exports = { create, forkTitle };
