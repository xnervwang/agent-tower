// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A sub-agent's conversation opened in a tab of its own. Codex loads a multi-agent v2 sub-agent (one it gave an agent
 * path, such as /root/verify_totals) only together with the conversation that started it: thread/resume of the
 * sub-agent on an app-server that has not loaded that conversation fails ("cannot resume an unloaded multi-agent v2
 * sub-agent through its parent"), while thread/read and thread/turns/list read it all the same. Codex's own panel
 * never resumes such a sub-agent to show it: it reads the thread and its turns, and the tab takes no message, since
 * Codex hands the sub-agent its messages through the conversation that started it (send_message, followup_task). So
 * here a sub-agent Codex refuses to resume opens unloaded, its history read as any conversation's is; one Codex does
 * resume (its parent is open in this window, so it runs on this window's app-server) follows its turns as they run.
 *
 * Hooks (src/engines/codex/features.js):
 *   resumeFailed(s, id, error)  thread/resume of `id` on handle `s` failed with `error`: for the refusal above, a
 *                               Promise of thread/read's answer for `id`, which session() opens in place of a resumed
 *                               thread; else null
 *   beforeOpen(s, thread)       Promise, awaited before session() makes the conversation of `thread`: what kind of
 *                               sub-agent it is, and the title of the conversation that started it
 *   conversation(conv)          parent() and readOnly(); and, for a sub-agent that takes no message of its own, a
 *                               send() and sendNotice() that send nothing
 *
 * Conversation fields (read through the conversation host, as policy() is):
 *   parent()    { id, title } of the conversation that started this one, null when it is no sub-agent; `title` is that
 *               conversation's as this window last knew it, '' when it never did. With `agentName` for a sub-agent
 *               Codex gave an agent path: the name Codex's page heads the sub-agent's own page with, made from that
 *               path ('Verify totals' for /root/verify_totals). Codex's lists and agent map name it by its nickname,
 *               which stays the conversation's title. With `nickname`, that nickname (Codex's page heads a sub-agent
 *               with no agent path by it, and puts it after `ownTitle` once the conversation that started it no longer
 *               lists the sub-agent); with `ownTitle`, the title Codex's page gives the sub-agent's own: Codex keeps
 *               no name and no first message for a sub-agent, so its page takes the first message of the conversation
 *               that started it, cut to TITLE_MAX characters with an ellipsis (ownTitleOf).
 *   readOnly()  '' when the conversation takes messages; else the sentence saying why its message box sends nothing.
 *               send() then resolves at once with a turnEnd whose error carries that sentence, and sendNotice() with
 *               null, and neither reaches Codex.
 *
 * Whether a sub-agent takes messages of its own is decided as Codex's panel decides it for a background agent's tab:
 * the thread's canAcceptDirectInput when Codex gives it, else true only for a sub-agent with no agent path (one of the
 * earlier multi-agent kind, or a run Codex starts for itself, which Codex resumes on its own).
 */
const { agentNameOf } = require('./mapper');

const UNLOADED = /cannot resume an unloaded multi-agent v2 sub-agent/i;
const READ_ONLY = 'Codex takes messages for this sub-agent only through the conversation that started it, so this tab shows its work and sends nothing.';

/* The conversation that started thread `t`, whether `t` takes messages of its own, its name from its agent path and
   its nickname: { parentId, direct, agentName, nickname }, or null for a thread no conversation started. Codex fills
   parentThreadId in some answers; a spawned sub-agent also names its parent inside its source. */
function originOf(t) {
  if (!t || typeof t !== 'object') return null;
  const src = t.source && typeof t.source === 'object' ? t.source : null;
  const sub = src && src.subAgent && typeof src.subAgent === 'object' ? src.subAgent : null;
  const spawn = sub && sub.thread_spawn && typeof sub.thread_spawn === 'object' ? sub.thread_spawn : null;
  const parentId = String(t.parentThreadId || (spawn && spawn.parent_thread_id) || '');
  if (!parentId) return null;
  const agentPath = spawn && spawn.agent_path ? String(spawn.agent_path) : '';
  const nickname = String(t.agentNickname || (spawn && spawn.agent_nickname) || '').replace(/\s+/g, ' ').trim().replace(/^@/, '');
  return { parentId, direct: typeof t.canAcceptDirectInput === 'boolean' ? t.canAcceptDirectInput : !agentPath, agentName: agentNameOf(agentPath), nickname };
}

const titleOf = (t) => String((t && (t.name || t.preview)) || '').split('\n')[0];
/* How long a title Codex's page makes of a conversation's first message, its ellipsis included. */
const TITLE_MAX = 60;
/* A sub-agent's own title from the first message of the conversation that started it: its words in one line, cut to
   TITLE_MAX characters with an ellipsis. */
function ownTitleOf(first) {
  const words = String(first || '').replace(/\s+/g, ' ').trim();
  return words.length > TITLE_MAX ? `${words.slice(0, TITLE_MAX - 1)}…` : words;
}

function create(api) {
  /* By thread id: { parentId, direct, agentName, nickname } of each sub-agent opened, the last title seen of each
     parent, and each parent's first message. */
  const origins = new Map();
  const titles = new Map();
  const firsts = new Map();

  /* The parent's title and first message: { title, first }, its title the open conversation's when it is open. */
  async function parentInfo(s, parentId) {
    const open = api.open.get(parentId);
    const known = open && open.title ? String(open.title) : titles.get(parentId);
    if (known && firsts.has(parentId)) return { title: known, first: firsts.get(parentId) };
    try {
      const r = await s.request('thread/read', { threadId: parentId, includeTurns: false });
      const t = r && r.thread;
      return { title: known || titleOf(t), first: String((t && t.preview) || '') };
    } catch (e) {
      api.log(`thread/read of ${parentId}, which started a sub-agent being opened: ${e.message}`);
      return { title: known || '', first: firsts.get(parentId) || '' };
    }
  }

  return {
    async resumeFailed(s, id, error) {
      if (!UNLOADED.test(String((error && error.message) || ''))) return null;
      /* Failing to read it too, the conversation fails to open with Codex's refusal to resume it. */
      const r = await s.request('thread/read', { threadId: id, includeTurns: false }).catch((e) => { api.log(`thread/read of sub-agent ${id}: ${e.message}`); return null; });
      if (!r || !r.thread) return null;
      api.log(`conversation ${id} is a sub-agent Codex loads only with the conversation that started it: opened without loading it`);
      return { thread: r.thread, model: r.thread.model || '', reasoningEffort: r.thread.reasoningEffort || '' };
    },
    async beforeOpen(s, thread) {
      const o = originOf(thread);
      if (!o) return;
      origins.set(String(thread.id), o);
      const { title, first } = await parentInfo(s, o.parentId);
      if (title) titles.set(o.parentId, title);
      if (first) firsts.set(o.parentId, first);
    },
    sessionInfo(info) {
      if (info && info.id && info.title) titles.set(String(info.id), String(info.title));
      return {};
    },
    conversation(conv) {
      const o = origins.get(String(conv.id)) || null;
      if (o && !o.direct) {
        /* Codex would start a turn of the sub-agent's own, outside the conversation that runs it. */
        conv.send = async () => ({ type: 'turnEnd', turnId: '', reason: 'error', at: Date.now(), error: { kind: 'unavailable', message: READ_ONLY } });
        conv.sendNotice = async () => null;
      }
      return {
        parent: () => {
          if (!o) return null;
          const open = api.open.get(o.parentId);
          const title = String((open && open.title) || titles.get(o.parentId) || '');
          const own = ownTitleOf(firsts.get(o.parentId) || title);
          return { id: o.parentId, title, ...(o.agentName ? { agentName: o.agentName } : {}), ...(o.nickname ? { nickname: o.nickname } : {}), ...(own ? { ownTitle: own } : {}) };
        },
        readOnly: () => (o && !o.direct ? READ_ONLY : ''),
      };
    },
    dispose() { origins.clear(); titles.clear(); firsts.clear(); },
  };
}

module.exports = { create, originOf, ownTitleOf, TITLE_MAX, READ_ONLY };
