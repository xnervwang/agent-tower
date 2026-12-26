// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The latest reply file beside each conversation's plan (chat/src/host/reply-file.js), written by the conversation host
 * too: a conversation it runs with no chat tab open has its turns end there alone, and a supervisor's notice of the end
 * of such a turn quotes the start of its reply from that file (src/supervisors/notices.js). A window that shows the
 * conversation writes the same file at the same moments.
 *
 * Each conversation's state is built from the host's events of it (moduleApi events()) when it is first seen, then from
 * each event as it comes; the file is rewritten when a turn ends and when a message of the user's is taken up.
 *
 * No editor API here.
 */
const path = require('path');
const { createReplyState, createReplyFiles } = require('../../chat/src/host/reply-file');
const { planOf } = require('./module-api');

/* How many conversations' states are kept; the oldest is built again from the host's events if it comes back. */
const MAX_KEPT = 500;

/* api: the host's moduleApi (onEvent, events, planOf: where the conversation's own program keeps its plan, which a host
   the launcher started finds from the conversation's environment, not its own); deps: log(line), dirOf(engine, id) (in
   place of the plans folder). */
function createHostReplies(api, deps = {}) {
  const planFile = typeof api.planOf === 'function' ? api.planOf : planOf;
  const dirOf = deps.dirOf || ((engine, id) => { const p = planFile(engine, id); return p ? path.dirname(p) : ''; });
  const states = new Map();
  const files = new Map();
  const writerOf = (engine) => {
    if (!files.has(engine)) files.set(engine, createReplyFiles({ dir: (id) => dirOf(engine, id), log: deps.log }));
    return files.get(engine);
  };
  const write = (engine, id, body) => { if (dirOf(engine, id)) writerOf(engine).write(id, body); };

  const sub = api.onEvent((x) => {
    if (!x || typeof x.key !== 'string' || !x.ev) return;
    let st = states.get(x.key);
    if (!st) {
      st = createReplyState();
      states.set(x.key, st);
      if (states.size > MAX_KEPT) states.delete(states.keys().next().value);
      let past = null;
      try { past = api.events(x.key, 0); } catch (_) { past = null; }
      /* Every event so far, the one that came now among them, last: written when a turn ended, or when that one is a
         message of the user's. */
      if (past && Array.isArray(past.events) && past.events.length) {
        let ended = false, last = false;
        for (const ev of past.events) { last = st.take(ev); if (last === true) ended = true; }
        if (ended || last === 'said') write(x.engine, x.id, st.file());
        return;
      }
    }
    if (st.take(x.ev)) write(x.engine, x.id, st.file());
  });

  return {
    dispose() { try { if (sub && typeof sub.dispose === 'function') sub.dispose(); } catch (_) { /* gone */ } states.clear(); },
  };
}

module.exports = { createHostReplies };
