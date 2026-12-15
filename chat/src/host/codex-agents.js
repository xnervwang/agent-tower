// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The host's side of the sub-agents a Codex conversation's page shows, as Codex's own page has them: in the "@" menu's
 * Agents section, which tags one in the message, and in the panel of background agents over the message box, which
 * lists those the latest turn started, says what each is doing, opens one and stops them all
 * (chat/media/codex-agents.js draws them).
 *
 * The list is the conversation's subagents() (src/engines/codex/subagents.js), read once the page has loaded and again
 * each time the engine says it may have changed (onDidChangeSubagents) or the conversation has a subagent event. It
 * goes to the page as 'codexAgents' { agents: [{ id, name, role, model, status, linesAdded, linesRemoved }], canStop }:
 * `status` 'active' while Codex runs a turn of it (its dot working or waiting), else 'done'; `role`, `model` and the
 * lines only where the engine gives them; `canStop` while the conversation can stop its sub-agents. 'codexStopAgents'
 * from the page stops them (conversation.stopSubagents()), and 'codexStopAgentsDone' { ok } answers it.
 */
const MAX_AGENTS = 100;
const str = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);
const messageOf = (e) => String((e && e.message) || e || 'unknown error');

/* subagents()'s cards as the page takes them: those with an id, each with the name Codex gave it. */
function agentsForPage(list) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !str(a.id)) continue;
    out.push({
      id: str(a.id), name: str(a.title).split('\n')[0].trim().replace(/^@/, ''),
      role: str(a.role) || null, model: str(a.model) || null,
      status: a.dot === 'working' || a.dot === 'waiting' ? 'active' : 'done',
      linesAdded: num(a.linesAdded), linesRemoved: num(a.linesRemoved),
    });
    if (out.length >= MAX_AGENTS) break;
  }
  return out;
}

/*
 * The part for one chat page: `conversation` its Codex conversation, `engine()` the Codex engine (or null), `post(msg)`
 * posts to the page. Returns { ready(), onMessage(msg), dispose() }.
 */
function createCodexAgents({ conversation, engine, post, log = () => {} } = {}) {
  const sid = () => String((conversation && conversation.id) || '');
  const say = (msg) => { try { post(msg); } catch (_) { /* the page has gone */ } };
  const canStop = () => !!conversation && typeof conversation.stopSubagents === 'function';
  let disposed = false;
  let started = false;
  let reading = null;
  let again = false;
  const subs = [];

  /* A read asked for while one is under way is made once that one is over, so the last change is not missed. */
  async function read() {
    if (disposed || !conversation || typeof conversation.subagents !== 'function') return;
    if (reading) { again = true; return; }
    reading = (async () => {
      let list = [];
      try { list = agentsForPage(await conversation.subagents()); } catch (err) { log(`sub-agents of ${sid()}: ${messageOf(err)}`); }
      if (!disposed) say({ type: 'codexAgents', agents: list, canStop: canStop() });
    })();
    try { await reading; } finally { reading = null; }
    if (again) { again = false; await read(); }
  }

  function follow() {
    if (started || disposed) return;
    started = true;
    try {
      const e = typeof engine === 'function' ? engine() : null;
      if (e && typeof e.onDidChangeSubagents === 'function') {
        const s = e.onDidChangeSubagents((ev) => { if (ev && ev.sessionId === sid()) read(); });
        if (s && typeof s.dispose === 'function') subs.push(() => s.dispose());
      }
    } catch (_) { /* no engine yet */ }
    if (conversation && typeof conversation.on === 'function') {
      try {
        const o = conversation.on((ev) => { if (ev && ev.type === 'subagent') read(); });
        if (typeof o === 'function') subs.push(o);
        else if (o && typeof o.dispose === 'function') subs.push(() => o.dispose());
      } catch (_) { /* no events */ }
    }
  }

  async function stop() {
    let ok = false;
    try {
      if (canStop()) { await conversation.stopSubagents(); ok = true; }
    } catch (err) { log(`stopping the sub-agents of ${sid()}: ${messageOf(err)}`); }
    say({ type: 'codexStopAgentsDone', ok });
    await read();
  }

  return {
    /* The page has loaded: it hears the list, and again as it changes. */
    ready() { follow(); return read(); },
    onMessage(msg) {
      if (!msg || disposed) return false;
      if (msg.type === 'codexStopAgents') { stop(); return true; }
      return false;
    },
    dispose() {
      disposed = true;
      for (const off of subs.splice(0)) { try { off(); } catch (_) { /* gone */ } }
    },
  };
}

module.exports = { createCodexAgents, agentsForPage };
