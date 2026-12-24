// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * This extension's conversations as a source of Agent Tower (xnervwang.agent-tower, protocol 1; its docs/protocol.md).
 *
 *   tabs            a chat tab is a custom editor of agenttowerchat-session:/<session id> (src/host/chat-editor.js), so the
 *                   session id is in the tab itself and sessionForTab never has to answer '' for one of ours. The
 *                   sidebar's conversation (src/host/chat-sidebar.js) is in no tab: shows() and shownIn() tell it
 *   conversations   the OpenCode ones open in this window (src/host/session-manager.js); one not open here is not
 *                   running; listAllConversations() adds those of the other windows on this machine
 *                   (src/host/window-states.js). src/host/engine-source.js lists the Claude Code and Codex ones, for
 *                   which deps.isOwn is false. The session manager has those open too, with their pages, but every
 *                   member that names a conversation leaves them to their own source: a key that names this source with
 *                   the session id of one of them would otherwise have it shown, opened, changed or typed into here,
 *                   past the checks of its own source
 *   focus           reported by the chat editor when its panel comes to the front (focus())
 *   on the screen   with deps.sidebarFront, the one the sidebar shows while the sidebar is open, whatever tab is in
 *                   front (onScreen), so that the session list counts its replies seen
 *   answers         sent as a user message; a turn in progress queues it, so it counts as submitted. One waiting for
 *                   an approval or for an answer to a form is refused: the message would only go once the user has
 *                   answered in its window, while the sender takes it as delivered
 *   messages        listed with 'messages' when `deps.messages` is given. Sending is through Agent Tower's own channel
 *                   only, with the plugin's message_conversation tool, and
 *                   madeRequest() looks for the call in the conversation's own events (src/host/messages.js). A message
 *                   another conversation sent is delivered as any answer is, unless the conversation runs tools
 *                   without asking (deps.messages.bypasses): then it is only put in the message box, for the user to
 *                   send or not
 *   supervisors     listed with 'supervise' when `deps.supervise` is given: a conversation the user picks as a
 *                   supervisor acts with the plugin's supervise_* tools, and madeRequest() confirms the four request
 *                   kinds by the conversation's events (src/host/supervise.js). Notices and hand-offs come in through
 *                   deliverAnswer as any answer does, even where tools run without asking; only a message from another
 *                   conversation is held there.
 *                   listConversations() and listAllConversations() give a supervisor `steward: true` (`deps.steward`,
 *                   src/host/supervisor-marks.js), whose rows Agent Tower draws with the supervisor's gold crown
 *                   icon (rowIcons, src/host/logo.js STEWARD_STATES); for a conversation another
 *                   window reported, this window's reading of the table decides; and `alive: false` for one whose
 *                   program has stopped though its page is open (`deps.programRuns`, chat/index.js programRunsHere),
 *                   whose row the Conversations view draws with the framed icon
 *   models          listed with 'setModel' when `deps.setModel` is given: at the user's request, a supervisor changes
 *                   the model or effort a conversation uses from its next message (src/host/set-model.js)
 *   plans           the plugin's files (src/workplan); 'brief' is listed while the token mode lets the plugin keep one
 *   time zone       the one the chat pages report, the reader's even when this runs on a remote machine
 *   temporary       listed with the session list's features (src/host/session-source.js) while the Agent Tower attached
 *                   keeps temporary conversations (src/host/temporary.js)
 */
const path = require('path');
const vscode = require('vscode');
const brand = require('../brand');
const { isMessage } = require('../../../src/message-line');
const { withoutMarks } = require('../../../src/title-marks');
const ownId = require('./source-id');
const { reasonOf } = require('../../../src/wait-reason');
const { outcomeOf } = require('../../../src/delivery-receipt');
const { sourceAnswer } = require('./set-model');

const PROTOCOL = 1;
const CORE_ID = 'xnervwang.agent-tower';
const VIEW_TYPE = `${brand.prefix}.chat`;
const SCHEME = 'agenttowerchat-session';
const EXTENSION_ID = `${brand.publisher}.${brand.packageName}`;
/* The source's label, which Agent Tower shows as the agent's name: in its notifications, the Work plan view, the
   Conversations hovers and the New bar. The source's conversations are OpenCode's, as the Claude Code and Codex sources
   are named after their agents (src/host/engine-source.js). */
const LABEL = 'OpenCode';
/* Agent Tower waits ten seconds for a prefill and takes no answer as 'uncertain'; this answers a little before that. */
const PREFILL_MS = 9500;
/* How long draft() may take to put a message in the box. */
const DRAFT_MS = 9500;
/* The refusal of a change to a conversation of another engine, as engine-source.js words its own. */
const NOT_OURS = 'this is not an OpenCode conversation';

/* What a session id in a tab's resource may be. */
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
/* The session id an agenttowerchat-session:/<id> URI names, as it is written, or ''. */
function rawSessionOfUri(uri) {
  if (!uri || uri.scheme !== SCHEME) return '';
  const id = String(uri.path || '').replace(/^\/+/, '').split('/')[0];
  return SESSION_ID.test(id) ? id : '';
}
/*
 * The tabs handed over to another conversation, by the session id their resource names: a Codex conversation's tab that
 * waited for its first message gives its page to the conversation started for that message (chat/index.js
 * startFromStandby), and keeps its resource, as VS Code gives a tab no other. heirs.set(from, to) and drop(from); list()
 * the pairs, for the window to keep them over a reload, and load(pairs) them back.
 */
const HEIRS_MAX = 100;
const heirOf = new Map();
const heirs = {
  set(from, to) {
    if (!SESSION_ID.test(String(from)) || !SESSION_ID.test(String(to)) || from === to) return false;
    heirOf.delete(from);
    heirOf.set(from, to);
    while (heirOf.size > HEIRS_MAX) heirOf.delete(heirOf.keys().next().value);
    return true;
  },
  drop: (from) => heirOf.delete(from),
  get: (from) => heirOf.get(from) || '',
  list: () => [...heirOf],
  load(pairs) {
    for (const p of Array.isArray(pairs) ? pairs : []) if (Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string') heirs.set(p[0], p[1]);
  },
};
/* The session id of an agenttowerchat-session:/<id> URI, or '': the conversation the tab was handed over to, if it was. */
function sessionOfUri(uri) {
  const id = rawSessionOfUri(uri);
  return (id && heirOf.get(id)) || id;
}

/*
 * A chat tab's resource: the session id, then the conversation's title when known. VS Code names a tab whose page has
 * never set a title, such as one restored after a reload and not shown since, after the last part of its resource,
 * which is the title as the tab shows it (tabTitle). Slashes in a title would start a new part, so they are replaced.
 */
const NO_TITLE = 'New conversation';
/* A tab's title as Claude Code's panel shortens its own: over 25 characters, the first 24 and an ellipsis. The marks
   (../src/title-marks.js) go around what is left. */
const TAB_TITLE_MAX = 25;
const tabTitle = (title) => {
  const t = String(title == null ? '' : title);
  return t.length > TAB_TITLE_MAX ? `${t.substring(0, TAB_TITLE_MAX - 1)}\u2026` : t;
};
const tabName = (title) => tabTitle(String(title || '').replace(/[\\/]/g, '\u2215').replace(/[\u0000-\u001f]/g, ' ').trim());
const uriOf = (sessionId, title) => vscode.Uri.from({ scheme: SCHEME, path: `/${sessionId}/${tabName(title) || NO_TITLE}` });
/* The resource for a tab name made already, which may end in the envelope of an unread reply (chat/index.js
   restoredName): a restored tab that has no page shows it, as the Claude Code panel's restored tab keeps its envelope
   until it is clicked. */
const uriOfName = (sessionId, name) => vscode.Uri.from({ scheme: SCHEME, path: `/${sessionId}/${name || NO_TITLE}` });
const rawNameOfUri = (uri) => String((uri && uri.path) || '').split('/').slice(2).join('/');
/* The title a resource carries, without the envelope at its end or the hourglass at its start, if it has them
   (chat/index.js restoredName). */
const nameOfUri = (uri) => withoutMarks(rawNameOfUri(uri));

const isChatTab = (tab) => !!tab && tab.input instanceof vscode.TabInputCustom && String(tab.input.viewType).endsWith(VIEW_TYPE);

/* The activity Agent Tower reads, and `state` for its builds that read only that. */
function stateOf(c) {
  if (c.activity === 'waiting') return 'prompt';
  if (c.activity === 'working') return 'working';
  return c.unseen ? 'unread' : 'idle';
}

function toConversation(s, steward = false) {
  const out = {
    sessionId: s.sessionId,
    title: String(s.title || 'New conversation').slice(0, 200),
    cwd: s.cwd || '',
    state: stateOf(s),
    activity: ['working', 'waiting', 'background'].includes(s.activity) ? s.activity : 'stopped',
    unseen: !!s.unseen,
    running: s.running !== false,
    lastActiveAt: s.lastActiveAt || 0,
    hasPlan: false,
  };
  if (s.lastUserAt > 0) out.lastUserAt = s.lastUserAt;
  if (s.lastReplyAt > 0) out.lastReplyAt = s.lastReplyAt;
  /* As engine-source.js toConversation gives it. */
  if (s.quietAt > 0) out.quietAt = s.quietAt;
  if (s.lastTurnByUser === false) out.lastTurnByUser = false;
  if (s.lastTurnBySupervisor === true) out.lastTurnBySupervisor = true;
  if (steward) out.steward = true;
  if (out.activity === 'waiting') {
    out.waitingFor = reasonOf(s.waitingFor) || { kind: 'permission' };
  }
  return out;
}

function waitReason(s) {
  if (!s || s.activity !== 'waiting') return '';
  const w = s.waitingFor || {};
  /* A held message only fills the box, and draft already turns away a message for a box with text in it. */
  if (w.kind === 'heldMessage') return '';
  if (w.kind === 'question') return 'a question in its window is waiting for an answer';
  if (w.kind === 'plan') return 'a plan in its window is waiting for review';
  if (w.kind === 'choice') return 'a choice in its window is waiting for an answer';
  const tool = typeof w.tool === 'string' ? w.tool.slice(0, 80) : '';
  return tool ? `${tool} is waiting for approval in its window` : 'a tool is waiting for approval in its window';
}

function emitter() {
  const listeners = new Set();
  return {
    event(listener, thisArgs, disposables) {
      const fn = (v) => listener.call(thisArgs, v);
      listeners.add(fn);
      const d = { dispose: () => { listeners.delete(fn); } };
      if (Array.isArray(disposables)) disposables.push(d);
      return d;
    },
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the other listeners still run */ } } },
    dispose() { listeners.clear(); },
  };
}

/*
 * deps:
 *   manager            src/host/session-manager.js
 *   deliver(sessionId, text)  optional: used instead of manager.send, returning what it returns (whether the
 *                      conversation took the message); it also has the conversation's pages show the message queued
 *                      while a turn runs
 *   planDir()          the plans folder (src/workplan planDir)
 *   stoppedWithPlans() optional: Promise of [{ sessionId, title, cwd, lastActiveAt }], conversations not open here whose
 *                      plan file exists, from the list already read
 *   restoredConversations()  optional: Promise of the same for the conversations of the chat tabs of this window that
 *                      VS Code restored and has not shown since (deps.restored)
 *   planPath(id)       optional: src/workplan planPath
 *   brief()            optional: whether the conversations keep a brief in their plans now
 *   planNotice()       optional: null or the row Agent Tower shows above the plan (the plugin not in place, say)
 *   logo()             { light, dark } Uris, or null
 *   rowIcons()         optional: { stopped, working, waiting, background } of { light, dark } Uris, the session list's
 *                      row icons, with `missing` while OpenCode is not found (src/host/logo.js missingIconSets), or null
 *   onDidChangeRowIcons(fn)  optional: fn() once rowIcons() gives or takes away `missing`
 *   reveal(sessionId)  Promise<boolean>: bring its tab, or the sidebar showing it, in this window to the front, also a
 *                      chat tab that has no page of it yet
 *   openHere(sessionId, how)  Promise<boolean>: open it in this window; with `how` { background } its tab behind the one
 *                      in front, the focus left where it is, with { unshown } no tab
 *   shownIn(sessionId) optional: 'sidebar' for the conversation the sidebar shows (src/host/chat-sidebar.js), else 'tab'
 *   restored(sessionId), load(sessionId)  optional: whether a chat tab of this window holds the conversation without
 *                      having shown it since VS Code restored it behind another, and Promise<boolean>: bring that tab to
 *                      the front, which opens the conversation. Such a conversation can take a message, loaded first
 *   hostUnshown(id), openUnshown(id), show(id)  optional: whether the conversation host has the conversation open with
 *                      no window showing it; Promise of opening it here with no page (src/host/session-manager.js
 *                      openUnshown), in place of bringing a restored tab forward while the conversations run in the
 *                      host; Promise of opening its tab here and waiting for its page, for a message that waits in its
 *                      message box
 *   goesOn(id)         optional: whether the conversation goes on with no page of it in this window, as one in the
 *                      conversation host does; its Conversation then has `outlivesPage`, and a close of its tab is not
 *                      held back for its work
 *   sidebarFront()     optional: the conversation the sidebar shows while it is on the screen, or ''. With it, the one in
 *                      front while no tab is active is that one; without it, the one of the latest focus report, which
 *                      a closed tab or a hidden sidebar leaves behind
 *   sidebarAhead()     optional: while the sidebar is on the screen and was brought forward after every chat tab, the
 *                      conversation it shows, or '' when it shows none; otherwise null. Then that one is in front, also
 *                      while a chat tab is the active tab, as the Claude Code panel's Next Session steps from the chat
 *                      page focused last (src/host/chat-sidebar.js aheadOne)
 *   onDidChangeSidebar(fn)  optional: { dispose }; fn() when sidebarFront() or sidebarAhead() may have changed
 *   prefill(sessionId, text, deadline)  optional, and needed for the 'prefill' feature: Promise<{ outcome, reason? }>;
 *                      puts `text` in its message box without sending it, answering by `deadline`, a Date.now() value
 *   trusted()          whether the workspace is trusted
 *   hidden(sessionId)  optional: true for a session not to list (a subagent's, open in a tab restored from before)
 *   allConversations() optional: every window's conversations on this machine
 *   timeZone()         optional: the reader's IANA time zone, or ''
 *   sessions           optional: the session list's members (src/host/session-source.js)
 *   messages           optional, and needed for the 'messages' feature: { madeRequest(sessionId, kind, text, details)
 *                      (src/host/messages.js), bypasses(sessionId), draft(sessionId, text, deadline) }; draft()
 *                      resolves to { outcome, reason? } by `deadline`, a Date.now() value
 *   supervise          optional, and needed for the 'supervise' feature: { madeRequest(sessionId, kind, text, details) }
 *                      for the kinds relay, manage, take-lead, hand-over and model (src/host/supervise.js)
 *   setModel(sessionId, { model, effort, by, shown })  optional, and needed for the 'setModel' feature: Promise of
 *                      { outcome, reason, model, effort, label, from } (src/host/set-model.js)
 *   steward(sessionId) optional: true while that conversation is a supervisor
 *   isOwn(sessionId)   optional: false for a conversation of another engine (Claude Code's, Codex's); without it, or
 *                      when it throws, every conversation counts as OpenCode's, as a new one does whose engine the window
 *                      does not know yet
 *   log(line)          optional
 */
function createAgentTowerSource(deps) {
  const focused = emitter(), changed = emitter(), noticed = emitter(), screened = emitter();
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  /* The session of the latest focus report; cleared once a tab that is not ours comes to the front. */
  let front = '';
  /* The conversation the sidebar shows while it is on the screen, or ''. */
  const sidebarOne = () => { try { return String(deps.sidebarFront() || ''); } catch (_) { return ''; } };
  /* The conversation in front while no tab is active. */
  const tablessFront = () => (typeof deps.sidebarFront !== 'function' ? front : sidebarOne());
  const deliveries = new Map();
  const canPrefill = typeof deps.prefill === 'function';

  const activeTab = () => {
    try { const g = vscode.window.tabGroups.activeTabGroup; return g ? g.activeTab : undefined; } catch (_) { return undefined; }
  };
  /* What deps.sidebarAhead() says while the active tab, `tab`, is a chat tab or there is none; null when a tab not ours
     is the active tab, which is in front whatever the sidebar was. */
  const sidebarAhead = (tab) => {
    if (typeof deps.sidebarAhead !== 'function' || (tab && !isChatTab(tab))) return null;
    try { const v = deps.sidebarAhead(); return typeof v === 'string' ? v : null; } catch (_) { return null; }
  };
  /* This source's conversation in front now, or ''. */
  const ownFront = () => {
    const tab = activeTab();
    const ahead = sidebarAhead(tab);
    const id = ahead !== null ? ahead : isChatTab(tab) ? sessionOfUri(tab.input.uri) : tab ? '' : tablessFront();
    return id && ownsId(id) ? id : '';
  };
  const trusted = () => { try { return deps.trusted ? deps.trusted() !== false : true; } catch (_) { return false; } };

  const messages = deps.messages && typeof deps.messages === 'object' ? deps.messages : null;
  const supervise = deps.supervise && typeof deps.supervise === 'object' ? deps.supervise : null;
  /* Whether OpenCode can supervise now (deps.supervises): true when it does not say. */
  const supervisesNow = () => { try { return typeof deps.supervises !== 'function' || deps.supervises() !== false; } catch (_) { return true; } };
  /* Whether conversation `sessionId` runs tools without asking (deps.messages.bypasses); true when that cannot be
     told. */
  const bypasses = (sessionId) => {
    try { return typeof messages.bypasses === 'function' ? messages.bypasses(sessionId) !== false : true; } catch (_) { return true; }
  };
  function draft(sessionId, text) {
    if (typeof messages.draft !== 'function') return Promise.resolve({ outcome: 'notReceived', reason: 'this window cannot put the message in its message box' });
    const deadline = Date.now() + DRAFT_MS;
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ outcome: 'uncertain', reason: 'this window took too long' }), DRAFT_MS); });
    const doing = Promise.resolve().then(() => messages.draft(sessionId, text, deadline)).then(
      (r) => (r && ['drafted', 'notReceived', 'uncertain'].includes(r.outcome) ? r : { outcome: 'uncertain', reason: 'an unexpected answer from this window\'s chat tab' }),
      (e) => ({ outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }));
    return Promise.race([doing, late]).finally(() => clearTimeout(timer));
  }

  const restored = (sessionId) => { try { return typeof deps.restored === 'function' && deps.restored(sessionId) === true; } catch (_) { return false; } };
  const hostUnshown = (sessionId) => { try { return typeof deps.hostUnshown === 'function' && deps.hostUnshown(sessionId) === true; } catch (_) { return false; } };
  /* In the conversation host a conversation takes a message without a page: one of a restored tab not shown yet, and
     one whose agent goes on there after its tab closed, opens here with no page (deps.openUnshown), and no tab comes to
     the front. With the conversations in this window, a restored tab is brought to the front (deps.load). */
  const opensUnshown = (sessionId) => outlives(sessionId) && typeof deps.openUnshown === 'function' && (restored(sessionId) || hostUnshown(sessionId));
  async function loaded(sessionId) {
    if (deps.manager.has(sessionId)) return true;
    if (opensUnshown(sessionId)) {
      try { await deps.openUnshown(sessionId); } catch (e) { log(`opening ${sessionId} with no page failed: ${(e && e.message) || e}`); }
      return deps.manager.has(sessionId);
    }
    if (!restored(sessionId) || typeof deps.load !== 'function') return false;
    try { await deps.load(sessionId); } catch (_) { /* not loaded */ }
    return deps.manager.has(sessionId);
  }
  /* A message that waits in the message box needs a page: one opened here with no page gets its tab, in this window
     (deps.show). */
  async function paged(sessionId) {
    if (deps.manager.panelOf(sessionId) || typeof deps.show !== 'function') return;
    try { await deps.show(sessionId); } catch (e) { log(`opening the tab of ${sessionId} for a message failed: ${(e && e.message) || e}`); }
  }

  async function deliver(sessionId, text) {
    if (!trusted()) return { outcome: 'notReceived', reason: 'the workspace is not trusted' };
    /* A conversation of another engine takes text through its own source, which decides whether a message waits in its
       box (src/host/engine-source.js); this source's setting is OpenCode's. */
    if (!ownsId(sessionId) || !(await loaded(sessionId))) return { outcome: 'notReceived', reason: 'the conversation is not open in this window' };
    const busy = waitReason(typeof deps.manager.snapshot === 'function' ? deps.manager.snapshot(sessionId) : null);
    if (busy) return { outcome: 'notReceived', reason: busy };
    /* Another conversation's message is not the user's. Where tools run unasked nothing would stop what it asks for,
       so the user decides whether to send it; Claude Code holds such a message the same way when a session bypasses
       permission prompts. */
    if (messages && isMessage(String(text)) && bypasses(sessionId)) { await paged(sessionId); return draft(sessionId, String(text)); }
    let taking;
    try {
      taking = typeof deps.deliver === 'function' ? deps.deliver(sessionId, String(text)) : deps.manager.send(sessionId, String(text));
    } catch (e) {
      return { outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) };
    }
    /* Submitted once the conversation took it (src/delivery-receipt.js); without a receipt, as soon as it is sent. */
    return outcomeOf(await Promise.resolve(taking).catch(() => null));
  }

  const briefOn = () => { try { return deps.brief ? deps.brief() === true : false; } catch (_) { return false; } };
  const hiddenId = (id) => { try { return deps.hidden ? deps.hidden(id) === true : false; } catch (_) { return false; } };
  const stewardOf = (id) => { try { return deps.steward ? deps.steward(id) === true : false; } catch (_) { return false; } };
  const ownsId = (id) => { try { return typeof deps.isOwn !== 'function' || deps.isOwn(id) !== false; } catch (_) { return true; } };
  /* Closing its page ends nothing of a conversation that goes on without it (deps.goesOn). */
  const outlives = (id) => { try { return typeof deps.goesOn === 'function' && deps.goesOn(id) === true; } catch (_) { return false; } };
  /* Its program has stopped though its page is open (deps.programRuns false). */
  const stopped = (id) => { try { return typeof deps.programRuns === 'function' && deps.programRuns(id) === false; } catch (_) { return false; } };
  const own = () => deps.manager.list().filter((x) => ownsId(x.sessionId) && !hiddenId(x.sessionId))
    .map((x) => { const c = toConversation(x, stewardOf(x.sessionId)); if (outlives(x.sessionId)) c.outlivesPage = true; if (stopped(x.sessionId)) c.alive = false; return c; });
  const withSteward = (c) => {
    const out = { ...c };
    delete out.steward;
    if (stewardOf(c.sessionId)) out.steward = true;
    return out;
  };

  const source = {
    protocol: PROTOCOL,
    get features() {
      return ['shows', 'shownIn', 'openHere', ...(typeof deps.sidebarFront === 'function' ? ['onScreen'] : []), ...(briefOn() ? ['brief'] : []), ...(canPrefill ? ['prefill'] : []), ...(messages ? ['messages'] : []),
        ...(supervise && supervisesNow() ? ['supervise'] : []), ...(typeof deps.setModel === 'function' ? ['setModel'] : []), ...(deps.sessions ? deps.sessions.features : [])];
    },
    id: ownId.current(),
    label: LABEL,
    extensionId: EXTENSION_ID,
    get logo() { try { return deps.logo ? deps.logo() : null; } catch (_) { return null; } },
    get rowIcons() { try { return deps.rowIcons ? deps.rowIcons() : null; } catch (_) { return null; } },
    onDidChangeRowIcons: (fn) => (typeof deps.onDidChangeRowIcons === 'function' ? deps.onDidChangeRowIcons(fn) : { dispose() {} }),
    planDir: () => deps.planDir(),
    planPath: (sessionId) => {
      if (deps.planPath) return deps.planPath(sessionId);
      return typeof sessionId === 'string' && sessionOfUri(uriOf(sessionId)) ? path.join(deps.planDir(), `${sessionId}.json`) : null;
    },
    planNotice: () => { try { return deps.planNotice ? deps.planNotice() || null : null; } catch (_) { return null; } },
    onDidChangePlanNotice: noticed.event,
    onDidFocus: focused.event,
    onDidChangeConversations: changed.event,

    sessionForTab(tab) {
      if (!isChatTab(tab)) return null;
      const id = sessionOfUri(tab.input.uri);
      return id && !ownsId(id) ? null : id;
    },

    isFocused(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId || !ownsId(sessionId)) return false;
      const tab = activeTab();
      const ahead = sidebarAhead(tab);
      if (ahead !== null) return ahead === sessionId;
      if (tab && isChatTab(tab)) return sessionOfUri(tab.input.uri) === sessionId;
      if (tab) return false;
      return tablessFront() === sessionId;
    },

    /* The sidebar's conversation while the sidebar is on the screen, also beside a tab in front: the session list
       counts its replies seen. */
    onScreen(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId || typeof deps.sidebarFront !== 'function') return false;
      return sidebarOne() === sessionId && ownsId(sessionId);
    },
    onDidChangeScreen: screened.event,

    /* The ones open here, and stopped ones with a plan file (deps.stoppedWithPlans): Agent Tower keeps those whose plans
       have open rows in its Conversations view. Stopped too, the one of a chat tab restored and not shown since
       (deps.restoredConversations), which the window's entry counts as shown here (window-sessions.js), so that the
       Supervisor panel takes it as open here. */
    async listConversations() {
      const here = own();
      const read = async (fn) => { if (typeof fn !== 'function') return []; try { const x = await fn(); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
      const more = [...await read(deps.stoppedWithPlans), ...await read(deps.restoredConversations)];
      const seen = new Set(here.map((c) => c.sessionId));
      for (const c of more) {
        if (!c || typeof c.sessionId !== 'string' || seen.has(c.sessionId) || !ownsId(c.sessionId) || hiddenId(c.sessionId)) continue;
        seen.add(c.sessionId);
        here.push({ sessionId: c.sessionId, title: String(c.title || 'New conversation').slice(0, 200), cwd: String(c.cwd || ''), state: 'idle',
          activity: 'stopped', unseen: false, running: false, lastActiveAt: Number(c.lastActiveAt) || 0 });
      }
      return here;
    },

    async listAllConversations() {
      if (!deps.allConversations) return own();
      const all = await deps.allConversations();
      return (Array.isArray(all) ? all : []).filter((c) => c && ownsId(c.sessionId) && !hiddenId(c.sessionId)).map(withSteward);
    },

    timeZone() {
      try { const z = deps.timeZone ? deps.timeZone() : ''; return typeof z === 'string' ? z : ''; } catch (_) { return ''; }
    },

    /* Also one that a chat tab of this window holds without having shown it since VS Code restored it (deps.restored):
       deps.reveal brings that tab to the front, which opens the conversation. */
    reveal(sessionId) {
      if (!ownsId(sessionId) || (!deps.manager.has(sessionId) && !restored(sessionId))) return Promise.resolve(false);
      return Promise.resolve().then(() => deps.reveal(sessionId)).then((r) => r === true, () => false);
    },

    shows(sessionId) { return typeof sessionId === 'string' && ownsId(sessionId) && !!deps.manager.panelOf(sessionId); },

    shownIn(sessionId) {
      if (!source.shows(sessionId)) return '';
      try { return deps.shownIn ? deps.shownIn(sessionId) : 'tab'; } catch (_) { return ''; }
    },

    /* `how` as in the list of members above, for a supervisor. */
    openHere(sessionId, _row, how) {
      if (!trusted() || !sessionOfUri(uriOf(String(sessionId || ''))) || !ownsId(String(sessionId))) return Promise.resolve(false);
      const place = how && how.unshown === true ? { unshown: true } : how && how.background === true ? { background: true } : undefined;
      return Promise.resolve().then(() => deps.openHere(sessionId, place)).then((r) => r === true, () => false);
    },

    canDeliver(sessionId) { return trusted() && ownsId(sessionId) && (deps.manager.has(sessionId) || restored(sessionId) || opensUnshown(sessionId)); },

    /* Never rejects, as Agent Tower requires. */
    prefill(sessionId, text) {
      if (!canPrefill) return Promise.resolve({ outcome: 'notReceived', reason: 'this window cannot fill in a message box' });
      if (!trusted()) return Promise.resolve({ outcome: 'notReceived', reason: 'the workspace is not trusted' });
      if (typeof sessionId !== 'string' || sessionOfUri(uriOf(sessionId)) !== sessionId || !ownsId(sessionId)) return Promise.resolve({ outcome: 'notReceived', reason: 'no such conversation' });
      if (typeof text !== 'string' || !text) return Promise.resolve({ outcome: 'notReceived', reason: 'there is no text to put in' });
      const deadline = Date.now() + PREFILL_MS;
      let timer = null;
      const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ outcome: 'uncertain', reason: 'this window took too long' }), PREFILL_MS); });
      const doing = Promise.resolve().then(() => deps.prefill(sessionId, text, deadline)).then(
        (r) => (r && ['drafted', 'notReceived', 'uncertain'].includes(r.outcome) ? r : { outcome: 'uncertain', reason: 'an unexpected answer from this window\'s chat tab' }),
        (e) => ({ outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }));
      return Promise.race([doing, late]).finally(() => clearTimeout(timer));
    },

    /* A repeated deliveryId gets the first call's result instead of typing the text again, also while that call runs;
       after notReceived the id is dropped, so the caller can retry. */
    deliverAnswer(sessionId, text, opts) {
      const id = opts && typeof opts.deliveryId === 'string' ? opts.deliveryId : '';
      if (!id) return deliver(sessionId, text);
      if (deliveries.has(id)) return deliveries.get(id);
      const p = deliver(sessionId, text);
      deliveries.set(id, p);
      p.then((r) => {
        if (!r || r.outcome === 'notReceived') deliveries.delete(id);
        else setTimeout(() => deliveries.delete(id), 120000).unref?.();
      });
      return p;
    },
  };

  if (messages) {
    /* The plugin's tools write requests on Agent Tower's channel; OpenCode has no channel of its own between
       conversations. */
    source.messaging = Object.freeze({ generic: true, channels: Object.freeze([]) });
  }
  if (messages || supervise) {
    /* 'send' goes to deps.messages and the supervisor kinds to deps.supervise. Never rejects; anything but true
       refuses the request. A request of another engine's conversation is that engine's source's to confirm, as for
       everything this source does with a conversation (ownsId). */
    source.madeRequest = (sessionId, kind, text, details) => Promise.resolve()
      .then(() => {
        if (!ownsId(sessionId)) return false;
        const by = kind === 'send' ? messages : supervise;
        return by && typeof by.madeRequest === 'function' ? by.madeRequest(sessionId, kind, text, details) : false;
      })
      .then((r) => r === true, () => false);
  }

  if (typeof deps.setModel === 'function') {
    /* Never rejects, and always answers with every field Agent Tower reads. */
    source.setModel = (sessionId, args) => {
      const end = sourceAnswer;
      if (!trusted()) return Promise.resolve(end({ outcome: 'refused', reason: 'the workspace is not trusted' }));
      if (!ownsId(sessionId)) return Promise.resolve(end({ outcome: 'refused', reason: NOT_OURS }));
      return Promise.resolve().then(() => deps.setModel(sessionId, args)).then(end,
        (e) => end({ outcome: 'failed', reason: String((e && e.message) || e) }));
    };
  }

  if (deps.sessions) {
    const s = deps.sessions;
    source.onDidChangeSessions = s.onDidChangeSessions;
    source.onDidChangeAccountInfo = s.onDidChangeAccountInfo;
    source.onDidChangeSessionsNotice = s.onDidChangeSessionsNotice;
    for (const k of ['listSessions', 'runSessionAction', 'describeDeletion', 'wantSessionDetail', 'importSessions', 'noteSeen', 'accountInfo', 'sessionsNotice']) {
      source[k] = (...a) => s[k](...a);
    }
    /* An action on a conversation of another engine (open, rename, delete, close, fork) is refused here, and the
       session source is asked about this source's own only; a create names none. */
    source.runSessionAction = async (action, sessionIds, args) => {
      const ids = action !== 'create' && Array.isArray(sessionIds) ? sessionIds : null;
      const ours = ids ? ids.map((id) => ownsId(String(id))) : null;
      if (!ids || ours.every(Boolean)) return s.runSessionAction(action, sessionIds, args);
      const mine = ids.filter((_, i) => ours[i]);
      const done = mine.length ? await s.runSessionAction(action, mine, args) : null;
      const got = done && Array.isArray(done.results) ? done.results : [];
      let next = 0;
      const results = ids.map((id, i) => (ours[i] ? got[next++] : { sessionId: String(id), outcome: 'refused', reason: NOT_OURS })).filter(Boolean);
      return { ...(done || {}), results };
    };
    /* What the list marks read or unread reaches the tabs of the conversations open here too (deps.seenInList). */
    if (typeof deps.seenInList === 'function') {
      source.noteSeen = (sessionIds, seen) => {
        const ids = (Array.isArray(sessionIds) ? sessionIds : []).filter((id) => typeof id === 'string' && ownsId(id));
        try { if (ids.length) deps.seenInList(ids, seen !== false); } catch (_) { /* the tabs keep their marks */ }
        return s.noteSeen(sessionIds, seen);
      };
    }
    Object.defineProperty(source, 'sessionActions', { get: () => s.sessionActions, enumerable: true });
  }

  /* The sidebar coming in front of the chat tabs, or going behind them, changes the conversation in front: a new one of
     this source's is reported. Shown or hidden, it changes what is on the screen (onScreen). */
  let sidebarSaw = '';
  const sidebarSub = typeof deps.onDidChangeSidebar === 'function' ? deps.onDidChangeSidebar(() => {
    const id = ownFront();
    if (id && id !== sidebarSaw) focused.fire({ sessionId: id });
    sidebarSaw = id;
    screened.fire();
  }) : null;

  return {
    source,
    /* The same list as listConversations(), for the window state file. */
    conversations: own,
    /* A page of another engine's conversation (Claude Code, Codex) is that engine's source's to report: told as this
       source's, the core would look for its plan among OpenCode's. */
    focus(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return;
      if (!ownsId(sessionId)) { front = ''; return; }
      front = sessionId;
      focused.fire({ sessionId });
    },
    /* `tab` is the active tab. */
    tabsChanged(tab) { if (tab && !isChatTab(tab)) front = ''; },
    refocus() {
      const id = ownFront();
      if (id) focused.fire({ sessionId: id });
    },
    changed() { changed.fire(); },
    noticeChanged() { noticed.fire(); },
    log,
    dispose() {
      if (sidebarSub) { try { sidebarSub.dispose(); } catch (_) { /* gone */ } }
      focused.dispose(); changed.dispose(); noticed.dispose(); screened.dispose(); deliveries.clear();
    },
  };
}

/*
 * Resolves to { accepted, code, reason, registration, core }, `core` being the agentTower interface once accepted.
 * Never throws: without Agent Tower, or refused by it, the extension works on its own.
 */
async function register(source, { log = () => {}, core: given = null } = {}) {
  if (given) return accept(given, source, log);
  const ext = vscode.extensions.getExtension(CORE_ID);
  if (!ext) { log('Agent Tower is not installed or not enabled'); return { accepted: false, code: 'no-core', reason: 'Agent Tower is not installed', registration: null }; }
  let api;
  try { api = ext.isActive ? ext.exports : await ext.activate(); } catch (e) {
    log(`Agent Tower did not start: ${(e && e.message) || e}`);
    return { accepted: false, code: 'no-core', reason: 'Agent Tower did not start', registration: null };
  }
  return accept(api && api.agentTower, source, log);
}

function accept(core, source, log) {
  if (!core || typeof core.registerSource !== 'function') {
    log('Agent Tower has no agentTower interface');
    return { accepted: false, code: 'no-core', reason: 'Agent Tower has no agentTower interface', registration: null };
  }
  let r;
  try { r = core.registerSource(source); } catch (e) { r = { accepted: false, code: 'failed', reason: String((e && e.message) || e) }; }
  if (r && r.accepted === true && r.registration && typeof r.registration.dispose === 'function') {
    log(`registered with Agent Tower ${core.version || ''}`.trim());
    return { accepted: true, code: '', reason: '', registration: r.registration, core };
  }
  const code = (r && r.code) || 'failed', reason = (r && r.reason) || 'no reason given';
  log(`Agent Tower did not accept the registration (${code}): ${reason}`);
  return { accepted: false, code, reason, registration: null };
}

module.exports = { createAgentTowerSource, register, toConversation, stateOf, waitReason, sessionOfUri, rawSessionOfUri, heirs, uriOf, uriOfName, tabName, tabTitle, nameOfUri, rawNameOfUri, isChatTab, PROTOCOL, CORE_ID, VIEW_TYPE, SCHEME, EXTENSION_ID, DRAFT_MS };

/* Read when asked: the id is picked at activation, after this module has loaded (src/host/source-id.js). */
Object.defineProperty(module.exports, 'ID', { enumerable: true, get: () => ownId.current() });
