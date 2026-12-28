// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Stop... on a row of the session list (docs/protocol.md, describeStop and the 'stop' action), for a conversation open
 * in this window, in a tab or with no page, whether its engine runs it here or in the conversation host.
 *
 * Each engine stops what is the conversation's own and leaves what other conversations share or what has left it:
 *   claude       its turn, its background commands, monitors and sub-agents, then its claude program
 *                (src/engines/claude/conversation.js stopAll()); one that follows a program an earlier conversation
 *                host left has that program stopped in place of a program of its own
 *   codex        its turn, the commands it and its sub-agents run in the background (stopAllBackground()) and the turns
 *                its sub-agents run (stopSubagents()); the app-server runs other Codex conversations too and goes on
 *   opencode     its turn (stopTurn(), or abort() when its messages are discarded), each command it moved to the
 *                background (`stopCommand`) and, where OpenCode stops one on its own (stopsSubagents()), each
 *                sub-agent; OpenCode's program runs other conversations too and goes on
 *   antigravity  its turn (abort()); agy runs other conversations too and goes on
 * What the conversation started that left its program goes on in every engine: a detached command, a `claude -p`
 * worker, a `claude --bg` session. Each has a Stop of its own in the conversation's Agent map.
 *
 * The messages no turn has taken up yet are taken back first with `discard`. Kept, they go in as after a stop on the
 * conversation's page: `kept` is the sentence the confirmation says that with.
 *
 *   canStop(engine, conv)                 whether a conversation of `engine` can be stopped this way from here: its
 *                                         engine's conversation has the calls it takes
 *   planOf({ engine, conv, snap })        Promise of { stops, keeps, held, kept }: the lines of what stops and what goes
 *                                         on, the held messages' words in the order sent, and what becomes of kept ones.
 *                                         `snap` is the conversation's snapshot (src/host/session-manager.js)
 *   stopNow({ engine, conv, snap, discard, stopCommand })   Promise of { outcome, reason }: 'done', 'refused' for a
 *                                         conversation canStop() says no to, or 'failed' with what did not stop; never
 *                                         rejects. `stopCommand(entry)`, for OpenCode, stops one of the snapshot's
 *                                         background commands by its pid, Promise of { ok, said }
 */

/* What has left the agent's program, by the snapshot's kind of background work (session-manager.js OWN_KINDS). */
const LEFT_WORDS = Object.freeze({ session: 'claude --bg session', worker: 'claude -p worker', detached: 'detached command' });
/* The program other conversations of the engine share, which goes on. */
const SHARED_WORDS = Object.freeze({
  codex: "Codex's app-server, which other Codex conversations use too",
  opencode: "OpenCode's program, which other OpenCode conversations use too",
  antigravity: 'agy, which other Antigravity conversations use too',
});
const LEFT_LINE = "anything else it started outside its program; its Agent map stops each of those";
const KEPT_WORDS = Object.freeze({
  claude: 'Kept messages go in once its program has stopped, in a new one.',
  claudeLeft: 'Kept messages go in once that process has stopped.',
  codex: 'Kept messages stay in its queue, as after Stop on its page.',
  opencode: 'Kept messages go in once its turn has stopped.',
});
const BUSY = new Set(['working', 'waiting']);
const TITLE_MAX = 60;

/* `v` on one line, cut to `max` characters with an ellipsis. */
const oneLine = (v, max) => {
  const t = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const chars = Array.from(t);
  return chars.length <= max ? t : `${chars.slice(0, max - 1).join('').trimEnd()}…`;
};
const named = (b) => (b && b.title ? ` “${oneLine(b.title, TITLE_MAX)}”` : '');
const pidOf = (b) => (b && Number.isInteger(b.pid) && b.pid > 0 ? ` (pid ${b.pid})` : '');
const fn = (conv, name) => !!conv && typeof conv[name] === 'function';
const said = (e) => String((e && e.message) || e || 'it did not answer').slice(0, 300);

/* The snapshot's background work: what stops with the conversation (its commands and the sub-agents it runs in the
   background, whose ids its events gave) and what goes on. A sub-agent of the running turn goes with that turn. */
function workOf(snap) {
  const out = { stops: [], keeps: [], ids: [], commands: [], subagents: [] };
  for (const b of snap && Array.isArray(snap.background) ? snap.background : []) {
    if (!b || typeof b !== 'object') continue;
    if (b.kind === 'command') {
      out.stops.push(`the background command${named(b)}`);
      if (b.id) out.ids.push(String(b.id));
      out.commands.push(b);
    } else if (b.kind === 'subagent') {
      if (b.backgrounded === false) continue;
      out.stops.push(`the sub-agent${named(b)}`);
      if (b.id) out.ids.push(String(b.id));
      out.subagents.push(b);
    } else if (LEFT_WORDS[b.kind]) out.keeps.push(`the ${LEFT_WORDS[b.kind]}${named(b)}${pidOf(b)}`);
  }
  return out;
}

function canStop(engine, conv) {
  if (engine === 'claude') return fn(conv, 'stopAll') && fn(conv, 'stopInfo');
  if (engine === 'opencode') return fn(conv, 'stopTurn') && fn(conv, 'abort');
  return fn(conv, 'abort');
}

/* The words of each held message, from a list of { text } in the order sent. */
const texts = (list) => (Array.isArray(list) ? list : []).filter((m) => m && typeof m.text === 'string').map((m) => m.text);
const pidsOf = (v) => (Array.isArray(v) ? v.filter((p) => Number.isInteger(p) && p > 0) : []);

async function planOf({ engine, conv, snap }) {
  const s = snap && typeof snap === 'object' ? snap : {};
  const w = workOf(s);
  const stops = [];
  const keeps = [];
  let held = [];
  let kept = '';
  const turn = BUSY.has(s.activity);
  if (engine === 'claude') {
    let info = null;
    try { info = await conv.stopInfo(); } catch (_) { info = null; }
    const i = info && typeof info === 'object' ? info : {};
    const left = pidsOf(i.left);
    if (left.length || turn) stops.push('its turn');
    if (left.length) stops.push(`the claude process ${left.join(', ')} that runs it, which an earlier Agent Tower background process left`);
    else if (Number.isInteger(i.pid) && i.pid > 0) stops.push(`Claude Code's program (pid ${i.pid})`);
    stops.push(...w.stops);
    held = texts(i.held);
    kept = left.length ? KEPT_WORDS.claudeLeft : KEPT_WORDS.claude;
  } else if (engine === 'codex') {
    if (turn) stops.push('its turn');
    stops.push(...w.stops);
    let q = null;
    try { q = fn(conv, 'queued') ? await conv.queued() : null; } catch (_) { q = null; }
    held = texts(q && Array.isArray(q.items) ? q.items : []);
    kept = KEPT_WORDS.codex;
  } else if (engine === 'opencode') {
    if (turn) stops.push('its turn');
    stops.push(...w.stops);
    let q = null;
    try { q = fn(conv, 'queued') ? await conv.queued() : null; } catch (_) { q = null; }
    held = texts(q);
    kept = KEPT_WORDS.opencode;
    const away = Number(s.detached) > 0 ? Math.floor(Number(s.detached)) : 0;
    if (away) keeps.push(away === 1 ? 'a command it left running outside OpenCode' : `${away} commands it left running outside OpenCode`);
  } else if (turn) stops.push('its turn');
  if (SHARED_WORDS[engine]) keeps.unshift(SHARED_WORDS[engine]);
  keeps.push(...w.keeps, LEFT_LINE);
  return { stops, keeps, held, kept: held.length ? kept : '' };
}

async function stopNow({ engine, conv, snap, discard = false, stopCommand = null } = {}) {
  const fails = [];
  const note = (r) => { if (r && r.ok === false && r.said) fails.push(String(r.said)); };
  const w = workOf(snap);
  try {
    if (!canStop(engine, conv)) return { outcome: 'refused', reason: 'This conversation cannot be stopped from here.' };
    if (engine === 'claude') {
      note(await conv.stopAll({ discard: discard === true, work: w.ids }));
    } else if (engine === 'codex') {
      if (discard && fn(conv, 'clearQueue')) await conv.clearQueue();
      await conv.abort();
      if (fn(conv, 'stopAllBackground')) note(await conv.stopAllBackground());
      if (w.subagents.length && fn(conv, 'stopSubagents')) await conv.stopSubagents();
    } else if (engine === 'opencode') {
      /* abort() drops the queued messages with the turn, as Stop on its page does. */
      if (discard) await conv.abort(); else await conv.stopTurn();
      for (const b of w.commands) {
        if (!(Number(b.pid) > 0) || typeof stopCommand !== 'function') continue;
        try { note(await stopCommand(b)); } catch (e) { fails.push(said(e)); }
      }
      let alone = false;
      try { alone = fn(conv, 'stopsSubagents') && conv.stopsSubagents() === true; } catch (_) { alone = false; }
      if (alone && fn(conv, 'stopSubagent')) {
        for (const b of w.subagents) { try { note(await conv.stopSubagent(String(b.id))); } catch (e) { fails.push(said(e)); } }
      }
    } else await conv.abort();
  } catch (e) { fails.push(said(e)); }
  return fails.length ? { outcome: 'failed', reason: fails.join(' ').slice(0, 300) } : { outcome: 'done', reason: '' };
}

module.exports = { canStop, planOf, stopNow, workOf, LEFT_LINE, KEPT_WORDS, SHARED_WORDS };
