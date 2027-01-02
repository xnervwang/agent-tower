// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What only a window can do, asked of the windows connected to the conversation host (wire.js): closing a chat tab,
 * bringing one to the front, opening a conversation in a window, putting a draft on a plan row or a message in a
 * conversation's box, archiving, changing the model of a conversation a window shows, telling the user that a
 * scheduled command that wakes nobody failed (notice), keeping a supervisor's new conversation whose agent is not
 * installed until the user installs it there (keepStart, src/supervisors/window.js), saying whether a conversation can
 * be a supervisor as the window's Supervisor panel judges it, for a move of conversations to it (canSupervise, the
 * same file), and asking the user whether to
 * delete a scheduled task a conversation asked to delete but did not make (scheduleAsk, src/scheduled-tasks/window.js).
 * A window says which of these it takes with the request `windowActions { names }`;
 * the host then sends it the notification `windowAction { id, name, args }`, and the window answers with the request
 * `windowResult { id, result }`.
 *
 * run(name, args, { prefer }) asks one window at a time: first the ones `prefer(conn)` names (those showing the
 * conversation), then the others, in the order they connected. `prefer` may be a list of such tests instead, asked in
 * its order: the windows the first names, then those the second names, and so on, then the others; the answer then
 * says in `tier` which test named the window that gave it (its index, or -1 for none). A window that cannot do it there answers
 * { outcome: 'notHere' } and the next one is asked; one that does not answer within ACTION_MS, or goes away, counts the
 * same. With no window that takes `name` the answer is { outcome: 'noWindow' }, and so it is when every window said
 * notHere. run() never rejects.
 *
 * serve(client, handlers) is the window's side: it announces the names of `handlers` on each connection and answers
 * each windowAction with what its handler resolves to, { outcome: 'notHere' } for a name it has no handler for.
 */
const crypto = require('crypto');

const ACTION_MS = 60000;
/* The names a window may take. */
const NAMES = Object.freeze(['close', 'reveal', 'openHere', 'draft', 'deliver', 'archive', 'temporary', 'setModel', 'keepStart', 'notice', 'scheduleAsk', 'canSupervise']);
const NO_WINDOW = Object.freeze({ outcome: 'noWindow', reason: 'no VS Code window is connected to the conversation host' });
const NOT_HERE = 'notHere';

/* Only plain values cross the line. */
const plain = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

/*
 * deps: send(conn, msg), conns() (the connections that passed the handshake), actionMs, log(line).
 */
function createWindowActions(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const actionMs = deps.actionMs > 0 ? deps.actionMs : ACTION_MS;
  /* id -> { conn, resolve, timer } */
  const waiting = new Map();

  const takes = (c, name) => Array.isArray(c.actions) && c.actions.includes(name);

  /* Asks connection `c`; resolves to its result, or to notHere when it goes away or does not answer in time. */
  function ask(c, name, args) {
    return new Promise((resolve) => {
      const id = crypto.randomBytes(8).toString('hex');
      const timer = setTimeout(() => { waiting.delete(id); log(`window action ${name}: no answer from the window of process ${c.pid || 'unknown'} in ${Math.round(actionMs / 1000)} s`); resolve({ outcome: NOT_HERE, reason: 'that window did not answer' }); }, actionMs);
      if (typeof timer.unref === 'function') timer.unref();
      waiting.set(id, { conn: c, resolve, timer });
      if (!deps.send(c, { method: 'windowAction', params: { id, name, args: plain(args) } })) {
        clearTimeout(timer);
        waiting.delete(id);
        resolve({ outcome: NOT_HERE, reason: 'that window went away' });
      }
    });
  }

  async function run(name, args, { prefer } = {}) {
    if (!NAMES.includes(name)) return { outcome: 'refused', reason: `no window action ${name}` };
    const all = deps.conns().filter((c) => takes(c, name));
    if (!all.length) return { ...NO_WINDOW };
    const tests = Array.isArray(prefer) ? prefer : prefer ? [prefer] : [];
    const tierOf = (c) => tests.findIndex((t) => { try { return typeof t === 'function' && t(c) === true; } catch (_) { return false; } });
    const rank = (t) => (t < 0 ? tests.length : t);
    const order = all.map((c, i) => ({ c, i, t: tierOf(c) })).sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i);
    for (const { c, t } of order) {
      let r;
      try { r = await ask(c, name, args); } catch (e) { r = { outcome: NOT_HERE, reason: String((e && e.message) || e) }; }
      if (r && typeof r === 'object' && r.outcome !== NOT_HERE) return Array.isArray(prefer) ? Object.assign({}, r, { tier: t }) : r;
    }
    return { outcome: 'noWindow', reason: 'no VS Code window connected to the conversation host could do it' };
  }

  /* The request windowResult from connection `c`. */
  function answer(c, p) {
    const id = String((p && p.id) || '');
    const w = waiting.get(id);
    if (!w || w.conn !== c) return false;
    waiting.delete(id);
    clearTimeout(w.timer);
    const r = p.result;
    w.resolve(r && typeof r === 'object' && !Array.isArray(r) ? r : { outcome: 'uncertain', reason: 'the window gave no result' });
    return true;
  }

  /* Connection `c` went away: what it was asked goes to the next window. */
  function dropped(c) {
    for (const [id, w] of [...waiting]) {
      if (w.conn !== c) continue;
      waiting.delete(id);
      clearTimeout(w.timer);
      w.resolve({ outcome: NOT_HERE, reason: 'that window went away' });
    }
  }

  return { run, answer, dropped, waiting: () => waiting.size };
}

/*
 * The window's side, on a client of client.js: handlers { name: (args) => result or a promise of one }. Answers the
 * host's windowAction notifications; announce(direct) is for the client's init, so that every connection says which
 * names this window takes before anything else. Returns { names, announce, dispose }.
 */
function serve(client, handlers, { log = () => {} } = {}) {
  const names = Object.keys(handlers || {}).filter((n) => NAMES.includes(n) && typeof handlers[n] === 'function');
  let gone = false;
  const announce = (direct) => direct('windowActions', { names });
  const subs = [
    client.onNotification((method, params) => {
      if (gone || method !== 'windowAction' || !params) return;
      const name = String(params.name || '');
      const fn = names.includes(name) ? handlers[name] : null;
      Promise.resolve().then(() => (fn ? fn(params.args || {}) : { outcome: NOT_HERE, reason: `this window does not take ${name}` }))
        .then((r) => (r && typeof r === 'object' ? r : { outcome: 'uncertain', reason: 'no result' }),
          (e) => ({ outcome: 'failed', reason: String((e && e.message) || e).slice(0, 200) }))
        .then((result) => client.request('windowResult', { id: params.id, result: plain(result) }))
        .catch((e) => log(`answering the window action ${name}: ${(e && e.message) || e}`));
    }),
  ];
  return { names, announce, dispose: () => { gone = true; for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } } };
}

module.exports = { createWindowActions, serve, NAMES, ACTION_MS, NOT_HERE };
