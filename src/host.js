// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Starts the host: the registration interface other extensions get from activate(), the check for whether anything
 * here uses this extension at all, and the views (src/views.js), which are built only once something does.
 *
 * start() returns before any other extension has activated and does nothing that waits: dependents are found in the
 * installed manifests, and everything that touches the disk is deferred and runs only while there is a dependent and
 * the workspace is trusted. The one exception is the watch for a later version of this extension (watchUpdates), which
 * reads one small file and needs only a trusted workspace.
 */
const path = require('path');
const vscode = require('vscode');
const sources = require('./sources');
const sessionWindows = require('./session-windows');

const ARCHIVE_MAX = 50;
const dependents = require('./dependents');
const compat = require('./compat');
const PACKAGE = require('../package.json');
const buildId = require('./build-id');
const noticeTime = require('./notice-time');
const confirmRequest = require('./confirm-request');
const setModel = require('./set-model');
const updateNotice = require('./update-notice');
const oldExtensions = require('./old-extensions');
const switchover = require('./switchover');
const sessionHistory = require('./session-history');
const systemNotices = require('./system-notices');
const editMenu = require('./edit-menu');

const FAMILY = 'agent-tower';
/*
 * The views, the status bar entry and the commands are hidden by one context key, and it reads the other way round:
 * they show unless agentTower.alone says this extension is installed with nothing that uses it. A key this extension
 * sets does not exist until activate() has run, and VS Code puts a window's panel back while extensions are still
 * starting: a view whose `when` wants a key of ours would be inactive at that moment (viewContainerModel.ts sets
 * state.active from the `when` when the view is added, which happens as the manifests are read), its container would
 * come up with nothing in it, and the panel the window had open would be replaced by another. Reading the key the other
 * way round means an unset key shows the views, which is what a window with a dependent installed wants. The price is
 * that a window which really is alone draws them for a moment before the key is set.
 *
 * The key is set the same way in Restricted Mode, where nothing that uses this extension can be seen at all: Claude
 * Code does not run there, and VS Code disables an extension whose own dependency is disabled. The views would be empty
 * either way, and what the reader asked for is that nothing is shown without a feature extension. What an untrusted
 * window does not do is say anything or write down that it has: a dependent that is only disabled, not missing, would
 * make that notice wrong, and once said it is said for good. It is worked out again on onDidGrantWorkspaceTrust.
 */
const ALONE_KEY = 'agentTower.alone';
const HAD_KEY = 'agentTower.hadDependents';
const TOLD_KEY = 'agentTower.toldAlone';
/* How long after start the one-off notices wait, so they do not compete with the window opening. */
const NOTICE_DELAY_MS = 4000;
/* How long the session list and the scheduled tasks' form wait, at most, for the chat pages to look for the agents'
   programs again (host.lookForAgents): a look reads a few paths and normally takes far less. */
const LOOK_AGENTS_MS = 1500;
/* Every command the manifest declares. They are registered at once, so none is ever missing, and handed to the views
   once those exist. */
const COMMANDS = ['refreshWorkPlan', 'openWorkPlanFile', 'showWorkPlanDetail', 'showConversations', 'answerQuestion',
  'openConversation', 'showBrief', 'goToConversation', 'showStatus', 'restoreWebviewRequestLimit', 'chooseTokenMode', 'openAttention',
  'showAttention', 'showWorkPlanOf', 'answerQuestionOf', 'writeAboutRow', 'archiveClosedRows', 'searchSessions', 'filterSessions', 'newSessionGroup', 'newSession',
  'reopenClosedConversation', 'findConversation', 'newTemporaryConversation', 'openSettings', 'newScheduledTask', 'showScheduledTasks',
  'editUndo', 'editRedo', 'editSelectAll',
  'pauseAllScheduledTasks', 'openDependencyGraph', 'openGlobalConversations', 'nextConversation', 'previousConversation'];

/* The interface returned when start() threw: present, so a dependent extension can tell why it was not taken. */
function unavailable(error) {
  const why = 'Agent Tower could not start: ' + String((error && error.message) || error || 'unknown error');
  return Object.freeze({
    family: FAMILY, version: PACKAGE.version, protocol: sources.PROTOCOL, accepts: sources.ACCEPTS.slice(), features: [],
    registerSource: () => ({ accepted: false, code: sources.REFUSED.failed, reason: why, registration: null }),
  });
}

const disposable = (fn) => (typeof vscode.Disposable === 'function' ? new vscode.Disposable(fn) : { dispose: fn });

async function offerReload(text) {
  const reload = 'Reload Window';
  if (await noticeTime.info(vscode, text, reload) === reload) await vscode.commands.executeCommand('workbench.action.reloadWindow');
}

/*
 * `opts.views(host)` builds the views and returns { attach(entry), detach(entry), dispose() } (src/views.js); without
 * it, sources register and nothing is drawn. `opts.limit` and `opts.tokenMode` build the request limit and the token
 * mode's notice and status bar entry (src/request-limit.js, src/token-choice.js). `opts.fetch` replaces fetch() for the
 * gallery lookups, `opts.noticeDelayMs` the wait before the one-off notices and `opts.statusWaitMs` how long Show Status
 * waits for each engine of the chat pages (src/engine-status.js), in tests; `opts.viewOptions` is passed on to the views.
 * `opts.switchover` replaces the switchover's options (src/switchover/), in tests: its `run` and `home`.
 */
function start(context, log, opts = {}) {
  const say = (m) => { try { if (log) log.appendLine(`${new Date().toISOString()} ${m}`); } catch (_) { /* no log */ } };
  const memento = context.globalState;
  const core = { version: String(PACKAGE.version), accepts: sources.ACCEPTS.slice(), protocol: sources.PROTOCOL };
  const registry = new sources.Registry();
  const timers = new Set();
  const later = (fn, ms) => { const t = setTimeout(() => { timers.delete(t); try { fn(); } catch (e) { say(`${(e && e.stack) || e}`); } }, ms); timers.add(t); return t; };
  let closing = false;
  let views = null;
  /* The pages of this window that can put up a notification of the operating system (src/system-notices.js), kept here
     because a chat page restored at start-up links itself before the views are built. */
  const noticePages = systemNotices.createRegistry({ log: say });
  /* The chat pages' listeners of the dependency graph (core.depGraph), kept here because a page restored at start-up asks
     before the views are built; hookDep() joins them to the graph once it is there. */
  const depChanged = new Set();
  const depWanted = new Set();
  let depHooked = null;
  const hookDep = () => {
    const g = views && views.depGraph;
    if (!g || depHooked === g) return;
    depHooked = g;
    g.onDidChange(() => { for (const fn of [...depChanged]) { try { fn(); } catch (_) { /* a failing listener is ignored */ } } });
    g.onDidWantMap((a, b) => { for (const fn of [...depWanted]) { try { fn(a, b); } catch (_) { /* a failing listener is ignored */ } } });
    for (const fn of [...depChanged]) { try { fn(); } catch (_) { /* ignored */ } }
  };
  const host = {
    vscode, context, say, registry, core, later,
    trusted: () => vscode.workspace.isTrusted !== false,
    closing: () => closing,
    systemNotices: noticePages,
  };

  /*
   * Every conversation of every source, for a dependent extension that links to conversations (allConversations in
   * docs/protocol.md). The views gather it from the lists they already read for the notifications, on each pass of the
   * Conversations tree, but only while something listens for its changes.
   */
  const everyone = { list: [], listeners: 0, changes: sources.emitter() };
  host.everyone = {
    wanted: () => everyone.listeners > 0,
    /* As last gathered: kept only while something listens for its changes. */
    list: () => everyone.list,
    set(list, changed) {
      everyone.list = Object.freeze(list.map((c) => Object.freeze(Object.assign({}, c))));
      if (changed) everyone.changes.fire();
    },
  };
  const listenEveryone = (listener, thisArgs, disposables) => {
    if (typeof listener !== 'function') throw new TypeError('a listener is a function');
    const d = everyone.changes.event(listener, thisArgs);
    everyone.listeners++;
    let gone = false;
    const sub = disposable(() => { if (gone) return; gone = true; everyone.listeners--; d.dispose(); });
    if (Array.isArray(disposables)) disposables.push(sub);
    if (everyone.listeners === 1 && views && typeof views.listSoon === 'function') { try { views.listSoon(); } catch (_) { /* the next pass */ } }
    return sub;
  };

  /*
   * planSummary() and onDidChangePlanSummary, for a dependent extension that draws a plan bar (docs/protocol.md). The
   * views work the summaries out from the plans they read anyway, and fire one change per conversation, only while
   * something listens.
   */
  const summaryChanges = sources.emitter();
  let summaryListeners = 0;
  host.planSummaries = { wanted: () => summaryListeners > 0, fire: (e) => summaryChanges.fire(e) };
  const listenSummaries = (listener, thisArgs, disposables) => {
    if (typeof listener !== 'function') throw new TypeError('a listener is a function');
    const d = summaryChanges.event(listener, thisArgs);
    summaryListeners++;
    let gone = false;
    const sub = disposable(() => { if (gone) return; gone = true; summaryListeners--; d.dispose(); });
    if (Array.isArray(disposables)) disposables.push(sub);
    return sub;
  };
  /* Callers may name OpenCode's source by its other id (src/source-ids.js); the views compare ids as this window's
     registry has them. */
  const local = (id) => { const e = typeof id === 'string' ? registry.entry(id) : null; return e ? e.id : id; };
  const localTarget = (t) => {
    const id = t && typeof t === 'object' ? sources.get(t, 'sourceId') : undefined;
    return typeof id === 'string' && local(id) !== id ? Object.assign({}, t, { sourceId: local(id) }) : t;
  };
  const summaryOf = (a, b) => {
    const one = a && typeof a === 'object';
    const sourceId = local(one ? sources.get(a, 'sourceId') : a), sessionId = one ? sources.get(a, 'sessionId') : b;
    try { return views && typeof views.planSummary === 'function' ? views.planSummary(sourceId, sessionId) : null; } catch (e) { say(`plan summary: ${(e && e.message) || e}`); return null; }
  };

  /* deliver({ sourceId, sessionId, text }) resolves to a frozen { outcome, reason } and never rejects
     (docs/protocol.md). */
  const deliverTo = (target) => {
    const no = (reason) => Promise.resolve(Object.freeze({ outcome: 'notReceived', reason }));
    if (closing) return no('this window is closing');
    if (!host.trusted()) return no('Agent Tower sends nothing in Restricted Mode');
    try {
      if (!views || typeof views.deliver !== 'function') return no('Agent Tower\'s views are not running in this window');
      return Promise.resolve(views.deliver(localTarget(target))).catch((e) => Object.freeze({ outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }));
    } catch (e) { return no(String((e && e.message) || e).slice(0, 200)); }
  };
  /* answerDraft({ sourceId, sessionId, row, text, from }) resolves to a frozen { outcome, reason } and never rejects
     (docs/protocol.md). */
  const answerDraftTo = (target) => {
    const no = (reason) => Promise.resolve(Object.freeze({ outcome: 'notReceived', reason }));
    if (closing) return no('this window is closing');
    if (!host.trusted()) return no('Agent Tower takes no answers in Restricted Mode');
    try {
      if (!views || typeof views.answerDraft !== 'function') return no('Agent Tower\'s views are not running in this window');
      return Promise.resolve(views.answerDraft(localTarget(target))).catch((e) => Object.freeze({ outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }));
    } catch (e) { return no(String((e && e.message) || e).slice(0, 200)); }
  };
  /* closeConversation({ sourceId, sessionId, confirmed }) and resumeConversation({ sourceId, sessionId, text, title, cwd })
     resolve to a frozen result and never reject (docs/protocol.md); `none(reason, outcome)` builds the result when
     the call does not reach src/views.js or fails there. */
  const viewsDo = (name, target, none) => {
    if (closing) return Promise.resolve(none('this window is closing'));
    if (!host.trusted()) return Promise.resolve(none(`Agent Tower ${{ closeConversation: 'closes', setModel: 'changes' }[name] || 'opens'} nothing in Restricted Mode`));
    try {
      if (!views || typeof views[name] !== 'function') return Promise.resolve(none('Agent Tower\'s views are not running in this window'));
      return Promise.resolve(views[name](localTarget(target))).catch((e) => none(String((e && e.message) || e).slice(0, 200), 'failed'));
    } catch (e) { return Promise.resolve(none(String((e && e.message) || e).slice(0, 200), 'failed')); }
  };
  const closeTo = (target) => viewsDo('closeConversation', target, (reason, outcome = 'refused') => Object.freeze({ outcome, reason }));
  const resumeTo = (target) => viewsDo('resumeConversation', target, (reason, outcome = 'refused') => Object.freeze({ outcome, reason, opened: false }));
  const modelTo = (target) => viewsDo('setModel', target, (reason, outcome = 'refused') => setModel.resultOf({ outcome, reason }));
  const confirm = confirmRequest.create({ registry, trusted: () => host.trusted(), closing: () => closing, say });
  /* Asks only a source registered in this window; anything but an absolute path comes back as ''. */
  const planPathOf = (a, b) => {
    const one = a && typeof a === 'object';
    const sourceId = one ? sources.get(a, 'sourceId') : a, sessionId = one ? sources.get(a, 'sessionId') : b;
    if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) return '';
    const source = registry.get(sourceId);
    const file = source ? sources.planFileOf(source, sessionId) : '';
    return file && path.isAbsolute(file) ? file : '';
  };

  /*
   * stewardOf(), stewardsOf() and onDidChangeStewards (docs/protocol.md): the stewards that look after a conversation.
   * stewardsOf() merges the lists of the sources with 'stewardList' and puts the conversation's lead first.
   * stewardOf() returns that lead; when no source marks one, it returns the first answer from the sources registered
   * here that list 'stewards'.
   * However many things change the answers in one turn, the event fires once.
   */
  const stewardChanges = sources.emitter();
  let stewardsDue = false;
  const stewardsMoved = () => {
    if (closing || stewardsDue) return;
    stewardsDue = true;
    later(() => { stewardsDue = false; if (!closing) stewardChanges.fire(); }, 0);
  };
  const listenStewards = (listener, thisArgs, disposables) => {
    if (typeof listener !== 'function') throw new TypeError('a listener is a function');
    const d = stewardChanges.event(listener, thisArgs);
    const sub = disposable(() => d.dispose());
    if (Array.isArray(disposables)) disposables.push(sub);
    return sub;
  };
  /* onDidChangeSessionDeletionDue: the session list's, once the views are built (src/session-list.js). */
  const dueChanges = sources.emitter();
  const listenDeletionDue = (listener, thisArgs, disposables) => {
    if (typeof listener !== 'function') throw new TypeError('a listener is a function');
    const d = dueChanges.event(listener, thisArgs);
    const sub = disposable(() => d.dispose());
    if (Array.isArray(disposables)) disposables.push(sub);
    return sub;
  };
  /* onDidChangeTemporary passes on the session list's event once the views are built (src/session-list.js). */
  const tempChanges = sources.emitter();
  const listenTemporary = (listener, thisArgs, disposables) => {
    if (typeof listener !== 'function') throw new TypeError('a listener is a function');
    const d = tempChanges.event(listener, thisArgs);
    const sub = disposable(() => d.dispose());
    if (Array.isArray(disposables)) disposables.push(sub);
    return sub;
  };
  /* The chat pages' history list follows the session list's changes once the views are built (src/session-history.js). */
  const historyChanges = sources.emitter();
  const listenHistory = (listener, thisArgs, disposables) => {
    if (typeof listener !== 'function') throw new TypeError('a listener is a function');
    const d = historyChanges.event(listener, thisArgs);
    const sub = disposable(() => d.dispose());
    if (Array.isArray(disposables)) disposables.push(sub);
    return sub;
  };
  const newAgentChanges = sources.emitter();
  let newDefault = '';
  /* The chat pages' scheduled tasks follow the window's part of them once the views are built
     (src/scheduled-tasks/window.js page). */
  const scheduleChanges = sources.emitter();
  const schedulePages = () => {
    try { return !closing && views && typeof views.scheduledPages === 'function' ? views.scheduledPages() : null; } catch (_) { return null; }
  };
  const NO_SCHEDULES = () => ({ on: false, tasks: [], asks: [] });
  host.newDefault = () => newDefault;
  /* The chat pages' looks for the agents' programs (newAgent.onDidWantAgents), which the session list and the scheduled
     tasks' form ask for as a list of the agents for a new conversation opens: each is waited for, LOOK_AGENTS_MS at most,
     and one that fails counts as done. */
  const agentLooks = new Set();
  host.lookForAgents = () => {
    const looks = [...agentLooks].map((fn) => Promise.resolve().then(fn).catch((e) => { say(`new conversations' agents: looking for their programs: ${(e && e.message) || e}`); }));
    if (!looks.length) return Promise.resolve();
    let timer = null;
    const late = new Promise((r) => { timer = setTimeout(r, LOOK_AGENTS_MS); });
    return Promise.race([Promise.all(looks), late]).then(() => { clearTimeout(timer); });
  };
  const newAgentNow = () => {
    try { return !closing && views && views.sessionList && typeof views.sessionList.newAgent === 'function' ? String(views.sessionList.newAgent() || '') : ''; } catch (_) { return ''; }
  };
  /* Null in Restricted Mode, where deliver() could not hand anything to a steward either. */
  const stewardQuery = (a, b) => {
    const one = a && typeof a === 'object';
    const sourceId = local(one ? sources.get(a, 'sourceId') : a), sessionId = one ? sources.get(a, 'sessionId') : b;
    return host.trusted() && sources.usableId(sourceId) && sources.usableId(sessionId) ? { sourceId, sessionId } : null;
  };
  /* Merges the sources' lists in registration order. A steward that several sources list appears once, with the title
     the first of them gives, and the list stops at sources.MAX_STEWARDS. The first steward a source marks as lead goes
     first; a lead that a later source marks is kept as an ordinary entry. */
  /* While Agent Tower keeps the supervisors (src/supervisors/window.js sets host.supervisors), its own table answers
     first, as a source listing 'stewardList' would. */
  const ownStewards = (q) => {
    const own = host.supervisors;
    if (!own || typeof own.stewardsOf !== 'function') return [];
    let list = [];
    try { list = own.stewardsOf(q.sourceId, q.sessionId) || []; } catch (_) { list = []; }
    const out = [];
    for (const s of list) {
      const p = s && typeof s.key === 'string' ? require('./supervisors/keys').parse(s.key) : null;
      if (p) out.push({ sourceId: p.sourceId, sessionId: p.sessionId, title: String(s.title || '').trim().slice(0, sources.MAX_STEWARD_TITLE || 200), lead: s.lead === true });
    }
    return out;
  };
  /* The registered sources that list 'stewardList', read once per synchronous run of code: a session list of
     thousands of rows asks for each row's stewards in one pass, and a source's features may be a getter that reads its
     settings on every read. They are read again when a source is registered or removed, and at the next microtask. */
  let listers = null;
  registry.onDidChange(() => { listers = null; });
  const stewardListers = () => {
    if (listers) return listers;
    const now = registry.list().filter((entry) => sources.supports(entry.source, 'stewardList'));
    listers = now;
    queueMicrotask(() => { if (listers === now) listers = null; });
    return now;
  };
  const joinedStewards = (q) => {
    const all = new Map();
    let lead = '';
    for (const s of ownStewards(q)) {
      const key = sources.keyPart(s.sourceId) + '/' + sources.keyPart(s.sessionId);
      if (!lead && s.lead) lead = key;
      if (!all.has(key)) all.set(key, s);
    }
    for (const entry of stewardListers()) {
      if (lead && all.size >= sources.MAX_STEWARDS) break;
      for (const s of sources.stewardsOf(entry.source, q.sourceId, q.sessionId)) {
        const key = sources.keyPart(s.sourceId) + '/' + sources.keyPart(s.sessionId);
        if (!lead && s.lead) lead = key;
        if (!all.has(key)) all.set(key, s);
      }
    }
    const out = [];
    if (lead) out.push({ ...all.get(lead), lead: true });
    for (const [key, s] of all) {
      if (out.length >= sources.MAX_STEWARDS) break;
      if (key !== lead) out.push({ ...s, lead: false });
    }
    return out;
  };
  const stewardOf = (a, b) => {
    const q = stewardQuery(a, b);
    if (!q) return null;
    const first = joinedStewards(q)[0];
    if (first && first.lead) return Object.freeze({ sourceId: first.sourceId, sessionId: first.sessionId });
    for (const entry of registry.list()) {
      const steward = sources.stewardOf(entry.source, q.sourceId, q.sessionId);
      if (steward) return steward;
    }
    return null;
  };
  /* Whether a VS Code window on this machine shows a conversation. Read from the window entries of the sources
     registered here (src/session-windows.js), at most every OPEN_MS. */
  const OPEN_MS = 2000;
  let shown = { at: 0, keys: new Map() };
  const shownAnywhere = (sourceId, sessionId) => {
    if (Date.now() - shown.at >= OPEN_MS) {
      const dirs = registry.list().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) }));
      shown = { at: Date.now(), keys: sessionWindows.elsewhere(dirs, { self: -1 }) };
    }
    /* The window entries name a conversation with the id its source registered, which a source's answer about a
       supervisor may give as OpenCode's other id. */
    return shown.keys.has(JSON.stringify([String(local(sourceId)), String(sessionId)]));
  };
  /* The conversations the conversation host has open, its agent going on with no page of it (src/agent-host/alive.js),
     as { has(sourceId, sessionId), list() }. Counted only while this window's chat pages run their conversations there
     (agentTower.chat.runInBackground, read at activation as the chat pages read it): with the setting off, closing a tab
     stops its agent. */
  const inHost = (() => {
    if (opts.hostAlive && typeof opts.hostAlive.has === 'function') return opts.hostAlive;
    const none = { has: () => false, list: () => [] };
    let on = true;
    try { on = vscode.workspace.getConfiguration('agentTower.chat').get('runInBackground', true) !== false; } catch (_) { on = true; }
    if (!on) return none;
    let alive = null;
    const reader = () => {
      if (!alive) alive = require('./agent-host/alive').createAlive({ instancesDir: require('./agent-host/dirs').dirs().instances });
      return alive;
    };
    return {
      has: (sourceId, sessionId, fresh) => { try { return reader().has(String(sourceId), String(sessionId), fresh === true); } catch (_) { return false; } },
      list: () => { try { return reader().list(); } catch (_) { return []; } },
    };
  })();
  const hostAlive = (sourceId, sessionId) => inHost.has(local(sourceId), sessionId) === true;
  /* The same, the host's state file read now rather than as it was read up to a few seconds before: for a link to a
     conversation, which may come right after the host began to hold it (a new conversation, its tab closed at once). */
  const hostAliveNow = (sourceId, sessionId) => inHost.has(local(sourceId), sessionId, true) === true;
  /* Whether another VS Code window on this machine shows a conversation, read afresh from their window entries: for a
     link, a model change or a rename to a conversation whose agent goes on in the host, where shownAnywhere()'s reading
     can be up to OPEN_MS old and lists this window's own tab too, closed a moment before. This window's own tabs are
     the caller's to look at. */
  const shownElsewhereNow = (sourceId, sessionId) => {
    try {
      const dirs = registry.list().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) }));
      return sessionWindows.elsewhere(dirs).has(JSON.stringify([String(local(sourceId)), String(sessionId)]));
    } catch (_) { return false; }
  };
  /* Whether a conversation is open: a VS Code window on this machine shows it, or its agent runs on in the conversation
     host with no page of it. A link to it, a message, a supervisor's word, a model change and a rename go to it as to
     one a tab shows; the Supervisor panel lists it. */
  const openAnywhere = (sourceId, sessionId) => shownAnywhere(sourceId, sessionId) || hostAlive(sourceId, sessionId);
  const stewardsOf = (a, b) => {
    const q = stewardQuery(a, b);
    const out = q ? joinedStewards(q) : [];
    return Object.freeze(out.map((s) => Object.freeze({
      sourceId: s.sourceId, sessionId: s.sessionId, title: s.title, open: openAnywhere(s.sourceId, s.sessionId), lead: s.lead,
    })));
  };
  /* Asks the sources with 'stewardManaged' about the supervisor in registration order and returns the first answer,
     with `open` added to each entry, or null. */
  const managedBy = (a, b) => {
    const q = stewardQuery(a, b);
    if (!q) return null;
    const own = host.supervisors;
    if (own && typeof own.managedBy === 'function') {
      let got = null;
      try { got = own.managedBy(q.sourceId, q.sessionId); } catch (_) { got = null; }
      if (got) {
        const keys = require('./supervisors/keys');
        const withOpen = (list) => (list || []).map((s) => ({ p: keys.parse(s.key), title: String(s.title || '') })).filter((x) => x.p)
          .map((x) => ({ sourceId: x.p.sourceId, sessionId: x.p.sessionId, title: x.title, open: openAnywhere(x.p.sourceId, x.p.sessionId) }));
        return { leads: withOpen(got.leads), observes: withOpen(got.observes) };
      }
    }
    for (const entry of registry.list()) {
      const got = sources.managedBy(entry.source, q.sourceId, q.sessionId);
      if (!got) continue;
      const withOpen = (list) => list.map((s) => ({ sourceId: s.sourceId, sessionId: s.sessionId, title: s.title, open: openAnywhere(s.sourceId, s.sessionId) }));
      return { leads: withOpen(got.leads), observes: withOpen(got.observes) };
    }
    return null;
  };
  const anyStewards = () => !!host.supervisors || registry.list().some((entry) => sources.keepsStewards(entry.source));
  /* For the views: the plan summaries and the session list's hovers show who supervises a conversation, and a
     supervisor's own summary the conversations it manages. */
  host.stewardsOf = stewardsOf;
  host.managedBy = managedBy;
  host.shownAnywhere = shownAnywhere;
  host.openAnywhere = openAnywhere;
  host.hostAlive = hostAlive;
  host.hostAliveNow = hostAliveNow;
  host.shownElsewhereNow = shownElsewhereNow;
  host.hostAliveList = () => inHost.list();
  host.onStewards = (fn) => stewardChanges.event(fn);
  /* For src/supervisors/window.js: its table changed. */
  host.stewardsMoved = () => stewardsMoved();

  /* VS Code's webview request limit (src/request-limit.js), when the caller provides one. */
  const limit = typeof opts.limit === 'function' ? opts.limit(host, { home: opts.home }) : null;
  /* Built before the first look for dependents below: that look writes to globalState, and this has to read it as an
     earlier version left it. */
  let choice = null;
  if (typeof opts.tokenMode === 'function') {
    try { choice = opts.tokenMode(host, { home: opts.home, chat: !!opts.chat }); } catch (e) { say(`the token mode could not start: ${(e && e.stack) || e}`); choice = null; }
  }

  /* ── Whether anything uses this extension ── */
  let deps = [];
  host.dependents = () => deps.slice();
  let active = null;
  const setActive = (on) => {
    if (on === active) return;
    active = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', ALONE_KEY, !on)).catch(() => {});
    if (on && !views && typeof opts.views === 'function' && !closing) {
      try { views = opts.views(host, Object.assign({ home: opts.home, limit }, opts.viewOptions)); } catch (e) { say(`the views could not be built: ${(e && e.stack) || e}`); views = null; }
      hookDep();
      if (views) for (const entry of registry.list()) attachSafely(entry);
      if (views && typeof views.scheduledPages === 'function') {
        try { const pages = views.scheduledPages(); if (pages) pages.onDidChange(() => { if (!closing) scheduleChanges.fire(); }); } catch (_) { /* none told */ }
      }
      if (views && views.sessionList) {
        try { views.sessionList.onDidChangeDeletionDue((e) => { if (!closing) dueChanges.fire(e); }); } catch (_) { /* none told */ }
        try { views.sessionList.onDidChangeTemporary((e) => { if (!closing) tempChanges.fire(Object.freeze({ sourceId: e.sourceId })); }); } catch (_) { /* none told */ }
        try { views.sessionList.onDidChange(() => { if (!closing) historyChanges.fire(); }); } catch (_) { /* none told */ }
        try { views.sessionList.onDidChangeNewAgent(() => { if (!closing) newAgentChanges.fire(); }); } catch (_) { /* none told */ }
        if (!closing) newAgentChanges.fire();
      }
    }
    if (views && typeof views.setActive === 'function') { try { views.setActive(on); } catch (_) { /* drawn next time */ } }
    if (choice) { try { choice.setActive(on); } catch (e) { say(`token mode entry: ${(e && e.message) || e}`); } }
  };
  const attachSafely = (entry) => { try { views.attach(entry); } catch (e) { say(`could not show ${entry.id}: ${(e && e.message) || e}`); } };
  const rescan = () => {
    deps = dependents.dependentsOf(vscode.extensions.all);
    if (deps.length && memento) {
      if (!memento.get(HAD_KEY)) Promise.resolve(memento.update(HAD_KEY, true)).catch(() => {});
    }
    /* Its own chat pages (opts.chat) use it too, also in Restricted Mode, where they start only once the workspace is
       trusted and so register nothing yet. */
    setActive(!!opts.chat || deps.length > 0 || registry.size > 0);
    return deps;
  };
  rescan();
  /* Which package this copy is, for telling apart two of the same version (src/build-id.js). */
  const packedAs = buildId.id();
  say(`started ${core.version}${packedAs ? `, build ${packedAs}` : ''}, protocol ${core.protocol}, accepting ${core.accepts.join(', ')}; `
    + (deps.length ? `used by ${deps.map((d) => `${d.id} ${d.version}`).join(', ')}` : 'nothing installed uses it'));

  /* Once: left alone by the extensions that used it. An untrusted window says nothing and writes nothing down: a
     dependent it cannot see may only be a disabled one (see the comment on ALONE_KEY), and a notice is said once for
     good. */
  const tellIfAlone = async () => {
    /* With the chat pages (opts.chat) Agent Tower is useful with no dependent, so it is never alone. */
    if (closing || !host.trusted() || opts.chat) return;
    const told = (memento && memento.get(TOLD_KEY, {})) || {};
    const kind = dependents.notice({ dependents: rescan(), hadDependents: !!(memento && memento.get(HAD_KEY)), told });
    if (!kind) return;
    if (memento) await memento.update(TOLD_KEY, Object.assign({}, told, { [kind]: true }));
    const text = 'Agent Tower does nothing on its own, and no extension that uses it is installed here any more. You can '
      + 'uninstall it in the Extensions view.';
    /* Uninstalling cannot put VS Code's request limit back: the uninstall hook runs where this extension is installed,
       which in a remote window is not the client, and deactivate runs after the extension host has dropped its
       connection to the client. This notice is the moment someone is about to uninstall. */
    const raised = limit && typeof limit.raised === 'function' ? await limit.raised().catch(() => false) : false;
    if (!raised) { noticeTime.info(vscode, text); return; }
    const put = 'Put Back the Request Limit';
    const pick = await noticeTime.info(vscode, text + ' VS Code\'s webview request limit is still 1000000, and '
      + 'uninstalling does not put it back: put it back first.', put);
    if (pick === put) await limit.putBack();
  };

  /*
   * VS Code says nothing when a later version of this extension is installed, and this window keeps running the build
   * it started with until it is reloaded (src/update-notice.js). This window does not show the reload notice in
   * Restricted Mode.
   */
  let updates = null;
  const watchUpdates = () => {
    if (updates || closing || !host.trusted() || !context.globalStorageUri || !context.extensionPath) return;
    const running = core.version;
    try {
      updates = updateNotice.create({
        file: updateNotice.listFile(context.extensionPath, context.globalStorageUri.fsPath), id: dependents.SELF, running,
        offer: (version) => offerReload(`Agent Tower ${version} is installed. Reload the window once to start it; until then this window runs ${running}.`)
          .catch((e) => say(`reloading for ${version}: ${(e && e.message) || e}`)),
        log: say,
      });
      context.subscriptions.push(updates);
    } catch (e) { say(`watching for a later version of this extension: ${(e && e.message) || e}`); }
  };
  watchUpdates();

  /* A dependent whose manifest declares a protocol this build does not take is told about before it even registers. */
  const offerFor = (ext) => {
    const who = compat.behind(ext.protocol, core.accepts);
    if (!who) return Promise.resolve('');
    return compat.offer({ vscode, memento, who, ext, core, fetch: opts.fetch, say, selfTold: () => !!updates && updates.watching() });
  };
  const checkDeclared = () => {
    if (closing) return;
    for (const ext of rescan()) offerFor(ext).catch((e) => say(`update notice for ${ext.id}: ${(e && e.message) || e}`));
  };
  /*
   * The notice waits, and every change to the installed extensions makes it wait again. A remote installs extensions
   * one at a time, and this one can be in place for several seconds before whichever extension pulled it in: saying it
   * is alone then would be wrong, and it is said once for good.
   */
  const noticeWait = Number.isFinite(opts.noticeDelayMs) ? opts.noticeDelayMs : NOTICE_DELAY_MS;
  let noticeTimer = 0;
  const armNotice = () => {
    if (closing) return;
    if (noticeTimer) { clearTimeout(noticeTimer); timers.delete(noticeTimer); }
    noticeTimer = later(() => {
      noticeTimer = 0;
      tellIfAlone().catch((e) => say(`alone notice: ${(e && e.message) || e}`));
      if (choice) choice.ask().catch((e) => say(`token mode notice: ${(e && e.message) || e}`));
    }, noticeWait);
  };
  armNotice();
  later(() => checkDeclared(), noticeWait);
  /* The extensions Agent Tower replaces, installed beside it (src/old-extensions.js). Looked for as the notices above
     are, after the same wait and again after each change, so that a remote installing them one at a time gets one
     warning for all of them. The first look also brings their data over and asks once whether to uninstall them
     (src/switchover/), which stands in for that warning. */
  const olds = oldExtensions.create({ vscode, memento, say });
  const switching = switchover.create(Object.assign({ vscode, context, memento, olds, say }, opts.switchover || {}));
  let oldTimer = 0;
  const armOld = () => {
    if (closing) return;
    if (oldTimer) { clearTimeout(oldTimer); timers.delete(oldTimer); }
    oldTimer = later(() => { oldTimer = 0; if (!closing) switching.check().catch((e) => say(`old extensions notice: ${(e && e.message) || e}`)); }, noticeWait);
  };
  armOld();
  context.subscriptions.push(vscode.extensions.onDidChange(() => { rescan(); checkDeclared(); armNotice(); armOld(); if (choice) choice.paint(); }));
  /* Trusting the workspace is when an extension disabled with the agent it extends comes back, and the first point at
     which being alone means anything. */
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') {
    context.subscriptions.push(vscode.workspace.onDidGrantWorkspaceTrust(() => { rescan(); armNotice(); watchUpdates(); if (anyStewards()) stewardsMoved(); }));
  }

  /* ── Registration ── */
  const unhook = (subs) => { for (const d of subs) { try { d.dispose(); } catch (_) { /* already disposed */ } } subs.length = 0; };
  const register = (source) => {
    const fail = (code, reason) => ({ accepted: false, code, reason, registration: null });
    if (closing) return fail(sources.REFUSED.closing, 'the window is closing');
    const reserved = registry.reserve(source, sources.idOf(source));
    if (!reserved.ok) {
      if (reserved.code === sources.REFUSED.coreTooOld || reserved.code === sources.REFUSED.sourceTooOld) {
        const id = sources.extensionOf(source);
        const known = rescan().find((d) => d.id === id);
        const ext = known ? Object.assign({}, known, { protocol: sources.get(source, 'protocol') })
          : id ? { id, name: sources.labelOf(source) || id, version: '', protocol: sources.get(source, 'protocol') } : null;
        if (ext) offerFor(ext).catch((e) => say(`update notice for ${id}: ${(e && e.message) || e}`));
      }
      return fail(reserved.code, reserved.why);
    }
    const entry = reserved.entry;
    let remove = () => {};
    try {
      remove = registry.commit(entry);
    } catch (e) {
      registry.release(entry);
      return fail(sources.REFUSED.failed, 'it could not be attached: ' + ((e && e.message) || e));
    }
    /* Building the views attaches every registered source, this one included. */
    const built = !!views;
    setActive(true);
    if (views && built) attachSafely(entry);
    let gone = false;
    const looksAfter = sources.keepsStewards(source);
    if (looksAfter) {
      const d = sources.listen(source, 'onDidChangeStewards', () => { if (!gone) stewardsMoved(); });
      if (d) entry.subs.push(d);
      stewardsMoved();
    }
    /*
     * Order matters. Listening stops first and the registry drops the entry next, so that when the views work out which
     * conversation is in front again they cannot offer the tab back to the source that is going away: it is still in
     * the registry while views.detach() runs, and the tab in front may well be its own. Whether anything still uses
     * this extension is worked out last, once the registry is as it will be.
     */
    const registration = disposable(() => {
      if (gone) return;
      gone = true;
      unhook(entry.subs);
      remove();
      try { if (views) views.detach(entry); } catch (_) { /* already gone */ }
      say(`conversation source removed: ${entry.id}`);
      if (looksAfter) stewardsMoved();
      if (!closing) rescan();
    });
    return { accepted: true, code: '', reason: '', registration };
  };

  /* What the chat pages hand Show Status: their backend's engines, { engine(id), started() } (src/engine-status.js). */
  const statusParts = new Set();
  const offerStatus = (part) => {
    if (!part || typeof part !== 'object' || typeof part.engine !== 'function') return Object.freeze({ dispose() {} });
    statusParts.add(part);
    return Object.freeze({ dispose: () => { statusParts.delete(part); } });
  };

  const agentTower = Object.freeze({
    family: FAMILY,
    version: core.version,
    protocol: core.protocol,
    accepts: core.accepts.slice(),
    features: sources.FEATURES.concat('sessionList', 'archive', 'rename', 'temporary', 'answerDraft', 'closeConversation', 'resumeConversation', 'setModel'),
    registerSource(source) {
      let r;
      try { r = register(source); } catch (e) { r = { accepted: false, code: sources.REFUSED.failed, reason: String((e && e.message) || e), registration: null }; }
      say(r.accepted ? `conversation source registered: ${sources.labelOf(source)} (${sources.idOf(source)})`
        : `a conversation source was not registered (${r.code}): ${r.reason}`);
      return Object.freeze(r);
    },
    allConversations() { return everyone.list; },
    onDidChangeAllConversations: listenEveryone,
    /* With 'planSummary': the figures for one conversation's plan bar, or null for no bar. */
    planSummary: summaryOf,
    /* With 'planSummary': vscode.Event<{ sourceId, sessionId }>, a conversation whose summary has changed. */
    onDidChangePlanSummary: listenSummaries,
    /* With 'deliver'. */
    deliver: deliverTo,
    /* With 'answerDraft'. */
    answerDraft: answerDraftTo,
    /* With 'closeConversation': closes the editor tab of a conversation in the window that shows it. */
    closeConversation: closeTo,
    /* With 'resumeConversation': opens a conversation that no window shows, in a window that has its project open, and
       sends it `text`. */
    resumeConversation: resumeTo,
    /* With 'setModel': has the conversation's source change the model and effort it uses from its next message, in the
       window that shows it (src/set-model.js). */
    setModel: modelTo,
    /* Agent Tower's own chat pages hand Show Status their engines here; returns { dispose }. */
    offerStatus,
    /* For Agent Tower's own chat pages: link({ post, webview, alive, from }) makes the page one that can put up the
       notifications of the operating system (src/system-notices.js) and returns the function that takes it out again;
       pages() lists those linked, [{ from, permission, alive }]. */
    systemNotices: Object.freeze({
      link: (o) => { try { return systemNotices.link(noticePages, o || {}); } catch (e) { say(`system notification: ${(e && e.message) || e}`); return () => {}; } },
      pages: () => noticePages.pages(),
    }),
    /* For Agent Tower's own chat pages: the ask for a token mode over their message box, which the first message one of
       their pages sends puts up in place of the first-install notice (src/token-choice.js pageAsk). now() is
       { title, detail, busy } or null; raise() puts it up while a first install has not had its mode asked for yet;
       answer(pick), pick one of 'choose', 'more' and 'later', resolves to what it did and never rejects; onDidChange(fn)
       returns { dispose }. */
    tokenAsk: Object.freeze({
      now: () => { try { return choice ? choice.pageAsk() : null; } catch (_) { return null; } },
      raise: () => { try { return !!choice && choice.raiseAsk() === true; } catch (e) { say(`token mode ask: ${(e && e.message) || e}`); return false; } },
      answer: (pick) => (choice ? Promise.resolve().then(() => choice.answerAsk(pick)).catch((e) => { say(`token mode ask: ${(e && e.message) || e}`); return ''; })
        : Promise.resolve('')),
      onDidChange: (fn) => { try { return choice ? choice.onDidChangeAsk(fn) : Object.freeze({ dispose() {} }); } catch (_) { return Object.freeze({ dispose() {} }); } },
    }),
    /* For Agent Tower's own chat pages too: their Mark as Unread marks the conversations' rows unread in this window's
       session list, as its row menu does. Resolves to a frozen array of the session ids marked; never rejects. */
    async markUnread(sourceId, sessionIds) {
      const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
      const ids = (Array.isArray(sessionIds) ? sessionIds : []).filter((x) => typeof x === 'string' && x).slice(0, ARCHIVE_MAX);
      if (!id || !ids.length || closing || !views || !views.sessionList || typeof views.sessionList.markUnreadFor !== 'function') return Object.freeze([]);
      try { return Object.freeze((await views.sessionList.markUnreadFor(id, ids)).slice()); } catch (e) { say(`mark unread: ${(e && e.message) || e}`); return Object.freeze([]); }
    },
    /* For Agent Tower's own chat pages too: which of the conversations named have a reply nobody has read, as their rows
       in this window's session list say, the rows it hides included (a subagent's). A frozen array of those session ids,
       empty without the views; never throws. sessionHistory.onDidChange fires when it may differ. */
    unreadOf(sourceId, sessionIds) {
      const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
      const ids = (Array.isArray(sessionIds) ? sessionIds : []).filter((x) => typeof x === 'string' && x).slice(0, ARCHIVE_MAX);
      if (!id || !ids.length || closing || !views || !views.sessionList || typeof views.sessionList.unreadFor !== 'function') return Object.freeze([]);
      try { return Object.freeze(views.sessionList.unreadFor(id, ids).slice()); } catch (e) { say(`unread of subagents: ${(e && e.message) || e}`); return Object.freeze([]); }
    },
    /* For Agent Tower's own chat pages too: how many processes have the conversation open at once, as its row in this
       window's session list says (its red "N processes"), a row the list hides included: 2 or more, else 0, and 0
       without the views; never throws. sessionHistory.onDidChange fires when it may differ. */
    processesOf(sourceId, sessionId) {
      const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
      if (!id || typeof sessionId !== 'string' || !sessionId || closing || !views || !views.sessionList || typeof views.sessionList.processesFor !== 'function') return 0;
      try { return views.sessionList.processesFor(id, sessionId); } catch (e) { say(`processes of a conversation: ${(e && e.message) || e}`); return 0; }
    },
    /* For Agent Tower's own chat pages too: Add to Group from a chat page's menu, the group picked from this window's
       session list's groups, or a new one named then (session-list.js addToGroupFrom). Resolves to 'done', 'cancelled',
       'archived', 'refused', 'full', 'gone' or 'failed'; never rejects. */
    async addToGroup(sourceId, sessionId) {
      const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
      if (!id || typeof sessionId !== 'string' || !sessionId || closing || !views || !views.sessionList || typeof views.sessionList.addToGroupFrom !== 'function') return 'gone';
      try { return await views.sessionList.addToGroupFrom(id, sessionId); } catch (e) { say(`add to group: ${(e && e.message) || e}`); return 'failed'; }
    },
    /* For Agent Tower's own chat pages: conversation `toId` of `sourceId` goes on in the place of `fromId`, as a rewind
       that makes a copy has it, and takes its group, pin and title colour in the session list (session-list.js
       takePlaceFor). Resolves to whether the list took it; never rejects. */
    async takePlace(arg) {
      const text = (k) => (arg && typeof arg[k] === 'string' ? arg[k].trim() : '');
      const sourceId = local(text('sourceId')), fromId = text('fromId'), toId = text('toId');
      if (!sourceId || !fromId || !toId || closing || !views || !views.sessionList || typeof views.sessionList.takePlaceFor !== 'function') return false;
      try { return views.sessionList.takePlaceFor(sourceId, fromId, toId) === true; } catch (e) { say(`take place: ${(e && e.message) || e}`); return false; }
    },
    /* For Agent Tower's own chat pages too: their history list. snapshot() gives the rows of this window's session list
       (src/session-history.js), or null without the views; onDidChange fires when they may differ; open(key, where) does
       what the row menu's Open in Sidebar or Open in Tab does, archive(key) what its Archive does and unarchive(key) what
       its Unarchive does. None rejects. */
    sessionHistory: Object.freeze({
      snapshot() {
        if (closing || !views || !views.sessionList) return null;
        try { return sessionHistory.historyOf(views.sessionList); } catch (e) { say(`history list: ${(e && e.message) || e}`); return null; }
      },
      onDidChange: listenHistory,
      async open(key, where) {
        if (closing || !views || !views.sessionList || typeof key !== 'string' || !key) return 'gone';
        try { return await views.sessionList.act(where === 'sidebar' ? 'openSidebar' : 'openTab', [key]); } catch (e) { say(`history list: opening: ${(e && e.message) || e}`); return 'failed'; }
      },
      async archive(key) {
        if (closing || !views || !views.sessionList || typeof key !== 'string' || !key) return 'gone';
        try { return await views.sessionList.act('archive', [key]); } catch (e) { say(`history list: archiving: ${(e && e.message) || e}`); return 'failed'; }
      },
      async unarchive(key) {
        if (closing || !views || !views.sessionList || typeof key !== 'string' || !key) return 'gone';
        try { return await views.sessionList.act('unarchive', [key]); } catch (e) { say(`history list: unarchiving: ${(e && e.message) || e}`); return 'failed'; }
      },
    }),
    /* For Agent Tower's own chat pages: the agent for a new conversation that does not name one, always the one the
       session list's New bar shows (session-list.js newAgent). now() is its source id, '' while this window has no
       session list; onDidChange(fn) fires when now() may answer differently and returns { dispose }; choose(sourceId)
       picks that agent as the bar's menu does, keeping the half used last; setDefault(sourceId) gives the agent the
       chat pages' settings pick, which the list uses while no agent is picked in the bar; takeTemporary(sourceId), for
       a conversation the user starts from one of the chat pages' own New Conversation entries, says whether it is to be
       temporary: true while the bar's hourglass is on and that agent starts temporary conversations, which turns the
       hourglass off; onDidWantAgents(fn) gives fn(), the pages' look for the agents' programs, which may return a
       promise of when it is done, to call as a list of the agents for a new conversation opens (the New bar's menu, the
       agent submenu of New Conversation in This Group, a scheduled task's form), and returns { dispose }. None throws. */
    newAgent: Object.freeze({
      now: newAgentNow,
      onDidChange: (fn) => {
        if (typeof fn !== 'function') return Object.freeze({ dispose() {} });
        const d = newAgentChanges.event(() => { try { fn(); } catch (_) { /* a failing listener is ignored */ } });
        return disposable(() => d.dispose());
      },
      choose: (sourceId) => {
        const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
        if (!id || closing || !views || !views.sessionList || typeof views.sessionList.chooseNew !== 'function') return;
        try { views.sessionList.chooseNew(id); } catch (e) { say(`new conversations' agent: ${(e && e.message) || e}`); }
      },
      setDefault: (sourceId) => {
        const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
        if (id === newDefault) return;
        newDefault = id;
        if (closing || !views || !views.sessionList || typeof views.sessionList.newDefaultChanged !== 'function') return;
        try { views.sessionList.newDefaultChanged(); } catch (e) { say(`new conversations' agent: ${(e && e.message) || e}`); }
      },
      takeTemporary: (sourceId) => {
        const id = typeof sourceId === 'string' ? local(sourceId.trim()) : '';
        if (!id || closing || !views || !views.sessionList || typeof views.sessionList.takeTemporaryNext !== 'function') return false;
        try { return views.sessionList.takeTemporaryNext(id) === true; } catch (e) { say(`new conversations' hourglass: ${(e && e.message) || e}`); return false; }
      },
      onDidWantAgents: (fn) => {
        if (typeof fn !== 'function') return Object.freeze({ dispose() {} });
        agentLooks.add(fn);
        return disposable(() => { agentLooks.delete(fn); });
      },
    }),
    /* For Agent Tower's own chat pages: the scheduled tasks that send their prompt to a conversation, while
       agentTower.chat.scheduledTasks is on (src/scheduled-tasks/window.js page; src/scheduled-tasks/page.js says what
       each part holds). of(key) is { on, tasks, asks } for the conversation with key `key` (`<engine>:<session id>`,
       as a task's target names it): whether its agent map shows the section, the tasks the map lists, and those that
       wait for the user's approval. act(id, action, revision) does one of a task's buttons ('run', 'pause', 'resume',
       'edit', 'remove') or answers its card ('approve', 'reject') for the revision the card showed, and resolves to
       whether it was done; schedule(key) opens the form for a new task with that conversation chosen; targets() is a
       frozen array of the keys of the conversations a task will send to, which have the alarm clock before their tab
       titles (src/scheduled-tasks/alarms.js decides, for the session list's rows as well), [] while the setting is off;
       onDidChange(fn) fires when of() or targets() may answer differently and returns { dispose }. Without the views
       of() shows nothing and targets() names none. None throws or rejects. */
    scheduledTasks: Object.freeze({
      of: (key) => {
        const pages = schedulePages();
        try { return pages ? pages.of(key) : NO_SCHEDULES(); } catch (e) { say(`scheduled tasks: ${(e && e.message) || e}`); return NO_SCHEDULES(); }
      },
      targets: () => {
        const pages = schedulePages();
        try {
          const keys = pages && typeof pages.targets === 'function' ? pages.targets() : [];
          return Object.freeze(Array.isArray(keys) ? keys.filter((k) => typeof k === 'string') : []);
        } catch (e) { say(`scheduled tasks: ${(e && e.message) || e}`); return Object.freeze([]); }
      },
      act: (id, action, revision) => {
        const pages = schedulePages();
        if (!pages) return Promise.resolve(false);
        return Promise.resolve().then(() => pages.act(id, action, revision)).then((ok) => ok === true, (e) => { say(`scheduled tasks: ${(e && e.message) || e}`); return false; });
      },
      schedule: (key) => {
        const pages = schedulePages();
        if (!pages) return;
        try { Promise.resolve(pages.schedule(key)).catch((e) => say(`scheduled tasks: ${(e && e.message) || e}`)); } catch (e) { say(`scheduled tasks: ${(e && e.message) || e}`); }
      },
      onDidChange: (fn) => {
        if (typeof fn !== 'function') return Object.freeze({ dispose() {} });
        const d = scheduleChanges.event(() => { try { fn(); } catch (_) { /* a failing listener is ignored */ } });
        return disposable(() => d.dispose());
      },
    }),
    /* For Agent Tower's own chat pages: who waits on whom around one conversation, for its agent map view
       (src/dep-graph.js linksOf). of(sourceId, sessionId) takes a source id or an engine id and gives the links, or null;
       onDidChange(fn) fires when they may differ; takeMapWanted(sourceId, sessionId) says once whether the dependency
       graph asked for that conversation to open in its agent map view, in any window, in the last minute; onDidWantMap(fn)
       calls fn(sourceId, sessionId) when it asks. None throws. */
    depGraph: Object.freeze({
      of: (sourceId, sessionId) => { hookDep(); try { return views && views.depGraph ? views.depGraph.of(sourceId, sessionId) : null; } catch (e) { say(`dependency graph: ${(e && e.message) || e}`); return null; } },
      onDidChange: (fn) => { if (typeof fn !== 'function') return Object.freeze({ dispose() {} }); depChanged.add(fn); hookDep(); return disposable(() => depChanged.delete(fn)); },
      takeMapWanted: (sourceId, sessionId) => { hookDep(); try { return !!views && !!views.depGraph && views.depGraph.takeMapWanted(sourceId, sessionId) === true; } catch (_) { return false; } },
      onDidWantMap: (fn) => { if (typeof fn !== 'function') return Object.freeze({ dispose() {} }); depWanted.add(fn); hookDep(); return disposable(() => depWanted.delete(fn)); },
    }),
    /* With 'confirmRequest' (src/confirm-request.js). */
    confirmRequest: (sourceId, sessionId, kind, text, details) => confirm(local(sourceId), sessionId, kind, text, details),
    /* With 'planPathOf'. */
    planPathOf,
    /* With 'stewards': the steward of that conversation, its lead when a source marks one, as a frozen
       { sourceId, sessionId }, or null. */
    stewardOf,
    /* With 'stewardList': up to sources.MAX_STEWARDS supervisors of the conversation, as a frozen array of frozen
       { sourceId, sessionId, title, open, lead }; with 'stewardLead', `lead` is true on the lead alone, which comes first. */
    stewardsOf,
    /* With 'stewards' or 'stewardList': vscode.Event<void>, stewardOf() or stewardsOf() may answer differently, or a
       source with 'stewardManaged' may give a supervisor another list. */
    onDidChangeStewards: listenStewards,
    /* Whether this window shows its own notification when a conversation starts waiting for the user (feature
       'waitingFor'). */
    announcesWaits() {
      try { return !closing && !!views && typeof views.announcesWaits === 'function' && views.announcesWaits() === true; } catch (_) { return false; }
    },
    /* With 'sessionList': whether the session list archives and deletes conversations on its own in this window now. */
    sessionListManages() {
      try { return !closing && !!views && !!views.sessionList && views.sessionList.manages() === true; } catch (_) { return false; }
    },
    /* With 'sessionList': session id -> when the list deletes that conversation of `sourceId`, or null. */
    sessionDeletionDue(sourceId) {
      try { return views && views.sessionList ? views.sessionList.deletionDue(String(local(sourceId))) : Object.freeze({}); } catch (_) { return Object.freeze({}); }
    },
    /* With 'sessionList': vscode.Event<{ sourceId }>. */
    onDidChangeSessionDeletionDue: listenDeletionDue,
    /* With 'temporary' (docs/protocol.md, Temporary conversations). */
    isTemporary(sourceId, sessionId) {
      try { return !closing && !!views && !!views.sessionList && views.sessionList.isTemporary(String(local(sourceId)), String(sessionId)) === true; } catch (_) { return false; }
    },
    /* With 'temporary': the temporary session ids of `sourceId`, a frozen array. */
    temporaryIds(sourceId) {
      try { return views && views.sessionList ? views.sessionList.temporaryIds(String(local(sourceId))) : Object.freeze([]); } catch (_) { return Object.freeze([]); }
    },
    /* With 'temporary': vscode.Event<{ sourceId }>. */
    onDidChangeTemporary: listenTemporary,
    /* With 'temporary': registers as temporary a conversation the source has just started. Never rejects. */
    async addTemporary(sourceId, sessionId, opts) {
      const by = opts && opts.by === 'supervisor' ? 'supervisor' : 'source';
      if (closing || !views || !views.sessionList) return Object.freeze({ ok: false, reason: 'this window has no session list' });
      try { const r = views.sessionList.addTemporary(String(local(sourceId) || ''), String(sessionId || ''), { by }); return Object.freeze({ ok: r.ok === true, reason: String(r.reason || '') }); }
      catch (e) { return Object.freeze({ ok: false, reason: String((e && e.message) || e) }); }
    },
    /* With 'archive' (docs/protocol.md). */
    async archive(arg) {
      const sourceId = arg && typeof arg.sourceId === 'string' ? local(arg.sourceId.trim()) : '';
      const ids = [...new Set((arg && Array.isArray(arg.sessionIds) ? arg.sessionIds : []).filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))].slice(0, ARCHIVE_MAX);
      const all = (outcome, reason) => Object.freeze(ids.map((sessionId) => Object.freeze({ sessionId, outcome, reason })));
      if (!sourceId) return all('refused', 'no source was named');
      if (closing || !views || !views.sessionList || typeof views.sessionList.archiveFor !== 'function') return all('refused', 'this window has no session list');
      try {
        return Object.freeze((await views.sessionList.archiveFor(sourceId, ids)).map((r) => Object.freeze({ sessionId: r.sessionId, outcome: r.outcome, reason: r.reason })));
      } catch (e) { return all('refused', String((e && e.message) || e)); }
    },
    /* With 'rename' (docs/protocol.md): that source's runSessionAction('rename', [sessionId], { title, by, steward }).
       Never rejects. */
    async rename(arg) {
      const text = (k) => (arg && typeof arg[k] === 'string' ? arg[k].trim() : '');
      const sourceId = local(text('sourceId')), sessionId = text('sessionId');
      const title = text('title').replace(/\s+/g, ' ');
      const given = arg ? arg.by : undefined;
      const answer = (outcome, reason) => Object.freeze({ sessionId, outcome, reason });
      if (!sourceId) return answer('refused', 'no source was named');
      if (!sessionId) return answer('refused', 'no conversation was named');
      if (!title) return answer('refused', 'the title is empty');
      if (given !== undefined && given !== null && given !== '' && given !== 'user' && given !== 'supervisor') return answer('refused', 'by is "user" or "supervisor"');
      if (closing || !views || !views.sessionList || typeof views.sessionList.renameFor !== 'function') return answer('refused', 'this window has no session list');
      try {
        const r = await views.sessionList.renameFor(sourceId, sessionId, title, { by: given === 'supervisor' ? 'supervisor' : 'user', steward: text('steward') });
        return answer(r.outcome, r.reason);
      } catch (e) { return answer('failed', String((e && e.message) || e)); }
    },
  });

  /* ── Commands ── */
  /* The core's lines are written at once; the chat pages' engines answer after them (src/engine-status.js), each
     within `opts.statusWaitMs`, and their lines follow when they come. Resolves to all the lines. */
  const statusWait = Number.isFinite(opts.statusWaitMs) ? opts.statusWaitMs : undefined;
  const status = async () => {
    const lines = [
      `Agent Tower ${core.version}: protocol ${core.protocol}, accepts ${core.accepts.join(', ')}`,
      buildId.statusLine(),
      `Workspace trusted: ${host.trusted() ? 'yes' : 'no (Restricted Mode: read only)'}`,
      `Extensions using it: ${deps.map((d) => `${d.id} ${d.version} (protocol ${d.protocol || 'not declared'})`).join(', ') || 'none'}`,
      ...(choice ? choice.statusLines() : []),
      ...(views ? views.commands.statusLines() : ['The views are not running in this window.']),
    ];
    const write = (list) => { if (log) { for (const l of list) log.appendLine(l); try { log.show(true); } catch (_) { /* no panel */ } } };
    write(lines);
    const engineStatus = require('./engine-status');
    for (const part of [...statusParts]) {
      let more = [];
      try { more = await engineStatus.engineLines(part, { waitMs: statusWait }); } catch (e) { more = [`The chat pages' engines gave no status: ${(e && e.message) || e}`]; }
      write(more);
      lines.push(...more);
    }
    return lines;
  };
  const run = (name, args) => {
    if (name === 'showStatus') return status();
    if (name === 'restoreWebviewRequestLimit') return limit ? limit.putBack() : undefined;
    if (name === 'chooseTokenMode') return choice ? choice.choose() : undefined;
    /* Undo, Redo and Select All of the right-click menu of a box on the pages, for the box it opened on. */
    if (Object.prototype.hasOwnProperty.call(editMenu.COMMANDS, name)) return editMenu.run(name);
    /* The Settings editor showing this extension's settings, the chat pages' among them. */
    if (name === 'openSettings') return vscode.commands.executeCommand('workbench.action.openSettings', `@ext:${PACKAGE.publisher}.${PACKAGE.name}`);
    const fn = views && views.commands[name];
    return typeof fn === 'function' ? fn(...args) : undefined;
  };
  for (const name of COMMANDS) {
    try {
      context.subscriptions.push(vscode.commands.registerCommand(`agentTower.${name}`, (...args) => {
        try { return Promise.resolve(run(name, args)).catch((e) => say(`${name}: ${(e && e.message) || e}`)); }
        catch (e) { say(`${name}: ${(e && e.message) || e}`); return undefined; }
      }));
    } catch (e) { say(`could not register agentTower.${name}: ${(e && e.message) || e}`); }
  }

  context.subscriptions.push({ dispose: () => {
    closing = true;
    for (const t of timers) clearTimeout(t);
    timers.clear();
    if (views) { try { views.dispose(); } catch (_) { /* closing anyway */ } views = null; }
    if (limit) { try { limit.dispose(); } catch (_) { /* closing anyway */ } }
    if (choice) { try { choice.dispose(); } catch (_) { /* closing anyway */ } }
    for (const entry of registry.list()) unhook(entry.subs);
    registry.clear();
    everyone.changes.dispose();
    summaryChanges.dispose();
    stewardChanges.dispose();
    dueChanges.dispose();
    tempChanges.dispose();
    statusParts.clear();
  } });
  host.api = agentTower;
  host.views = () => views;
  host.tokenChoice = () => choice;
  return agentTower;
}

module.exports = { start, unavailable, FAMILY, ALONE_KEY, HAD_KEY, TOLD_KEY, NOTICE_DELAY_MS, COMMANDS };
