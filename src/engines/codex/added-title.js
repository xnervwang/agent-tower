// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A name for a Codex conversation that comes into this engine's sight from elsewhere with none, as Codex's own page
 * names one it adds to its list (its onThreadAdded): with the rule a first message is named by (first-title.js titleOf),
 * written back to Codex with thread/name/set.
 *
 * Which ones, and when, as there:
 *   - a thread Codex reports started (thread/started) that is not open here, except one that is plainly a new
 *     conversation with nothing in it yet: not ephemeral, spawned by no conversation, forked from none and with no
 *     preview (Codex's page drops those). A fork is left out too: on this engine's app-server a fork is this engine's
 *     own, which branching.js names as Codex's panel does, and Codex's page holds back thread/started while it forks so
 *     that its own fork is not taken for one added elsewhere;
 *   - a sub-agent a conversation open here reports in an item of its turn (collabAgentToolCall, subAgentActivity), the
 *     first time it does.
 * The name is made from the thread's preview, or for a sub-agent from the prompt of the call in its parent's turns that
 * names it (the last turn first), as the parent's items here give it: Codex's multi-agent v2 sub-agents come with no such
 * call (only subAgentActivity), so they get none, as on Codex's page, and keep the nickname Codex gave them, which the
 * lists and the agent map show either way (mapper.js sessionInfoOf). No name is written for a thread that has one when
 * it is added, nor for one Codex reports renamed (thread/name/updated) before the name is written; text that gives no
 * name (titleOf '') writes none.
 *
 * Codex's page also asks a model for a shorter title first and writes that when it gets one; the name here is the one it
 * writes when it gets none. This engine asks a model only for the first message of a conversation sent here
 * (model-title.js), so a thread added from elsewhere keeps the name here.
 */
const firstTitle = require('./first-title');

/* Turns of a parent whose calls are remembered for its sub-agents' names. */
const MAX_CALLS = 500;

const str = (v) => (v == null ? '' : String(v));

/* The conversation that spawned thread `t`, from its source or its listing, or ''. */
function parentOf(t) {
  if (!t || typeof t !== 'object') return '';
  const src = t.source && typeof t.source === 'object' ? t.source : null;
  const spawn = src && src.subAgent && typeof src.subAgent === 'object' ? src.subAgent.thread_spawn : null;
  return str(t.parentThreadId || (spawn && spawn.parent_thread_id) || '');
}

/* Whether Codex's page leaves thread/started of `t` alone: a conversation just started, with nothing in it yet. */
const blank = (t) => !t.ephemeral && !parentOf(t) && !t.forkedFromId && str(t.preview) === '';

function create(api) {
  const open = api.open || new Map();
  /* Per sub-agent: the prompt of the call that names it, from the latest turn of its parent that has one. */
  const prompts = new Map();
  /* Threads already seen here (named, skipped or open), so that each is looked at once. */
  const seen = new Set();
  /* Threads Codex reported renamed: no name is written over theirs. */
  const renamed = new Set();

  function remember(item, turnId) {
    if (!item || item.type !== 'collabAgentToolCall' || !Array.isArray(item.receiverThreadIds)) return;
    for (const child of item.receiverThreadIds) {
      const c = str(child);
      if (!c) continue;
      const had = prompts.get(c);
      /* Within a turn the first call that names it counts; a later turn's call replaces an earlier one's. */
      if (had && had.turnId === str(turnId)) continue;
      prompts.delete(c);
      prompts.set(c, { turnId: str(turnId), prompt: str(item.prompt).trim() });
      if (prompts.size > MAX_CALLS) prompts.delete(prompts.keys().next().value);
    }
  }

  async function write(channel, id, name) {
    if (!name || renamed.has(id) || open.has(id)) return false;
    try {
      const s = await api.server(channel);
      if (renamed.has(id) || open.has(id)) return false;
      await s.request('thread/name/set', { threadId: id, name });
      api.log(`named conversation ${id}, added from elsewhere: ${name}`);
      return true;
    } catch (e) {
      api.log(`naming conversation ${id}, added from elsewhere: ${(e && e.message) || e}`);
      return false;
    }
  }

  /* Thread `t`, new to this engine: named from its preview, or as a sub-agent from its parent's call. */
  function added(channel, t) {
    const id = str(t && t.id);
    if (!id || seen.has(id)) return;
    seen.add(id);
    if (open.has(id) || str(t.name).trim()) return;
    const text = parentOf(t) ? (prompts.get(id) || {}).prompt || '' : str(t.preview);
    write(channel, id, firstTitle.titleOf(text)).catch(() => {});
  }

  return {
    onNotification(method, p, channel) {
      if (!p || typeof p !== 'object') return;
      if (method === 'thread/name/updated') {
        const id = str(p.threadId);
        if (id) renamed.add(id);
        return;
      }
      if (method === 'item/started' || method === 'item/completed') {
        const item = p.item;
        if (!item || typeof item !== 'object') return;
        remember(item, p.turnId);
        /* A sub-agent the turn spawned that Codex has not reported started: looked at once, as a thread read for it. */
        const kids = item.type === 'collabAgentToolCall' ? (Array.isArray(item.receiverThreadIds) ? item.receiverThreadIds : [])
          : item.type === 'subAgentActivity' ? [item.agentThreadId] : [];
        for (const k of kids.map(str).filter(Boolean)) {
          if (seen.has(k) || open.has(k)) continue;
          /* Codex's page reads the sub-agent's thread to add it; with no call naming it there is no text to name it by. */
          if (!(prompts.get(k) || {}).prompt) continue;
          const parent = str(p.threadId);
          (async () => {
            const s = await api.server(channel);
            const r = await s.request('thread/read', { threadId: k, includeTurns: false });
            const t = r && r.thread;
            if (t && !seen.has(k)) added(channel, { ...t, parentThreadId: parentOf(t) || parent });
          })().catch((e) => api.log(`reading sub-agent ${k} to name it: ${(e && e.message) || e}`));
        }
        return;
      }
      if (method === 'thread/started') {
        const t = p.thread;
        if (!t || typeof t !== 'object' || !t.id) return;
        if (blank(t) || t.forkedFromId) { seen.add(str(t.id)); return; }
        added(channel, t);
      }
    },
  };
}

module.exports = { create, parentOf, blank };
