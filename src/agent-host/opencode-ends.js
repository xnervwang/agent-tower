// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host's side of the notice that a command an OpenCode conversation left running detached is no
 * longer running (chat/src/host/detached-ends.js). A window tells it for the conversations its chat pages show; the
 * host tells it for each OpenCode conversation it has open while no window is attached to it, as when the user closed
 * its tab or a supervisor opened it with no tab, so that the conversation goes on from its command's end without a
 * page. A conversation the host does not have open is not told: nothing of it runs. The Claude Code and Codex engines
 * follow their conversations' work themselves wherever they run (src/engines/claude/notices.js,
 * src/engines/codex/background.js); OpenCode's engine does not, so the host does it here.
 *
 * Each such conversation gets a gate of its own (chat/src/host/idle-turns.js) over the host's record of it, and the
 * notice goes through the host's own delivery (host.js hand(), `send`), as a window's message would. Its detached
 * commands are read as a window reads them (chat/src/host/detached.js, around OpenCode's program, `rootPid()`): once as
 * the host opens the conversation, which only says what runs, so that opening a conversation never starts a turn; as
 * each turn starts and ends, a turn that made a shell call reading anew rather than taking a reading of the last
 * detached.js KEEP_MS, which can be from before the call; and every detached.js RECHECK_MS while it has any. An end found while a window is attached
 * (`owns()` false) is left to that window's page, and every end is claimed in the folder the windows claim theirs in
 * (claimDir, detached-ends.js claimer()), so that one end is told once. The ends left to a window are told here after
 * all, once no window is attached, if no window holds their claim: the page that took one gave it back as it closed
 * with the notice still in its batch, or the window had no page of the conversation to take it. The host asks for that
 * as each window lets go of the conversation (recheck()), and each reading after it asks again.
 *
 *   createOpenCodeEnds({ enabled, rootPid, claimDir, log, proc, ticks, scan, quietMs, maxMs, settleMs, everyMs })
 *     follow({ id, conv, owns, send, events })
 *                    starts on one conversation: `conv` its object, `owns()` whether no window is attached to it, `send`
 *                    (text) a Promise of the turn's end, `events()` its events so far, in which its shell calls are
 *                    looked for
 *     recheck(id)    a window let go of it: the ends left to the windows that are the host's to tell now
 *     unfollow(id)   stops, as the host lets go of it; a notice still waiting is dropped
 *     dispose()
 *
 * `enabled()` says whether the notices are on (the OpenCode engine's detachedEndNotices(), from the window's settings),
 * `rootPid()` the pid of OpenCode's program; `scan`, `proc` and `ticks` stand in for the reading of the machine's
 * processes and /proc, and the waits for the checks. A window test shortens the batch and the settling time with
 * AGENT_TOWER_CHAT_TEST_BATCH_MS and AGENT_TOWER_CHAT_TEST_SETTLE_MS, read only beside AGENT_TOWER_CHAT_TEST_CONTROL, as
 * the window reads them.
 */
const detaching = require('../../chat/src/host/detached');
const { createIdleTurns } = require('../../chat/src/host/idle-turns');
const { createDetachedEnds, claimer, shellCalls } = require('../../chat/src/host/detached-ends');

const testWait = (name) => {
  const n = Number(process.env.AGENT_TOWER_CHAT_TEST_CONTROL ? process.env[name] : NaN);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

function createOpenCodeEnds({ enabled = () => false, rootPid = () => 0, claimDir = '', log = () => {}, proc = '/proc', ticks = 100, scan = null,
  quietMs, maxMs, settleMs, everyMs } = {}) {
  const followed = new Map();
  const turns = createIdleTurns({ log, settleMs: settleMs !== undefined ? settleMs : testWait('AGENT_TOWER_CHAT_TEST_SETTLE_MS') });
  const batch = testWait('AGENT_TOWER_CHAT_TEST_BATCH_MS');
  const ends = createDetachedEnds({ turns, enabled, proc, ticks, log,
    quietMs: quietMs !== undefined ? quietMs : batch, maxMs: maxMs !== undefined ? maxMs : batch,
    owns: (id) => { const f = followed.get(id); return !!f && f.owns() === true; },
    claim: claimDir ? claimer(claimDir) : () => true });
  const scanner = detaching.createScanner({ ...(scan ? { scan } : {}), ...(everyMs > 0 ? { every: everyMs } : {}),
    isOpen: (id) => followed.has(id), look: (ids) => { for (const id of ids) look(id); } });

  async function look(id) {
    const f = followed.get(id);
    if (!f) return;
    let found;
    try { found = await scanner.of(id, { rootPid: Number(rootPid()) || 0, proc, ticks }); } catch (e) { log(`reading the detached commands of ${id}: ${(e && e.message) || e}`); return; }
    if (followed.get(id) !== f) return;
    const list = found && Array.isArray(found.detached) ? found.detached : [];
    ends.saw(id, list);
    scanner.noted(id, list.length);
  }

  return {
    follow({ id, conv, owns = () => true, send, events = () => [] } = {}) {
      const key = String(id || '');
      if (!key || !conv || typeof conv.on !== 'function' || typeof send !== 'function' || followed.has(key)) return;
      /* What the gate and the follower read of the conversation: its object's state, and the host's delivery. */
      const face = {
        id: key,
        on: (fn) => conv.on(fn),
        get status() { return conv.status; },
        get turnRunning() { return conv.turnRunning; },
        get disposed() { return !followed.has(key) || conv.disposed === true; },
        get saved() { let evs = []; try { evs = events() || []; } catch (_) { evs = []; } return { events: evs }; },
        send: (text) => send(text),
      };
      const f = { owns: () => { try { return owns() === true; } catch (_) { return false; } }, off: null, release: null, ran: false };
      f.off = conv.on((ev) => {
        if (!ev || typeof ev !== 'object') return;
        if (ev.type === 'turnStart') { f.ran = false; look(key); } else if (ev.type === 'toolCall' && shellCalls([ev]).length) f.ran = true;
        else if (ev.type === 'turnEnd') { if (f.ran) scanner.drop(); f.ran = false; look(key); }
      });
      followed.set(key, f);
      f.release = turns.open(face).release;
      setImmediate(() => look(key));
    },
    recheck(id) { const key = String(id || ''); return followed.has(key) ? ends.recheck(key) : []; },
    unfollow(id) {
      const key = String(id || '');
      const f = followed.get(key);
      if (!f) return;
      followed.delete(key);
      try { if (typeof f.off === 'function') f.off(); else if (f.off && typeof f.off.dispose === 'function') f.off.dispose(); } catch (_) { /* gone */ }
      if (f.release) f.release();
      scanner.noted(key, 0);
    },
    dispose() {
      for (const key of [...followed.keys()]) this.unfollow(key);
      ends.dispose();
      turns.dispose();
      scanner.dispose();
    },
  };
}

module.exports = { createOpenCodeEnds };
