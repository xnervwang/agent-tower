// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A registered source as the core reads it while Agent Tower's chat pages show conversations of the same agent in this
 * window. When the agent's own extension (Claude Code Plus, Codex Plus) keeps the source, the pages register none and
 * offer their part under the source's id instead (src/host.js offerChatPages, chat/src/host/engine-source.js). The
 * extension does not read that part, so the core joins it to the source here: the conversations the pages show count
 * as open in this window, a chat tab of one of them is the conversation in front, and bringing it to the front, sending
 * it a message and closing it go to the pages.
 *
 * withChatPages(source, partOf, changes, id) gives an object that answers like `source` (every member it does not join
 * is the source's own, read when asked), where partOf() is the offered part now or null and changes is an event fired
 * with { sourceId } when a part is offered, withdrawn or reports a change; `id` is the source's id. A member the source
 * lacks is not added, except shows(), which `features` then lists while a part is offered.
 *
 * The part (src/host.js offerChat): sessions(), shows(id), reveal(id), deliver(id, text), close(id, opts),
 * onDidChange, sessionForTab(tab), isFocused(id), shownIn(id), canDeliver(id), conversations(), sessionRows(args),
 * onDidFocus.
 */

const sourceIds = require('./source-ids');

const has = (o, k) => { try { return typeof o[k] === 'function'; } catch (_) { return false; } };
const safe = (fn, fallback) => { try { return fn(); } catch (_) { return fallback; } };
const idOfRow = (r) => safe(() => (r && typeof r.sessionId === 'string' ? r.sessionId : ''), '');

/* The source's rows first; the pages' rows add the conversations the source did not list. A conversation both list
   keeps the source's row, unless `pages(id)` says the pages show it, or the source takes for a background run what the
   pages' row says the user started (the source can take a program the pages started for a background one): the pages'
   row then goes over the source's, and what it leaves out stays as the source has it. */
function joined(own, theirs, pages = () => false) {
  const list = Array.isArray(own) ? own.slice() : [];
  const at = new Map(list.map((r, i) => [idOfRow(r), i]));
  const kindOf = (r) => safe(() => (r && typeof r.kind === 'string' ? r.kind : 'user'), 'user');
  for (const r of Array.isArray(theirs) ? theirs : []) {
    const id = idOfRow(r);
    if (!id) continue;
    if (at.has(id)) {
      const i = at.get(id);
      const mine = list[i];
      const theirsWins = safe(() => pages(id) === true, false) || (kindOf(mine) !== 'user' && kindOf(r) === 'user');
      if (theirsWins) list[i] = mine && typeof mine === 'object' && r && typeof r === 'object' ? { ...mine, ...r } : r;
      continue;
    }
    at.set(id, list.length);
    list.push(r);
  }
  return list;
}

function withChatPages(source, partOf, changes, id) {
  /* Anything else is refused by the registry as it is. */
  if (!source || (typeof source !== 'object' && typeof source !== 'function')) return source;
  const ours = (e) => { const s = safe(() => e && e.sourceId, ''); return !s || safe(() => sourceIds.same(s, id), s === id); };
  const part = () => safe(() => partOf() || null, null);
  const shown = (p, id) => !!p && safe(() => p.shows(id) === true, false);
  const real = (k) => safe(() => source[k], undefined);
  const own = (k, args) => { const fn = real(k); return typeof fn === 'function' ? fn.apply(source, args) : undefined; };

  const joins = {
    listConversations: () => {
      const p = part();
      return Promise.resolve(own('listConversations', [])).then((list) => (p ? joined(list, safe(() => p.conversations(), []), (sid) => shown(p, sid)) : list));
    },
    listAllConversations: () => {
      const p = part();
      return Promise.resolve(own('listAllConversations', [])).then((list) => (p ? joined(list, safe(() => p.conversations(), []), (sid) => shown(p, sid)) : list));
    },
    sessionForTab: (tab) => {
      const r = own('sessionForTab', [tab]);
      if (r !== null && r !== undefined) return r;
      const p = part();
      return p ? safe(() => p.sessionForTab(tab), null) : r;
    },
    isFocused: (id) => {
      if (own('isFocused', [id]) === true) return true;
      const p = part();
      return shown(p, id) && safe(() => p.isFocused(id) === true, false);
    },
    shows: (id) => {
      const p = part();
      if (shown(p, id)) return true;
      return has(source, 'shows') ? own('shows', [id]) : false;
    },
    shownIn: (id) => {
      const p = part();
      return shown(p, id) ? safe(() => p.shownIn(id), '') : own('shownIn', [id]);
    },
    reveal: (id, row) => {
      const p = part();
      return shown(p, id) ? p.reveal(id) : own('reveal', [id, row]);
    },
    canDeliver: (id) => {
      const p = part();
      return shown(p, id) ? safe(() => p.canDeliver(id) === true, false) : own('canDeliver', [id]);
    },
    deliverAnswer: (id, text, opts) => {
      const p = part();
      return shown(p, id) ? p.deliver(id, text) : own('deliverAnswer', [id, text, opts]);
    },
    /* The first page of the session list also has the conversations the pages show here, which the source's list may
       leave out (Claude Code Plus does not list a conversation the claude program runs for another program). */
    listSessions: (args) => {
      const p = part();
      return Promise.resolve(own('listSessions', [args])).then((r) => {
        if (!p || (args && args.cursor)) return r;
        const rows = safe(() => p.sessionRows(args), []);
        if (!Array.isArray(rows) || !rows.length) return r;
        const out = r && typeof r === 'object' ? { ...r } : { sessions: [], cursor: null };
        out.sessions = joined(out.sessions, rows, (sid) => shown(p, sid));
        return out;
      });
    },
    runSessionAction: (action, ids, args) => {
      const p = part();
      const list = Array.isArray(ids) ? ids : [];
      if (action !== 'close' || !p || !list.some((id) => shown(p, id))) return own('runSessionAction', [action, ids, args]);
      const mine = list.filter((id) => shown(p, id));
      const rest = list.filter((id) => !shown(p, id));
      const closing = Promise.all(mine.map((id) => Promise.resolve().then(() => p.close(id, args || {}))
        .then((r) => ({ sessionId: id, outcome: (r && r.outcome) || 'uncertain', reason: (r && r.reason) || '' }),
          (e) => ({ sessionId: id, outcome: 'uncertain', reason: String((e && e.message) || e) }))));
      const others = rest.length ? Promise.resolve(own('runSessionAction', [action, rest, args])) : Promise.resolve({ results: [] });
      return Promise.all([closing, others]).then(([a, b]) => {
        const out = b && typeof b === 'object' ? { ...b } : {};
        out.results = [...a, ...(b && Array.isArray(b.results) ? b.results : [])];
        return out;
      });
    },
  };

  /* An event of the source's that also fires for the pages: `pick(part)` is the part's event, or none. */
  const joinedEvent = (k, pick) => (listener, thisArgs, disposables) => {
    const subs = [];
    const fn = (v) => listener.call(thisArgs, v);
    if (has(source, k)) { const d = safe(() => source[k](fn), null); if (d) subs.push(d); }
    let fromPart = null;
    const follow = () => {
      const p = part();
      const ev = p ? safe(() => pick(p), null) : null;
      if (fromPart && fromPart.ev === ev) return;
      if (fromPart) safe(() => fromPart.d.dispose(), null);
      fromPart = typeof ev === 'function' ? { ev, d: safe(() => ev(fn), null) || { dispose() {} } } : null;
    };
    follow();
    if (changes) {
      const d = changes((e) => { if (!ours(e)) return; follow(); if (k === 'onDidChangeConversations') fn(); });
      if (d) subs.push(d);
    }
    const d = { dispose: () => { for (const s of subs.splice(0)) safe(() => s.dispose(), null); if (fromPart) safe(() => fromPart.d.dispose(), null); fromPart = null; } };
    if (Array.isArray(disposables)) disposables.push(d);
    return d;
  };
  const events = {
    onDidChangeConversations: joinedEvent('onDidChangeConversations', () => null),
    onDidFocus: joinedEvent('onDidFocus', (p) => p.onDidFocus),
  };

  return new Proxy(source, {
    get(target, key) {
      if (key === 'features') {
        const f = Reflect.get(target, key, target);
        return Array.isArray(f) && !f.includes('shows') && part() ? Object.freeze([...f, 'shows']) : f;
      }
      if (Object.prototype.hasOwnProperty.call(events, key) && has(target, key)) return events[key];
      if (Object.prototype.hasOwnProperty.call(joins, key) && (key === 'shows' || has(target, key))) return joins[key];
      return Reflect.get(target, key, target);
    },
  });
}

module.exports = { withChatPages, joined };
