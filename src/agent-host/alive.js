// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Which conversations the conversation host has open now, read from the state.json of its running instance (state.js).
 * The host keeps a conversation open after the user closes its tab, its agent going on with no page of it, until it
 * has been idle with no window for 30 minutes (host.js). Such a conversation counts as open: a link to it opens its tab
 * again in the window where it is clicked, and a message, a supervisor's word, a model change or a rename reaches its
 * agent, as when a tab shows it. Only once the host has let go of it is it not open.
 *
 *   createAlive({ instancesDir, readStates, alive, everyMs, now })
 *     has(sourceId, sessionId, fresh)
 *                                whether the host has that conversation open; OpenCode's two source ids count as one;
 *                                with `fresh` the file is read now, for a click that must not go by a reading taken before
 *                                the host began to hold it
 *     engineOf(sessionId)        the engine of the conversation the host has open under that id, or ''
 *     list()                     [{ sourceId, sessionId, engine, state, attached, title, cwd, lastActiveAt, lastReplyAt?,
 *                                quietAt?, waitingFor?, endedWork?, failed?, empty? }], `state` 'working', 'waiting',
 *                                'background' or 'stopped', `attached` the number of windows that show it, `quietAt` when
 *                                its latest turn ended, when that turn answered with quiet replies only, `endedWork` the
 *                                background work it started that ended without finishing, and `failed` { at, error } when
 *                                its latest turn ended with an error (state.js); not one made for a page
 *                                that waits for its first message (state.js `standby`), which is no conversation yet,
 *                                though has() and engineOf() still name it. `empty` is true for one that has had no
 *                                message yet (state.js `empty`): a list of the user's conversations leaves it out while
 *                                `attached` is 0, and names it a new conversation while a window shows it
 *   The file is read again at most every `everyMs`.
 *
 *   sourceIdOf(engine)           the source id of an engine's conversations: 'claude-code', 'codex', 'antigravity', or
 *                                OpenCode's id in use
 *
 * No editor API here.
 */
const sourceIds = require('../source-ids');
const engineRegistry = require('../engines/registry');
const { mergeEnded, newerFailed } = require('../supervisors/turn-ends');

const EVERY_MS = 2000;
/* What state.json says a conversation does (state.js); anything else reads as stopped. */
const STATES = Object.freeze(['working', 'waiting', 'background', 'stopped']);

const sourceIdOf = (engine) => engineRegistry.sourceIdOf(engine);

function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

function createAlive({ instancesDir, readStates = require('./state').readStates, alive = processAlive, everyMs = EVERY_MS, now = Date.now } = {}) {
  let at = -Infinity;
  let rows = [];
  const read = (fresh) => {
    if (!fresh && now() - at < everyMs) return rows;
    at = now();
    let states = [];
    try { states = (instancesDir && readStates(instancesDir)) || []; } catch (_) { states = []; }
    const live = states.find((s) => s && Number.isInteger(s.pid) && s.pid > 0 && alive(s.pid));
    const convs = live && live.conversations && typeof live.conversations === 'object' ? Object.values(live.conversations) : [];
    rows = convs.filter((c) => c && typeof c === 'object' && typeof c.id === 'string' && c.id && typeof c.engine === 'string' && sourceIdOf(c.engine))
      .map((c) => {
        const r = { sourceId: sourceIdOf(c.engine), sessionId: c.id, engine: c.engine, state: STATES.includes(c.state) ? c.state : 'stopped',
          attached: Number(c.attached) || 0, title: String(c.title || '').slice(0, 200), cwd: String(c.cwd || ''), lastActiveAt: Number(c.lastActiveAt) || 0 };
        if (Number(c.lastReplyAt) > 0) r.lastReplyAt = Number(c.lastReplyAt);
        if (Number(c.quietAt) > 0) r.quietAt = Number(c.quietAt);
        if (r.state === 'waiting' && c.waitingFor && typeof c.waitingFor === 'object') r.waitingFor = c.waitingFor;
        const ended = mergeEnded(c.endedWork);
        if (ended.length) r.endedWork = ended;
        const failed = newerFailed(c.failed);
        if (failed) r.failed = failed;
        if (c.standby === true) r.standby = true;
        if (c.empty === true) r.empty = true;
        return r;
      });
    return rows;
  };
  return {
    has(sourceId, sessionId, fresh = false) {
      if (typeof sourceId !== 'string' || typeof sessionId !== 'string' || !sessionId) return false;
      return read(fresh === true).some((r) => r.sessionId === sessionId && sourceIds.same(r.sourceId, sourceId));
    },
    engineOf(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return '';
      const r = read().find((x) => x.sessionId === sessionId);
      return r ? r.engine : '';
    },
    list: () => read().filter((r) => !r.standby).map((r) => ({ ...r })),
  };
}

module.exports = { createAlive, sourceIdOf, EVERY_MS };
