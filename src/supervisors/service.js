// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors while Agent Tower keeps them: the table (src/supervisors/table.js), the requests (relay.js), the
 * notices (notices.js), and what the Supervisor panel shows and changes. It runs where the conversations are run and
 * touches no editor API: everything it knows of the conversations comes from the session table, and everything only a
 * window can do comes in as a function (`deps`). In the extension host the window gives these (src/supervisors/window.js);
 * the conversation host will give its own.
 *
 * deps:
 *   dir                  the folder of the supervisors' table
 *   sessions()           the session table: [{ key, sourceId, sessionId, label, title, cwd, activity, running, waitingFor,
 *                        lastUserAt, lastActiveAt, createdAt, plan, open, supervises }], `key` as src/supervisors/keys.js
 *                        makes it, `activity` working, background, waiting or stopped, `createdAt` when it started as its
 *                        source lists it (0 when not known), `plan` the plan file, `open` whether a window shows it,
 *                        `supervises` whether its source gives it the supervisor's tools
 *   actsFor(key)         whether this place acts for supervisor `key`: takes its requests, sends its notices and keeps
 *                        its switches; in a window, whether the window shows it
 *   send(key, text)      optional: as src/supervisors/relay.js takes it, for a lead's own message; notices go through deliver()
 *   deliver(key, text), rename(key, title, by), close(key, confirmed), resume(key, text, opts), open(asker, folder, text, opts),
 *   setModel(key, args), draft(key, row, text, from, asker), archive(asker, keys), confirm(sourceId, sessionId, kind, text, details)
 *                        as src/supervisors/relay.js takes them; archive() is not given a conversation archived already,
 *                        nor one that is working, waiting for the user or running background work
 *   lastTyped(key), latestOf(key, before), typedAt(key, at), knows(key, at)
 *                        optional, as relay.js takes them
 *   arrivedAt(key)       optional: when the latest message a supervisor sent reached that conversation, or 0
 *                        (typed.js createLastTyped)
 *   arrivedFrom(key)     optional: { s, at }, that supervisor's key and the same time, as typed.js keeps it on disk,
 *                        for a message another place relayed, with `messages`, { <key>: at }, when the conversations
 *                        that sent it a message through Agent Tower or with SendMessage last did so; or null
 *   limits()             optional: the refusal records of conversation pairs at their message limit
 *                        (src/messages.js limitNotices()), as notices.js takes them
 *   overlaps             optional: the reader of the files each conversation changed (overlap.js create()), as
 *                        notices.js takes it
 *   pid, now(), log(line)
 *
 * The panel's actions (tick, setSwitch, selectAll, clear, leadFromHere, untickClosed) are those the user takes in the
 * Supervisor panel; a supervisor's own requests to change its list come to list(). Each change fires onDidChange.
 */
const table = require('./table');
const leads = require('./leads');
const keys = require('./keys');
const relay = require('./relay');
const fs = require('fs');
const notices = require('./notices');
const { withEnd } = require('../../chat/src/notices');

/* How long a supervisor no window shows keeps its leads. */
const DEAD_AFTER_MS = 10 * 60000;
/* How long a conversation that All put on a list stays there once no window shows it. */
const GONE_MS = 10 * 60000;
/* A conversation on a list is active for this long after it joined, and for this long after its last activity. */
const JUST_TICKED_MS = 60 * 60000;
const RECENT_MS = 60 * 60000;
/* How many plan files the answer to "does it ask the user a question" is kept for, by size and modification time. */
const ASKS_KEPT = 2000;
const MAX_TITLE = 200;
/* How many of the conversations a title names a refusal lists, when more than one has it. */
const TITLE_HITS = 20;
/* Why a conversation in each of these states is not archived. */
const BUSY_NOW = Object.freeze({ working: 'it is working', waiting: 'it is waiting for the user', background: 'it is running background work' });
/* What an archive request answers for a conversation that is archived already. */
const ALREADY_ARCHIVED = 'it is in Archived sessions already';

function create(deps) {
  const now = () => (deps.now ? deps.now() : Date.now());
  const say = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const dir = deps.dir;
  const listeners = new Set();
  const changed = () => { for (const fn of [...listeners]) { try { fn(); } catch (_) { /* the others still run */ } } };
  const startedAt = now();
  const seenOpen = new Map();
  const lastSent = new Map();
  let sessions = [], byKey = new Map();

  const refresh = () => {
    let list = [];
    try { list = deps.sessions() || []; } catch (_) { list = []; }
    sessions = list.filter((c) => c && typeof c.key === 'string' && c.key);
    byKey = new Map(sessions.map((c) => [c.key, c]));
    const at = now();
    for (const c of sessions) if (c.open) seenOpen.set(c.key, at);
  };
  const titleOf = (k) => {
    const c = byKey.get(k);
    if (c && c.title) return c.title;
    const t = table.read(dir);
    if (t[k] && t[k].title) return t[k].title;
    for (const e of Object.values(t)) if (e.names && e.names[k]) return e.names[k];
    return '';
  };
  const namesOf = (list) => { const out = {}; for (const k of list) { const n = titleOf(k); if (n) out[k] = String(n).slice(0, MAX_TITLE); } return out; };
  const pathsOf = (list) => { const out = {}; for (const k of list) { const c = byKey.get(k); if (c && keys.planFileOk(k, c.plan)) out[k] = c.plan; } return out; };
  const openNow = (k) => { const c = byKey.get(k); return !!c && c.open === true; };

  /* A supervisor is alive while it is open: a window shows it or its agent goes on in the conversation host
     (src/host.js openAnywhere, which a window's session table and the host's both give as `open`); one that is not
     gives up its leads once DEAD_AFTER_MS has passed. */
  /* An archived supervisor is gone at once, open or not (its row's `archived`, from the session list). */
  const archivedNow = (s) => !!(byKey.get(s) && byKey.get(s).archived === true);
  const goneNow = (s) => {
    if (archivedNow(s)) return 'archived';
    const at = seenOpen.get(s) || startedAt;
    return openNow(s) || now() - at < DEAD_AFTER_MS ? false : 'dead';
  };
  table.setLiveness({
    alive: (s) => openNow(s) && !archivedNow(s),
    gone: goneNow,
  });

  /* Whether the plan at `file` asks the user a question; the answer is kept while the file keeps its size and
     modification time, since the panel asks for every conversation on a list each time it draws. */
  const asked = new Map();
  const asksUser = (file) => {
    if (!file) return false;
    let st = null;
    try { st = fs.statSync(file, { throwIfNoEntry: false }) || null; } catch (_) { st = null; }
    if (!st) return false;
    const seen = `${st.size}:${st.mtimeMs}`, hit = asked.get(file);
    if (hit && hit.seen === seen) return hit.asks;
    let asks = false;
    try { asks = notices.planOf(file).asks.length > 0; } catch (_) { asks = false; }
    if (asked.size >= ASKS_KEPT && !asked.has(file)) asked.clear();
    asked.set(file, { seen, asks });
    return asks;
  };
  /* Whether conversation `k` on supervisor entry `t` is active at `at`: open (a window shows it, or its agent goes on in
     the conversation host), at work, waiting for the user or running background work, running background work it
     started (`work`, as its engine reports it), asking the user a question in its plan (read from its plan, or from the
     list's record of it for one the session table does not have), for JUST_TICKED_MS after it joined the list, and for
     RECENT_MS after its last activity as its source gives it (`lastActiveAt`): a Codex or OpenCode conversation that runs
     outside Agent Tower, in its own extension or on the command line, shows only that way. Every agent's conversation
     alike. Only the active ones count toward a list's table.MAX_ACTIVE, and only an inactive one leaves a list that
     holds table.MAX_MANAGED to make room. */
  const isActive = (t, k, at = now()) => {
    if (at - ((t && t.since && t.since[k]) || 0) < JUST_TICKED_MS) return true;
    const c = byKey.get(k);
    if (c && (c.open || BUSY_NOW[c.activity])) return true;
    if (c && Array.isArray(c.work) && c.work.some((w) => w && w.running !== false)) return true;
    if (c && at - (Number(c.lastActiveAt) || 0) < RECENT_MS) return true;
    return asksUser((c && c.plan) || (t && t.paths && t.paths[k]) || '');
  };
  /* The active conversations on supervisor `s`'s list, in its order. */
  const activeOf = (s) => {
    const t = table.read(dir)[s];
    if (!t) return [];
    const at = now();
    return t.manages.filter((k) => isActive(t, k, at));
  };
  /* The conversations on supervisor `s`'s list that may give up their place on it once it holds table.MAX_MANAGED: the
     inactive ones, the longest idle first. With All on, no conversation gives up its place. */
  const roomOf = (s) => {
    const t = table.read(dir)[s];
    if (!t || t.all) return [];
    const at = now();
    return t.manages.filter((k) => !isActive(t, k, at))
      .map((k) => ({ k, at: Number((byKey.get(k) || {}).lastActiveAt) || 0 })).sort((a, b) => a.at - b.at).map((x) => x.k);
  };
  /* Why supervisor `s`'s list takes no more conversations now, or '': it has table.MAX_ACTIVE active ones, or it holds
     table.MAX_MANAGED and none of them is inactive. */
  const fullFor = (s) => {
    const t = table.read(dir)[s];
    if (!t) return '';
    if (activeOf(s).length >= table.MAX_ACTIVE) return table.ACTIVE_FULL;
    return table.fullReason(t) && !roomOf(s).length ? `${table.fullReason(t)}, and ${table.ROOMLESS}` : '';
  };
  /* isActive as table.js takes it, over the session table read last. */
  const activeNow = (t, k) => isActive(t, k);
  const who = (k) => { const n = titleOf(k); return n && n !== k ? `"${n}" (${k})` : k; };

  /* Ticks `key` for `s`: the panel, a supervisor's own --take, "New conversations" (`byNew`) or a conversation it opened. */
  const tick = (s, key, opts = {}) => {
    const t = table.read(dir)[s];
    const r = table.tick(dir, s, key, { names: Object.assign(namesOf(t ? t.manages : []), namesOf([key])), paths: pathsOf([key]), title: titleOf(s),
      room: t && table.fullReason(t) ? roomOf(s) : undefined, active: activeNow, now: now(), opened: !!opts.opened, byNew: !!opts.byNew });
    if (r.outcome === 'ticked') changed();
    return r;
  };
  const untick = (s, key) => {
    const t = table.read(dir)[s];
    if (!t || !t.manages.includes(key)) return false;
    const list = t.manages.filter((x) => x !== key);
    table.setManaged(s, list, namesOf(list), { dir, paths: pathsOf(list), title: titleOf(s), now: now() });
    changed();
    return true;
  };
  const visible = () => sessions.filter((c) => c.open);

  /* Keeps the switches of the supervisors this place acts for: All manages every conversation a window shows, and New
     conversations takes in each one that started after it was turned on (`createdAt`) and was not listed then. Under
     All a conversation no window has shown for GONE_MS leaves the list, whoever put it there before All was on; one not
     seen since this place started has that long from the start, while the sources list theirs. */
  const syncSwitches = () => {
    const at = now();
    for (const [s, t] of Object.entries(table.read(dir))) {
      if (!deps.actsFor(s)) continue;
      if (t.all) {
        const skip = new Set(t.allSkip || []);
        const supervisors = table.read(dir);
        const open = visible().map((c) => c.key).filter((k) => k !== s && !supervisors[k] && !skip.has(k));
        const kept = t.manages.filter((k) => open.includes(k) || at - (seenOpen.get(k) || startedAt) < GONE_MS);
        const list = [...new Set(kept.concat(open))];
        if (list.length !== t.manages.length || list.some((k, i) => t.manages[i] !== k)) {
          table.setManaged(s, list, namesOf(list), { dir, paths: pathsOf(list), title: titleOf(s), ticked: t.ticked, now: at });
          changed();
        }
      }
      if (t.newSince) {
        const before = new Set(t.newBefore || []), skip = new Set(t.newSkip || []), former = new Set(table.former(dir));
        for (const c of visible()) {
          const k = c.key;
          if (k === s || before.has(k) || skip.has(k) || former.has(k) || t.manages.includes(k)) continue;
          /* New means started since the switch was turned on, as its source says: an older one first shown now is not,
             nor one whose start is not known yet. */
          if (!(Number(c.createdAt) >= t.newSince)) continue;
          const r = tick(s, k, { byNew: true });
          if (r.outcome === 'ticked') say(`supervisor ${s}: New conversations added ${who(k)}`);
        }
      }
    }
  };

  /* A supervisor's own change to its list; the relay has checked that the user asked for it there. */
  const list = (s, action, target) => {
    const refuse = (reason) => ({ outcome: 'refused', reason });
    const t = table.read(dir);
    if (!t[s]) return refuse(table.stewardsOf(t, s).length ? 'a supervisor manages this conversation' : 'this conversation is not a supervisor');
    const me = t[s];
    if (action === 'all' || action === 'new') {
      const on = target === 'on', name = action === 'all' ? 'All, including new ones' : 'New conversations';
      if ((action === 'all' ? me.all : !!me.newSince) === on) return { outcome: 'submitted', reason: `${name} was already ${target}` };
      setSwitch(s, action, on);
      return { outcome: 'submitted', reason: `${name} is now ${target} for this supervisor in the Supervisor panel` };
    }
    const named = String(target || '').trim();
    let key = keys.managedId(named);
    if (!key) {
      const hits = sessions.filter((c) => c.title === named).map((c) => c.key).concat(me.manages.filter((k) => me.names[k] === named));
      const found = [...new Set(hits)];
      if (!found.length) return refuse(`no conversation has the title "${named}"`);
      /* Each by its key and folder: a supervisor has no other way to learn the key of one that is not on its list. */
      if (found.length > 1) {
        const each = found.slice(0, TITLE_HITS).map((k) => { const c = byKey.get(k); return c && c.cwd ? `${k} (in ${c.cwd})` : `${k} (folder not known)`; });
        const more = found.length > TITLE_HITS ? `, and ${found.length - TITLE_HITS} more` : '';
        return refuse(`${found.length} conversations have the title "${named}": ${each.join(', ')}${more}; name one by its key`);
      }
      key = found[0];
    }
    const label = who(key);
    if (action === 'take') {
      if (key === s) return refuse('a supervisor does not manage itself');
      if (t[key]) return refuse(`${label} is a supervisor, so no supervisor can manage it`);
      if (!keys.isClaude(key) && !keys.allowed(key)) return refuse(`a supervisor cannot manage ${keys.labelOf(key)} conversations`);
      table.claim(dir, s, [key]);
      if (me.manages.includes(key)) return { outcome: 'submitted', reason: `${label} was already ticked for this supervisor` };
      if (me.all && !(me.allSkip || []).includes(key)) return { outcome: 'submitted', reason: `All, including new ones, is on, so this supervisor manages ${label} already` };
      const r = tick(s, key);
      if (r.outcome === 'already') return { outcome: 'submitted', reason: `${label} was already ticked for this supervisor` };
      /* The room is the user's to make: a --drop of the supervisor's own needs the user's request as this one did. */
      if (r.outcome !== 'ticked') return refuse(`${label} was not ticked: ${r.reason}${r.outcome === 'full' ? '; ask the user to untick one in the Supervisor panel first, or wait until one is no longer active' : ''}`);
      return { outcome: 'submitted', reason: `${label} is now ticked for this supervisor in the Supervisor panel${r.unticked ? `; to make room, ${who(r.unticked)}, the inactive conversation on the list idle longest, was unticked` : ''}` };
    }
    if (me.all) return refuse('All, including new ones, is on, so this supervisor manages every conversation; turn it off first');
    if (!me.manages.includes(key)) return refuse(`${label} is not on this supervisor's list`);
    untick(s, key);
    return { outcome: 'submitted', reason: `${label} is no longer ticked for this supervisor in the Supervisor panel` };
  };

  const setSwitch = (s, which, on) => {
    const t = table.read(dir)[s];
    const manages = t ? t.manages : [];
    const opts = { dir, paths: pathsOf(manages), title: titleOf(s), now: now() };
    if (which === 'all') opts.every = !!on;
    else { opts.later = !!on; if (on) opts.before = sessions.map((c) => c.key); }
    table.setManaged(s, manages, namesOf(manages), opts);
    changed();
    if (on) syncSwitches();
  };

  /* Ticks a conversation supervisor `s` has just opened; see relay.js tickOpened. */
  const tickOpened = (s, key) => {
    const t = table.read(dir)[s];
    if (!t) return false;
    if (t.manages.includes(key)) return true;
    const r = tick(s, key, { opened: true });
    if (r.unticked) return { unticked: r.unticked, title: titleOf(r.unticked) };
    return r.outcome === 'ticked' ? true : (r.outcome === 'full' && table.manages(table.read(dir), s, key)) || r.reason || false;
  };

  /* The notice text for supervisor `s`, or for a conversation `s`, ending with the line that says where it stops. */
  const notice = (s, text) => Promise.resolve(deps.deliver(s, withEnd(text))).catch(() => ({ outcome: 'notReceived', reason: 'it could not be delivered' }));
  /* A supervisor is told when it takes a conversation over from another lead, or as the user chose; not for the first
     lead a conversation is given. */
  const TOLD_WHY = new Set(['takeover', 'panel', 'handover', 'dead', 'dropped', 'archived']);
  /* While a move runs (transferFor), its target is told of the conversations moved in one notice, not one each. */
  let moving = '';
  const tellLead = (c) => {
    if (!c.to || !deps.actsFor(c.to) || !TOLD_WHY.has(c.why)) return;
    if (c.why === 'handover' && moving && c.to === moving) return;
    const how = c.why === 'handover' ? 'it was moved to you' : c.why === 'panel' ? 'the user chose you in the Supervisor panel'
      : c.why === 'takeover' ? 'the user agreed that you take it over' : c.why === 'opened' ? 'you opened it'
        : c.from ? 'its lead supervisor is no longer open or no longer manages it' : 'it had no lead supervisor';
    const tools = keys.usesTools(c.to);
    notice(c.to, `${table.NOTICE_HEAD}, not a message from the user: you now lead ${who(c.key)}, as ${how}. `
      + `Before you go on with what the user asked, send it a message with ${tools ? 'supervise_relay' : keys.relayScript(c.to)}; Agent Tower starts that `
      + 'message with a line saying how you came to lead it.');
  };
  const leadChanges = table.onLeadChange((list2) => { for (const c of list2) tellLead(c); changed(); });

  /*
   * Moves the conversations in `ids` that supervisor `asker` leads, or that have no lead, to conversation `to`, which
   * relay.js has checked the user asked for in `asker` (with `auto`, the one conversation `asker` moves on its own, its
   * reason `reason`), through table.js transfer: `to` leads them, becoming a supervisor if it was not one,
   * and is told in one notice that lists them; none is moved while `to`'s list has table.MAX_ACTIVE active ones, and a list
   * of `to` that holds table.MAX_MANAGED makes room as a tick does (roomOf). Answers as
   * steward-relay.py --transfer reads it: { outcome: 'submitted', results: [{ key, title, outcome, reason }], targetLine }.
   */
  const transferFor = async (asker, to, ids, { auto = false, reason = '' } = {}) => {
    const into = table.read(dir)[to];
    const room = into && into.manages.length + ids.length > table.MAX_MANAGED ? roomOf(to) : undefined;
    moving = to;
    let out;
    try {
      out = table.transfer(dir, asker, to, ids, { names: namesOf(ids), paths: pathsOf(ids), title: titleOf(to), now: now(), label: who, room, active: activeNow, auto, reason });
    } finally { moving = ''; }
    const results = out.results.map((r) => ({ key: r.key, title: titleOf(r.key), outcome: r.outcome, reason: r.reason }));
    const moved = results.filter((r) => r.outcome === 'moved');
    if (moved.length) {
      changed();
      const them = moved.length === 1 ? 'it' : 'them';
      const how = auto ? `${who(asker)} moved ${them} to you without the user's request${reason ? `, giving its reason: ${reason}` : ''}`
        : `the user asked ${who(asker)} to move ${them} to you`;
      notice(to, `${table.NOTICE_HEAD}, not a message from the user: you now lead ${moved.map((r) => who(r.key)).join(', ')}, as ${how}. `
        + `Before you go on with what the user asked, send each a message with ${keys.relayScript(to)}; Agent Tower starts that message with a line saying how you came to lead it.`);
    }
    const made = out.unticked.length ? ` Its list held ${table.MAX_MANAGED} conversations, so ${out.unticked.length === 1 ? 'the inactive conversation idle longest on it was' : `the ${out.unticked.length} inactive conversations idle longest on it were`} `
      + `unticked to make room: ${out.unticked.map(who).join(', ')}.` : '';
    return { outcome: 'submitted', reason: '', results,
      targetLine: moved.length ? `${who(to)} ${out.supervisor ? '' : 'is a supervisor now and '}leads ${moved.length === 1 ? 'it' : 'them'}; Agent Tower sent it one notice that lists ${moved.length === 1 ? 'it' : 'them'}.${made}` : '' };
  };

  /* A conversation archived already (its row's `archived`) is answered as archived, saying so, whatever it is doing:
     opening it, running it or writing in it leaves it in Archived. Of the others, one at work, waiting for the user or
     running background work is not archived, with its reason; the rest go to deps.archive. */
  const archiveIdle = async (asker, list2) => {
    refresh();
    const already = new Set(list2.filter((k) => (byKey.get(k) || {}).archived === true));
    const busy = new Map(list2.filter((k) => !already.has(k) && BUSY_NOW[(byKey.get(k) || {}).activity]).map((k) => [k, BUSY_NOW[byKey.get(k).activity]]));
    const rest = list2.filter((k) => !already.has(k) && !busy.has(k));
    const got = rest.length ? await deps.archive(asker, rest) : [];
    const rows = (Array.isArray(got) ? got : got && Array.isArray(got.results) ? got.results : []).slice();
    for (const k of already) rows.push({ sessionId: k, outcome: 'archived', reason: ALREADY_ARCHIVED });
    for (const [k, why] of busy) rows.push({ sessionId: k, outcome: 'refused', reason: `${why}; archive it once it has stopped` });
    const at = (r) => { const i = list2.indexOf(r.sessionId); return i < 0 ? list2.length : i; };
    return rows.sort((a, b) => at(a) - at(b));
  };

  const relayer = relay.create({
    dir, pid: deps.pid || process.pid, now: deps.now, log: deps.log,
    showsKey: (k) => deps.actsFor(k), shownAnywhere: openNow, gone: goneNow,
    confirm: (...a) => deps.confirm(...a), userAt: (k) => Number((byKey.get(k) || {}).lastUserAt) || 0, titleOf,
    lastTyped: (k) => (deps.lastTyped ? deps.lastTyped(k) : null),
    latestOf: (k, before) => (deps.latestOf ? deps.latestOf(k, before) : null),
    typedAt: (k, at) => (deps.typedAt ? deps.typedAt(k, at) : null),
    knows: (k, at) => (deps.knows ? deps.knows(k, at) === true : false),
    full: (s) => fullFor(s), transfer: (asker, to, ids, o) => transferFor(asker, to, ids, o),
    deliver: (k, text) => deps.deliver(k, text), send: (k, text) => (deps.send || deps.deliver)(k, text),
    rename: (k, title, by) => deps.rename(k, title, by), close: (k, c) => deps.close(k, c),
    resume: (k, text, o) => deps.resume(k, text, o), open: (a, folder, text, o) => deps.open(a, folder, text, o), setModel: (k, a) => deps.setModel(k, a),
    draft: (k, row, text, from, asker) => deps.draft(k, row, text, from, asker), archive: archiveIdle, list, tickOpened, notice,
    sent: (s, k, at) => { if (k) lastSent.set(k, { s, at }); },
  });
  const noticer = notices.create({
    dir, now: deps.now, log: deps.log, sessions: () => sessions, actsFor: (k) => deps.actsFor(k),
    /* How long the changes that wait for a batch wait (notice-batch.js); a unit test gives 0 to see each one at once. */
    ...(Number.isFinite(deps.noticeBatchMs) ? { batchMs: deps.noticeBatchMs } : {}),
    /* The reader of the files each conversation changed (overlap.js); a unit test gives its own to wait on its reads. */
    ...(deps.overlaps ? { overlaps: deps.overlaps } : {}),
    limits: () => (deps.limits ? deps.limits() : []),
    /* The message counts from when it reached the conversation, where its agent counts it as typed by the user: a
       turn it started is not taken for one the user started by typing after it. One that another place relayed, or
       this one before a restart, is known from the record of its arrival. A message the conversation's lead sent it
       through Agent Tower or with SendMessage (arrivedFrom's `messages`) is the lead's latest message when it came
       later; such a message from anyone else, an observing supervisor's too, is no supervisor's. */
    started: (k) => {
      const e = lastSent.get(k);
      let from = null;
      try { from = deps.arrivedFrom ? deps.arrivedFrom(k) : null; } catch (_) { from = null; }
      let by = '';
      if (!e) by = from && from.s && Number(from.at) > 0 ? { s: String(from.s), at: Number(from.at) } : '';
      else {
        let came = 0;
        try { came = deps.arrivedAt ? Number(deps.arrivedAt(k)) || 0 : 0; } catch (_) { came = 0; }
        by = came > e.at ? { s: e.s, at: came } : e;
      }
      const sentBy = from && from.messages && typeof from.messages === 'object' ? from.messages : null;
      if (!sentBy) return by;
      const st = table.state(dir), lead = leads.leadNow(st.table, st.leads, k, leads.candidates(st.table, k));
      const asked = lead ? Number(sentBy[lead]) || 0 : 0;
      return asked > (by ? Number(by.at) || 0 : 0) ? { s: lead, at: asked } : by;
    },
    /* A notice whose delivery is uncertain may have reached the supervisor, and is not sent again. */
    send: async (s, text) => { const r = await notice(s, text); return !!r && (r.outcome === 'submitted' || r.outcome === 'uncertain'); },
  });

  let busy = false;
  /* One pass: the session table read again, leads worked out, the switches kept, the requests taken and the notices
     sent. */
  async function pass() {
    if (busy) return;
    busy = true;
    try {
      refresh();
      try { if (table.migrate(dir, { now: now() })) changed(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
      try { syncSwitches(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
      try { table.rename(Object.assign({}, ...sessions.map((c) => (c.title ? { [c.key]: c.title } : {}))), { dir }); } catch (_) { /* titles next pass */ }
      await relayer.take();
      await noticer.pass();
    } finally { busy = false; }
  }

  /* What the core's stewardsOf() gives for conversation `key`: its supervisors, the lead first. */
  const stewardsOf = (key) => {
    const st = table.state(dir), t = st.table;
    const all = table.stewardsOf(t, key);
    const lead = leads.leadNow(t, st.leads, key, all);
    return all.sort((a, b) => (a === lead ? -1 : b === lead ? 1 : 0)).map((s) => ({ key: s, title: titleOf(s) || (t[s] && t[s].title) || '', lead: s === lead }));
  };
  const managedBy = (s) => {
    const st = table.state(dir);
    const l = leads.listOf(st.table, st.leads, s);
    if (!l) return null;
    const one = (k) => ({ key: k, title: titleOf(k) });
    return { leads: l.leads.map(one), observes: l.observes.map(one) };
  };

  /* ── What the user does in the Supervisor panel ── */
  const panel = {
    tick: (s, key, on) => {
      const t = table.read(dir);
      if (!t[s] && table.stewardsOf(t, s).length) return { outcome: 'refused', reason: 'a supervisor manages this conversation' };
      table.claim(dir, s, [key]);
      if (!on) return { outcome: untick(s, key) ? 'unticked' : 'already' };
      if (t[s]) return tick(s, key);
      /* The first tick makes the conversation a supervisor. */
      table.setManaged(s, [key], namesOf([key]), { dir, paths: pathsOf([key]), title: titleOf(s), now: now() });
      changed();
      return { outcome: table.read(dir)[s] ? 'ticked' : 'refused', reason: '' };
    },
    setSwitch,
    /* Each one ticked joins the list, so it is active for an hour: past the list's limit of active ones, or past what it
       holds, the rest are ticked one by one, as tick() takes them, until one is refused as full; { outcome: 'ticked' }
       or 'full' with how many were left out and why. */
    selectAll: (s, list2) => {
      const t = table.read(dir)[s];
      if (!t) {
        const take = [...new Set(list2)];
        const first = take.slice(0, table.MAX_ACTIVE);
        table.setManaged(s, first, namesOf(first), { dir, paths: pathsOf(first), title: titleOf(s), now: now() });
        changed();
        return first.length < take.length ? { outcome: 'full', left: take.length - first.length, reason: table.ACTIVE_FULL } : { outcome: 'ticked', left: 0, reason: '' };
      }
      const all = [...new Set(t.manages.concat(list2))];
      const adding = all.length - t.manages.length;
      if (all.length <= table.MAX_MANAGED && activeOf(s).length + adding <= table.MAX_ACTIVE) {
        table.setManaged(s, all, namesOf(all), { dir, paths: pathsOf(all), title: titleOf(s), now: now() });
        changed();
        return { outcome: 'ticked', left: 0, reason: '' };
      }
      const rest = list2.filter((k) => !t.manages.includes(k));
      let i = 0, reason = '';
      for (; i < rest.length; i++) {
        const r = tick(s, rest[i]);
        if (r.outcome === 'full' || r.outcome === 'refused') { reason = r.reason || ''; if (r.outcome === 'full') break; }
      }
      changed();
      return i < rest.length ? { outcome: 'full', left: rest.length - i, reason } : { outcome: 'ticked', left: 0, reason: '' };
    },
    clear: (s) => { const t = table.read(dir)[s]; if (!t) return; table.setManaged(s, [], {}, { dir, now: now(), title: titleOf(s) }); changed(); },
    untickClosed: (s) => {
      const t = table.read(dir)[s];
      if (!t) return 0;
      const keep = t.manages.filter((k) => openNow(k));
      table.setManaged(s, keep, namesOf(keep), { dir, paths: pathsOf(keep), title: titleOf(s), now: now() });
      changed();
      return t.manages.length - keep.length;
    },
    /* Makes `s` the lead of `key`, the user having confirmed it; a live lead is asked to hand it over first. */
    leadFromHere: (s, key) => {
      const r = table.takeLead(dir, key, s, { by: 'panel', now: now() });
      if (r.outcome === 'pending' && r.lead) {
        notice(r.lead, `${table.NOTICE_HEAD}, not a message from the user: ${relay.handOverAsked(key, who(key), who(s), r.lead)}`);
      }
      changed();
      return r;
    },
  };

  return {
    pass, take: () => relayer.take(), refresh, sessions: () => sessions, titleOf, isActive, activeOf, roomOf, fullFor, stewardsOf, managedBy, list, tickOpened, panel, now,
    /* A notice to supervisor `s` from Agent Tower, not from the user. */
    tell: (s, text) => notice(s, `${table.NOTICE_HEAD}, not a message from the user: ${text}`),
    /* A message from Agent Tower to conversation `k`, `text` saying it is not from the user. */
    send: (k, text) => notice(k, text),
    leadOf: (k) => { const l = (stewardsOf(k) || []).find((x) => x.lead); return l ? l.key : ''; },
    state: () => table.state(dir), dir,
    onDidChange: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    release: () => { noticer.rebase(); return relayer.release(); }, settled: () => relayer.settled(),
    dispose: () => { leadChanges.dispose(); relayer.release(); listeners.clear(); },
  };
}

module.exports = { create, DEAD_AFTER_MS, GONE_MS, JUST_TICKED_MS, RECENT_MS };
