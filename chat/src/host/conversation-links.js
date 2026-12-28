// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversation links in the chat page (media/chat.js): when a reply names a conversation, the page shows the name as a
 * link.
 *
 * When Agent Tower offers allConversations (its docs/protocol.md), that list gives the conversations of every agent it
 * reads. Agent Tower lists only the conversations open in some window, running, or keeping a plan, so this extension's
 * saved conversations are added from the backend's session list, and with Agent Tower's sessionHistory (src/host.js)
 * the rows of this window's session list too: every agent's conversations of the project, those whose tab closed among
 * them. A click on another agent's conversation goes to agentTower.openConversation: Agent Tower brings forward the
 * window that shows it, or has its agent open it. One that only the session list has opens as its row's Open in Tab
 * does, at once rather than after Agent Tower has asked the other windows. One of this extension's conversations opens
 * in this window unless another window has it open. Without Agent Tower, only this extension's conversations are
 * linked, and open here.
 *
 * An entry keeps the title colour Agent Tower gives it.
 *
 * Nothing is read unless a chat page is open and the setting is on. No editor API here. openSession() is the exception:
 * the badge on a supervisor's message opens the supervisor by its id alone, setting or not (see there).
 */
const ownId = require('./source-id');
const ids = require('../../../src/source-ids');
/* The agent's name on this extension's own entries, as on its source (src/host/agenttower-source.js). */
const LABEL = 'OpenCode';
const MAX_LISTED = 2000;
const MAX_TITLE = 300;
const COLORS = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan'];
/* openSession() waits this long for Agent Tower's list of every conversation. Agent Tower builds that list only while
   something listens. */
const OPEN_WAIT_MS = 5000;
/* The session list's rows are read again this long after it last changed, once for a run of changes. */
const HISTORY_WAIT_MS = 250;

const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
/* A conversation's key in the lists; OpenCode's two ids name one source (Agent Tower's src/source-ids.js). */
const keyOf = (sourceId, sessionId) => `${ids.isOpencode(sourceId) ? ids.OPENCODE : sourceId}\n${sessionId}`;

function entryOf(c, sourceId = '', label = '') {
  if (!c || typeof c.sessionId !== 'string' || !c.sessionId || c.sessionId.length > 200) return null;
  const at = typeof c.lastActiveAt === 'number' ? c.lastActiveAt : Date.parse(c.lastActiveAt || '');
  const out = { sourceId: text(c.sourceId, 80) || sourceId, label: text(c.label, 80) || label, sessionId: c.sessionId, title: text(c.title, MAX_TITLE),
    cwd: text(c.cwd, 1000), lastActiveAt: Number.isFinite(at) && at > 0 ? at : 0 };
  if (COLORS.includes(c.color)) out.color = c.color;
  return out;
}

/* `lists` joined, each conversation once (the first one listed wins). */
function entries(...lists) {
  const out = [], seen = new Set();
  for (const list of lists) {
    for (const c of Array.isArray(list) ? list : []) {
      const e = entryOf(c);
      if (!e || !e.sourceId) continue;
      const key = keyOf(e.sourceId, e.sessionId);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
      if (out.length >= MAX_LISTED) return out;
    }
  }
  return out;
}

/* This extension's sessions (src/host/backend.js SessionInfo) in the same shape. */
const ownEntries = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => r && typeof r.id === 'string')
  .map((r) => ({ sourceId: ownId.current(), label: LABEL, sessionId: r.id, title: r.title || '', cwd: r.cwd || '', lastActiveAt: r.lastActiveAt || 0 }));

/* The rows of a sessionHistory snapshot (src/session-history.js: { key, s, id, title }, newest first, '(untitled)' for
   one without a title, with `sources` giving each agent's label) in the same shape, and each one's row key. */
function historyEntries(snap) {
  const labels = new Map();
  for (const s of snap && Array.isArray(snap.sources) ? snap.sources : []) if (s && typeof s.id === 'string') labels.set(s.id, text(s.label, 80));
  const out = [], keys = new Map();
  for (const r of snap && Array.isArray(snap.rows) ? snap.rows : []) {
    if (!r || typeof r.s !== 'string' || !r.s || typeof r.id !== 'string' || !r.id) continue;
    const title = r.title === '(untitled)' ? '' : r.title;
    out.push({ sourceId: r.s, label: labels.get(r.s) || '', sessionId: r.id, title, cwd: '', lastActiveAt: 0 });
    if (typeof r.key === 'string' && r.key) keys.set(keyOf(r.s, r.id), r.key);
  }
  return { list: out, keys };
}

/*
 * deps:
 *   on()                     the setting agentTower.chat.conversationLinks
 *   active()                 whether a chat page is open in this window
 *   own()                    Promise of this extension's sessions ({ id, title, cwd, lastActiveAt })
 *   openCore(target)         runs agentTower.openConversation with { sourceId, sessionId, title, cwd }, and `onlyOpen`
 *                            true for openSession()'s `onlyOpen`
 *   openOwn(sessionId, handOff, onlyOpen)
 *                            opens one of this extension's conversations here; with `handOff` true it resolves false
 *                            instead when another window has it open, and with `onlyOpen` true also when no page or
 *                            tab of this window has it
 *   log(line)                optional
 *   historyWaitMs            optional, HISTORY_WAIT_MS
 */
function createConversationLinks(deps) {
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const enabled = () => { try { return deps.on() !== false; } catch (_) { return false; } };
  const active = () => { try { return deps.active() === true; } catch (_) { return false; } };
  const historyWait = Number.isFinite(deps.historyWaitMs) && deps.historyWaitMs >= 0 ? deps.historyWaitMs : HISTORY_WAIT_MS;
  const listeners = new Set();
  let core = null, sub = null, coreList = [], ownList = [], ownRead = false, reading = null, again = false;
  /* The session list's entries, and each one's row key by keyOf(). */
  let historySub = null, historyList = [], historyKeys = new Map(), historyTimer = null;
  let list = [], key = '', rev = 0, closed = false, wasOn = null;

  const fire = () => { for (const fn of [...listeners]) { try { fn(); } catch (e) { log(`conversation links: ${(e && e.message) || e}`); } } };
  const usesCore = () => !!(core && Array.isArray(core.features) && core.features.includes('allConversations')
    && typeof core.allConversations === 'function' && typeof core.onDidChangeAllConversations === 'function');
  const usesHistory = () => !!(core && core.sessionHistory && typeof core.sessionHistory.snapshot === 'function'
    && typeof core.sessionHistory.onDidChange === 'function');
  const recompute = () => {
    const next = entries(coreList, ownList, historyList);
    const k = JSON.stringify(next.map((e) => [e.sourceId, e.sessionId, e.title, e.cwd, e.color || '']));
    list = next;
    if (k !== key) { key = k; rev++; fire(); }
  };
  const fromCore = () => {
    let got = [];
    try { got = core.allConversations(); } catch (_) { got = []; }
    coreList = Array.isArray(got) ? got.slice() : [];
    recompute();
  };
  const fromHistory = () => {
    historyTimer = null;
    let snap = null;
    try { snap = core.sessionHistory.snapshot(); } catch (e) { snap = null; log(`conversation links: the session list: ${(e && e.message) || e}`); }
    const got = historyEntries(snap);
    historyList = got.list;
    historyKeys = got.keys;
    recompute();
  };
  const historySoon = (wait = historyWait) => {
    if (historyTimer) return;
    historyTimer = setTimeout(() => { if (!closed && historySub) fromHistory(); else historyTimer = null; }, wait);
    if (historyTimer.unref) historyTimer.unref();
  };
  /* A change during a read may be missing from it, so the sessions are read once more after it. */
  const readOwn = () => {
    if (reading) { again = true; return reading; }
    ownRead = true;
    reading = Promise.resolve().then(() => deps.own()).then((rows) => { ownList = ownEntries(rows); },
      (e) => log(`conversation links: listing the backend's sessions failed: ${(e && e.message) || e}`))
      .then(() => {
        reading = null;
        if (closed) return;
        recompute();
        if (again) { again = false; readOwn(); }
      });
    return reading;
  };
  const unhook = () => {
    if (sub) { try { sub.dispose(); } catch (_) { /* gone */ } sub = null; }
    if (historySub) { try { historySub.dispose(); } catch (_) { /* gone */ } historySub = null; }
    if (historyTimer) { clearTimeout(historyTimer); historyTimer = null; }
  };
  /* Subscribes to Agent Tower only while a page wants the list: as long as anyone is subscribed, Agent Tower reads the
     list of every source. */
  const follow = () => {
    if (closed) return;
    if (!enabled() || !active()) { unhook(); return; }
    if (usesCore() && !sub) {
      try { sub = core.onDidChangeAllConversations(() => { if (!closed && enabled()) fromCore(); }); } catch (e) { sub = null; log(`conversation links: ${(e && e.message) || e}`); }
      if (sub) fromCore();
    }
    /* The session list's rows are read in a task of their own rather than now: the first page to open starts following
       the list, which then builds every row again, since that opening has just changed it. Made in the page's own task,
       that would hold back the page, which goes to the webview once that task ends; the page asks for its view only
       after it has loaded, by which time the rows are read, along with any change the list made meanwhile. */
    if (usesHistory() && !historySub) {
      try { historySub = core.sessionHistory.onDidChange(() => { if (!closed && enabled()) historySoon(); }); } catch (e) { historySub = null; log(`conversation links: ${(e && e.message) || e}`); }
      if (historySub) historySoon(0);
    }
    if (!ownRead) readOwn();
  };
  /* Whether Agent Tower's list or this extension's own has that conversation. */
  const listedBesides = (sourceId, sessionId) => coreList.some((c) => c && c.sessionId === sessionId && ids.same(c.sourceId, sourceId))
    || ownList.some((c) => c.sessionId === sessionId && ids.same(c.sourceId, sourceId));

  return {
    /* Called with the agentTower interface once registration with Agent Tower succeeds. */
    attach(next) { unhook(); core = next || null; coreList = []; historyList = []; historyKeys = new Map(); follow(); recompute(); },
    refresh() { if (!closed && enabled() && active()) { follow(); readOwn(); } },
    /* The setting changed, or a page opened or closed. */
    settingChanged() {
      const now = enabled();
      follow();
      if (wasOn !== null && now !== wasOn) { rev++; fire(); }
      wasOn = now;
    },
    current() {
      wasOn = enabled();
      if (!wasOn) return { rev, list: [] };
      follow();
      return { rev, list };
    },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    /* Resolves to 'here', 'agentTower' or 'nowhere'. `near`, when given, is { cwd } of the conversation the link is on:
       the folder of a conversation no list has yet, such as a review or a fork that page has just started in its own
       folder. */
    async open(sourceId, sessionId, near) {
      if (typeof sourceId !== 'string' || typeof sessionId !== 'string' || !sessionId) return 'nowhere';
      const c = list.find((e) => ids.same(e.sourceId, sourceId) && e.sessionId === sessionId);
      const nearCwd = near && typeof near.cwd === 'string' ? near.cwd : '';
      const target = { sourceId, sessionId, title: c ? c.title : '', cwd: (c && c.cwd) || nearCwd };
      if (ids.same(sourceId, ownId.current()) && (await deps.openOwn(sessionId, !!core)) !== false) return 'here';
      /* The session list knows where it is open, so it opens a closed one without first asking the other windows, and
         says so when another window or program has it. A row it no longer has goes to Agent Tower. */
      const row = historyKeys.get(keyOf(sourceId, sessionId));
      if (row && usesHistory() && typeof core.sessionHistory.open === 'function' && !listedBesides(sourceId, sessionId)) {
        let got;
        try { got = await core.sessionHistory.open(row, 'tab'); } catch (e) { got = undefined; log(`conversation links: opening from the session list: ${(e && e.message) || e}`); }
        if (got !== undefined && got !== 'gone') return 'agentTower';
      }
      if (core) { await deps.openCore(target); return 'agentTower'; }
      return 'nowhere';
    },
    /*
     * A conversation known only by its id, such as the supervisor named on the first line of a supervisor's message;
     * `from` is this extension's conversation the message went to, and `sourceId`, when given, the agent the line names
     * it by. It belongs to the agent whose list it is found in. The lists are tried in order: the links' list; the
     * supervisors that Agent Tower's stewardsOf() names for `from`; Agent Tower's list of every conversation, waiting
     * up to `waitMs` for it; this extension's own sessions. Resolves as open() does. With `onlyOpen`, as a supervisor
     * is opened from its label or badge, one that no window shows and the conversation host does not hold is not opened
     * here: Agent Tower says it is open nowhere.
     */
    async openSession(sessionId, { from = '', sourceId = '', waitMs = OPEN_WAIT_MS, onlyOpen = false } = {}) {
      if (typeof sessionId !== 'string' || !sessionId || sessionId.length > 200) return 'nowhere';
      const want = sessionId.toLowerCase();
      const agent = typeof sourceId === 'string' ? sourceId : '';
      const same = (c) => !!c && typeof c.sessionId === 'string' && c.sessionId.toLowerCase() === want && typeof c.sourceId === 'string' && !!c.sourceId
        && (!agent || ids.same(c.sourceId, agent));
      let hit = list.find(same) || null;
      if (!hit && core && from && Array.isArray(core.features) && core.features.includes('stewardList') && typeof core.stewardsOf === 'function') {
        try { const got = core.stewardsOf(ownId.current(), from); hit = (Array.isArray(got) ? got : []).find(same) || null; } catch (e) { log(`conversation links: stewardsOf: ${(e && e.message) || e}`); }
      }
      if (!hit && usesCore()) {
        const fromAll = () => { let got = []; try { got = core.allConversations(); } catch (_) { got = []; } return (Array.isArray(got) ? got : []).find(same) || null; };
        hit = fromAll() || await new Promise((resolve) => {
          let d = null, timer = null;
          const done = (x) => { clearTimeout(timer); if (d) { try { d.dispose(); } catch (_) { /* gone */ } } resolve(x || null); };
          timer = setTimeout(() => done(fromAll()), waitMs);
          try { d = core.onDidChangeAllConversations(() => { const x = fromAll(); if (x) done(x); }); } catch (e) { log(`conversation links: ${(e && e.message) || e}`); done(null); }
        });
      }
      if (!hit) {
        let rows = [];
        try { rows = ownEntries(await deps.own()); } catch (_) { rows = []; }
        hit = rows.find(same) || null;
      }
      if (!hit) return 'nowhere';
      const target = { sourceId: text(hit.sourceId, 80), sessionId: hit.sessionId, title: text(hit.title, MAX_TITLE), cwd: text(hit.cwd, 1000) };
      const only = onlyOpen === true && !!core;
      if (ids.same(target.sourceId, ownId.current()) && (await deps.openOwn(target.sessionId, !!core, only)) !== false) return 'here';
      if (core) { await deps.openCore(only ? { ...target, onlyOpen: true } : target); return 'agentTower'; }
      return 'nowhere';
    },
    list: () => list,
    dispose() { closed = true; unhook(); listeners.clear(); },
  };
}

module.exports = { createConversationLinks, entries, ownEntries, historyEntries, LABEL, MAX_LISTED, OPEN_WAIT_MS, HISTORY_WAIT_MS, COLORS };

/* Read when asked: the id is picked at activation, after this module has loaded (src/host/source-id.js). */
Object.defineProperty(module.exports, 'SOURCE', { enumerable: true, get: () => ownId.current() });
