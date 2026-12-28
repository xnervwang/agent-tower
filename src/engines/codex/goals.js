// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation's goal (thread/goal/*): an objective Codex works toward on its own. While the goal is active and
 * the conversation is loaded and idle, Codex starts another turn by itself, with no message of the user's in it, until
 * the model marks the goal complete or blocked, the token budget is spent or the account reaches its usage limit.
 * Opening a conversation whose goal is active starts that work at once; making active the goal of a conversation no
 * process has loaded starts nothing until one opens it.
 *
 * Codex keeps goals in a database of their own, which any app-server reads whether or not it has the conversation
 * loaded, and changes for a conversation no other process holds. A change to one another process holds Codex refuses
 * ("already has an active writer"); it is refused here first, with an `elsewhere` error, as renaming is. Each change
 * goes with origin: user, which Codex asks for before it starts or stops that work for the user; the one change the
 * engine makes on its own, pausing the active goal of a sub-agent a stop of its parent interrupted (subagentStopped),
 * goes with origin: automatic, as Codex's panel sends it. It pauses only a goal the engine already knows to be active
 * (read here, or told by Codex's notifications), as Codex's panel pauses the goal of a sub-agent whose conversation it
 * holds and only interrupts the turn of one it does not.
 *
 * The engine gets:
 *   goalOf(id)                Promise of the conversation's Goal, read anew, or null when it has none
 *   setGoal(id, { objective?, status?, tokenBudget?, edit? })   Promise of the Goal after the change; `edit` for the
 *                                              user's edit of the goal, which adds no message
 *   pauseGoal(id), resumeGoal(id)   Promise of the Goal after making it paused or active
 *   clearGoal(id)             Promise of whether there was a goal to clear
 *   goalsOnScreen(ids, from)  the session list of window `from` shows the rows of `ids` now (below)
 * Each conversation gets goal() (its Goal as last known, null before the first read or without one), readGoal(),
 * onGoal(fn) (fn(goal) each time the goal changes; returns a function that stops it), setGoal(wish), pauseGoal(),
 * resumeGoal(), clearGoal() and achievedGoal(), and sends a `goal` event { type: 'goal', goal } (the Goal, or null once
 * it is cleared) each time its goal changes, for a page drawing the goal's bar through the conversation host. An open
 * conversation whose first turn has not started is not asked about (src/engines/codex/unstarted.js), as Codex's panel
 * reads a goal only after it resumes a conversation: its goal() and readGoal() give what the notifications of a change
 * said, else null, and so does goalOf(); from its first turn on it is read as any other.
 *
 * When the model marks the goal of an open conversation complete, the conversation's `goal` event carries `achieved`,
 * an Achievement, and the goal is then cleared, as Codex's panel does once it hears a goal is complete: it stays in
 * Codex's records as complete otherwise, and the next goal has to replace it. achievedGoal() gives the Achievement of the
 * goal achieved last while the conversation was open here, null before one, and null again once a goal that is not
 * complete is known (a new one set, or one paused or resumed), as Codex's panel drops "Goal achieved in <time used>"
 * from the turn it names once it hears of such a goal; a goal cleared leaves it.
 * Achievement: { objective, tokensUsed, tokenBudget, timeUsedSeconds, at (epoch ms, when it was marked), turnId (the
 * turn the model marked it in, '' when Codex did not name one) }.
 *
 * A goal the user sets here with words of its own (setGoal with an objective, active after it) has Codex start a turn
 * with no message in it. So the open conversation gets the objective as a userMessage { goal: true } when the change is
 * made, before that turn, as Codex's panel shows the objective as a message of the user's marked "Sent as goal" and then
 * the turns toward it. Codex does not record it, so a replay has the turn without it. In a new conversation Codex's
 * panel first sends the message "/goal <objective>" and then sets the goal: that message already is the user's, shown
 * live and read back as the objective marked as the goal, so the objective is not given again. Nor is it when the
 * user edits the goal (setGoal with `edit`), as Codex's edit box saves the goal without adding a message.
 *
 * Codex keeps a goal that spent its token budget stopped: asked to make it active, it answers with the goal still
 * budgetLimited and starts no turn. So such a goal offers no Resume, and resumeGoal() on one is refused. Codex's panel
 * offers none either. Codex's panel edits a
 * goal with setGoal({ objective, status: 'active' }), which makes a paused one active again. As Codex's panel does, a
 * stop of the conversation's turn pauses its active goal first (aborting), since Codex would otherwise start the next
 * turn toward it at once. A listed row gets a `goal` field when its conversation has one, the Goal with its objective cut to
 * OBJECTIVE_LISTED characters.
 *
 * Goal: { status, objective, tokensUsed, tokenBudget (null without a budget), timeUsedSeconds, createdAt, updatedAt
 * (epoch ms), actions }. `status` is one of STATUSES; `actions` is what the user can do to it now: 'pause' while it is
 * active, 'resume' when the user paused it or Codex stopped it as blocked or at the usage limit, and 'clear' always.
 *
 * Codex's thread/list does not carry goals, and listing conversations reads none, so each row shows the goal last read
 * for it, or none before the first read. The session list says which rows the user can see (goalsOnScreen(), through
 * the source's sessionsInView, chat/src/host/engine-source.js), and only those are read: each when it first comes into
 * view, and again when it is due and either comes back into view or shows up in a listing while in view. A row is due
 * when its conversation changed since the last read, or when it has a goal read at least FRESH_MS ago (isDue). When one
 * comes back different, the list is told to read again, and the row gets its badge then. Codex's panel reads a goal
 * only for a conversation it resumes, and its list shows none; reading every listed row would send Codex one request
 * per conversation each time a window opens. A row whose last read found no goal is not read again until its
 * conversation changes. Changes made through this window's app-servers, by a command, by the model or by Codex itself,
 * come with their notifications. A Codex without goals is asked once.
 */
const { EngineError } = require('../contract');
const { isHeldError } = require('./holders');
const { secondsToMs } = require('./mapper');
const { unstarted } = require('./unstarted');

const STATUSES = Object.freeze(['active', 'paused', 'blocked', 'usageLimited', 'budgetLimited', 'complete']);
/* The states Resume restarts from: the user's own pause, and the ones Codex stops a goal in that it lets go on. */
const RESUMABLE = Object.freeze(['paused', 'blocked', 'usageLimited']);
/* How long a listed goal read from Codex is taken as current. Another process changing it sends this window nothing; a
   change through this window comes with its notification, and one that touches the conversation changes the listed
   updatedAt, so this is only for the rest, such as another process pausing a goal. It applies only to a row known to
   have a goal, while it is on the screen. Another process making a goal active where it holds the conversation starts a
   turn, which changes the conversation; one setting a goal that starts nothing shows on the row once the conversation
   next changes and its row is on the screen. */
const FRESH_MS = 5 * 60 * 1000;
/* The objective a listed row carries, at most this many characters. */
const OBJECTIVE_LISTED = 240;
/* Goals read at once for the rows on the screen: Codex answers each from its database in well under a millisecond. */
const READ_AT_ONCE = 50;
/* Conversations whose goal is remembered; the oldest are forgotten first. */
const KEPT = 5000;
/* How many windows' on-screen rows are kept (goalsOnScreen `from`); the window heard from least recently is dropped
   first. The conversation host's engine serves every window on the machine. */
const SCREENS_KEPT = 8;
const ON_SCREEN_MAX = 200;
/* What a goal made active on a thread whose goal tools are off is refused with, in the words of Codex's terminal
   interface (0.178, thread_goal_actions.rs goal_tools_disabled): while Persistent mode stands for Goal, and otherwise. */
const GOAL_TOOLS_OFF = Object.freeze({ persistent: 'Use /goal to enable persistent mode, then send your task.',
  other: 'Goal tools are disabled in this chat. Use /new to start a chat with goals.' });
/* Pages of a thread's experimentalFeature/list read at most for its goals feature. */
const FEATURE_PAGES = 5;
/* How an app-server without goals answers thread/goal/*: Codex's own, and the stand-in's for any method it lacks. */
const NO_GOALS = /unknown variant `thread\/goal\/|unknown method thread\/goal\/|method not found/i;
const NOT_FOUND = /thread not found/i;

const messageOf = (e) => String((e && e.message) || e || '');
const unsupported = () => new EngineError('unsupported', 'This Codex has no conversation goals; a newer Codex has them');

function actionsOf(status) {
  if (status === 'active') return ['pause', 'clear'];
  if (RESUMABLE.includes(status)) return ['resume', 'clear'];
  return ['clear'];
}

/* The engine's Goal for Codex's ThreadGoal, or null for none. */
function goalFrom(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const status = String(raw.status || '');
  const count = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
  const budget = raw.tokenBudget === null || raw.tokenBudget === undefined || !Number.isFinite(Number(raw.tokenBudget)) ? null : Number(raw.tokenBudget);
  return {
    status,
    objective: String(raw.objective || ''),
    tokensUsed: count(raw.tokensUsed),
    tokenBudget: budget,
    timeUsedSeconds: count(raw.timeUsedSeconds),
    createdAt: secondsToMs(raw.createdAt),
    updatedAt: secondsToMs(raw.updatedAt),
    actions: actionsOf(status),
  };
}

/* Whether a listed conversation's goal is read again: never read, its conversation changed since (`updatedAt` is the
   listed thread's), or it has a goal that was read at least `freshMs` ago. */
function isDue(entry, updatedAt, now, freshMs) {
  if (!entry) return true;
  if (updatedAt !== undefined && entry.updatedAt !== updatedAt) return true;
  return !!entry.goal && now - entry.readAt >= freshMs;
}

const cut = (text, n) => {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* An Achievement as a conversation gives it. */
const publicOf = (a) => ({ objective: a.objective, tokensUsed: a.tokensUsed, tokenBudget: a.tokenBudget, timeUsedSeconds: a.timeUsedSeconds, at: a.at, turnId: a.turnId });

/* The message that begins a new conversation's goal in Codex's panel: "/goal <objective>". */
const GOAL_MESSAGE = /^\/goal\s+([\s\S]+)$/i;

function create(api) {
  /* Each open conversation's latest user message, by id. */
  const lastSaid = new Map();
  const { ctx, log } = api;
  const freshMs = Number.isFinite(ctx.goalFreshMs) ? ctx.goalFreshMs : FRESH_MS;
  /* id -> { goal, readAt, updatedAt, version }: the goal last known, when, and the listed thread's updatedAt then.
     `version` numbers the note, so that a read started before a later note does not undo it. */
  const known = new Map();
  /* id -> { conv, fns }: the listeners of the open conversation `conv`. */
  const listeners = new Map();
  /* App-server handles that answered thread/goal/* as a Codex without goals does. */
  const noGoals = new WeakSet();
  /* id -> the Achievement of the goal achieved last while that conversation was open here. */
  const achieved = new Map();
  let wanted = new Map();
  /* id -> the updatedAt of its thread at the last listing that had it. */
  const listedAt = new Map();
  /* window -> the ids of its rows on the screen, as it said last (goalsOnScreen). */
  const screens = new Map();
  let changes = 0;
  let chain = Promise.resolve();
  let scheduled = false;
  let disposed = false;

  const versionOf = (id) => (known.has(id) ? known.get(id).version : 0);

  /* Notes `goal` as `id`'s and tells its open conversation when it differs from what was known; returns whether it
     did. A goal first known to be none is no change. */
  function note(id, goal, updatedAt) {
    const was = known.get(id);
    if (goal && goal.status !== 'complete') achieved.delete(id);
    known.delete(id);
    known.set(id, { goal, readAt: Date.now(), updatedAt: updatedAt !== undefined ? updatedAt : was && was.updatedAt, version: ++changes });
    while (known.size > KEPT) known.delete(known.keys().next().value);
    if (was ? same(was.goal, goal) : !goal) return false;
    const l = listeners.get(id);
    if (l && api.open.get(id) !== l.conv) listeners.delete(id);
    else if (l) for (const fn of [...l.fns]) { try { fn(goal); } catch (e) { log(`goal listener: ${e.message}`); } }
    return true;
  }
  const noteAndTell = (id, goal) => { if (note(id, goal)) api.fireSessions({ sessionId: id }); };

  /* `id`'s goal as app-server `s` reads it. */
  async function read(s, id) {
    if (noGoals.has(s)) throw unsupported();
    try {
      const r = await s.request('thread/goal/get', { threadId: id });
      return goalFrom(r && r.goal);
    } catch (e) {
      if (NO_GOALS.test(messageOf(e))) {
        if (!noGoals.has(s)) log('this Codex has no conversation goals (thread/goal/get)');
        noGoals.add(s);
        throw unsupported();
      }
      throw e;
    }
  }
  /* Reads `id`'s goal on `s` and notes it, unless a change was noted while the read ran; resolves with the goal known
     after it. */
  async function readAndNote(s, id) {
    const v = versionOf(id);
    const goal = await read(s, id);
    if (versionOf(id) === v) noteAndTell(id, goal);
    const e = known.get(id);
    return e ? e.goal : goal;
  }

  function schedule() {
    if (scheduled || disposed) return;
    scheduled = true;
    chain = chain.then(() => new Promise((r) => setImmediate(r))).then(() => { scheduled = false; return readListed(); })
      .catch((e) => log(`reading the listed goals: ${e.message}`));
  }
  /* Reads the goals of the listed conversations that are due, and tells the list once about those that changed. */
  async function readListed() {
    const due = [...wanted];
    wanted = new Map();
    if (!due.length || disposed) return;
    const s = await api.server();
    if (noGoals.has(s)) return;
    const changed = [];
    for (let i = 0; i < due.length && !disposed; i += READ_AT_ONCE) {
      const got = await Promise.all(due.slice(i, i + READ_AT_ONCE).map(([id, updatedAt]) => {
        const v = versionOf(id);
        return read(s, id).then((goal) => ({ id, updatedAt, goal, v }), (error) => ({ id, updatedAt, error, v }));
      }));
      for (const x of got) {
        if (x.error) {
          if (x.error.code === 'unsupported') return;
          /* A thread Codex does not have loaded, such as an archived one, answers not found: it is noted as having none,
             so that it is read again only when it changes, not at every listing. */
          if (NOT_FOUND.test(messageOf(x.error))) { if (versionOf(x.id) === x.v) note(x.id, null, x.updatedAt); }
          else log(`thread/goal/get ${x.id}: ${messageOf(x.error)}`);
          continue;
        }
        if (versionOf(x.id) !== x.v) continue;
        if (note(x.id, x.goal, x.updatedAt)) changed.push(x.id);
      }
    }
    if (disposed || !changed.length) return;
    api.fireSessions(changed.length === 1 ? { sessionId: changed[0] } : {});
  }

  const onScreen = (id) => { for (const ids of screens.values()) if (ids.has(id)) return true; return false; };
  /* Queues a background read of `id`'s goal when it is due; `updatedAt` comes from its thread in the listing. */
  function wantIfDue(id, updatedAt) {
    if (!isDue(known.get(id), updatedAt, Date.now(), freshMs)) return false;
    wanted.set(id, updatedAt);
    schedule();
    return true;
  }

  /* The app-server a change to `id` goes to: the one its open conversation runs in, else the default channel's. */
  const serverFor = async (id) => {
    const conv = api.open.get(id);
    return conv ? conv._server : api.server();
  };

  /* Sends a goal change for `id`; `done` names it for a refusal ("paused"). `origin` is 'user' for the user's own
     change, 'automatic' for one the engine makes on its own; `via` the app-server to send it to, when it is not
     serverFor(id)'s. */
  async function change(id, method, params, done, { origin = 'user', via = null } = {}) {
    const s = via || await serverFor(id);
    if (noGoals.has(s)) throw unsupported();
    const where = api.holderOf(id, s);
    if (where) throw new EngineError('elsewhere', `Not ${done}: it is open in ${where}. Change its goal there.`);
    const body = { threadId: id, ...params, origin };
    try {
      return await s.request(method, body);
    } catch (e) {
      if (NO_GOALS.test(messageOf(e))) { noGoals.add(s); throw unsupported(); }
      if (!isHeldError(e)) throw e;
      /* This window's app-server of another channel can still hold a conversation for a while after its tab closed,
         and only that one can change it. */
      for (const o of api.ownServers()) {
        if (o.pid === s.pid) continue;
        const other = await api.server(o.name).catch(() => null);
        if (!other) continue;
        try { return await other.request(method, body); } catch (e2) { if (!isHeldError(e2)) throw e2; }
      }
      throw new EngineError('elsewhere', `Not ${done}: another Codex process has this conversation open. Change its goal there.`);
    }
  }

  /* Clears the goal of open conversation `conv` that was just achieved, as Codex's panel does; a goal set again since is
     left alone. */
  function clearAchieved(conv, id) {
    const s = conv && conv._server;
    if (!s || typeof s.request !== 'function') return;
    const v = versionOf(id);
    Promise.resolve().then(() => {
      const e = known.get(id);
      if (versionOf(id) !== v || !e || !e.goal || e.goal.status !== 'complete') return null;
      return s.request('thread/goal/clear', { threadId: id });
    }).then((r) => { if (r && r.cleared && versionOf(id) === v) noteAndTell(id, null); },
      (e) => log(`clearing the achieved goal of ${id}: ${messageOf(e)}`));
  }

  /* Whether thread `id` on app-server `s` has Codex's goal tools off, as experimentalFeature/list says for that thread
     (from its start config, as a new thread has them while Persistent mode stands for Goal, index.js createSession, or
     from its folder's config.toml); false where Codex does not say, as one without that request. */
  async function goalToolsOff(s, id) {
    let cursor = null;
    for (let page = 0; page < FEATURE_PAGES; page++) {
      let r;
      try { r = await s.request('experimentalFeature/list', { threadId: id, ...(cursor ? { cursor } : {}) }); } catch (_) { return false; }
      const f = (r && Array.isArray(r.data) ? r.data : []).find((x) => x && x.name === 'goals');
      if (f) return f.enabled === false;
      cursor = r && r.nextCursor;
      if (!cursor) return false;
    }
    return false;
  }

  async function setGoal(id, wish = {}, done = 'changed', how = {}) {
    /* A goal made active on a thread whose goal tools are off is refused, as Codex's terminal interface refuses it: Codex
       would keep it without working toward it. Pausing one is not. */
    if ((wish.status === undefined || wish.status === 'active') && how.origin !== 'automatic') {
      const s = how.via || await serverFor(String(id));
      if (s && !noGoals.has(s) && typeof s.request === 'function' && await goalToolsOff(s, String(id))) {
        const offers = (api.features || []).find((f) => f && typeof f.persistentGoal === 'function');
        const persistent = !!offers && await offers.persistentGoal({ sessionId: String(id) }).catch(() => false);
        throw new EngineError('unsupported', persistent ? GOAL_TOOLS_OFF.persistent : GOAL_TOOLS_OFF.other);
      }
    }
    const params = {};
    if (wish.objective !== undefined) params.objective = String(wish.objective);
    if (wish.status !== undefined) {
      if (!STATUSES.includes(wish.status)) throw new EngineError('unsupported', `Codex has no goal status "${String(wish.status).slice(0, 40)}"`);
      params.status = wish.status;
    }
    if (wish.tokenBudget !== undefined) {
      if (wish.tokenBudget !== null && !(Number.isInteger(wish.tokenBudget) && wish.tokenBudget > 0)) throw new EngineError('unsupported', 'A goal\'s token budget is a whole number of tokens above 0, or null for none');
      params.tokenBudget = wish.tokenBudget;
    }
    const r = await change(String(id), 'thread/goal/set', params, done, how);
    const goal = goalFrom(r && r.goal);
    noteAndTell(String(id), goal);
    /* An edit of the goal adds no message, as Codex's edit box saves without one. */
    const conv = wish.edit !== true && params.objective !== undefined && params.objective.trim() && goal && goal.status === 'active' ? api.open.get(String(id)) : null;
    const begun = conv && GOAL_MESSAGE.exec(lastSaid.get(String(id)) || '');
    if (conv && typeof conv._emit === 'function' && !(begun && begun[1].trim() === params.objective.trim())) {
      conv._emit({ type: 'userMessage', text: params.objective, at: Date.now(), goal: true });
    }
    if (wish.status === 'active' && goal && goal.status === 'budgetLimited') {
      throw new EngineError('unsupported', `Not ${done === 'changed' ? 'made active' : done}: its goal has spent its token budget, and Codex keeps it stopped. Clear it and set a new goal.`);
    }
    return goal;
  }
  const engine = {
    async goalOf(id) {
      const conv = api.open.get(String(id));
      if (unstarted(conv)) { const e = known.get(String(id)); return e ? e.goal : null; }
      return readAndNote(await serverFor(String(id)), String(id));
    },
    setGoal: (id, wish) => setGoal(id, wish),
    pauseGoal: (id) => setGoal(id, { status: 'paused' }, 'paused'),
    resumeGoal: (id) => setGoal(id, { status: 'active' }, 'resumed'),
    async clearGoal(id) {
      const r = await change(String(id), 'thread/goal/clear', {}, 'cleared');
      noteAndTell(String(id), null);
      return !!(r && r.cleared);
    },
    /* Records that window `from` now shows exactly the rows of conversations `ids`. Each one that is due has its goal
       read, and while it stays on the screen, a listing that finds it due reads it again. Resolves with the number of
       reads this call queued. */
    async goalsOnScreen(ids, from = '') {
      const list = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter(Boolean))].slice(0, ON_SCREEN_MAX);
      const key = String(from || '');
      screens.delete(key);
      screens.set(key, new Set(list));
      while (screens.size > SCREENS_KEPT) screens.delete(screens.keys().next().value);
      if (disposed) return 0;
      return list.filter((id) => wantIfDue(id, listedAt.get(id))).length;
    },
    /* For the checks: resolves once every goal read queued by listings or by goalsOnScreen() is done. */
    async _goalReads() {
      let c;
      do { c = chain; await c; } while (c !== chain || scheduled);
    },
  };

  return {
    engine,
    conversation(conv) {
      const id = conv.id;
      /* A goal's first turn is shown as its objective marked as the goal (mapper.js goalShown). */
      if (typeof conv.on === 'function') conv.on((ev) => { if (ev && ev.type === 'userMessage') lastSaid.set(String(id), `${ev.goal ? '/goal ' : ''}${String(ev.text || '')}`); });
      let l = listeners.get(id);
      if (!l || l.conv !== conv) { l = { conv, fns: new Set() }; listeners.set(id, l); }
      l.fns.add((goal) => {
        if (typeof conv._emit !== 'function') return;
        const a = goal && goal.status === 'complete' ? achieved.get(id) : null;
        conv._emit({ type: 'goal', goal, ...(a && a.updatedAt === goal.updatedAt ? { achieved: publicOf(a) } : {}) });
      });
      /* As Codex's panel, which reads a goal only after it resumes a conversation: one whose first turn has not started
         is not asked about (unstarted.js), and its goal comes with the notifications of a change. */
      const goalNow = () => { const e = known.get(id); return e ? e.goal : null; };
      if (!unstarted(conv)) {
        readAndNote(conv._server, id).catch((e) => { if (e.code !== 'unsupported' && !NOT_FOUND.test(messageOf(e))) log(`thread/goal/get ${id}: ${messageOf(e)}`); });
      }
      return {
        setGoal: (wish) => engine.setGoal(id, wish),
        goal: goalNow,
        readGoal: () => (unstarted(conv) ? Promise.resolve(goalNow()) : readAndNote(conv._server, id)),
        onGoal(fn) {
          let l = listeners.get(id);
          if (!l || l.conv !== conv) { l = { conv, fns: new Set() }; listeners.set(id, l); }
          l.fns.add(fn);
          return () => { l.fns.delete(fn); };
        },
        pauseGoal: () => engine.pauseGoal(id),
        resumeGoal: () => engine.resumeGoal(id),
        clearGoal: () => engine.clearGoal(id),
        achievedGoal() { const a = achieved.get(id); return a ? publicOf(a) : null; },
      };
    },
    /* The user stops `conv`'s turn: its active goal is paused first. */
    async aborting(conv) {
      const e = known.get(String(conv.id));
      if (!e || !e.goal || e.goal.status !== 'active') return;
      await setGoal(String(conv.id), { status: 'paused' }, 'paused').catch((err) => log(`pausing the goal of ${conv.id} before the stop: ${messageOf(err)}`));
    },
    /* A stop of `conv` interrupted its sub-agent `child`: the sub-agent's active goal is paused after, as Codex's panel
       pauses it once it has interrupted a sub-agent at any depth, as an automatic change. A goal not known here is
       read first. */
    async subagentStopped(conv, child) {
      const id = String(child || '');
      if (!id || id === String(conv.id)) return;
      const e = known.get(id);
      if (!e || !e.goal || e.goal.status !== 'active') return;
      await setGoal(id, { status: 'paused' }, 'paused', { origin: 'automatic', via: conv._server }).catch((err) => log(`pausing the goal of sub-agent ${id} after the stop: ${messageOf(err)}`));
    },
    onNotification(method, p) {
      const id = String((p && p.threadId) || '');
      if (!id) return;
      if (method === 'thread/goal/updated') {
        const goal = goalFrom(p.goal);
        const conv = goal && goal.status === 'complete' ? api.open.get(id) : null;
        const was = known.get(id);
        const fresh = conv && !(was && was.goal && was.goal.status === 'complete' && was.goal.updatedAt === goal.updatedAt);
        if (fresh) achieved.set(id, { ...goal, at: Date.now(), turnId: String(p.turnId || '') });
        noteAndTell(id, goal);
        if (fresh) clearAchieved(conv, id);
      } else if (method === 'thread/goal/cleared') noteAndTell(id, null);
      else if (method === 'thread/deleted') { known.delete(id); listeners.delete(id); achieved.delete(id); }
    },
    /* Lists a row at once with the goal last known for it. A row on the screen also gets a background read when it is
       due; the others are not read here. */
    sessionInfo(info, t) {
      const id = String(info.id);
      const updatedAt = t && t.updatedAt !== undefined ? t.updatedAt : undefined;
      if (updatedAt !== undefined) {
        listedAt.delete(id);
        listedAt.set(id, updatedAt);
        while (listedAt.size > KEPT) listedAt.delete(listedAt.keys().next().value);
      }
      if (onScreen(id)) wantIfDue(id, updatedAt);
      const k = known.get(id);
      return k && k.goal ? { goal: { ...k.goal, objective: cut(k.goal.objective, OBJECTIVE_LISTED) } } : {};
    },
    dispose() {
      disposed = true;
      wanted.clear();
      listeners.clear();
      screens.clear();
      listedAt.clear();
    },
  };
}

module.exports = { create, goalFrom, actionsOf, isDue, STATUSES, RESUMABLE, FRESH_MS, OBJECTIVE_LISTED, ON_SCREEN_MAX, SCREENS_KEPT };
