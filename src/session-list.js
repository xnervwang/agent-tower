// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The session list's host side (docs/protocol.md, Session list). It reads every source that lists 'sessions', page by
 * page; works out which conversations this window shows and which one is in front, and which ones other windows show
 * (src/session-windows.js); keeps what the user does to them in the project's store (src/session-store.js); and hands
 * the page (src/page/session-list-page.js) a plain model built with the rules in src/session-rules.js.
 *
 * It also records what was closed lately, in the history every window on the machine shares (src/closed-history.js),
 * marks a conversation's newest reply seen while it is in front, imports what each source's own list had the first
 * time the list runs for a project, and archives and deletes on its own once an hour in one window of the project at a
 * time.
 *
 * In each group and in Ungrouped, the rows open here come first, then those open only somewhere else or run in the
 * background with no tab, then the rest (layerOf in src/session-rules.js). Rows of the first two that stay in their
 * layer and their 15-minute slot keep their order from one model to the next (sections and placesOf). That order is
 * kept in memory only: a new list, as after a window reload, orders them by their last activity again.
 *
 * A source's list is read again when the source fires onDidChangeSessions, and every RELIST_MS besides. A source
 * whose list could not be read in time keeps its previous list, the rows of the pages that did come in place of
 * theirs; the list says so above its rows only once MISSES_SHOWN readings in a row have missed and those rows were read
 * STALE_SHOWN_MS ago or longer, and logs each miss. A source that has not answered a reading is not asked again until
 * RELIST_MS after it was asked, and an answer that comes after its time is taken when it comes. Nothing of a source
 * whose list is not complete is archived or deleted on its own.
 *
 * Temporary conversations (docs/protocol.md, Temporary conversations) are kept in the same store and left out of every
 * section, in every project's list on the machine. When this window stops showing one that no other window or program
 * has open, its closing time goes into the store at once, without waiting for the sources to be read again, and it is
 * due for deletion agentTower.temporaryConversations.deleteAfterMinutes later; one never sent a message is due at
 * once. A row saying it never had one waits for the sources only when its source has changed since the row was read,
 * as the row can be from before its first message: a reading asked after the tab closed decides then. What still runs
 * in it does not hold that back: closing its page stopped its turn, and deleting it stops the rest. Every refresh asks
 * the sources to delete those past due. The window that closed it tells the user and offers
 * Keep, Delete Now and Open; the list's own lines above its sections offer the same while the countdown runs.
 * One a scheduled task's run started (`by` 'schedule'), or a supervisor opened in the conversation host (`by`
 * 'supervisorHost'), the conversation host counts down and deletes while no window has shown it
 * (src/agent-host/schedule-temps.js): the list leaves it out as any temporary conversation and leaves it
 * alone, closing, counting down, telling of and deleting nothing of it; once this window shows it, it becomes the
 * user's (`by` 'user'), its countdown cancelled, and goes as any other from then on.
 *
 * With `host.resources` (src/resources.js), a deletion also removes what the conversation registered as its own, and
 * its scratch folder, which the source then leaves in place (`keepScratch`, docs/protocol.md Actions): Delete... lists
 * them in a confirmation that ticks those resources.js ticks by default, under a row for each conversation it deletes,
 * each registered worktree followed by the local branch checked out in it; a temporary conversation, and an archived
 * one deleted on its own, lose only those. Nothing
 * is removed for a conversation its source did not delete, and its registration goes once its resources are removed.
 */
const fs = require('fs');
const path = require('path');
const sources = require('./sources');
const rules = require('./session-rules');
const { createStore, projectOf, keyOf, storeKey, tempsIn, COLORS } = require('./session-store');
const { createClosedHistory } = require('./closed-history');
const earlierClosed = require('./earlier-closed');
const sourceIds = require('./source-ids');
const engineRegistry = require('./engines/registry');
/* The marks the store keeps for Agent Tower's one import from a source (importOnce), apart from the one Agent Plus's
   list kept for its own: importMark for the archive, groups, pins and colours, and viewMark for the unread marks and
   the groups' folds. Those two were added to the import later and have a mark of their own, so a project imported
   before still gets them once. IMPORT_AT is the time an imported value is stamped with, older than any change. */
const importMark = (sourceId) => `agent-tower:${sourceIds.canonical(String(sourceId))}`;
const viewMark = (sourceId) => `agent-tower-view:${sourceIds.canonical(String(sourceId))}`;
const IMPORT_AT = 1;
const { elsewhere: otherWindows, windowLabel } = require('./session-windows');
const { fileName: windowEntryName, checkable: checkableEntry } = require('../chat/src/shared/window-entries');
const { ownDomain } = require('../chat/src/claude-workplan/pythons');
const processLines = require('./process-lines');
const { sharedHome, writeAtomic } = require('./files');
const { withoutMarks } = require('./title-marks');
const noticeTime = require('./notice-time');
const longDialog = require('./long-dialog');
const supervisorLabel = require('./supervisor-label');
const { createTempRetry, waitText } = require('./temp-retry');
const tempWords = require('./temp-words');
const { untitledName } = require('./untitled-name');
const { sizeLabel } = require('./resources');
/* How long ago, as Claude Code's own session list writes it: now, then whole minutes, hours, days, months of 30 days
   and years. The same rule as agentTowerKit.age in shared/page/kit.js, which the package does not carry. */
function age(ms, now) {
  const sec = Math.max(0, Math.floor((now - ms) / 1000));
  const m = Math.floor(sec / 60), h = Math.floor(m / 60), d = Math.floor(h / 24), mo = Math.floor(d / 30), y = Math.floor(d / 365);
  return y > 0 ? `${y}y` : mo > 0 ? `${mo}mo` : d > 0 ? `${d}d` : h > 0 ? `${h}h` : m > 0 ? `${m}m` : 'now';
}

const PAGE = 500;
/* The button of a notice that a deletion was refused for want of a newer program (notDeleted), in the words of the
   window's warning about an agy too old (chat/src/host/agy-prune-notice.js). */
const UPDATE_BUTTON = 'How to Update';
const MAX_SESSIONS = 20000;
const PAGE_MS = 10000;
const ACTION_MS = 60000;
const RELIST_MS = 60000;
/* How long Delete... waits for a conversation it stopped first to stop running in its row, and how often it reads its
   source again meanwhile: a stop that its agent answered is in the row within a reading or two, the conversation host's
   state file being read every two seconds (chat/src/host/host-states.js). */
const STOP_WAIT_MS = 15000;
const STOP_POLL_MS = 500;
/* How many readings of a source in a row may miss PAGE_MS, and how long ago the rows its list shows may have been read,
   before the list says above them that the source did not list its conversations in time (listOne). One miss is
   common and says nothing about the source: a conversation host that has just started reads the list of every window
   that asks, one after another, each for the first time, and the last ones wait past PAGE_MS while the next reading
   of each comes in time. */
const MISSES_SHOWN = 3;
const STALE_SHOWN_MS = 3 * 60e3;
/* How long the conversation in front stays there before it counts as seen. */
const SEEN_AFTER_MS = 1500;
/* A refresh still reading its sources after this long shows the rows read so far, and again as each of the others is
   read: a source whose program has to start first (the conversation host's Claude Code and Codex) does not hold back
   the others' rows. */
const PARTIAL_MS = 1000;
const SWEEP_EVERY_MS = 3600e3;
const SWEEP_LOCK_STALE_MS = 15 * 60e3;
/* How many titles of what a pass archived, and of what it deleted, its notification names. */
const SWEEP_TITLES = 3;
/* Where a window kept the conversations it closed before the machine's history (src/closed-history.js) held them: a
   window moves them there once and empties it. */
const CLOSED_KEY = 'agentTower.sessions.closed';
/* Set once carryEarlier() has put the replaced extensions' closings in the history. */
const CARRIED_KEY = 'agentTower.sessions.closedCarried';
/* How many of the conversations a window lists count as closed lately: Recently closed shows the newest of them, and
   their rows have the grey stripe. */
const CLOSED_KEEP = 50;
/* { where, agent }: the half of the New bar used last, 'tab' or 'sidebar', and the agent picked last in its menu, a
   source id, in any window. */
const LAST_NEW_KEY = 'agentTower.sessions.lastNew';
/* The agent the New bar starts with when its menu has no pick and the chat pages' settings name no agent it can start
   (host.newDefault): the first of these that is registered and can start conversations, then any other source that can,
   in the registry's order. The ids are the agents' source ids. Every list of the agents in a window uses this order too
   (byAgent), any other source after them in the registry's order. */
const NEW_ORDER = Object.freeze(engineRegistry.ENGINES.filter((d) => d.settingsDeclared).flatMap((d) => d.sourceIds));
const agentRank = (id) => { const i = NEW_ORDER.indexOf(id); return i < 0 ? NEW_ORDER.length : i; };
/* `list` (entries or sources, each with its `id`) in NEW_ORDER, the others after them as they were. */
const byAgent = (list) => list.map((x, i) => [x, i]).sort((a, b) => agentRank(a[0].id) - agentRank(b[0].id) || a[1] - b[1]).map(([x]) => x);
/* Sources whose conversations the chat pages can also open: those of the agents the chat pages register a source of
   their own for (src/engines/registry.js ownSource). */
const CHAT_SOURCES = Object.freeze(engineRegistry.ENGINES.filter((d) => d.ownSource).flatMap((d) => d.sourceIds));
/* The agents with an extension of their own, whose panel a row may say has the conversation open. */
const OFFICIAL = Object.freeze(engineRegistry.ids((d) => !!d.officialExtension));
/* How long a conversation Agent Tower's background process holds with no tab, and nothing to do, keeps its row's mark
   (rowView `held`), in minutes: until that process lets it go, once no window has shown it for the host's time
   (src/agent-host/host.js IDLE_CONVERSATION_MS); or, for an engine that stops such a conversation's program sooner
   (src/engines/registry.js stopsUnshownProgram), until its program stops (src/engines/claude/conversation.js
   IDLE_STOP_MS). */
const HELD_MINUTES = Object.freeze({ host: 30, program: 5 });
/* The hover's lines for such a row: where it is, and when it stops and what starts it again there, a message from
   another conversation (src/agent-host/host-messages.js wakeOf) or a scheduled task's run (schedule-dispatch.js). */
const heldLines = (sourceId) => {
  const d = engineRegistry.bySource(sourceId);
  const minutes = d && d.stopsUnshownProgram ? HELD_MINUTES.program : HELD_MINUTES.host;
  return ['Open in the Agent Tower background process, no tab open',
    `Stops once no window has shown it for ${minutes} minutes with nothing to do; a message from another conversation or a scheduled task starts it again`];
};
/* The levels a source may grade an Account & usage bar at (docs/protocol.md): below its warning, from it, and at its
   limit. */
const BAR_LEVELS = Object.freeze(['normal', 'high', 'full']);
/* Account & usage links whose dialog the list draws in place: the link's command, and the one that gives the dialog's
   figures (chat/src/host/claude-account.js). */
const IN_PLACE = Object.freeze({ 'agentTower.chat.openClaudeAccountUsage': 'agentTower.chat.claudeAccountUsageView' });
const KINDS = ['user', 'background', 'subagent', 'empty'];
/* Whether the list hides row `r` for its kind, under settings `s`: a background run, a sub-agent or an empty
   conversation while agentTower.sessions.hideBackground is on. The notification of a pass counts such rows rather than
   naming them (sweep). */
const hidesKind = (s, r) => !!s.hideBackground && r.kind !== 'user';
/* The theme colour of each title colour: VS Code has no chart colour for pink or cyan. */
const THEME_COLOR = { red: 'charts.red', blue: 'charts.blue', green: 'charts.green', yellow: 'charts.yellow', purple: 'charts.purple',
  orange: 'charts.orange', pink: 'terminal.ansiBrightMagenta', cyan: 'terminal.ansiCyan' };
const ELSEWHERE_KINDS = ['vscode', 'terminal', 'desktop', 'exec', 'other'];
/* The kinds of a row's processes: the agent's own process ('here') and those of ELSEWHERE_KINDS. */
const PROC_KINDS = ['here', ...ELSEWHERE_KINDS];
/* After the list starts, how long a temporary conversation that looks closed waits before its grace period begins:
   restored tabs can take that long to tell which conversation they show. One already past due goes to its source for
   deletion at once. */
const TEMP_SETTLE_MS = 60000;
const TEMP_NEW_MS = 120000;
/* A temporary record whose conversation is missing from its source's complete list is dropped after this long. */
const TEMP_GONE_MS = 3600e3;

/* A member the protocol gates on a feature of another name ('sessionImport' gives importSessions), bound to its source;
   null when the source does not list the feature or has no such method. */
function gated(source, feature, name) {
  if (!sources.supports(source, feature)) return null;
  const fn = sources.get(source, name);
  return typeof fn === 'function' ? (...args) => fn.apply(source, args) : null;
}

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const moment = (v) => { const n = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN; return Number.isFinite(n) && n > 0 ? n : 0; };
const lines = (v, max, n) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x.trim()).slice(0, max).map((x) => x.slice(0, n)) : []);

/* A Session as the protocol has it, its strings and lists cut to the protocol's limits, or null. */
function sessionOf(raw) {
  const c = sources.conversation(raw);
  if (!c) return null;
  const g = (k) => sources.get(raw, k);
  const kind = KINDS.includes(g('kind')) ? g('kind') : 'user';
  const parent = g('parentId');
  const elsewhere = (Array.isArray(g('elsewhere')) ? g('elsewhere') : []).slice(0, 8).map((e) => ({
    kind: ELSEWHERE_KINDS.includes(sources.get(e, 'kind')) ? sources.get(e, 'kind') : 'other',
    label: str(sources.get(e, 'label'), 80) || 'another program',
    detail: lines(sources.get(e, 'detail'), 6, 200), running: sources.get(e, 'running') === true,
    ...(OFFICIAL.includes(sources.get(e, 'official')) ? { official: sources.get(e, 'official') } : {}),
    ...(sources.get(e, 'thisWindow') === true ? { thisWindow: true } : {}),
    ...(Number.isInteger(sources.get(e, 'pid')) && sources.get(e, 'pid') > 0 ? { pid: sources.get(e, 'pid') } : {}),
    /* The agent's own background process, which lets go of the conversation when this window opens it (opening()). */
    ...(sources.get(e, 'background') === true ? { background: true } : {}),
    /* The start of the process there, from which the hover says how long it has run (rowView). */
    ...(moment(sources.get(e, 'startedAt')) ? { startedAt: moment(sources.get(e, 'startedAt')) } : {}),
  }));
  const badges = (Array.isArray(g('badges')) ? g('badges') : []).slice(0, 20)
    .map((b) => ({ text: str(sources.get(b, 'text'), 40), tooltip: str(sources.get(b, 'tooltip'), 300), dim: sources.get(b, 'dim') === true }))
    .filter((b) => b.text).slice(0, 2);
  const processes = Number(g('processes'));
  const procs = (Array.isArray(g('procs')) ? g('procs') : []).slice(0, 8).map((p) => {
    const pid = Number(sources.get(p, 'pid')), at = moment(sources.get(p, 'startedAt')), host = Number(sources.get(p, 'host'));
    const kind = PROC_KINDS.includes(sources.get(p, 'kind')) ? sources.get(p, 'kind') : 'other';
    return { pid, startedAt: at, kind, label: str(sources.get(p, 'label'), 80), host: (kind === 'here' || kind === 'vscode') && Number.isInteger(host) && host > 0 ? host : 0,
      ...(sources.get(p, 'idle') === true ? { idle: true } : {}),
      /* Which copy of the transcript it runs, when the processes run copies in different folders: the Supervisor
         panel's Stop the old process stops the one on the old copy (src/supervisors/process-stop.js oldOne). */
      ...(['stale', 'current'].includes(sources.get(p, 'copy')) ? { copy: sources.get(p, 'copy') } : {}) };
  }).filter((p) => Number.isInteger(p.pid) && p.pid > 0);
  /* The background work its engine follows, [{ key, running, why }], `why` only on one that ended without finishing;
     absent when the source does not list it. */
  const workList = Array.isArray(g('work')) ? g('work').slice(0, 20).map((w) => {
    const key = sources.get(w, 'key'), running = sources.get(w, 'running'), why = sources.get(w, 'why');
    return typeof key === 'string' && key && key.length <= 200 && typeof running === 'boolean'
      ? Object.assign({ key, running }, !running && typeof why === 'string' && why ? { why: why.slice(0, 300) } : {}) : null;
  }).filter(Boolean) : null;
  if (workList) c.work = workList;
  return Object.assign(c, {
    createdAt: moment(g('createdAt')), viewedAt: moment(g('viewedAt')), kind,
    parentId: sources.usableId(parent) && parent !== c.sessionId ? parent : '',
    branch: str(g('branch'), 200), worktree: str(g('worktree'), 100), detail: g('detail') !== false,
    /* The project of a conversation from another project, which its source lists because it is open in this window. */
    project: str(g('project'), 120),
    /* Its first message from the user, when the title is another, which the chat pages' history list matches a search
       against (src/session-history.js); '' when the source does not give it. */
    prompt: str(g('prompt'), 300).trim(),
    elsewhere, processes: Number.isInteger(processes) && processes > 1 ? Math.min(processes, 99) : 0, procs, badges, agentUnseen: g('unseen') === true,
    /* Its agent still runs it, though maybe nothing shows it, as the conversation host does after its tab closed; kept
       only when true. */
    ...(g('live') === true ? { live: true } : {}),
    /* For one open in this window, whether its program runs now, as its source says (true or false); kept only when
       given, which the row's icon reads (session-rules.js programRuns). */
    ...(typeof g('alive') === 'boolean' ? { alive: g('alive') } : {}),
    /* Open with no message yet, as a new conversation's page before its first one: Next and Previous Conversation pass
       over it unless it is in front. Kept only when true. */
    ...(g('blank') === true ? { blank: true } : {}),
    /* When its latest turn ended answering with quiet replies only, which lastReplyAt leaves out; kept only when given. */
    ...(moment(g('quietAt')) > 0 ? { quietAt: moment(g('quietAt')) } : {}),
    /* How many background commands and sub-agents it runs, which deleting a temporary one stops; kept only when given. */
    ...(Number.isInteger(g('backgroundCount')) && g('backgroundCount') > 0 ? { backgroundCount: Math.min(g('backgroundCount'), 99) } : {}),
    /* Its source can stop it now (Stop...: its turn, its program and its background work); kept only when true. */
    ...(g('stoppable') === true ? { stoppable: true } : {}),
    actions: (Array.isArray(g('actions')) ? g('actions') : []).filter((a) => typeof a === 'string').slice(0, 20),
    hover: lines(g('hover'), 6, 200),
  });
}

/* What `sessionActions` says a source can do; whatever it does not list is taken as not supported. */
function capsOf(source) {
  let a = sources.get(source, 'sessionActions');
  if (typeof a === 'function') { try { a = a.call(source); } catch (_) { a = null; } }
  const places = (v) => (Array.isArray(v) ? v.filter((p) => p === 'tab' || p === 'sidebar') : []);
  const own = (Array.isArray(sources.get(a, 'own')) ? sources.get(a, 'own') : []).slice(0, 12)
    .map((o) => ({ id: str(sources.get(o, 'id'), 60), title: str(sources.get(o, 'title'), 80) })).filter((o) => o.id && o.title);
  const create = places(sources.get(a, 'create'));
  /* Where it starts temporary conversations (feature 'temporary'): `temporary` when it names the places, else where it
     starts any. */
  const temporary = !sources.supports(source, 'temporary') ? [] : Array.isArray(sources.get(a, 'temporary')) ? places(sources.get(a, 'temporary')).filter((p) => create.includes(p)) : create;
  /* `openAsSet`: a row that names no place opens at the first of `open`, which follows a setting of the source's, even
     when the conversation was last closed elsewhere in this window, as Claude Code's session list honours its
     preferred location. */
  /* `deleteWhy`, with `delete`: why the source cannot delete a conversation now, such as an agent's program too old to.
     The rows keep Delete..., which says it, and the list deletes nothing of the source's on its own. */
  const del = sources.get(a, 'delete') === true;
  const deleteWhy = del ? str(sources.get(a, 'deleteWhy'), 300) : '';
  return { open: places(sources.get(a, 'open')), ...(sources.get(a, 'openAsSet') === true ? { openAsSet: true } : {}), create, temporary, rename: sources.get(a, 'rename') === true,
    delete: del, ...(deleteWhy ? { deleteWhy } : {}), close: sources.get(a, 'close') === true, stop: sources.get(a, 'stop') === true, own };
}

/* Why `source`, which keeps temporary conversations, cannot have one now (src/sources.js temporaryWhy). */
const temporaryWhy = sources.temporaryWhy;

/* For a row whose source is no longer registered. */
const NO_SOURCE = Object.freeze({ caps: { open: [], rename: false, delete: false, close: false, stop: false }, label: sources.labelOf(null), temp: false });

const settle = (p, ms, fallback) => new Promise((resolve) => {
  let done = false;
  const t = setTimeout(() => { if (!done) { done = true; resolve(fallback); } }, ms);
  Promise.resolve(p).then((v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } }, () => { if (!done) { done = true; clearTimeout(t); resolve(fallback); } });
});

/* The results of an action in the protocol's shape, one per id asked about; an id with no result counts as failed. */
function resultsOf(answer, ids, why) {
  const got = new Map();
  const list = sources.get(answer, 'results');
  for (const r of Array.isArray(list) ? list : []) {
    const id = sources.get(r, 'sessionId'), outcome = sources.get(r, 'outcome');
    if (typeof id !== 'string') continue;
    const res = { sessionId: id, outcome: ['done', 'refused', 'failed'].includes(outcome) ? outcome : 'failed', reason: str(sources.get(r, 'reason'), 300) };
    /* The program a refused action found the conversation open in, as a place's label. */
    const openIn = str(sources.get(r, 'openIn'), 80);
    if (res.outcome === 'refused' && openIn) res.openIn = openIn;
    /* The sub-agents a delete took with the conversation, at most 200. */
    const children = sources.get(r, 'children');
    if (res.outcome === 'done' && Array.isArray(children)) {
      const ok = children.filter((x) => typeof x === 'string' && sources.usableId(x)).slice(0, 200);
      if (ok.length) res.children = ok;
    }
    got.set(id, res);
  }
  if (!ids.length) return [...got.values()];
  return ids.map((id) => got.get(id) || { sessionId: id, outcome: 'failed', reason: why || 'the agent did not answer' });
}

/*
 * `host` is { vscode, registry, say, trusted(), settings(), memento, globalMemento,
 * asksOf(sourceId, session, { near }), waits(), open(target), shared(name), storageDir, newDefault() }. `newDefault`,
 * optional, gives the source id of the agent the chat pages' settings pick for new conversations (agentTower.chat.engine),
 * which the New bar shows while none is picked in its menu, or ''. `storageDir` is the window's
 * workspace storage folder of this extension, '' without one. `asksOf` says how many questions the
 * conversation's plan puts to the user after their last message; `waits` is called once a build and gives a function of
 * (sourceId, sessionId) that answers { waitingFor } while another window reports that conversation waiting for the user,
 * else null; `open` brings another window's conversation forward (src/window-open.js); `depCounts(sourceId, sessionId)`,
 * optional, gives { user, others, waitedBy } for the small counts on a row (src/dep-graph.js countsOf), or null;
 * `alarmed(sourceId, sessionId)`, optional, whether a scheduled task will send its prompt to the conversation
 * (src/scheduled-tasks/alarms.js), which puts `alarm` on its row: the row draws the alarm clock before its title, and
 * the filter Scheduled keeps it (src/page/session-row.js, session-list-page.js). `swept(data)`, optional, hears of each
 * pass of the automatic archiving and deleting that archived or deleted any conversation (sweep).
 */
function createSessionList(host, { now = Date.now, pageMs = PAGE_MS, actionMs = ACTION_MS, relistMs = RELIST_MS, since = 0, pid = process.pid,
  domain = ownDomain(), stopWaitMs = STOP_WAIT_MS, stopPollMs = STOP_POLL_MS } = {}) {
  const { vscode, registry, say = () => {} } = host;
  const shared = host.shared || ((name) => path.join(sharedHome(), name));
  const folders = () => (vscode.workspace.workspaceFolders || []).map((f) => { try { return fs.realpathSync(f.uri.fsPath); } catch (_) { return f.uri.fsPath; } });
  const workspaceFile = () => { const f = vscode.workspace.workspaceFile; return f && f.scheme === 'file' ? f.fsPath : ''; };
  let project = projectOf(folders(), workspaceFile());
  /* The store gives OpenCode's records under the id in use; localId() gives this window's conversations the id their
     source registered with. */
  const localId = (id) => (entryOf(id) || { id }).id;
  let store = createStore({ dir: shared('session-list'), key: project.key, label: project.label, now, log: say, writable: () => !host.trusted || host.trusted(),
    localId });
  if (since > 0) store.noteSince(since);
  const history = createClosedHistory({ dir: shared('session-list'), now, log: say, writable: () => !host.trusted || host.trusted() });
  const lists = new Map();
  const listeners = new Set();
  const dueListeners = new Set();
  const dueSig = new Map();
  let look = { here: new Set(), front: '', where: new Map(), screen: new Set() };
  /* The look noteClosed last compared closings against: the last refresh's, or the one a tab change made since
     (noteTabs). */
  let tabLook = look;
  /* sourceId -> the session id of that source last in front in this window, for its Account & usage part. */
  const lastFront = new Map();
  let rows = new Map();
  /* sourceId -> the reading of its list (its `from`, listOne) that build() last made its rows of. */
  const builtFrom = new Map();
  /* source -> the ids last given to its sessionsInView, one string, so that it is told only of a change. */
  const toldInView = new WeakMap();
  /* What build() last found for Needs you: the rows its filter keeps, and the hidden rows it would keep if shown. */
  let needList = Object.freeze([]);
  let quietList = Object.freeze([]);
  /* The rows build() last found running a turn, running background work or waiting, shown ones only. */
  let busyList = Object.freeze([]);
  /* Built only when asked for, at most once a refresh; a hidden view asks only for the counts. */
  let modelValue = null;
  let countsValue = null;
  let closed = false;
  let timer = null;
  let pendingGroup = null;
  let elsewhereByKey = new Map();
  const queues = new Map();
  let placed = null;
  const lastNew = () => (host.globalMemento && host.globalMemento.get(LAST_NEW_KEY)) || {};
  /* The agent picked in the New bar's menu in this window until LAST_NEW_KEY has it: after that the key says, read each
     time, so that an agent picked in another window is this window's as well. */
  let pickedHere = null;
  const pickedNew = () => (pickedHere !== null ? pickedHere : typeof lastNew().agent === 'string' ? lastNew().agent : '');
  const defaultNew = () => { try { const d = host.newDefault ? host.newDefault() : ''; return typeof d === 'string' ? d : ''; } catch (_) { return ''; } };
  const newListeners = new Set();
  let newSeen = null;

  const settings = () => Object.assign({ archiveAfterDays: 14, deleteArchived: true, deleteAfterDays: 90, recentlyClosed: 10, hideBackground: true,
    newConversationAgents: {}, tempMinutes: 10 }, host.settings ? host.settings() : {});
  const entries = () => (registry.entries || []).filter((e) => sources.supports(e.source, 'sessions'));
  const fire = () => { for (const fn of listeners) { try { fn(); } catch (_) { /* a failing listener is ignored */ } } };

  /* ── what this window shows ── */
  /*
   * The conversation in front is the active tab's, unless the source of that tab says it is not (isFocused) and a
   * source says another conversation that is not in a tab is, that source first: as the chat pages do for their
   * sidebar, which shows a conversation of any of their agents. Another tab cannot be in front while this one is the
   * active tab, whatever a source still says. With no conversation tab active, the one a source says is focused.
   */
  /* shows() alone does not tell a sidebar from a tab that sessionForTab could not match, such as one behind
     another tab. */
  const placeOf = (shownIn, id) => {
    if (!shownIn) return '';
    try { const p = shownIn(id); return p === 'sidebar' || p === 'tab' ? p : ''; } catch (_) { return ''; }
  };
  /* `screen` holds the conversations a source says are on the screen (onScreen), as a sidebar's beside the tab in front:
     markSeen counts them seen as it does the one in front. */
  function lookNow() {
    const here = new Set(), where = new Map(), screen = new Set();
    let front = '', tabFront = null;
    const groups = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    const active = vscode.window.tabGroups && vscode.window.tabGroups.activeTabGroup;
    for (const e of entries()) {
      for (const g of groups) for (const t of g.tabs || []) {
        const id = sources.call(e.source, 'sessionForTab', [t], null);
        if (!sources.usableId(id)) continue;
        const k = keyOf(e.id, id);
        here.add(k); where.set(k, 'tab');
        if (g === active && t.isActive && !front) { front = k; tabFront = { e, id }; }
      }
      const list = lists.get(e.id);
      const shows = sources.optional(e.source, 'shows'), shownIn = sources.optional(e.source, 'shownIn'), onScreen = sources.optional(e.source, 'onScreen');
      for (const s of (list && list.sessions) || []) {
        const k = keyOf(e.id, s.sessionId);
        if (shows && !here.has(k)) { try { if (shows(s.sessionId) === true) { here.add(k); where.set(k, placeOf(shownIn, s.sessionId)); } } catch (_) { /* not shown */ } }
        if (!front && sources.call(e.source, 'isFocused', [s.sessionId], false) === true) front = k;
        if (onScreen) { try { if (onScreen(s.sessionId) === true) screen.add(k); } catch (_) { /* not on the screen */ } }
      }
    }
    if (tabFront && sources.call(tabFront.e.source, 'isFocused', [tabFront.id], true) === false) {
      for (const e of [tabFront.e, ...entries().filter((x) => x !== tabFront.e)]) {
        const list = lists.get(e.id);
        const other = ((list && list.sessions) || []).find((s) => !(e === tabFront.e && s.sessionId === tabFront.id) && where.get(keyOf(e.id, s.sessionId)) !== 'tab'
          && sources.call(e.source, 'isFocused', [s.sessionId], false) === true);
        if (other) { front = keyOf(e.id, other.sessionId); break; }
      }
    }
    return { here, front, where, screen };
  }

  /* Closed here: shown at the last look and not now, at the place it was shown ('' when that was not known, and it then
     reopens where its source opens first); or as a source that reports its closings (onDidCloseSession) says. It goes
     into the machine's history, so the other windows that list it have it in Recently closed too. */
  const historyKey = (k) => { const [s, id] = JSON.parse(k); return storeKey(s, id); };
  function remember(all, whereOf) {
    /* A temporary conversation is not listed under Recently closed, nor reopened from there. */
    const gone = all.filter((k) => !(rows.get(k) || {}).temp);
    if (!gone.length) return;
    const at = now();
    history.add(gone.map((k) => ({ k: historyKey(k), at, where: whereOf(k) || '', p: project.key })));
    /* Written now, for the other windows to read at once. */
    history.flush();
    if (host.closed) { try { host.closed(gone); } catch (_) { /* a failing host callback is ignored */ } }
  }
  const tellsClosings = (sourceId) => { const e = entryOf(sourceId); return !!e && sources.supports(e.source, 'sessionClose'); };
  function noteClosed(was, next) {
    const gone = [...was.here].filter((k) => !next.here.has(k) && !tellsClosings(JSON.parse(k)[0]));
    remember(gone, (k) => was.where.get(k));
  }
  /* As the tabs change: a conversation that was in a tab at the last look, is in no tab now and is not shown by its
     source elsewhere is noted as closed at once. A refresh notes it only once every source has been read, which with
     thousands of conversations takes seconds, and a window reloaded or closed in the meantime would never note it. */
  function noteTabs() {
    if (closed || !tabLook.here.size) return;
    const groups = (vscode.window.tabGroups && vscode.window.tabGroups.all) || [];
    const inTabs = new Set();
    for (const e of entries()) {
      for (const g of groups) for (const t of g.tabs || []) {
        const id = sources.call(e.source, 'sessionForTab', [t], null);
        if (sources.usableId(id)) inTabs.add(keyOf(e.id, id));
      }
    }
    const shown = (k) => {
      const [sourceId, id] = JSON.parse(k);
      const e = entryOf(sourceId);
      const shows = e && sources.optional(e.source, 'shows');
      try { return !!shows && shows(id) === true; } catch (_) { return false; }
    };
    const gone = [...tabLook.here].filter((k) => tabLook.where.get(k) === 'tab' && !inTabs.has(k) && !tellsClosings(JSON.parse(k)[0]) && !shown(k));
    if (!gone.length) return;
    remember(gone, () => 'tab');
    tabLook = Object.assign({}, tabLook, { here: new Set([...tabLook.here].filter((k) => !gone.includes(k))) });
  }
  /* An entry kept before OpenCode's conversations moved to the new source id carries the earlier one; it is read with the
     one this window's source registered. */
  const rekey = (k) => { try { const [s, id] = JSON.parse(k); return keyOf(localId(s), id); } catch (_) { return k; } };
  /* The machine's history, newest first, with each conversation keyed as this window's list keys it. */
  const closedList = () => history.list().map((c) => Object.assign({}, c, { k: rekey(c.k) }));
  /* Once the window may write to the shared folder, moves what CLOSED_KEY holds into the machine's history and empties
     it. */
  let keptMoved = false;
  function moveKept() {
    if (keptMoved || !host.memento || (host.trusted && !host.trusted())) return;
    const kept = host.memento.get(CLOSED_KEY);
    if (kept === undefined) { keptMoved = true; return; }
    history.add((Array.isArray(kept) ? kept : []).filter((c) => c && typeof c.k === 'string').map((c) => {
      try { return { k: historyKey(c.k), at: c.at, where: c.where, p: project.key }; } catch (_) { return null; }
    }).filter(Boolean));
    if (!history.flush()) return;
    keptMoved = true;
    Promise.resolve(host.memento.update(CLOSED_KEY, undefined)).catch(() => {});
  }
  /*
   * Once for this workspace, puts the closings that the replaced extensions recorded here (src/earlier-closed.js) into
   * the machine's history, as closed in this window at their own times; where the history has a later closing for a
   * conversation, that one stays. A database that is there and cannot be read is tried again at the next start.
   */
  let carrying = false;
  function carryEarlier() {
    if (carrying || !host.memento || host.memento.get(CARRIED_KEY) || (host.trusted && !host.trusted())) return;
    carrying = true;
    Promise.resolve(earlierClosed.read(host.storageDir || '')).then((got) => {
      if (closed) return;
      if (!got) { say(`session list: the closings the earlier extensions kept in this workspace could not be read`); return; }
      if (got.entries.length) {
        history.add(got.entries.map((c) => Object.assign({}, c, { p: project.key })));
        say(`session list: carried ${got.entries.length} closing${got.entries.length === 1 ? '' : 's'} the earlier extensions kept in this workspace into Recently closed`);
      }
      if (!history.flush()) return;
      Promise.resolve(host.memento.update(CARRIED_KEY, now())).catch(() => {});
      if (got.entries.length) schedule(0);
    }).catch((e) => say(`session list: carrying the earlier extensions' closings: ${(e && e.message) || e}`));
  }

  /* ── reading the sources ── */
  /* `ms` as the log says how long ago: seconds under a minute, else whole minutes. */
  const agoText = (ms) => { const sec = Math.max(0, Math.floor(ms / 1000)); return sec < 60 ? `${sec} second${sec === 1 ? '' : 's'}` : `${Math.floor(sec / 60)} minute${Math.floor(sec / 60) === 1 ? '' : 's'}`; };
  /*
   * Reads source `e`'s list into its state: { sessions, problem, complete, at, dirty, misses, since, waiting, late,
   * seq, readSeq, from }. `at` is when a reading last came in time, `since` when the rows it shows were read (when its
   * first reading began, before one came), `misses` how many readings in a row did not. `seq` numbers the readings as
   * they are asked, and `from` is the number of the one whose answer `sessions` holds: a late answer's own, not that of
   * the reading that took it. `waiting` is the ask of a reading that missed and has not answered yet, { seq, at,
   * where }: the source is not asked again until relistMs after it, and an answer of one page it gives later is kept as
   * `late`, with that reading's `seq`, for the next reading to take in place of asking, unless a reading made after it
   * has come in time since (`readSeq`). Both are for the folders the window had then (`where`): once it has others, the
   * source is asked for those at once. `dirty` stays set while the source is not asked.
   */
  async function listOne(e) {
    const fn = gated(e.source, 'sessions', 'listSessions');
    if (!fn) return;
    const st = lists.get(e.id) || { sessions: [], problem: '', complete: false, at: 0, dirty: true, misses: 0, since: 0, waiting: null, late: null, seq: 0, readSeq: 0, from: 0 };
    lists.set(e.id, st);
    const where = folders(), whereKey = JSON.stringify(where);
    const late = st.late && st.late.seq > st.readSeq && st.late.where === whereKey ? st.late : null;
    st.late = null;
    if (!late && st.waiting && st.waiting.where === whereKey && now() - st.waiting.at < relistMs) return;
    /* An ask covers what changed before it; a late answer does not, so a change since stays to be read. */
    if (!late) st.dirty = false;
    const seq = ++st.seq;
    if (!st.since) st.since = now();
    const out = [];
    let cursor = null, pages = 0, problem = '';
    while (out.length < MAX_SESSIONS) {
      let answer = null;
      if (!cursor && late) answer = late.answer;
      else {
        let asked = null;
        try { asked = Promise.resolve(fn({ folders: where, cursor, limit: PAGE })); } catch (_) { asked = null; }
        answer = asked ? await settle(asked, pageMs, null) : null;
        if (!cursor && asked && !Array.isArray(sources.get(answer, 'sessions'))) awaitLate(e, st, seq, asked, whereKey);
      }
      const list = sources.get(answer, 'sessions');
      if (!Array.isArray(list)) { problem = `${sources.labelOf(e.source)} did not list its conversations in time`; break; }
      if (!cursor) st.waiting = null;
      for (const raw of list) { const s = sessionOf(raw); if (s) out.push(s); if (out.length >= MAX_SESSIONS) break; }
      const next = sources.get(answer, 'cursor');
      cursor = typeof next === 'string' && next ? next : null;
      pages++;
      if (!cursor || pages >= 1000) break;
    }
    if (problem) {
      st.misses++;
      st.complete = false;
      if (out.length) { const got = new Set(out.map((x) => x.sessionId)); st.sessions = out.concat(st.sessions.filter((x) => !got.has(x.sessionId))); }
      const age = now() - st.since;
      st.problem = st.misses >= MISSES_SHOWN && age >= STALE_SHOWN_MS ? problem : '';
      say(`session list: ${sources.labelOf(e.source)} did not answer within ${pageMs} ms (${st.misses} in a row); the ${st.sessions.length} rows it shows were read ${agoText(age)} ago`
        + (st.problem ? ', which the list now says above them' : ''));
      return;
    }
    st.sessions = out;
    st.problem = '';
    st.complete = true;
    st.at = now();
    st.since = st.at;
    st.misses = 0;
    st.readSeq = seq;
    st.from = late ? late.seq : seq;
    await importOnce(e);
  }
  /* The ask of reading `seq` of source `e` that missed its time: while it has not answered, the source is not asked
     again (listOne); its answer of one page, once it comes, is kept for the next reading, which is had at once. */
  function awaitLate(e, st, seq, asked, where) {
    const waiting = { seq, at: now(), where };
    st.waiting = waiting;
    asked.then((answer) => {
      if (closed || lists.get(e.id) !== st) return;
      if (st.waiting === waiting) st.waiting = null;
      const list = sources.get(answer, 'sessions'), next = sources.get(answer, 'cursor');
      if (!Array.isArray(list) || (typeof next === 'string' && next) || seq <= st.readSeq) return;
      st.late = { seq, answer, where };
      schedule(0);
    }, () => { if (st.waiting === waiting) st.waiting = null; });
  }

  /*
   * The one import of a source's own list state for this project (docs/protocol.md importSessions): what the agent's own
   * list, or the extension it replaces, kept. It is copied once, from there into this list, and never back. Agent Tower
   * keeps its own mark of it (importMark), since the record is shared with Agent Plus, whose list marked its sources
   * imported in its time; what Agent Plus's list kept is in the same record already. Every value is stamped as older
   * than any change (IMPORT_AT), so it fills only a field never set here: a group, pin or colour the user set or cleared
   * in this list, or in Agent Plus's, stays as it is. An archive is stamped now, and is left out where the record was
   * ever archived or unarchived. An unread
   * mark is taken only for a conversation whose mark was never set here (viewing it sets one as well). A group's fold
   * is taken only for a group whose fold was never set, and only as the state the group starts in, until it is folded
   * or opened here.
   */
  async function importOnce(e) {
    const mark = importMark(e.id), view = viewMark(e.id);
    const lists = !store.imported(mark), looks = !store.imported(view);
    if (!lists && !looks) return;
    const fn = gated(e.source, 'sessionImport', 'importSessions');
    if (fn) {
      let got = null;
      try { got = await settle(fn({ folders: folders() }), pageMs, null); } catch (_) { got = null; }
      if (!got) return;
      const at = IMPORT_AT;
      /* Any id the source names, listed yet or not: one the source has not read yet when the list first sees it, as an
         archived conversation in a folder read later, would otherwise miss the one import it has. */
      const mine = (id) => sources.usableId(id);
      const groupList = Array.isArray(sources.get(got, 'groups')) ? sources.get(got, 'groups') : [];
      if (lists) importLists(e, got, mine);
      if (looks) {
        const unread = (Array.isArray(sources.get(got, 'unread')) ? sources.get(got, 'unread') : []).filter(mine)
          .filter((id) => !store.record(e.id, id).setAt.unread);
        if (unread.length) store.markUnread(unread.map((id) => [e.id, id]), true, { at });
        const byName = new Map(store.groups().map((g) => [g.name.toLowerCase(), g]));
        for (const g of groupList) {
          const known = byName.get(str(sources.get(g, 'name'), 100).trim().toLowerCase());
          if (known && !known.foldSet && sources.get(g, 'collapsed') === true) store.foldGroup(known.id, true, { at });
        }
      }
    }
    if (lists) store.markImported(mark);
    if (looks) store.markImported(view);
  }

  /* The part of importOnce that importMark covers. */
  function importLists(e, got, mine) {
    const at = IMPORT_AT;
    {
      for (const a of Array.isArray(sources.get(got, 'archived')) ? sources.get(got, 'archived') : []) {
        const id = sources.get(a, 'sessionId');
        /* Left out for a conversation archived or unarchived here before, so that the import never undoes what the
           user chose in this list. */
        if (mine(id) && !store.record(e.id, id).archiveSetAt) store.archive([[e.id, id]], true, { since: moment(sources.get(a, 'at')), keepPin: true });
      }
      const byName = new Map(store.groups().map((g) => [g.name.toLowerCase(), g.id]));
      for (const g of Array.isArray(sources.get(got, 'groups')) ? sources.get(got, 'groups') : []) {
        const name = str(sources.get(g, 'name'), 100).trim();
        /* Only the members whose group was never set here and that are not archived: a group none of them takes is not
           made. */
        const members = (Array.isArray(sources.get(g, 'sessionIds')) ? sources.get(g, 'sessionIds') : []).filter(mine)
          .filter((m) => { const r = store.record(e.id, m); return !r.archived && !r.setAt.group; });
        if (!name || !members.length) continue;
        let id = byName.get(name.toLowerCase());
        if (!id) { id = store.newGroup(name); if (!id) continue; byName.set(name.toLowerCase(), id); }
        store.setGroup(members.map((m) => [e.id, m]), id, { at });
      }
      const pinned = (Array.isArray(sources.get(got, 'pinned')) ? sources.get(got, 'pinned') : []).filter(mine);
      if (pinned.length) store.pin(pinned.map((m) => [e.id, m]), true, { at });
      const colors = sources.get(got, 'colors');
      if (colors && typeof colors === 'object') for (const id of Object.keys(colors)) if (mine(id) && COLORS.includes(colors[id])) store.color([[e.id, id]], colors[id], { at });
    }
  }

  /* ── rows ── */
  function build() {
    readTempsElsewhere();
    const next = new Map();
    const closedAt = new Map();
    for (const c of closedList()) if (!closedAt.has(c.k)) closedAt.set(c.k, c.at);
    const s = settings();
    let waitOf = null;
    try { waitOf = host.waits ? host.waits() : null; } catch (_) { waitOf = null; }
    builtFrom.clear();
    for (const e of entries()) {
      const st = lists.get(e.id);
      if (st) builtFrom.set(e.id, st.from);
      for (const x of (st && st.sessions) || []) {
        const k = keyOf(e.id, x.sessionId);
        const rec = store.record(e.id, x.sessionId);
        /* Temporary in another project's record (a window on the same folder with a workspace file, say): temporary
           here too, its record kept where it is (`tempIn`). */
        const away = rec.temp ? null : tempsElsewhere.get(storeKey(e.id, x.sessionId));
        const others = elsewhereByKey.get(k) || [];
        /* A VS Code window the source names stands for one whose entry this window cannot see, so it is dropped once an
           entry names the window. */
        const places = others.map((w) => ({ kind: 'vscode', label: windowLabel(w), detail: [], running: false, known: true }))
          .concat(x.elsewhere.filter((y) => y.kind !== 'vscode' || !others.length));
        /* The agent's own background process holding a row whose source says its agent runs it (`live`) is the
           conversation host this window runs it in, which keeps it once its tab is closed, not another place it is open
           in: the row is drawn as one its agent runs with no tab open, or as closed once the list counts it closed, and a
           temporary one closed is deleted all the same, the host letting go of it first (src/agent-host/unshown.js).
           It still keeps a temporary conversation the host runs from being taken for closed (`inHost`, checkTemps). */
        const inHost = x.live === true && places.some((y) => y.background === true);
        const elsewhere = inHost ? places.filter((y) => y.background !== true) : places;
        /* When another window reports this conversation waiting before its source's own list says so, the row is drawn
           waiting here too, so that its dot and every count of the conversations that need the user change together. */
        let wait = null;
        try { wait = x.activity === 'waiting' || !waitOf ? null : waitOf(e.id, x.sessionId) || null; } catch (_) { wait = null; }
        const own = wait ? Object.assign({}, x, { activity: 'waiting', waitingFor: wait.waitingFor || null, detail: true }) : x;
        let questions = 0;
        /* `near` has asksOf read the plan however long ago the conversation was last active. */
        const near = look.here.has(k) || places.length > 0 || rules.busy(own);
        try { questions = host.asksOf ? Number(host.asksOf(e.id, own, { near })) || 0 : 0; } catch (_) { questions = 0; }
        /* Where each of its processes runs, for the hover and the Supervisor panel. */
        const windowOf = (pid) => (elsewhereByKey.names && elsewhereByKey.names.has(pid) ? windowLabel({ pid, name: elsewhereByKey.names.get(pid) }) : '');
        const procs = (own.procs || []).map((p) => Object.assign({}, p, { where: processLines.placeOf(p, { shownHere: look.here.has(k), others: others.map(windowLabel), windowOf }) }));
        /* One whose agent still runs a turn in it or waits in it is not closed, whenever its tab closed: it is not in
           Recently closed, and its row has the stripe of one running with no tab open (stripeOf). One the agent keeps
           idle is closed from when its tab closed, as the Claude Code panel's conversation is once its process leaves
           with the tab. Nor is one that this window or another VS Code window on the machine shows. One open here is
           drawn as open here; the other places it is open in are kept for its hover only (`alsoIn`, rowView). */
        next.set(k, Object.assign({}, own, { key: k, sourceId: e.id, asks: questions > 0, questions, here: look.here.has(k), elsewhere: look.here.has(k) ? [] : elsewhere,
          alsoIn: look.here.has(k) ? elsewhere : [], inHost: inHost && !look.here.has(k), procs,
          group: rec.group, archived: rec.archived, archivedAt: rec.archivedAt, archiveSetAt: rec.archiveSetAt, pinned: rec.pinned, color: rec.color,
          seenAt: Math.max(rec.seenAt, store.since()), unreadMark: rec.unreadMark, closedAt: look.here.has(k) || others.length || (own.live && rules.busy(own)) ? 0 : closedAt.get(k) || 0,
          temp: rec.temp || (away ? away.temp : null), tempIn: away ? away.project : '',
          hidden: !!(rec.temp || away) || hidesKind(s, x) }));
      }
    }
    /* Of the rows closed lately, the CLOSED_KEEP newest count as closed. */
    [...next.values()].filter((r) => r.closedAt > 0).sort((a, b) => b.closedAt - a.closedAt).slice(CLOSED_KEEP).forEach((r) => { r.closedAt = 0; });
    rows = next;
    needList = Object.freeze([...rows.values()].filter((r) => !r.hidden && rules.passes(r, 'needs')).map((r) => Object.freeze({
      key: r.key, sourceId: r.sourceId, sessionId: r.sessionId, title: withoutMarks(r.title) || r.sessionId, cwd: r.cwd || '',
      waitingFor: r.activity === 'waiting' ? r.waitingFor || null : null, dialog: rules.dialogOf(r), questions: r.questions || 0 })));
    quietList = Object.freeze([...rows.values()].filter((r) => r.hidden && rules.passes(r, 'needs')).map((r) => Object.freeze([r.sourceId, r.sessionId])));
    busyList = Object.freeze([...rows.values()].filter((r) => !r.hidden && rules.busy(r)).map((r) => Object.freeze([r.sourceId, r.sessionId])));
  }

  /* When the list will delete each conversation, by source; onDidChangeSessionDeletionDue fires when that changes. */
  function dueOf(sourceId) {
    const s = settings();
    const out = {};
    for (const r of rows.values()) if (r.sourceId === sourceId) out[r.sessionId] = rules.deleteDueAt(r, { days: +s.deleteAfterDays, on: s.deleteArchived !== false });
    return Object.freeze(out);
  }
  function tellDue() {
    const s = settings();
    const opts = { days: +s.deleteAfterDays, on: s.deleteArchived !== false };
    const parts = new Map(entries().map((e) => [e.id, []]));
    for (const r of rows.values()) {
      const p = parts.get(r.sourceId);
      if (p) p.push(r.sessionId, rules.deleteDueAt(r, opts));
    }
    for (const [id, p] of parts) {
      const sig = p.join('\n');
      if (dueSig.get(id) === sig) continue;
      const had = dueSig.has(id);
      dueSig.set(id, sig);
      if (had) for (const fn of dueListeners) { try { fn({ sourceId: id }); } catch (_) { /* a failing listener is ignored */ } }
    }
  }

  /* The newest reply the user has seen once they have seen row `r`: its last reply, or the end of its latest turn when
     that turn answered with quiet replies only (`quietAt`) and so ended later. */
  const seenUpTo = (r) => Math.max(+r.lastReplyAt || 0, +r.quietAt || 0);
  /*
   * A turn that answered with quiet replies only leaves nothing to read, and its source leaves its reply out of
   * lastReplyAt while it can tell it from a reply. A row with such a turn (`quietAt`) and no reply nobody saw counts as
   * seen up to that turn's end, so that the quiet reply does not show unread once the source no longer tells it apart,
   * as after the conversation's tab closed or the window reloaded. A row marked unread is left as it is.
   */
  function seenQuiet() {
    for (const r of rows.values()) {
      if (!(r.quietAt > r.seenAt) || !r.detail || rules.unread(r)) continue;
      store.seen(r.sourceId, r.sessionId, r.quietAt);
      r.seenAt = r.quietAt;
    }
  }

  /* A source that keeps its own record of what was read is told what the list marks as seen (noteSeen). */
  function tellSeen(list, seen) {
    for (const e of entries()) {
      const ids = list.filter((r) => r.sourceId === e.id).map((r) => r.sessionId);
      const fn = ids.length ? gated(e.source, 'sessionSeen', 'noteSeen') : null;
      if (fn) { try { Promise.resolve(fn(ids, !!seen)).catch(() => {}); } catch (_) { /* the source keeps its own record as it is */ } }
    }
  }
  /*
   * The conversation in front is seen once it has stayed in front SEEN_AFTER_MS: a tab brought forward for a moment, as
   * a loader does to every restored tab, or passed over on the way to another, is not read. A reply that lands while it
   * is in front is seen at once, as its chat tab counts it read as it lands, also when another conversation comes to the
   * front right after. One the user marked unread
   * while it was in front is held unread until another comes to the front or openRow lets it go. A source's own `unseen`
   * is the source's to clear, as it does when the user looks at the conversation in its agent. While the window does
   * not have the focus, nothing is in front to be seen: a reply that lands while the user is in
   * another program or window is seen once they come back and it has stayed in front again.
   *
   * A conversation a source says is on the screen beside the one in front (look.screen), as a sidebar's beside the tab
   * in front, is seen in the same way, from when it came on the screen: a reply that lands while it is there is seen at
   * once, and one that landed while it was hidden once it has stayed there SEEN_AFTER_MS. One the user marked unread
   * while it was on the screen is held unread until it leaves the screen or openRow lets it go.
   */
  let frontKey = '', frontSince = 0, seenTimer = 0;
  const heldUnread = new Set();
  /* The conversations on the screen beside the one in front: key -> since when, and those held unread there. */
  const screenSince = new Map();
  const heldOnScreen = new Set();
  const windowFocused = () => !(vscode.window.state && vscode.window.state.focused === false);
  function markSeen() {
    const focused = windowFocused();
    const k = focused ? look.front || '' : '';
    if (k !== frontKey) { frontKey = k; frontSince = now(); heldUnread.clear(); }
    const beside = focused ? [...look.screen].filter((x) => x !== k) : [];
    for (const x of [...screenSince.keys()]) if (!beside.includes(x)) { screenSince.delete(x); heldOnScreen.delete(x); }
    for (const x of beside) if (!screenSince.has(x)) screenSince.set(x, now());
    seeOne(k, frontSince, heldUnread);
    for (const x of beside) seeOne(x, screenSince.get(x), heldOnScreen);
  }
  /* Marks conversation `k`'s newest reply seen once it has been looked at since `since`, or at once when it landed
     after `since`, unless `held` holds it. */
  function seeOne(k, since, held) {
    const r = k && rows.get(k);
    if (!r || !r.detail || held.has(k) || !(r.lastReplyAt > r.seenAt || r.unreadMark)) return;
    const wait = r.lastReplyAt > since ? 0 : SEEN_AFTER_MS - (now() - since);
    if (wait > 0) {
      if (!seenTimer) seenTimer = setTimeout(() => { seenTimer = 0; schedule(0); }, wait + 20);
      return;
    }
    store.seen(r.sourceId, r.sessionId, seenUpTo(r));
    Object.assign(r, { seenAt: Math.max(+r.seenAt || 0, seenUpTo(r)), unreadMark: false });
    tellSeen([r], true);
  }

  /* A new conversation started for a group is put there once it shows in this window. */
  function placeNew() {
    if (!pendingGroup) return;
    if (now() - pendingGroup.at > 30 * 60e3) { pendingGroup = null; return; }
    const fresh = [...rows.values()].filter((r) => r.sourceId === pendingGroup.sourceId && r.createdAt >= pendingGroup.at - 2000 && !r.group && !r.archived)
      .sort((a, b) => (b.here - a.here) || (a.createdAt - b.createdAt));
    if (!fresh.length) return;
    store.setGroup([[fresh[0].sourceId, fresh[0].sessionId]], pendingGroup.groupId);
    pendingGroup = null;
  }

  /* archive() from another window, or any other process, writes this project's record; the list reads it again at once
     rather than at its next refresh. */
  let storeWatch = null;
  function watchStore() {
    if (storeWatch) { try { storeWatch.close(); } catch (_) { /* gone */ } storeWatch = null; }
    if (closed) return;
    try {
      const dir = shared('session-list');
      if (!host.trusted || host.trusted()) fs.mkdirSync(dir, { recursive: true });
      /* This project's record, and the machine's history of closings (src/closed-history.js). */
      /* Another project's record too, at a slower pace: a conversation temporary in another project is temporary here
         as well (tempsIn). */
      const w = fs.watch(dir, (_ev, name) => {
        const n = String(name || '');
        if (!name || n === `${project.key}.json` || n === 'closed.json') schedule(30);
        else if (/^[0-9a-f]{16}\.json$/.test(n)) schedule(300);
      });
      w.on('error', () => { try { w.close(); } catch (_) { /* gone */ } if (storeWatch === w) storeWatch = null; });
      storeWatch = w;
    } catch (e) { if (!host.trusted || host.trusted()) say(`session list: watching the record of ${project.label} failed: ${(e && e.message) || e}`); }
  }
  watchStore();

  /* ── which projects the open windows list, for archive() ── */
  /* Each window writes its list's project and the keys of the rows it shows to shared('session-list')/windows/, when
     they change and every SHOWN_EVERY_MS. An entry older than SHOWN_STALE_MS, or whose process is gone, counts as
     closed. One not written for SHOWN_DROP_MS was left by a window that did not close cleanly, and a window that may
     write removes it when it reads the folder; one that cannot be read is judged by its modification time. Removal goes
     by time alone, since the shared folder can be on a home folder that other machines use too.
     A pid names a process only on the machine that wrote it, so a window writes its pid domain (`domain`,
     chat/src/claude-workplan/pythons.js ownDomain()) in its entry and names the file <pid>-<machine>.json
     (chat/src/shared/window-entries.js fileName()), and two windows of one pid on two machines keep a file each. An
     entry of another domain is open by its time alone and is not one of the windows given by pid (`pids`, `windows`),
     which only this machine's process ids can name; one without a domain, <pid>.json from an earlier build, is checked
     by its pid as before. */
  const SHOWN_EVERY_MS = 30000, SHOWN_STALE_MS = 120000, SHOWN_DROP_MS = 10 * 60000;
  const SHOWN_ENTRY = /^(\d+)(?:-[A-Za-z0-9._-]+)?\.json$/;
  const shownDir = () => path.join(shared('session-list'), 'windows');
  const shownFile = () => path.join(shownDir(), windowEntryName(pid, domain));
  let shownSig = '', shownAt = 0;
  function publishShown(force) {
    /* Nothing is written to the shared folder in Restricted Mode. */
    if (closed || (host.trusted && !host.trusted())) return;
    if (!storeWatch) watchStore();
    const keys = [...rows.keys()].sort();
    const sig = JSON.stringify([project.key, keys]);
    if (!force && sig === shownSig && now() - shownAt < SHOWN_EVERY_MS) return;
    const file = shownFile();
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, JSON.stringify(Object.assign({ format: 1, at: now() }, domain ? { domain: String(domain) } : {},
        { project: project.key, label: project.label, keys: keys.map((k) => JSON.parse(k)) })));
      shownSig = sig;
      shownAt = now();
    } catch (e) { say(`session list: writing ${file} failed: ${(e && e.message) || e}`); }
  }
  const shownTimer = setInterval(() => publishShown(true), SHOWN_EVERY_MS);
  if (shownTimer.unref) shownTimer.unref();
  /* project key -> Set of row keys; `labels`: project key -> name; `pids`: row key -> the process ids of the windows
     of this machine whose list has it; `windows`: process id -> { project, label } of that window's list. */
  function shownElsewhere() {
    const out = new Map();
    out.labels = new Map();
    out.pids = new Map();
    out.windows = new Map();
    const dir = shownDir();
    const mayDrop = !(host.trusted && !host.trusted());
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => SHOWN_ENTRY.test(n)); } catch (_) { return out; }
    for (const n of names) {
      const file = path.join(dir, n);
      let d = null;
      try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = null; }
      const theirs = d && typeof d.domain === 'string' ? d.domain : '';
      const local = checkableEntry(theirs, domain);
      const other = Number(SHOWN_ENTRY.exec(n)[1]);
      if (other === pid && local) continue;
      if (mayDrop) {
        let at = d && Number.isFinite(d.at) ? d.at : NaN;
        if (!Number.isFinite(at)) { try { at = fs.statSync(file).mtimeMs; } catch (_) { at = NaN; } }
        if (now() - at >= SHOWN_DROP_MS) { try { fs.unlinkSync(file); } catch (_) { /* already gone */ } continue; }
      }
      if (!d || d.format !== 1 || typeof d.project !== 'string' || !Array.isArray(d.keys) || !(now() - d.at < SHOWN_STALE_MS)) continue;
      if (local) { try { process.kill(other, 0); } catch (e) { if (e.code !== 'EPERM') continue; } }
      if (!out.has(d.project)) out.set(d.project, new Set());
      if (typeof d.label === 'string' && d.label) out.labels.set(d.project, d.label.slice(0, 120));
      if (local) out.windows.set(other, { project: d.project, label: typeof d.label === 'string' && d.label ? d.label.slice(0, 120) : d.project });
      for (const k of d.keys) {
        if (!Array.isArray(k) || k.length !== 2) continue;
        /* Another window may list OpenCode's conversations under its other id. */
        const key = keyOf(localId(k[0]), k[1]);
        out.get(d.project).add(key);
        if (!local) continue;
        if (!out.pids.has(key)) out.pids.set(key, []);
        if (!out.pids.get(key).includes(other)) out.pids.get(key).push(other);
      }
    }
    return out;
  }
  /* Archives conversations of `sourceId` the way a row's Archive button does, in the record of every project whose list
     in any open window that shares this folder shows them. */
  async function archiveFor(sourceId, ids) {
    const ro = !!(host.trusted && !host.trusted());
    const others = ro ? new Map() : shownElsewhere();
    const out = [];
    const touched = new Map();
    for (const id of ids) {
      if (ro) { out.push({ sessionId: id, outcome: 'refused', reason: 'this window is in Restricted Mode' }); continue; }
      const k = keyOf(sourceId, id);
      const projects = new Set(rows.has(k) ? [project.key] : []);
      for (const [pk, keys] of others) if (keys.has(k)) projects.add(pk);
      if (!projects.size) { out.push({ sessionId: id, outcome: 'notListed', reason: "no open window's session list shows it" }); continue; }
      for (const pk of projects) {
        if (!touched.has(pk)) touched.set(pk, pk === project.key ? store : createStore({ dir: shared('session-list'), key: pk, now, log: say }));
        touched.get(pk).archive([[sourceId, id]], true);
      }
      out.push({ sessionId: id, outcome: 'archived', reason: '' });
    }
    for (const [pk, st] of touched) { st.flush(); if (pk !== project.key) st.dispose(); }
    if (touched.size) schedule(0);
    return out;
  }
  /* Conversation `toId` of `sourceId` goes on in the place of `fromId`, as a rewind's copy does: in the record of this
     window's project, and of every project whose list in an open window on this machine shows `fromId`, it takes that
     one's group, pin and title colour (session-store.js takePlace). Nothing in Restricted Mode. Returns whether it
     wrote any. */
  function takePlaceFor(sourceId, fromId, toId) {
    const src = localId(String(sourceId || ''));
    const from = String(fromId || ''), to = String(toId || '');
    if ((host.trusted && !host.trusted()) || !src || !from || !to || from === to) return false;
    const k = keyOf(src, from);
    const stores = new Map([[project.key, store]]);
    for (const [pk, keys] of shownElsewhere()) {
      if (keys.has(k) && !stores.has(pk)) stores.set(pk, createStore({ dir: shared('session-list'), key: pk, now, log: say }));
    }
    for (const [pk, st] of stores) {
      st.takePlace([src, from], [src, to]);
      st.flush();
      if (pk !== project.key) st.dispose();
    }
    schedule(0);
    return true;
  }

  /* ── automatic archiving and deleting ── */
  let sweeping = null;
  function sweepLock() {
    const dir = shared('session-list');
    const p = path.join(dir, `${project.key}.sweep`);
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { /* the mkdir below reports it */ }
    try { fs.mkdirSync(p); return () => { try { fs.rmdirSync(p); } catch (_) { /* gone */ } }; } catch (_) { /* taken */ }
    try { if (now() - fs.statSync(p).mtimeMs > SWEEP_LOCK_STALE_MS) { fs.rmdirSync(p); fs.mkdirSync(p); return () => { try { fs.rmdirSync(p); } catch (_) { /* gone */ } }; } } catch (_) { /* another took it */ }
    return null;
  }
  /* `now` skips the hour since the last pass, as when the user has just changed when to archive or delete. */
  async function sweep({ now: soon = false } = {}) {
    if (sweeping || closed || !(host.trusted ? host.trusted() : true)) return { ran: false, why: 'busy or not trusted' };
    /* The pass archives by the record and writes to it; one a later build keeps in a newer format is that build's to
       go by (session-store.js). */
    if (store.newer()) return { ran: false, why: 'a later build keeps this project\'s record in a newer format' };
    if (!soon && now() - store.sweepAt() < SWEEP_EVERY_MS) return { ran: false, why: 'done lately' };
    const release = sweepLock();
    if (!release) return { ran: false, why: 'another window is on it' };
    sweeping = (async () => {
      try {
        const s = settings();
        const groupIds = new Set(store.groups().map((g) => g.id));
        const archived = [], deleted = [], refused = [], held = [];
        for (const e of entries()) {
          const st = lists.get(e.id);
          if (!st || !st.complete) continue;
          const mine = [...rows.values()].filter((r) => r.sourceId === e.id && !r.temp);
          const due = mine.filter((r) => rules.archiveDue(r, { days: +s.archiveAfterDays, now: now(), groups: groupIds }));
          if (due.length) { store.archive(due.map((r) => [r.sourceId, r.sessionId]), true, { keepPin: true }); archived.push(...due); }
          const gone = mine.filter((r) => rules.deleteDue(r, { days: +s.deleteAfterDays, on: s.deleteArchived !== false, now: now() }));
          /* A source that cannot delete now says why, which its rows' hover says too (buildModel): none is deleted, nor
             asked to be, and the log says so; the notification of the pass leaves them out, as nothing was tried. */
          const cannot = capsOf(e.source).deleteWhy;
          if (gone.length && cannot) for (const r of gone) held.push({ title: r.title || r.sessionId, sessionId: r.sessionId, outcome: 'refused', reason: cannot });
          else if (gone.length && capsOf(e.source).delete) {
            const results = await deleteWithResources(e, gone.map((r) => r.sessionId), {});
            for (const r of results) {
              const row = rows.get(keyOf(e.id, r.sessionId)) || {};
              (r.outcome === 'done' ? deleted : refused).push(Object.assign({ title: row.title || r.sessionId, sourceId: e.id, kind: row.kind || 'user' }, r));
            }
            dropDeleted(e, results);
          }
        }
        store.swept();
        store.flush();
        if (archived.length) say(`session list: archived ${archived.length} conversation${archived.length === 1 ? '' : 's'} inactive for ${s.archiveAfterDays} days or more`);
        if (deleted.length) say(`session list: deleted ${deleted.length} archived conversation${deleted.length === 1 ? '' : 's'}: ${deleted.map((d) => `"${d.title}"`).join(', ')}`);
        if (refused.length || held.length) say(`session list: left alone ${[...refused, ...held].map((d) => `"${d.title}" (${d.reason || d.outcome})`).join(', ')}`);
        /* What the pass did, for the notification of it (src/sweep-words.js), when it archived or deleted any: how many of
           each, the first titles of each as the Delete dialog quotes them, and the one conversation its agent did not
           delete with the reason, as a deletion by hand tells it (notDeleted). A row the list hides for its kind
           (hidesKind) is not named, as the user finds it nowhere in the list: `background` counts those rows by agent
           and kind, [{ agent, kind, n }], and `refusedBackground` gives the agent, kind and reason of the one not
           deleted when it is such a row. Both are left out when the pass had no such row. */
        if ((archived.length || deleted.length) && typeof host.swept === 'function') {
          const why = (d) => String(d.reason || d.outcome).replace(/^Not deleted:\s*/, '');
          const agentOf = (sourceId) => { const en = entryOf(sourceId); return en ? sources.labelOf(en.source).slice(0, 40) : String(sourceId).slice(0, 40); };
          const shown = (list) => list.filter((r) => !hidesKind(s, r));
          const counted = (list) => {
            const out = [];
            for (const r of list.filter((x) => hidesKind(s, x))) {
              const agent = agentOf(r.sourceId);
              const had = out.find((c) => c.agent === agent && c.kind === r.kind);
              if (had) had.n += 1; else out.push({ agent, kind: r.kind, n: 1 });
            }
            return out;
          };
          const background = { archived: counted(archived), deleted: counted(deleted) };
          const one = refused.length === 1 ? refused[0] : null;
          try {
            host.swept(Object.assign({ days: +s.archiveAfterDays, archived: archived.length, deleted: deleted.length, refused: refused.length,
              titles: { archived: shown(archived).slice(0, SWEEP_TITLES).map(quoted), deleted: shown(deleted).slice(0, SWEEP_TITLES).map(quoted) },
              refusedLine: one && !hidesKind(s, one) ? `${quoted(one)}: ${why(one)}` : '' },
            background.archived.length || background.deleted.length ? { background } : {},
            one && hidesKind(s, one) ? { refusedBackground: { agent: agentOf(one.sourceId), kind: one.kind, why: why(one).slice(0, 300) } } : {}));
          } catch (e) { say(`session list: telling of the pass: ${(e && e.message) || e}`); }
        }
        return { ran: true, archived: archived.length, deleted: deleted.length, refused: refused.length };
      } finally { release(); }
    })();
    try { return await sweeping; } finally { sweeping = null; }
  }

  /* ── temporary conversations ── */
  const startedAt = now();
  const tempListeners = new Set();
  const tempSig = new Map();
  /* Temporary conversations this window has shown, or registered, since it last saw them closed. The window whose tab
     closed one tells the user even when that shows only refreshes later: once its process ends, its source's list is
     complete again, or its source first lists it. */
  const tempSeenHere = new Set();
  let tempTimer = null, tempDeleting = null;
  const tempRetry = createTempRetry({ now });
  const graceMs = () => Math.max(1, Math.min(1440, Math.round(+settings().tempMinutes) || 10)) * 60e3;
  const canTemp = (sourceId) => { const e = entryOf(sourceId); return !!e && sources.supports(e.source, 'temporary') && !temporaryWhy(e.source); };
  /* The New bar's hourglass, kept here for the window rather than in its page, which is made again each time the view
     is shown: while it is on, the next conversation the user starts in this window is temporary, from the bar or from
     any other New Conversation entry of the window (takeTemporaryNext), and then it turns off. `seq` is the number of
     the page's latest click taken, so that the page draws a model's hourglass only once that model has its latest
     click (src/page/session-list-page.js). */
  let tempNext = { on: false, seq: 0 };
  function armTemp(on, seq = tempNext.seq) {
    const next = { on: on === true, seq: Math.max(tempNext.seq, Number.isInteger(seq) && seq > 0 ? seq : 0) };
    if (next.on === tempNext.on && next.seq === tempNext.seq) return;
    tempNext = next;
    modelValue = null;
    fire();
  }
  /* For a conversation the user starts outside the New bar: true when the hourglass is on and source `sourceId` starts
     temporary conversations, which turns the hourglass off; otherwise false. */
  function takeTemporaryNext(sourceId) {
    if (!tempNext.on || closed || (host.trusted && !host.trusted())) return false;
    const e = entryOf(String(sourceId || ''));
    if (!e || !capsOf(e.source).temporary.length) return false;
    armTemp(false);
    return true;
  }
  /* The temporary records kept in the other projects' records on this machine (session-store.js tempsIn), as of the
     last look: storeKey -> { temp, project }. */
  let tempsElsewhere = new Map();
  function readTempsElsewhere() {
    let all = new Map();
    try { all = tempsIn(shared('session-list')); } catch (_) { all = new Map(); }
    tempsElsewhere = new Map([...all].filter(([, v]) => v.project !== project.key));
  }
  readTempsElsewhere();
  /* A conversation's temporary record and the project whose record keeps it, { temp, project }, looked up in this
     project's record first; null for one that is not temporary. */
  function tempRecordOf(sourceId, sessionId) {
    const own = store.record(String(sourceId), String(sessionId)).temp;
    if (own) return { temp: own, project: project.key };
    const away = tempsElsewhere.get(storeKey(String(sourceId), String(sessionId)));
    return away ? { temp: away.temp, project: away.project } : null;
  }
  /* sourceId -> Set of its temporary session ids, from this project's record and the others'. */
  function tempIds() {
    const out = new Map();
    const add = (sourceId, sessionId) => { if (!out.has(sourceId)) out.set(sourceId, new Set()); out.get(sourceId).add(sessionId); };
    for (const [sourceId, sessionId] of store.temps()) add(sourceId, sessionId);
    for (const k of tempsElsewhere.keys()) { try { const [a, b] = JSON.parse(k); add(localId(a), b); } catch (_) { /* not a key a store writes */ } }
    return out;
  }
  const isTemporary = (sourceId, sessionId) => !!tempRecordOf(sourceId, sessionId);
  const temporaryIds = (sourceId) => Object.freeze([...(tempIds().get(String(sourceId)) || [])].sort());
  /* Whether conversation `sessionId` of `sourceId` is temporary and closed, its deletion due: it takes no message. */
  const closedTemporary = (sourceId, sessionId) => { const t = tempRecordOf(sourceId, sessionId); return !!t && t.temp.closedAt > 0; };
  /* onDidChangeTemporary fires for each source whose temporary ids changed since the last look. */
  function tellTemp() {
    const ids = tempIds();
    const seen = new Set([...tempSig.keys(), ...ids.keys()]);
    for (const sourceId of seen) {
      const sig = JSON.stringify([...(ids.get(sourceId) || [])].sort());
      if (tempSig.get(sourceId) === sig) continue;
      const had = tempSig.has(sourceId) || sig !== '[]';
      tempSig.set(sourceId, sig);
      if (had) for (const fn of tempListeners) { try { fn({ sourceId }); } catch (_) { /* a failing listener is ignored */ } }
    }
  }
  const setTemp = (pairs, value) => { store.setTemp(pairs, value); store.flush(); tellTemp(); };
  /* Writes the temporary record of `pairs` into project `where`'s record; into this project's when `where` is '' or
     this project's key. */
  function setTempIn(where, pairs, value) {
    if (!where || where === project.key) { setTemp(pairs, value); return; }
    const other = createStore({ dir: shared('session-list'), key: where, now, log: say, writable: () => !host.trusted || host.trusted(), localId });
    try { other.setTemp(pairs, value); other.flush(); } finally { other.dispose(); }
    readTempsElsewhere();
    tellTemp();
  }
  const setRowTemp = (r, value) => setTempIn(r.tempIn || '', [[r.sourceId, r.sessionId]], value);
  /* Whether a listed conversation is too old for addTemporary() at `at`: the user's last message, or, when the source
     gives none, the conversation's start, is more than TEMP_NEW_MS before `at`. The start time
     alone does not decide when lastUserAt is there: an agent can start a conversation minutes before its first
     message, as Codex does with a thread it prepares while the user types. A row with neither time does not count
     as new. */
  const tooOldToAdd = (r, at) => (r.lastUserAt > 0 ? r.lastUserAt < at - TEMP_NEW_MS
    : !(r.createdAt > 0) || r.createdAt < at - TEMP_NEW_MS);
  /* For a conversation the source started as temporary itself, and only a new one: the list refuses one it shows as
     too old, and takes one it has not shown yet, checking it once it is listed (checkTemps). */
  function addTemporary(sourceId, sessionId, { by = 'source' } = {}) {
    if (host.trusted && !host.trusted()) return { ok: false, reason: 'this window is in Restricted Mode' };
    if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) return { ok: false, reason: 'that is not a conversation id' };
    if (!canTemp(sourceId)) {
      const e = entryOf(sourceId), why = e ? temporaryWhy(e.source) : '';
      return { ok: false, reason: why ? `${sources.labelOf(e.source)} cannot start temporary conversations: ${why}` : 'that agent has no temporary conversations' };
    }
    if (isTemporary(sourceId, sessionId)) { if (by !== 'supervisor') tempSeenHere.add(keyOf(sourceId, sessionId)); return { ok: true, reason: '' }; }
    const r = rows.get(keyOf(sourceId, sessionId));
    if (r && tooOldToAdd(r, now())) return { ok: false, reason: 'only a new conversation can be made temporary this way' };
    setTemp([[sourceId, sessionId]], { by: by === 'supervisor' ? 'supervisor' : 'source', addedAt: now() });
    if (by !== 'supervisor') tempSeenHere.add(keyOf(sourceId, sessionId));
    say(`session list: ${sourceId} ${sessionId} registered as temporary by its ${by === 'supervisor' ? 'supervisor' : 'source'}`
      + (by === 'supervisor' ? '' : '; this window tells the user when it is closed'));
    schedule(0);
    return { ok: true, reason: '' };
  }
  const pairOf = (key) => { try { const p = JSON.parse(key); return Array.isArray(p) && p.length === 2 ? [String(p[0]), String(p[1])] : null; } catch (_) { return null; } };
  /* The titles of the temporary conversations this window deleted, for a notice's button pressed later. */
  const goneTitles = new Map();
  /* The title this window knows for conversation `key`, or '' for one with none. */
  const tempTitle = (key, got) => withoutMarks((rows.get(key) || {}).title || '') || (got && got.temp.title) || goneTitles.get(key) || '';
  /* What a notice or a line of temp-words.js names conversation `key` by: its title, or its agent for one with none. */
  const tempName = (key, got) => tempTitle(key, got) || { agent: agentName((pairOf(key) || [''])[0]) };
  /* The same for row `r`, as Make Temporary... and the notice of its closing name it. */
  const rowName = (r) => withoutMarks(r.title) || { agent: agentName(r.sourceId) };
  /* The log's name for conversation `key`: its title, or its id. */
  const tempLogName = (key, got) => tempTitle(key, got) || (pairOf(key) || ['', key])[1];
  /* What a Keep, Delete Now or Open button says when pressed after it no longer applies: the conversation is kept
     already, or deleted already. */
  function tellStale(key) {
    const r = rows.get(key);
    tell(r && !r.temp ? tempWords.keptAlready(tempName(key, null)) : tempWords.goneAlready(tempName(key, null)));
  }
  /* Keep, Delete Now and Open come from a notification or from the list's countdown lines (tempAction), and may be
     pressed long after: each goes by what the store holds for the conversation then, and says what it finds when that
     is no longer a temporary conversation counting down. */
  function keepTemp(key) {
    const pair = pairOf(key);
    const got = pair && tempRecordOf(pair[0], pair[1]);
    if (!got) { if (pair) tellStale(key); return; }
    setTempIn(got.project, [pair], null);
    tempSeenHere.delete(key);
    tempRetry.clear(key);
    say(`session list: "${tempLogName(key, got)}" is kept as an ordinary conversation`);
    schedule(0);
  }
  function deleteTempNow(key) {
    const pair = pairOf(key);
    const got = pair && tempRecordOf(pair[0], pair[1]);
    if (!got) { if (pair) tellStale(key); return; }
    const r = rows.get(key);
    if (r && tempOpen(r)) { tell(tempWords.openAgain(tempName(key, got))); return; }
    const at = now();
    tempRetry.clear(key);
    const t = Object.assign({}, got.temp, { closedAt: got.temp.closedAt || at, deleteAt: at });
    setTempIn(got.project, [pair], t);
    if (r) r.temp = t;
    deleteDueTemps().catch((err) => say(`session list: deleting a temporary conversation: ${(err && err.message) || err}`));
  }
  function openTemp(key) {
    const pair = pairOf(key);
    if (!pair) return;
    if (!tempRecordOf(pair[0], pair[1]) && !rows.has(key)) { tellStale(key); return; }
    openRow(key).then((outcome) => { if (outcome === 'gone' && !tempRecordOf(pair[0], pair[1])) tellStale(key); },
      (err) => say(`session list: opening a temporary conversation: ${(err && err.message) || err}`));
  }
  function tellTempClosed(r, ms) {
    const mins = Math.round(ms / 60e3);
    Promise.resolve(noticeTime.info(vscode, tempWords.closedNotice(rowName(r), mins, r.backgroundCount || 0), 'Keep', 'Delete Now', 'Open'))
      .then((pick) => { if (pick === 'Keep') keepTemp(r.key); else if (pick === 'Delete Now') deleteTempNow(r.key); else if (pick === 'Open') openTemp(r.key); }, () => {});
  }
  /* Open somewhere: this window or another shows it, or another program has it open. What still runs in it does not
     count: closing its last page stopped its turn, and deleting it stops the work it left running. */
  const tempOpen = (r) => r.here || r.elsewhere.length > 0;
  /* Open again once closed: shown here or in another VS Code window, or open in a terminal or the desktop app. A program
     of its own that is still finishing, or the agent's background process, does not count. */
  const tempBack = (r) => r.here || r.elsewhere.some((x) => x.background !== true && ['vscode', 'terminal', 'desktop'].includes(x.kind));
  /* A temporary conversation that no window has shown, of a scheduled run's or of a supervisor's that the conversation
     host opened: the host's to count down and delete. */
  const hostHeld = (t) => !!t && (t.by === 'schedule' || t.by === 'supervisorHost');
  /* Whether the rows of source `sourceId` can be older than what it has said since: it changed after it was last asked,
     a reading asked since has not been taken yet (one on its way, one that missed or failed, a late answer), or the last
     reading taken is not the one the rows were made of. */
  const rowsBehind = (sourceId) => {
    const st = lists.get(sourceId);
    return !!st && (st.dirty || !!st.late || st.seq !== st.from || builtFrom.get(sourceId) !== st.from);
  };
  /* The temporary conversations found closed whose rows said they never had a message while those rows could be behind
     (rowsBehind): key -> { row, at, told, why, need }, `at` when it was found closed, `need` the number of the first
     reading of its source asked after the last change it had said of by then, whose rows decide: the reading asked
     last, when there has been none since, else the next. The next is asked in any case, in case that one does not
     come. */
  const tempHeld = new Map();
  /* Closes temporary row `r` now: its closing time, due time and title go into the record that keeps it; one never sent
     a message is due at once and deleted without a word, as there is nothing in it to keep. A row that says it never
     had one is taken at its word only when it is up to date: its source may have said otherwise since the rows were
     made, as when its first message came just before its tab closed, and then the decision waits for a reading asked
     after (tempHeld), and the closing time is the one found then. `told`: this window showed it, and tells the user.
     `why` is for the log. */
  function closeTemp(r, { told, why }) {
    const held = tempHeld.get(r.key);
    const empty = !(r.lastUserAt > 0) && !(r.lastReplyAt > 0) && !rules.busy(r);
    if (empty && (held ? !((builtFrom.get(r.sourceId) || 0) >= held.need) : rowsBehind(r.sourceId))) {
      if (!held) {
        const st = lists.get(r.sourceId);
        tempHeld.set(r.key, { row: r, at: now(), told, why, need: st.dirty ? st.seq + 1 : st.seq });
        st.dirty = true;
        say(`session list: temporary conversation "${r.title || r.sessionId}" closed; its source changed since the list last read it, so whether it had a message waits for the next reading (${why})`);
      }
      schedule(0);
      return;
    }
    if (held) { tempHeld.delete(r.key); told = told || held.told; why = held.why; }
    const at = held ? held.at : now(), ms = graceMs();
    /* The row from the last build still says it is shown here; closeTempsNow() has just found it is not. */
    r.here = false;
    r.temp = Object.assign({}, r.temp, hostHeld(r.temp) ? { by: 'user' } : {}, { closedAt: at, deleteAt: empty ? at : at + ms, title: withoutMarks(r.title) || '' });
    setRowTemp(r, r.temp);
    tempSeenHere.delete(r.key);
    if (empty) {
      say(`session list: temporary conversation "${r.title || r.sessionId}" closed with no message sent; deleted now, telling nobody (${why})`);
      deleteDueTemps().catch((err) => say(`session list: deleting a temporary conversation: ${(err && err.message) || err}`));
      return;
    }
    say(`session list: temporary conversation "${r.title || r.sessionId}" closed; deleted at ${stampOf(at + ms)} unless kept; `
      + (told ? 'this window showed it, so it tells the user' : 'this window did not show it, so it tells nobody') + ` (${why})`);
    if (told) tellTempClosed(r, ms);
    armTempTimer();
  }
  /* Whether this window shows row `r` now, by the same test as lookNow(). */
  function shownNow(r) {
    const e = entryOf(r.sourceId);
    if (!e) return false;
    for (const g of (vscode.window.tabGroups && vscode.window.tabGroups.all) || []) {
      for (const t of g.tabs || []) if (sources.call(e.source, 'sessionForTab', [t], null) === r.sessionId) return true;
    }
    const shows = sources.optional(e.source, 'shows');
    try { return !!shows && shows(r.sessionId) === true; } catch (_) { return false; }
  }
  /* The temporary conversations this window showed at the last look and no longer shows, closed now instead of after
     the next read of the sources: a tab closed, the sidebar showing another conversation. One another window or program
     had open as well waits for the refresh, when checkTemps() looks again at where it is open. */
  function closeTempsNow() {
    if (closed || (host.trusted && !host.trusted())) return;
    for (const r of [...rows.values()]) {
      /* A scheduled run's one the host counts down was shown here, and closing it now is the user's. */
      if (!r.temp || (r.temp.closedAt && !hostHeld(r.temp)) || !look.here.has(r.key) || shownNow(r)) continue;
      if ((r.alsoIn || []).some((x) => x.background !== true)) continue;
      closeTemp(r, { told: true, why: 'this window stopped showing it' });
    }
  }
  /*
   * After each build, brings the closing and due times of temporary rows in the store up to date. `was` is the previous
   * `look`. A record a source or a supervisor added before the list showed its conversation is dropped if the
   * conversation turns out too old for addTemporary().
   * Records whose conversation the source no longer lists, when its list is complete, are dropped after TEMP_GONE_MS.
   */
  function checkTemps(was) {
    if (closed || (host.trusted && !host.trusted())) return;
    for (const [sourceId, sessionId] of store.temps()) { const k = keyOf(sourceId, sessionId); if (look.here.has(k)) tempSeenHere.add(k); }
    for (const r of rows.values()) {
      if (!r.temp) continue;
      /* A scheduled run's one: the host's until this window shows it, then the user's, its countdown cancelled. */
      if (hostHeld(r.temp)) {
        if (!r.here) continue;
        const t = Object.assign({}, r.temp, { by: 'user', closedAt: 0, deleteAt: 0, title: '' });
        setRowTemp(r, t);
        r.temp = t;
        tempSeenHere.add(r.key);
        say(`session list: "${r.title || r.sessionId}", a temporary conversation the conversation host kept, is shown here; it is the user's now, and its countdown is cancelled`);
        continue;
      }
      if (r.here) tempSeenHere.add(r.key);
      else if (tempSeenHere.has(r.key) && r.elsewhere.some((x) => x.kind === 'vscode')) {
        tempSeenHere.delete(r.key);
        say(`session list: temporary conversation "${r.title || r.sessionId}" is open in ${r.elsewhere.filter((x) => x.kind === 'vscode').map((x) => x.label || 'another window').join(', ')}; that window tells the user when it closes`);
      }
      const st = lists.get(r.sourceId);
      if (!st || !st.complete) continue;
      const pair = [[r.sourceId, r.sessionId]];
      if (!r.tempIn && (r.temp.by === 'source' || r.temp.by === 'supervisor') && tooOldToAdd(r, r.temp.addedAt)) {
        setTemp(pair, null);
        tempSeenHere.delete(r.key);
        r.temp = null;
        say(`session list: "${r.title || r.sessionId}" is not temporary: it is older than a conversation added as temporary can be`);
        schedule(0);
        continue;
      }
      if (r.temp.closedAt) {
        if (tempBack(r)) {
          const t = Object.assign({}, r.temp, { closedAt: 0, deleteAt: 0, title: '' });
          setRowTemp(r, t);
          r.temp = t;
          say(`session list: temporary conversation "${r.title || r.sessionId}" is open again; its countdown is cancelled`);
        }
        continue;
      }
      if (tempOpen(r) || r.inHost) { tempHeld.delete(r.key); continue; }
      const seen = tempSeenHere.delete(r.key), before = was.here.has(r.key);
      const closedHere = seen || before || tempHeld.has(r.key);
      if (!closedHere && now() - startedAt < TEMP_SETTLE_MS) continue;
      closeTemp(r, { told: closedHere, why: `shown here: ${seen ? 'yes' : 'no'}; open here at the last look: ${before ? 'yes' : 'no'}; held elsewhere by: ${r.elsewhere.map((x) => x.kind).join(', ') || 'nothing'}` });
    }
    /* One waiting for a reading asked after it was found closed that the reading, complete, no longer lists: a source
       lists a conversation with no message only while it is open, so it never had one. */
    for (const [k, h] of [...tempHeld]) {
      const r = rows.get(k);
      if (r) { if (!r.temp || r.temp.closedAt) tempHeld.delete(k); continue; }
      const st = lists.get(h.row.sourceId);
      if (!st || !tempRecordOf(h.row.sourceId, h.row.sessionId)) { tempHeld.delete(k); continue; }
      if (st.complete && (builtFrom.get(h.row.sourceId) || 0) >= h.need) closeTemp(h.row, { told: h.told, why: h.why });
    }
    for (const [sourceId, sessionId, t] of store.temps()) {
      const st = lists.get(sourceId);
      if (hostHeld(t) || !st || !st.complete || rows.has(keyOf(sourceId, sessionId))) continue;
      if (now() - Math.max(t.addedAt, t.closedAt) > TEMP_GONE_MS) { setTemp([[sourceId, sessionId]], null); tempSeenHere.delete(keyOf(sourceId, sessionId)); }
    }
    armTempTimer();
  }
  /* The minutes a countdown line says are left until `deleteAt`: whole minutes, rounded up, at least one. */
  const minutesLeft = (deleteAt) => Math.max(1, Math.ceil((deleteAt - now()) / 60e3));
  /* The temporary conversations counting down to their deletion, for the lines above the list, soonest first: this
     project's, and those of another project that this window lists. Each is { key, title, deleteAt, text }. */
  function countdowns() {
    const out = [];
    const add = (sourceId, sessionId, t) => {
      if (!(t.closedAt > 0) || !(t.deleteAt > 0) || hostHeld(t)) return;
      const k = keyOf(sourceId, sessionId);
      if (!entryOf(sourceId) || out.some((x) => x.key === k)) return;
      const title = tempName(k, { temp: t });
      const text = tempRetry.stopped(k, t.deleteAt) ? tempWords.notDeletedLine(title) : tempWords.countdownLine(title, minutesLeft(t.deleteAt));
      out.push({ key: k, title, deleteAt: t.deleteAt, text });
    };
    for (const [sourceId, sessionId, t] of store.temps()) add(sourceId, sessionId, t);
    for (const r of rows.values()) if (r.tempIn && r.temp) add(r.sourceId, r.sessionId, r.temp);
    return out.sort((a, b) => a.deleteAt - b.deleteAt).slice(0, 20);
  }
  /* The model is built again each time the minutes of a countdown line change. */
  let tickTimer = null;
  function armTick() {
    if (tickTimer) { clearTimeout(tickTimer); tickTimer = null; }
    if (closed) return;
    const at = countdowns().map((c) => c.deleteAt - (minutesLeft(c.deleteAt) - 1) * 60e3).filter((x) => x > now()).reduce((m, x) => Math.min(m, x), Infinity);
    if (!Number.isFinite(at)) return;
    tickTimer = setTimeout(() => { tickTimer = null; modelValue = null; fire(); armTick(); }, Math.min(at - now() + 20, 2 ** 31 - 1));
    if (tickTimer.unref) tickTimer.unref();
  }
  /* A timer for the next due time, so a delete does not wait for the next refresh; the store, not this timer, keeps
     the time. */
  function armTempTimer() {
    if (tempTimer) { clearTimeout(tempTimer); tempTimer = null; }
    if (closed) return;
    armTick();
    const due = [...store.temps().map(([sourceId, sessionId, t]) => [keyOf(sourceId, sessionId), t]), ...[...rows.values()].filter((r) => r.tempIn && r.temp).map((r) => [r.key, r.temp])];
    const next = due.filter(([k, t]) => t.deleteAt > 0 && !hostHeld(t) && !tempRetry.stopped(k, t.deleteAt)).reduce((m, [k, t]) => Math.min(m, Math.max(t.deleteAt, tempRetry.at(k))), Infinity);
    if (!Number.isFinite(next)) return;
    tempTimer = setTimeout(() => { tempTimer = null; schedule(0); }, Math.min(Math.max(0, next - now()) + 50, 2 ** 31 - 1));
    if (tempTimer.unref) tempTimer.unref();
  }
  /* Asks each source to delete its temporary conversations past due and closed, holding the project's sweep lock so
     that one window does it. A conversation in this project's record is asked for whether or not its source lists it,
     once that list is complete (a conversation never sent a message is listed only while it is open); one in another
     project's record, only while this window lists it. A refused delete keeps the record for the next try; a failed
     one keeps it too, told to the user once and tried again only by Delete Now (temp-retry.js stop()). A call while
     one runs waits for that one. */
  function deleteDueTemps() {
    if (tempDeleting) return tempDeleting;
    if (closed || (host.trusted && !host.trusted())) return Promise.resolve({ ran: false });
    const due = [];
    const take = (sourceId, sessionId, t, r) => {
      const k = keyOf(sourceId, sessionId);
      if (!(t.deleteAt > 0) || t.deleteAt > now() || hostHeld(t) || tempRetry.waiting(k) || tempRetry.stopped(k, t.deleteAt) || due.some((x) => x.key === k)) return;
      if (r ? tempOpen(r) : look.here.has(k)) return;
      if (!r) { const st = lists.get(sourceId); if (!st || !st.complete) return; }
      due.push({ key: k, sourceId, sessionId, title: withoutMarks((r && r.title) || '') || t.title || '', deleteAt: t.deleteAt });
    };
    for (const [sourceId, sessionId, t] of store.temps()) take(sourceId, sessionId, t, rows.get(keyOf(sourceId, sessionId)) || null);
    for (const r of rows.values()) if (r.tempIn && r.temp) take(r.sourceId, r.sessionId, r.temp, r);
    if (!due.length) return Promise.resolve({ ran: false });
    const release = sweepLock();
    if (!release) { schedule(5000); return Promise.resolve({ ran: false }); }
    tempDeleting = deleteTemps(due, release).finally(() => { tempDeleting = null; });
    return tempDeleting;
  }
  async function deleteTemps(due, release) {
    const deleted = [], left = [], failed = [];
    try {
      for (const e of entries()) {
        const mine = due.filter((d) => d.sourceId === e.id);
        if (!mine.length || !sources.supports(e.source, 'temporary')) continue;
        const results = await deleteWithResources(e, mine.map((d) => d.sessionId), { temporary: true });
        for (const res of results) {
          const k = keyOf(e.id, res.sessionId);
          const d = mine.find((x) => x.sessionId === res.sessionId) || { title: '' };
          const logged = d.title || res.sessionId;
          const r = rows.get(k);
          if (res.outcome === 'done') {
            tempSeenHere.delete(k);
            tempRetry.clear(k);
            if (r && r.tempIn) setRowTemp(r, null);
            if (r && r.temp) r.temp = null;
            goneTitles.set(k, withoutMarks(d.title) || d.title);
            if (goneTitles.size > 200) goneTitles.delete(goneTitles.keys().next().value);
            deleted.push(logged);
          } else if (res.outcome === 'failed') {
            /* Its program could not delete it: trying again by itself would fail the same way, unseen. */
            tempRetry.stop(k, d.deleteAt);
            failed.push([{ title: d.title, sessionId: res.sessionId, sourceId: e.id }, res.reason || 'it could not be deleted']);
          } else left.push(`"${logged}" (${res.reason || res.outcome}; tried again in ${waitText(tempRetry.failed(k))})`);
        }
        dropDeleted(e, results);
      }
      store.flush();
      tellTemp();
    } finally { release(); }
    if (deleted.length) say(`session list: deleted temporary conversation${deleted.length === 1 ? '' : 's'} ${deleted.map((t) => `"${t}"`).join(', ')}`);
    if (left.length) say(`session list: temporary conversation${left.length === 1 ? '' : 's'} left for the next try: ${left.join(', ')}`);
    if (failed.length) {
      notDeleted(failed);
      say(`session list: ${failed.map(([r]) => `"${withoutMarks(r.title) || r.sessionId}"`).join(', ')} tried again only by Delete Now`);
      /* Its line above the list says so from now on. */
      modelValue = null;
      fire();
    }
    /* A refresh right away only when something went; the next try waits for its time (temp-retry.js). */
    if (deleted.length) schedule(0); else armTempTimer();
    return { ran: true, deleted: deleted.length, left: left.length, failed: failed.length };
  }
  /* Keep, Delete Now or Open pressed on a countdown line above the list. */
  function tempAction(key, act) {
    if (act === 'keep') keepTemp(key);
    else if (act === 'deleteNow') deleteTempNow(key);
    else if (act === 'open') openTemp(key);
  }

  /* ── actions ── */
  function runAction(e, action, ids, args) {
    const fn = sources.get(e.source, 'runSessionAction');
    /* Opening only reads; every other action is refused until the workspace is trusted. */
    if (typeof fn !== 'function' || (action !== 'open' && host.trusted && !host.trusted())) return Promise.resolve(resultsOf(null, ids, 'Agent Tower does nothing in Restricted Mode'));
    const prev = queues.get(e.id) || Promise.resolve();
    const go = prev.then(() => settle(Promise.resolve().then(() => fn.call(e.source, action, ids, args || {})), actionMs, null))
      .then((answer) => resultsOf(answer, ids, answer ? '' : 'the agent did not answer in time'));
    queues.set(e.id, go.catch(() => {}));
    return go;
  }

  const entryOf = (sourceId) => entries().find((e) => e.id === sourceId) || entries().find((e) => sourceIds.same(e.id, sourceId)) || null;
  /* The name of the agent of source `sourceId`, as the list names it, or ''. */
  const agentName = (sourceId) => { const e = entryOf(sourceId); return e ? sources.labelOf(e.source) : ''; };
  /* The conversations of source `e` that a delete reports done leave the store and this copy of the source's list at
     once. Otherwise, until the source stops listing them, they would be drawn without a record, as if never
     archived. */
  function dropDeleted(e, results) {
    const ids = new Set();
    /* With the sub-agents a source deleted with a conversation (a result's `children`). */
    for (const r of results) if (r.outcome === 'done') for (const id of [r.sessionId, ...(Array.isArray(r.children) ? r.children : [])]) if (sources.usableId(id)) ids.add(id);
    if (!ids.size) return;
    store.forget([...ids].map((id) => [e.id, id]));
    const st = lists.get(e.id);
    if (st) st.sessions = st.sessions.filter((x) => !ids.has(x.sessionId));
  }
  const tell = (text) => { try { noticeTime.info(vscode, text); } catch (_) { /* nothing to show it in */ } };
  const warn = (text) => { try { noticeTime.warning(vscode, text); } catch (_) { /* nothing to show it in */ } };

  async function openRow(key, where) { return (await opening(key, where, false)).outcome; }

  /* Row `r` not opened here because the program `label` names has it open. The notice starts with what to do, which a
     notification too long for its line keeps in view as it cuts the rest: the title and the place can be long. */
  function heldOutside(r, label, quiet) {
    if (!quiet) tell(`Close "${r.title || r.sessionId}" in ${label} first, so that two programs do not write the same conversation.`);
    return { outcome: 'elsewhere', reason: `it is open in ${label}; close it there first, so that two programs do not write the same conversation` };
  }

  async function opening(key, where, quiet, how = null) {
    const background = !!how && how.background === true, unshown = !!how && how.unshown === true;
    const r = rows.get(key);
    if (!r) return { outcome: 'gone', reason: 'it is not in this window\'s session list' };
    /* A conversation opened from the list counts as seen, even one marked unread while it was already in front. */
    if (heldUnread.delete(key)) { if (frontKey === key) frontSince = now(); schedule(); }
    if (heldOnScreen.delete(key)) { if (screenSince.has(key)) screenSince.set(key, now()); schedule(); }
    const e = entryOf(r.sourceId);
    if (!e) return { outcome: 'gone', reason: 'its agent is not registered in this window' };
    if (r.here) {
      if (background || unshown) return { outcome: 'here', reason: '' };
      const shown = await sources.call(e.source, 'reveal', [r.sessionId, { title: r.title, cwd: r.cwd }], false);
      if (shown !== true) say(`session list: ${sources.labelOf(e.source)} did not bring "${r.title || r.sessionId}" to the front, which this window shows`);
      return { outcome: 'here', reason: '' };
    }
    /* A conversation shown in another window is brought forward in that window. If that window does not answer, it is
       not opened here as well, since two windows would then write the same conversation. */
    const vs = r.elsewhere.find((x) => x.kind === 'vscode');
    if (vs) {
      if (quiet) return { outcome: 'elsewhere', reason: `it is open in ${vs.label}` };
      const got = host.open ? await host.open({ sourceId: r.sourceId, sessionId: r.sessionId, title: r.title, cwd: r.cwd }) : 'nowhere';
      if (got && got !== 'nowhere') return { outcome: 'sent', reason: '' };
      tell(`"${r.title || r.sessionId}" is open in ${vs.label}, which did not answer. Close it there, or reload that window, to open it here.`);
      return { outcome: 'elsewhere', reason: `it is open in ${vs.label}, which did not answer` };
    }
    /* The agent's own background process (`background`) holds it only until a window opens it: its source asks that
       process to let go of it first, so a row held there alone opens as one not open elsewhere. */
    const out = r.elsewhere.find((x) => x.thisWindow === true) || r.elsewhere.find((x) => x.kind !== 'vscode' && x.background !== true);
    if (out) {
      /* Another program's tab in this window holds it, as Claude Code's panel (`thisWindow`): the source brings that tab
         to the front, with its own offer to move the conversation. */
      if (out.thisWindow === true && !quiet && (await sources.call(e.source, 'reveal', [r.sessionId, { title: r.title, cwd: r.cwd }], false)) === true) {
        return { outcome: 'here', reason: '' };
      }
      return heldOutside(r, out.label, quiet);
    }
    /* A row from another worktree of this window's repository opens in the window that has that worktree, if that
       window lists it too, as a link to it does (src/views.js sendHome): that is the window it belongs in. When that
       window does not take it, it opens here. */
    if (!quiet && typeof host.sendHome === 'function') {
      let sent = false;
      try { sent = (await host.sendHome({ sourceId: r.sourceId, sessionId: r.sessionId, title: r.title, cwd: r.cwd })) === true; }
      catch (err) { say(`session list: sending "${r.title || r.sessionId}" to its window: ${(err && err.message) || err}`); }
      if (sent) return { outcome: 'sent', reason: '' };
    }
    const caps = capsOf(e.source);
    const closedWhere = (closedList().find((c) => c.k === key) || {}).where;
    const at = caps.open.includes(where) ? where : !caps.openAsSet && caps.open.includes(closedWhere) ? closedWhere : caps.open[0];
    if (!at) {
      if (!quiet) warn(`${sources.labelOf(e.source)} cannot open conversations from this list.`);
      return { outcome: 'nowhere', reason: `${sources.labelOf(e.source)} cannot open conversations from the session list` };
    }
    const [res] = await runAction(e, 'open', [r.sessionId], unshown ? { where: at, unshown: true } : background ? { where: at, background: true } : { where: at });
    /* Its source found another program has it before the list did, as in the first seconds of a run that goes on with
       it: said as of a row listed open there. */
    if (res.outcome === 'refused' && res.openIn) return heldOutside(r, res.openIn, quiet);
    if (res.outcome !== 'done' && !quiet) warn(`"${r.title || r.sessionId}" could not be opened: ${res.reason || res.outcome}`);
    return { outcome: res.outcome, reason: res.outcome === 'done' ? '' : String(res.reason || res.outcome) };
  }

  /* With `temporary`, a source that cannot tell the new id yet answers '' and registers the conversation itself once
     it knows it (addTemporary), so the list does not guess which new conversation it was. The same create asked for
     again while it still runs, as by a double click on the New bar (actions on a source run one after another, so the
     second would start once the first had its tab), starts no second conversation: it gets the first one's answer. */
  const creating = new Map();
  function create(sourceId, where, groupId, { temporary = false } = {}) {
    const k = JSON.stringify([String(sourceId || ''), String(where || ''), String(groupId || ''), temporary === true]);
    if (creating.has(k)) return creating.get(k);
    const p = createOne(sourceId, where, groupId, { temporary }).finally(() => creating.delete(k));
    creating.set(k, p);
    return p;
  }
  async function createOne(sourceId, where, groupId, { temporary = false } = {}) {
    const e = entryOf(sourceId);
    if (!e) return 'gone';
    const caps = capsOf(e.source);
    const can = temporary ? caps.temporary : caps.create;
    if (temporary && !can.length) { warn(`${sources.labelOf(e.source)} cannot start temporary conversations${caps.deleteWhy ? `: ${caps.deleteWhy}` : ''}.`); return 'nowhere'; }
    /* This is the next conversation the hourglass made temporary. */
    if (temporary) armTemp(false);
    const at = can.includes(where) ? where : can[0];
    if (!at) return 'nowhere';
    if (host.globalMemento) Promise.resolve(host.globalMemento.update(LAST_NEW_KEY, { ...lastNew(), where: at })).catch(() => {});
    const res = await runAction(e, 'create', [], temporary ? { where: at, temporary: true } : { where: at });
    const made = res.find((x) => x.outcome === 'done');
    if (!made) { warn(`No new conversation: ${(res[0] && res[0].reason) || 'the agent did not start one'}`); return 'failed'; }
    if (temporary) {
      if (made.sessionId) { setTemp([[sourceId, made.sessionId]], { by: 'user', addedAt: now() }); tempSeenHere.add(keyOf(sourceId, made.sessionId)); }
      schedule();
      return 'done';
    }
    if (groupId) {
      if (made.sessionId) store.setGroup([[sourceId, made.sessionId]], groupId);
      else pendingGroup = { sourceId, groupId, at: now() };
    }
    schedule();
    return 'done';
  }

  /* An agent picked in the New bar's menu, saved with the half `where`; with no `where` the half used last stays, as
     for an agent the chat pages pick when agentTower.chat.engine is set to it. */
  function chooseNew(sourceId, where) {
    if (!entryOf(sourceId)) return;
    const at = where === 'sidebar' || where === 'tab' ? where : lastNew().where === 'sidebar' ? 'sidebar' : 'tab';
    pickedHere = sourceId;
    noteNew();
    if (!host.globalMemento) { schedule(0); return; }
    Promise.resolve(host.globalMemento.update(LAST_NEW_KEY, { ...lastNew(), where: at, agent: sourceId }))
      .then(() => { if (pickedHere === sourceId) pickedHere = null; schedule(0); }, () => schedule(0));
  }
  /* Whether `x`, a source as the model lists it, says its agent's program is not installed here: it gives the grey icon
     the New bar draws then (rowIcons `missing`, docs/protocol.md). */
  const notInstalled = (x) => !!(x && x.rowIcons && x.rowIcons.missing);
  /* Of `srcs` as the model lists them, those that can start conversations (`can`), of them those whose agent's program
     is installed (`here`), and of those the ones agentTower.sessions.newConversationAgents leaves on (`on`). */
  function creatable(srcs) {
    const value = settings().newConversationAgents;
    const can = srcs.filter((x) => (x.create || []).length);
    const here = can.filter((x) => !notInstalled(x));
    return { can, here, on: here.filter((x) => engineRegistry.listedForNew(value, engineRegistry.engineOfSource(x.id))) };
  }
  /* The agent the New bar shows, which every new conversation that does not name one starts with, of `srcs` as the
     model lists them: in this order, the one picked in the bar's menu, the one the chat pages' settings give and the
     first of NEW_ORDER, of those that can start conversations, are installed and agentTower.sessions.newConversationAgents
     leaves on. With none of them, the bar keeps the agent it showed last (newSeen) while that one is installed, so that
     turning off the last agent does not change it; else the same order of the agents installed; and with none
     installed, it keeps the agent it showed last, whose New then says how to install it, failing that the same order of
     those that can start conversations. */
  function newSourceOf(srcs) {
    const { can, here, on } = creatable(srcs);
    const kept = !on.length && newSeen ? (here.length ? here : can).find((x) => sourceIds.same(x.id, newSeen)) : null;
    if (kept) return kept.id;
    const pool = on.length ? on : here.length ? here : can;
    for (const want of [pickedNew(), defaultNew()]) {
      const hit = want ? pool.find((x) => sourceIds.same(x.id, want)) : null;
      if (hit) return hit.id;
    }
    const first = byAgent(pool)[0];
    return first ? first.id : (srcs[0] || {}).id || '';
  }
  /* The ids of the agents the New bar's menu and New Conversation in This Group offer, of `srcs` as the model lists
     them: those that can start conversations, are installed and agentTower.sessions.newConversationAgents leaves on;
     with none of them, `shown`, the agent the bar shows. */
  function newListOf(srcs, shown) {
    const { can, on } = creatable(srcs);
    return (on.length ? on : can.filter((x) => x.id === shown)).map((x) => x.id);
  }
  const newAgent = () => (closed ? '' : newSourceOf(entries().map((e) => ({ id: e.id, create: capsOf(e.source).create, rowIcons: sources.rowIconsOf(e.source) }))));
  /* The engines (src/engines/registry.js) of the agents whose source says their program is not installed here. */
  const missingAgents = () => (closed ? [] : entries().filter((e) => notInstalled({ rowIcons: sources.rowIconsOf(e.source) }))
    .map((e) => engineRegistry.engineOfSource(e.id)).filter(Boolean));
  /* A menu of the agents for a new conversation opens: the window looks for their programs again (host.lookForAgents),
     and a source whose answer changes tells the list (onDidChangeRowIcons). Resolves once the look is done. */
  const wantAgents = () => {
    if (closed || typeof host.lookForAgents !== 'function') return Promise.resolve();
    return Promise.resolve().then(() => host.lookForAgents()).then(() => undefined, (e) => { say(`session list: looking for the agents' programs: ${(e && e.message) || e}`); });
  };
  /* Tells onDidChangeNewAgent's listeners when newAgent() has changed since it was last checked: after a pick in the
     bar, a refresh (run when a window comes to the front, picking up a choice made in another window), or a new
     default. */
  function noteNew() {
    const now = newAgent();
    if (now === newSeen) return;
    newSeen = now;
    for (const fn of newListeners) { try { fn(now); } catch (_) { /* a failing listener is ignored */ } }
  }

  async function rename(key, title) {
    const r = rows.get(key);
    const e = r && entryOf(r.sourceId);
    const clean = String(title || '').replace(/\s+/g, ' ').trim();
    if (!r || !e || !clean || clean === r.title) return 'nothing';
    const out = r.elsewhere.find((x) => x.running || x.kind !== 'vscode');
    if (out && rules.busy(r)) { tell(`"${r.title}" runs in ${out.label}, which would write its old title back. Rename it there.`); return 'refused'; }
    const [res] = await runAction(e, 'rename', [r.sessionId], { title: clean, by: 'user' });
    /* The new title stands until the next listing, so that a rename right after it, even back to the old title, is
       compared with the new one. */
    if (res.outcome === 'done' && !Object.isFrozen(r)) r.title = clean;
    else if (res.outcome !== 'done') warn(`"${r.title}" was not renamed: ${res.reason || res.outcome}`);
    schedule();
    return res.outcome;
  }

  /* rename() of the core's interface: the same action as Rename on a row, for a conversation of `sourceId` whether or
     not this list shows it, with who asked for the title. Tells the user nothing. */
  async function renameFor(sourceId, sessionId, title, { by = 'user', steward = '' } = {}) {
    const e = entryOf(sourceId);
    if (!e) return { outcome: 'refused', reason: 'its agent is not registered in this window' };
    if (!capsOf(e.source).rename) return { outcome: 'refused', reason: `${sources.labelOf(e.source)} cannot rename conversations from here` };
    const r = rows.get(keyOf(sourceId, sessionId));
    const out = r && r.elsewhere.find((x) => x.running || x.kind !== 'vscode');
    if (out && rules.busy(r)) return { outcome: 'refused', reason: `it runs in ${out.label}, which would write its old title back` };
    const [res] = await runAction(e, 'rename', [sessionId], { title, by, steward });
    if (res.outcome === 'done' && r && !Object.isFrozen(r)) r.title = title;
    schedule();
    return { outcome: res.outcome, reason: res.outcome === 'done' ? '' : String(res.reason || res.outcome) };
  }

  /* For closeConversation() of the core's interface: runs the source's runSessionAction('close') whether or not this
     list shows the conversation. src/views.js calls it once it has found the conversation shown here and not busy. */
  async function closeFor(sourceId, sessionId) {
    const e = entryOf(sourceId);
    if (!e) return { outcome: 'refused', reason: 'its agent is not registered in this window' };
    if (!capsOf(e.source).close) return { outcome: 'refused', reason: `${sources.labelOf(e.source)} cannot close conversations from here` };
    const [res] = await runAction(e, 'close', [sessionId], {});
    schedule();
    return { outcome: res.outcome, reason: res.outcome === 'done' ? '' : String(res.reason || res.outcome) };
  }

  /* Mark as Unread on a tab of Agent Tower's own chat pages: the row menu's Mark as Unread, for the rows of `sourceId`
     this list has. Resolves to the session ids it marked. */
  async function markUnreadFor(sourceId, ids) {
    const keys = [...new Set((Array.isArray(ids) ? ids : []).map((id) => keyOf(sourceId, id)))].filter((k) => rows.has(k));
    if (keys.length) await act('markUnread', keys);
    return keys.map((k) => rows.get(k).sessionId);
  }

  /* Which of `ids`, conversations of source `sourceId`, have a reply nobody has read, as their rows' envelope says;
     a row the list hides (a subagent's, while agentTower.sessions.hideBackground is on) counts too. */
  function unreadFor(sourceId, ids) {
    return [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => {
      const r = typeof id === 'string' ? rows.get(keyOf(sourceId, id)) : null;
      return !!r && !!r.detail && rules.unread(r);
    });
  }

  /* How many processes have conversation `id` of source `sourceId` open at once, as its row's red "N processes"
     says: 2 or more, or 0 for one open in a single process, in none, or not listed; a row the list hides counts too. */
  function processesFor(sourceId, id) {
    const r = typeof sourceId === 'string' && typeof id === 'string' && id ? rows.get(keyOf(sourceId, id)) : null;
    return r && Number.isInteger(r.processes) && r.processes > 1 ? r.processes : 0;
  }

  /* A conversation's title as the Claude Code panel's dialogs give it: in curly quotes, each run of white space one space,
     cut at a word to at most TITLE_MAX characters, with an ellipsis. One with no title, which the list shows as
     (untitled), is named by its agent as src/untitled-name.js words it ("an untitled Codex conversation"; with `agent`
     false, where the agent is named after it, "an untitled conversation"), not by its id, which the list shows nowhere. */
  const TITLE_MAX = 60;
  function quoted(r, { agent = true } = {}) {
    const t = String(withoutMarks(r.title) || '').replace(/\s+/g, ' ').trim();
    if (!t) return untitledName(agent ? agentName(r.sourceId) : '');
    const chars = Array.from(t);
    if (chars.length <= TITLE_MAX) return `“${t}”`;
    const cut = chars.slice(0, TITLE_MAX - 1).join('');
    const space = cut.search(/\s\S*$/);
    const word = space < 0 ? '' : cut.slice(0, space).trimEnd();
    return `“${Array.from(word).length > TITLE_MAX / 2 ? word : cut.trimEnd()}…”`;
  }
  /* The agent's name where the Claude Code panel's words say Claude: Claude for Claude Code, the agent's own name for the
     others, as the chat pages' "Ask Claude" and "Ask Codex". */
  const agentWord = (sourceId) => { const e = entryOf(sourceId); return sourceId === 'claude-code' ? 'Claude' : e ? sources.labelOf(e.source) : sourceId; };
  const listed = (words) => (words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0] || '');
  /* Why Delete waits for this conversation, in the words of the Claude Code panel's, or '' when nothing has it open. One
     that runs with nothing open on it, which Stop... stops (stopsNow), is asked about in the confirmation instead; work
     it left running outside its agent's program, which Stop... leaves running, has it wait. */
  function heldWords(r) {
    if (r.here) return 'A chat has it open. Close that chat, or start a new session there.';
    const x = r.elsewhere[0];
    if (x && x.kind === 'terminal') return 'It’s open in a terminal. Close it there first.';
    if (x && x.kind === 'desktop') return `It’s open in ${x.label}. Archive it there first.`;
    if (x) return `It’s open in ${x.label || 'another program'}. Close it there first.`;
    if (rules.busy(r) && !stopsNow(r)) {
      if (rules.leftRunning(r)) { const e = entryOf(r.sourceId); return `Work it started outside ${e ? sources.labelOf(e.source) : 'its agent'} is still running. Its Agent map stops that work.`; }
      return 'It’s still running. Delete it once it stops.';
    }
    return '';
  }

  /* Why row `r` cannot be deleted now: its own blocker (rules.deleteBlocker), else its source's (capsOf deleteWhy), as
     of an agent whose program is too old to delete; '' when it can. Its running is none with `stopping`, for one
     Delete... stops first. */
  const blockerOf = (r, stopping = false) => {
    const own = stopping && r && rules.busy(r) && !r.pinned && !r.here && !(r.elsewhere && r.elsewhere.length) ? '' : rules.deleteBlocker(r);
    if (own) return own;
    const e = r ? entryOf(r.sourceId) : null;
    return e ? capsOf(e.source).deleteWhy : '';
  };
  /* Whether Stop... stops row `r` now, which Delete... then does before deleting it: one rule for both. Its source says
     it can (`stoppable`, as for one open here whose turn, program or own background work runs), or it runs with nothing
     open on it while its agent runs it (rules.runsUnshown), as the conversation host does after its tab closed; and its
     source stops conversations at all. `caps`, when given, are the capabilities of the row's source as building the
     rows read them once for each source; looking the source up and reading them again for every row reads every
     source's features that often. */
  function stopsNow(r, caps) {
    if (!r) return false;
    if (!caps) { const e = entryOf(r.sourceId); if (!e) return false; caps = capsOf(e.source); }
    return !!caps.stop && (r.stoppable === true || rules.runsUnshown(r));
  }
  /* How long Delete... waits for a conversation its source said it stopped to stop running in its row, and how often it
     reads that source again meanwhile. */
  const stopWait = Math.max(1, Math.ceil(stopWaitMs / Math.max(1, stopPollMs)));
  /* Stops `go`, each through its source's 'stop' with its waiting messages discarded, as Stop and Discard Messages
     does, then waits for each to stop running in its row. One whose stop was refused or failed is read again once, as
     a turn can end by itself while the confirmation was up, and then no source has anything to stop: no longer running,
     it is deleted; still running, it did not stop, for the reason its source gave. Resolves to [[row, why]] of those
     that did not stop. */
  async function stopFirst(go) {
    const failed = [];
    /* [{ r, said }]: `said` is why its source did not stop it, '' for a stop its source answered done. */
    let left = [];
    for (const r of go) {
      const e = entryOf(r.sourceId);
      if (!e) { failed.push([r, 'its agent is not registered in this window']); continue; }
      const [res] = await runAction(e, 'stop', [r.sessionId], { discardHeld: true });
      left.push({ r, said: res.outcome === 'done' ? '' : String(res.reason || res.outcome).replace(/^Not stopped:\s*/, '') });
    }
    for (let i = 0; left.length && i <= stopWait; i++) {
      if (i) await new Promise((resolve) => setTimeout(resolve, stopPollMs));
      for (const id of new Set(left.map((w) => w.r.sourceId))) { const st = lists.get(id); if (st) st.dirty = true; }
      await refresh();
      const still = [];
      for (const w of left) {
        const cur = rows.get(w.r.key);
        if (!cur || !rules.busy(cur)) continue;
        if (w.said) failed.push([w.r, `it did not stop: ${w.said}`]); else still.push(w);
      }
      left = still;
    }
    for (const w of left) failed.push([w.r, 'it was still running after it was stopped']);
    return failed;
  }

  async function remove(keys) {
    const want = keys.map((k) => rows.get(k)).filter(Boolean);
    /* As in the Claude Code panel, nothing is deleted while any of them is open; the dialog names the first such. */
    const held = want.find((r) => heldWords(r));
    if (held) {
      try { await vscode.window.showWarningMessage(`Can’t delete ${quoted(held)} yet`, { modal: true, detail: heldWords(held) }); } catch (_) { /* dismissed */ }
      return 'held';
    }
    /* The ones that still run, which Stop... stops (stopsNow): the confirmation names them, and each is stopped before
       it is deleted. */
    const stopping = new Set(want.filter((r) => rules.busy(r) && stopsNow(r)).map((r) => r.key));
    const blocked = want.map((r) => [r, blockerOf(r, stopping.has(r.key))]).filter(([, why]) => why);
    const go = want.filter((r) => !blockerOf(r, stopping.has(r.key)));
    if (!go.length) { if (blocked.length) notDeleted([[blocked[0][0], blocked[0][1]]]); return 'nothing'; }
    const one = go.length === 1;
    const lines2 = [`This removes ${one ? 'it' : 'them'} from this computer. You can’t undo this. `
      + `Files that ${listed([...new Set(go.map((r) => agentWord(r.sourceId)))])} changed stay as they are.`];
    const running = go.filter((r) => stopping.has(r.key));
    const STOPS_IT = 'It’s still running. Stop and Delete stops it first, and discards any messages waiting to go in.';
    const runLine = !running.length ? '' : one ? STOPS_IT
      : `Still running: ${listed(running.map(quoted))}. Stop and Delete stops ${running.length === 1 ? 'it' : 'them'} first, and discards any messages waiting to go in.`;
    const button = running.length ? 'Stop and Delete' : 'Delete';
    if (runLine) lines2.push('', runLine);
    /* What each agent says deleting removes: for one conversation after its agent's name, for several after each title.
       A source that answered for each of its conversations is sent keepScratch, as its answer names the scratch
       folders, which the confirmation then lists. */
    const whatLines = [];
    const told = new Map();
    const keeps = new Set();
    const agentOf = new Map();
    for (const e of entries()) {
      const mine = go.filter((r) => r.sourceId === e.id);
      if (!mine.length) continue;
      const said = await deletionOf(e, mine.map((r) => r.sessionId));
      if (resources && said && mine.every((r) => said.has(r.sessionId))) keeps.add(e.id);
      for (const r of mine) {
        const w = (said && said.get(r.sessionId)) || { what: '', scratch: [] };
        told.set(r.key, w);
        agentOf.set(r.key, sources.labelOf(e.source));
        const line = !one ? `${quoted(r, { agent: false })} (${sources.labelOf(e.source)})${w.what ? `: ${w.what}` : ''}` : w.what ? `${sources.labelOf(e.source)}: ${w.what}` : '';
        if (line) whatLines.push(line);
      }
    }
    const planned = resources ? await resources.plan(go.map((r) => ({ sourceId: r.sourceId, sessionId: r.sessionId, scratch: keeps.has(r.sourceId) ? told.get(r.key).scratch : [] })),
      { workspace: folders(), branches: true }).catch((err) => { say(`session list: reading what the conversations registered: ${(err && err.message) || err}`); return null; }) : null;
    let chosen = [];
    if (planned && planned.some((p) => p.items.length)) {
      const sizes = await sizesOf(planned.flatMap((p) => p.items));
      /* A row for each conversation, those with items first, each followed by its items; then one for each left alone.
         A conversation's row is a row of its own, as VS Code draws a separator only on the row after it. */
      const agentLabel = (r) => agentOf.get(r.key) || (entryOf(r.sourceId) ? sources.labelOf(entryOf(r.sourceId).source) : r.sourceId);
      const whatOf = (r) => (told.get(r.key) || { what: '' }).what;
      const groups = go.map((r, i) => ({ conversation: { label: quoted(r, { agent: false }),
        description: `conversation · ${agentLabel(r)}${whatOf(r) ? `: ${whatOf(r)}` : ''}`, detail: stopping.has(r.key) ? STOPS_IT : '' },
      items: (planned[i] || { items: [] }).items.map((it) => ({ it, description: itemWords(it, sizes) })) }));
      const ordered = [...groups.filter((g) => g.items.length), ...groups.filter((g) => !g.items.length),
        ...blocked.map(([r, why]) => ({ conversation: { label: quoted(r, { agent: false }), description: `conversation · ${agentLabel(r)} · left alone: ${why}`, left: true }, items: [] }))];
      chosen = await pickResources({ title: one ? `Delete ${quoted(go[0])}?` : `Delete ${go.length} conversations?`,
        placeholder: `You can’t undo this. Unchecked items stay; ${one ? 'the conversation goes' : 'the conversations go'}.`, groups: ordered, button });
      if (!chosen) return 'cancelled';
    } else {
      /* Those left alone before the line for each conversation, so that what the dialog leaves out is only
         conversations, which it counts as such. */
      if (blocked.length) lines2.push('', ...blocked.map(([r, why]) => `Left alone: ${quoted(r)}: ${why}`));
      if (whatLines.length) lines2.push('', ...whatLines);
      let pick;
      try {
        /* A line for each conversation: the dialog keeps what fits on the screen (src/long-dialog.js). */
        pick = await longDialog.ask(vscode, { message: one ? `Delete ${quoted(go[0])}?` : `Delete ${go.length} conversations?`, detail: lines2.join('\n'), buttons: [button],
          ...(one ? {} : { unit: 'conversation' }) });
      } catch (_) { pick = undefined; }
      if (pick !== button) return 'cancelled';
    }
    const failed = [];
    const kept = [];
    /* A row that came to be held, pinned or running while the confirmation was up is left alone, and said so; one named
       as running is not left alone for running. */
    for (const r of go) { const why = blockerOf(rows.get(r.key) || r, stopping.has(r.key)); if (why) failed.push([r, why]); }
    /* Those that run are stopped first; one that does not stop is not deleted. */
    const out = new Set(failed.map(([r]) => r.key));
    failed.push(...(await stopFirst(running.filter((r) => !out.has(r.key)))));
    const skip = new Set(failed.map(([r]) => r.key));
    for (const e of entries()) {
      const mine = go.filter((r) => r.sourceId === e.id && !skip.has(r.key));
      if (!mine.length) continue;
      const results = await runAction(e, 'delete', mine.map((r) => r.sessionId), keeps.has(e.id) ? { keepScratch: true } : {});
      /* An agent's own refusal may already begin with the words the message begins with. */
      for (const res of results) if (res.outcome !== 'done') failed.push([rows.get(keyOf(e.id, res.sessionId)) || { sessionId: res.sessionId }, String(res.reason || res.outcome).replace(/^Not deleted:\s*/, '')]);
      /* Only what the user left ticked, and only for a conversation its source deleted. */
      for (const res of results) {
        if (res.outcome !== 'done' || !planned) continue;
        const i = go.findIndex((r) => r.sourceId === e.id && r.sessionId === res.sessionId);
        const p = i >= 0 ? planned[i] : null;
        if (!p) continue;
        const mineChosen = (chosen || []).filter((it) => p.items.includes(it));
        kept.push(...(await cleanUp(e.id, res.sessionId, mineChosen)));
      }
      dropDeleted(e, results);
    }
    if (failed.length) notDeleted(failed);
    if (kept.length) notRemoved(kept);
    schedule();
    return failed.length ? 'partly' : 'done';
  }

  /* ── Stop... (docs/protocol.md describeStop and 'stop') ── */
  /* The most lines of each list the confirmation takes from the source, the most held messages it names, and how many
     characters of each it shows. */
  const STOP_LINES = 12;
  const HELD_SHOWN = 10;
  const HELD_CHARS = 60;
  const DISCARD_HELD = 'Stop and Discard Messages';
  const KEEP_HELD = 'Stop and Keep Messages';
  const heldLine = (t) => {
    const chars = Array.from(String(t).replace(/\s+/g, ' ').trim());
    if (!chars.length) return '(a message with no text)';
    return `“${chars.length <= HELD_CHARS ? chars.join('') : `${chars.slice(0, HELD_CHARS - 1).join('').trimEnd()}…`}”`;
  };
  /* What source `e` says stopping conversation `id` stops: { stops, keeps, held, kept }, `held` the words of the
     messages that wait to go in; null when it says nothing of it in time. */
  async function stopPlanOf(e, id) {
    const fn = sources.get(e.source, 'describeStop');
    if (typeof fn !== 'function') return null;
    let said = null;
    try { said = await settle(Promise.resolve().then(() => fn.call(e.source, [id])), pageMs, null); } catch (_) { said = null; }
    const w = Array.isArray(said) ? said.find((x) => sources.get(x, 'sessionId') === id) : null;
    if (!w) return null;
    const held = sources.get(w, 'held');
    return { stops: lines(sources.get(w, 'stops'), STOP_LINES, 200), keeps: lines(sources.get(w, 'keeps'), STOP_LINES, 200),
      held: (Array.isArray(held) ? held : []).filter((x) => typeof x === 'string').slice(0, 200), kept: str(sources.get(w, 'kept'), 200) };
  }
  /*
   * Stop... on a row: a modal names what its source says stopping stops and what keeps running, and the messages that
   * wait to go in, which the user then chooses to discard or keep; with none, it is Stop or Cancel. The source is sent
   * 'stop' with `discardHeld` once the user chose.
   */
  async function stopRow(key) {
    const r = rows.get(key);
    const e = r ? entryOf(r.sourceId) : null;
    if (!r || !e || !stopsNow(r)) return 'nothing';
    const plan = await stopPlanOf(e, r.sessionId);
    if (!plan) { warn(`Not stopped: ${sources.labelOf(e.source)} did not say in time what stopping ${quoted(r)} would stop.`); return 'nothing'; }
    const bullet = (x) => `• ${x}`;
    const detail = [];
    if (plan.stops.length) detail.push('This stops:', ...plan.stops.map(bullet));
    if (plan.keeps.length) detail.push(...(detail.length ? [''] : []), 'These keep running:', ...plan.keeps.map(bullet));
    const n = plan.held.length;
    if (n) {
      detail.push(...(detail.length ? [''] : []), `${n === 1 ? 'A message waits' : `${n} messages wait`} to go in:`, ...plan.held.slice(0, HELD_SHOWN).map((t) => bullet(heldLine(t))));
      if (n > HELD_SHOWN) detail.push(bullet(`and ${n - HELD_SHOWN} more`));
      if (plan.kept) detail.push(plan.kept);
    }
    let pick;
    try {
      /* Keep comes first, as the button Enter presses: messages discarded cannot be had back. */
      pick = await longDialog.ask(vscode, { message: `Stop ${quoted(r)}?`, detail: detail.join('\n'), buttons: n ? [KEEP_HELD, DISCARD_HELD] : ['Stop'] });
    } catch (_) { pick = undefined; }
    if (pick !== 'Stop' && pick !== DISCARD_HELD && pick !== KEEP_HELD) return 'cancelled';
    const [res] = await runAction(e, 'stop', [r.sessionId], { discardHeld: pick === DISCARD_HELD });
    if (res.outcome === 'refused') warn(`Not stopped: ${quoted(r)}: ${res.reason || 'its agent refused'}`);
    else if (res.outcome !== 'done') warn(`${quoted(r)} did not stop entirely: ${res.reason || 'its agent did not say why'}`);
    schedule(0);
    return res.outcome === 'done' ? 'done' : res.outcome;
  }

  /* ── what a deletion removes besides the conversation (src/resources.js) ── */
  const resources = host.resources || null;
  /* What source `e` says deleting each of `ids` removes: id -> { what, scratch }, or null when it says nothing in time. */
  async function deletionOf(e, ids) {
    const fn = sources.get(e.source, 'describeDeletion');
    if (typeof fn !== 'function' || !ids.length) return null;
    let what = null;
    try { what = await settle(fn.call(e.source, ids), pageMs, null); } catch (_) { what = null; }
    if (!Array.isArray(what)) return null;
    const out = new Map();
    for (const w of what) {
      const id = sources.get(w, 'sessionId');
      if (typeof id !== 'string' || !ids.includes(id)) continue;
      const sc = sources.get(w, 'scratch');
      /* One line, as the confirmation gives each conversation one. */
      out.set(id, { what: str(sources.get(w, 'what'), 300).replace(/\s+/g, ' ').trim(), scratch: Array.isArray(sc) ? sc.filter((x) => typeof x === 'string' && path.isAbsolute(x)).slice(0, 20) : [] });
    }
    return out;
  }
  /* Deletes `ids` of source `e` as runAction does, and removes for each one deleted what resources.js ticks by default,
     with no confirmation: the temporary conversations and the archived ones deleted on their own. */
  async function deleteWithResources(e, ids, args) {
    if (!resources || !ids.length) return runAction(e, 'delete', ids, args);
    const said = await deletionOf(e, ids);
    const keep = !!said && ids.every((id) => said.has(id));
    const planned = await resources.plan(ids.map((id) => ({ sourceId: e.id, sessionId: id, scratch: keep ? said.get(id).scratch : [] })), { workspace: folders(), branches: true })
      .catch((err) => { say(`session list: reading what the conversations registered: ${(err && err.message) || err}`); return []; });
    const results = await runAction(e, 'delete', ids, keep ? Object.assign({}, args, { keepScratch: true }) : args);
    for (const res of results) {
      if (res.outcome !== 'done') continue;
      const p = planned.find((x) => x.sessionId === res.sessionId);
      if (p) await cleanUp(e.id, res.sessionId, resources.checked([p]));
    }
    return results;
  }
  /* Removes `items` of a conversation just deleted, then its registration; resolves to the items kept, [{ path, reason }]. */
  async function cleanUp(sourceId, sessionId, items) {
    let out = [];
    try { out = await resources.removeAll(items); } catch (err) { say(`resources: ${(err && err.message) || err}`); }
    try { await resources.forget(sourceId, sessionId); } catch (err) { say(`resources: the registration of ${sessionId} could not be removed: ${(err && err.message) || err}`); }
    return out.filter((r) => r.outcome === 'kept').map((r) => ({ path: r.path, reason: r.reason }));
  }
  async function sizesOf(items) {
    const out = new Map();
    await Promise.all(items.filter((it) => !it.missing && it.kind !== 'branch').map((it) => resources.sizeOf(it.path).then((s) => out.set(it.path, s), () => {})));
    return out;
  }
  const KIND_WORDS = Object.freeze({ scratch: 'scratch folder', worktree: 'worktree', dir: 'dir', file: 'file', branch: 'local branch' });
  /* A title for the conversation of `sourceId` and `sessionId`, quoted, from its row, else its id. */
  function titleOf(sourceId, sessionId) {
    const lower = String(sessionId).toLowerCase();
    for (const r of rows.values()) if (sourceIds.same(r.sourceId, sourceId) && String(r.sessionId).toLowerCase() === lower) return quoted(r);
    return `“${sessionId}”`;
  }
  /* The same for a plan key: a Claude Code session id alone, or <source id>:<session id>. */
  const titleOfKey = (key) => { const s = String(key || ''); const i = s.indexOf(':'); return i > 0 ? titleOf(s.slice(0, i), s.slice(i + 1)) : titleOf('claude-code', s); };
  /* "worktree · 1.2 GB · made by this conversation", as the confirmation describes an item; a worktree's branch
     "local branch · merged into main", or with the reason it is not ticked. */
  function itemWords(it, sizes) {
    const parts = [KIND_WORDS[it.kind] || it.kind];
    if (it.missing) return [...parts, 'no longer there'].join(' · ');
    if (it.kind === 'branch') {
      if (it.merged) parts.push(`merged into ${it.merged}`);
      if (it.locked) parts.push(`kept: ${it.why}`);
      else if (!it.picked && it.why) parts.push(it.why);
      return parts.join(' · ');
    }
    if (sizes && sizes.get(it.path)) parts.push(sizeLabel(sizes.get(it.path)));
    if (it.holders && it.holders.length) parts.push(`kept: ${listed(it.holders.map((h) => titleOf(h.sourceId, h.sessionId)))} also ${it.holders.length === 1 ? 'holds' : 'hold'} it`);
    else if (it.locked) parts.push(`kept: ${it.why}`);
    else {
      parts.push(it.entry && it.entry.from ? `from ${titleOfKey(it.entry.from)}` : 'made by this conversation');
      if (!it.picked && it.why) parts.push(it.why);
    }
    return parts.join(' · ');
  }
  /*
   * The confirmation of a deletion that has resources to remove: a QuickPick that ticks many, with a row for each
   * conversation of `groups`, { conversation: { label, description, detail, left }, items }, followed by its items. A
   * conversation's row stays ticked, as the conversation goes whatever is ticked, and one `left` alone stays unticked;
   * an item resources.js locked cannot be ticked. Resolves to the items ticked when the user confirms, with Enter, OK or
   * the button (`button` its tooltip, Delete by default), and null when the box is closed.
   */
  function pickResources({ title, placeholder, groups, button: tooltip = 'Delete' }) {
    const qp = vscode.window.createQuickPick();
    /* canSelectMany is the QuickPick's own name for it (canPickMany is showQuickPick's): a QuickPick that picks one
       accepts the selection it is shown with, which would delete the conversation before the user saw the list. */
    qp.canSelectMany = true;
    qp.ignoreFocusOut = true;
    qp.title = title;
    qp.placeholder = placeholder;
    const items = [];
    for (const g of groups) {
      const c = g.conversation;
      if (c) items.push({ label: c.label, description: c.description, ...(c.detail ? { detail: c.detail } : {}), picked: !c.left, held: !c.left, locked: !!c.left });
      for (const x of g.items) items.push({ label: x.it.path, description: x.description, picked: !!x.it.picked && !x.it.locked, it: x.it, locked: !!x.it.locked });
    }
    qp.items = items;
    qp.selectedItems = items.filter((i) => i.picked);
    const button = { iconPath: vscode.ThemeIcon ? new vscode.ThemeIcon('trash') : undefined, tooltip };
    qp.buttons = [button];
    return new Promise((resolve) => {
      let over = false;
      const end = (v) => { if (over) return; over = true; resolve(v); try { qp.hide(); } catch (_) { /* gone */ } try { qp.dispose(); } catch (_) { /* gone */ } };
      const ticked = () => (qp.selectedItems || []).filter((i) => i && i.it && !i.locked).map((i) => i.it);
      if (typeof qp.onDidChangeSelection === 'function') {
        qp.onDidChangeSelection((sel) => {
          const kept = (sel || []).filter((i) => i && !i.locked);
          const back = items.filter((i) => i.held && !kept.includes(i));
          if (back.length || kept.length !== (sel || []).length) qp.selectedItems = [...kept, ...back];
        });
      }
      if (typeof qp.onDidTriggerButton === 'function') qp.onDidTriggerButton((b) => { if (b === button) end(ticked()); });
      qp.onDidAccept(() => end(ticked()));
      qp.onDidHide(() => end(null));
      qp.show();
    });
  }
  /* Tells the user of the resources a deletion kept, [{ path, reason }], as notDeleted() tells of conversations; the
     output channel has a line for each (resources.js removeAll). */
  function notRemoved(kept) {
    const text = kept.length === 1 ? `Couldn’t remove ${kept[0].path}: ${kept[0].reason}`
      : `Couldn’t remove ${kept.length} items the conversations registered. The Agent Tower output channel lists them with the reasons.`;
    try { noticeTime.warning(vscode, text); } catch (_) { /* nothing to show it in */ }
  }
  /*
   * Tells the user of the conversations not deleted, [[row, reason]]. One is told as the Claude Code panel tells each,
   * "Couldn't delete <title>: <reason>"; several in one error that counts them, with each and its reason in the Agent
   * Tower output channel, so that the notification stays short. When an update of the agent's program takes away the
   * reason of each, as of an agy too old to delete, the notification has How to Update, which opens the manual's section
   * on updating that program, as the window's warning about such a program does (engineRegistry.updateDocOf).
   */
  function notDeleted(failed) {
    const each = failed.map(([r, why]) => `${quoted(r)}: ${why}`);
    for (const line of each) say(`session list: couldn’t delete ${line}`);
    const text = each.length === 1 ? `Couldn’t delete ${each[0]}` : `Couldn’t delete ${each.length} conversations. The Agent Tower output channel lists them with the reasons.`;
    const docs = [...new Set(failed.map(([r, why]) => engineRegistry.updateDocOf(engineRegistry.engineOfSource(r && r.sourceId), why)))];
    const doc = docs.length === 1 ? docs[0] : '';
    let shown;
    try { shown = doc ? noticeTime.error(vscode, text, UPDATE_BUTTON) : noticeTime.error(vscode, text); } catch (_) { return; }
    if (!doc) return;
    Promise.resolve(shown).then((pick) => {
      if (pick !== UPDATE_BUTTON || !vscode.env || typeof vscode.env.openExternal !== 'function') return undefined;
      return vscode.env.openExternal(vscode.Uri.parse(doc));
    }).catch((e) => say(`session list: opening ${doc}: ${(e && e.message) || e}`));
  }

  /* Make Temporary on open, ordinary conversations, archived or not: once the user confirms, they leave the list. */
  async function makeTemp(keys) {
    const go = keys.map((k) => rows.get(k)).filter((r) => r && r.here && !r.temp && canTemp(r.sourceId));
    if (!go.length) return 'nothing';
    const mins = Math.round(graceMs() / 60e3);
    let pick;
    try {
      pick = await longDialog.ask(vscode, { message: go.length === 1 ? `Make ${tempWords.named(rowName(go[0]))} temporary?` : `Make ${go.length} conversations temporary?`,
        detail: `${go.length === 1 ? 'It leaves' : 'They leave'} the Conversations list and ${go.length === 1 ? 'is' : 'are'} deleted from disk ${mins} minute${mins === 1 ? '' : 's'} after ${go.length === 1 ? 'it is' : 'they are'} closed, unless you choose Keep in the notification.`,
        buttons: ['Make Temporary'] });
    } catch (_) { pick = undefined; }
    if (pick !== 'Make Temporary') return 'cancelled';
    setTemp(go.map((r) => [r.sourceId, r.sessionId]), { by: 'convert', addedAt: now() });
    /* Said as a Keep is, so that the output channel does not read as if a Keep had not held. */
    for (const r of go) say(`session list: "${withoutMarks(r.title) || r.sessionId}" made temporary`);
    for (const r of go) tempSeenHere.add(r.key);
    schedule(0);
    return 'done';
  }

  /* What the page asks for, by name. `keys` are the rows it acts on. */
  async function act(name, keys, pick) {
    const list = (keys || []).filter((k) => rows.has(k));
    const pairs = list.map((k) => JSON.parse(k));
    const ro = host.trusted && !host.trusted();
    switch (name) {
      case 'switchTo': case 'resume': return list[0] && openRow(list[0]);
      case 'openTab': return list[0] && openRow(list[0], 'tab');
      case 'openSidebar': return list[0] && openRow(list[0], 'sidebar');
      case 'openChat': return list[0] && Promise.resolve(vscode.commands.executeCommand('agentTower.chat.openConversation', { id: rows.get(list[0]).sessionId, fromList: true }))
        .catch((err) => say(`session list: opening in the chat pages: ${(err && err.message) || err}`));
      case 'pin': if (!ro) store.pin(pairs, true); break;
      case 'unpin': if (!ro) store.pin(pairs, false); break;
      case 'color': if (!ro) store.color(pairs, COLORS.includes(pick) ? pick : null); break;
      case 'markUnread': store.markUnread(pairs, true); for (const k of list) { if (k === look.front) heldUnread.add(k); else if (look.screen.has(k)) heldOnScreen.add(k); } tellSeen(list.map((k) => rows.get(k)), false); break;
      /* One id a line, in the order of the rows picked. */
      case 'copyId': {
        const ids = list.map((k) => rows.get(k).sessionId);
        if (ids.length) await Promise.resolve(vscode.env.clipboard.writeText(ids.join('\n'))).catch((err) => say(`session list: copying session ids: ${(err && err.message) || err}`));
        return 'done';
      }
      case 'markRead': for (const k of list) { const r = rows.get(k); store.seen(r.sourceId, r.sessionId, seenUpTo(r)); } tellSeen(list.map((k) => rows.get(k)), true); break;
      case 'archive': if (!ro) store.archive(pairs, true); break;
      case 'makeTemp': if (!ro) return makeTemp(list); break;
      case 'unarchive': if (!ro) store.archive(pairs, false); break;
      case 'delete': if (!ro) return remove(list); break;
      case 'stop': if (!ro && list[0]) return stopRow(list[0]); break;
      case 'addToGroup': if (!ro && pick && store.groupKnown(pick)) store.setGroup(pairs.filter((p) => !store.record(...p).archived), pick); break;
      case 'removeFromGroup': if (!ro) store.setGroup(pairs, null); break;
      case 'newGroupFrom': if (!ro) { const id = store.newGroup('New group'); if (id) { store.setGroup(pairs.filter((p) => !store.record(...p).archived), id); fire(); return { renameGroup: id }; } } break;
      default:
        if (!ro && name.startsWith('own:')) {
          const id = name.slice(4);
          for (const e of entries()) {
            const mine = list.map((k) => rows.get(k)).filter((r) => r.sourceId === e.id && r.actions.includes(id));
            if (!mine.length) continue;
            for (const res of await runAction(e, id, mine.map((r) => r.sessionId), {})) if (res.outcome !== 'done') warn(`${res.reason || `"${id}" did not work`}`);
          }
        }
        break;
    }
    schedule(0);
    return 'done';
  }

  /* Add to Group from a chat page's menu (src/host.js addToGroup): the groups but one the conversation is in already,
     and New group… last, which asks for a name and makes a group of the conversation as New Group from Conversation does.
     The words are the Claude Code panel's Add Session Tab to Group's, with conversation for session tab. */
  const NEW_GROUP = '\0new';
  async function addToGroupFrom(sourceId, sessionId) {
    const k = keyOf(sourceId, sessionId);
    const r = rows.get(k);
    if (!r) return 'gone';
    if (host.trusted && !host.trusted()) return 'refused';
    const rec = store.record(sourceId, sessionId);
    if (rec.archived) return 'archived';
    const items = [...store.groups().filter((g) => g.id !== rec.group).map((g) => ({ label: g.name, id: g.id })), { label: 'New group\u2026', id: NEW_GROUP }];
    const pick = await vscode.window.showQuickPick(items, { placeHolder: 'Add this conversation to a group' });
    if (!pick) return 'cancelled';
    if (pick.id !== NEW_GROUP) return act('addToGroup', [k], pick.id);
    const name = await vscode.window.showInputBox({ prompt: 'New group name', value: 'New group',
      validateInput: (v) => (String(v || '').trim() ? null : 'Enter a name.') });
    if (name === undefined || !String(name).trim()) return 'cancelled';
    const made = await act('newGroupFrom', [k]);
    if (made && made.renameGroup && store.renameGroup(made.renameGroup, String(name).trim())) schedule(0);
    return made && made.renameGroup ? 'done' : 'full';
  }

  async function groupAct(name, groupId, pick) {
    if (host.trusted && !host.trusted()) return 'refused';
    const order = store.groups();
    const at = order.findIndex((g) => g.id === groupId);
    switch (name) {
      case 'newGroup': { const id = store.newGroup('New group'); schedule(0); return id ? { renameGroup: id } : 'full'; }
      case 'renameGroup': return 'rename';
      case 'moveGroupUp': if (at > 0) store.moveGroup(groupId, order[at - 1].id); break;
      case 'moveGroupDown': if (at >= 0 && at < order.length - 1) store.moveGroup(groupId, order[at + 2] ? order[at + 2].id : null); break;
      case 'deleteGroup': {
        /* A group that holds conversations goes once the user confirms, in a modal like Delete...'s; its
           conversations move to Ungrouped. An empty one goes at once. */
        const inside = [...rows.values()].filter((r) => !r.hidden && !r.archived && r.group === groupId).length;
        if (inside && at >= 0) {
          let pick;
          try {
            pick = await vscode.window.showWarningMessage(`Delete group ${quoted({ title: order[at].name })}?`, { modal: true,
              detail: `Only the group is deleted. ${inside === 1 ? 'Its conversation moves' : `Its ${inside} conversations move`} to Ungrouped.` }, 'Delete');
          } catch (_) { pick = undefined; }
          if (pick !== 'Delete') return 'cancelled';
        }
        store.deleteGroup(groupId);
        break;
      }
      case 'newInGroup': return create(pick || newAgent(), lastNew().where, groupId);
      default: return 'nothing';
    }
    schedule(0);
    return 'done';
  }

  /* ── the model ── */
  function menuItems() {
    /* An action several sources offer, as Fork Conversation, is one item: act() runs it on each row through that row's
       source. The first source to offer it gives its title. */
    const own = [];
    const ownIds = new Set();
    for (const e of entries()) {
      for (const o of capsOf(e.source).own) {
        if (ownIds.has(o.id)) continue;
        ownIds.add(o.id);
        own.push({ name: `own:${o.id}`, title: o.title, group: '7_own', when: `row && single && own_${o.id}` });
      }
    }
    return [
      /* As the Claude Code panel's Sessions view: Switch to Session for one open in a VS Code window, Resume Session for
         one that is not, for one row at a time (the page's `single`); both do what a click on the row does. An item for
         one conversation, as Open in Tab, Rename, Title Color, Copy Session ID or an agent's own action, is there for one
         row alone too, and an item for a selection keeps its title, with no count, as in that view. */
      { name: 'switchTo', title: 'Switch to Session', group: '1_open', when: 'row && single && opened' },
      { name: 'resume', title: 'Resume Session', group: '1_open', when: 'row && single && !opened && canOpen' },
      { name: 'openTab', title: 'Open in Tab', group: '1_open', when: 'row && single && !here && canTab' },
      { name: 'openSidebar', title: 'Open in Sidebar', group: '1_open', when: 'row && single && !here && canSidebar' },
      { name: 'openChat', title: 'Open in Agent Tower Chat', group: '1_open', when: 'row && single && !here && chatOpen' },
      { name: 'rename', title: 'Rename', group: '2_edit', when: 'row && single && renamable' },
      { name: 'color', title: 'Title Color', group: '2_edit', when: 'row && single', submenu: 'color' },
      { name: 'pin', title: 'Pin', group: '3_pin', when: 'row && !pinned && !archived', rows: 'pinnable' },
      { name: 'unpin', title: 'Unpin', group: '3_pin', when: 'row && pinned', rows: 'pinned' },
      { name: 'newGroupFrom', title: 'New Group from Conversation', group: '4_group', when: 'row && !archived', plural: 'New Group from Conversations', rows: 'groupable' },
      { name: 'addToGroup', title: 'Add to Group', group: '4_group', when: 'row && !archived', submenu: 'group' },
      { name: 'removeFromGroup', title: 'Remove from Group', group: '4_group', when: 'row && grouped', rows: 'grouped' },
      { name: 'markUnread', title: 'Mark as Unread', group: '5_read', when: 'row && !unread' },
      { name: 'markRead', title: 'Mark as Read', group: '5_read', when: 'row && unread' },
      { name: 'copyId', title: 'Copy Session ID', group: '6_copy', when: 'row && single', rows: 'copyable' },
      ...own,
      /* For one conversation that Stop... stops now (stopsNow(), which Delete... reads too; stopRow()). */
      { name: 'stop', title: 'Stop...', group: '7_stop', when: 'row && single && stoppable' },
      { name: 'makeTemp', title: 'Make Temporary...', group: '8_archive', when: 'row && tempable', rows: 'tempable' },
      { name: 'archive', title: 'Archive', group: '8_archive', when: 'row && !archived', rows: 'archivable' },
      { name: 'unarchive', title: 'Unarchive', group: '8_archive', when: 'row && archived', rows: 'archived' },
      { name: 'delete', title: 'Delete...', group: '9_delete', when: 'row', rows: 'deletable' },
      { name: 'newInGroup', title: 'New Conversation in This Group', group: '1_new', when: 'group && made', submenu: 'agent' },
      { name: 'newGroup', title: 'New Group', group: '1_new', when: 'group' },
      { name: 'renameGroup', title: 'Rename Group', group: '2_group', when: 'group && made' },
      { name: 'moveGroupUp', title: 'Move Up', group: '2_group', when: 'group && made && !first' },
      { name: 'moveGroupDown', title: 'Move Down', group: '2_group', when: 'group && made && !last' },
      /* As the Claude Code panel's group menu: the group's conversations the list shows, or while a search is on those
         it matches. The page sends them as an archive of those rows (session-list-page.js openGroupMenu). */
      { name: 'archiveGroup', title: 'Archive Conversations', group: '8_archive', when: 'group && archivable && !searching' },
      { name: 'archiveMatching', title: 'Archive Matching Conversations', group: '8_archive', when: 'group && archivable && searching' },
      { name: 'deleteGroup', title: 'Delete Group', group: '9_delete', when: 'group && made' },
    ];
  }

  /* The tooltip for a row's dot. A red dot is a dialog or a question in the plan, and dotWords() says which; a
     question asked while the agent still runs is said as such, on the green dot of a running turn and on the red dot of
     a question asked during background work. */
  const DOT_WORDS = { red: 'Asked you a question and stopped', green: 'A turn is running', greenRing: 'Background work is running', '': '' };
  const dotWords = (r, dot) => (!dot ? '' : dot === 'red' && rules.dialogOf(r) ? 'A dialog waits for you'
    : rules.needsYou(r) && rules.runs(r) ? 'Asked you a question and is still working' : DOT_WORDS[dot] || '');

  const supervisorsLine = (r) => {
    if (typeof host.stewards !== 'function') return '';
    let list = [];
    try { list = host.stewards(r.sourceId, r.sessionId); } catch (_) { return ''; }
    if (!Array.isArray(list) || !list.length) return '';
    return supervisorLabel.hoverLine(list, host.language ? host.language() : '');
  };

  /* `per` is what buildModel works out once for the whole model: each source's caps, label and whether it starts
     temporary conversations, and the ids of the groups not deleted. */
  const depsOf = (r) => { try { return typeof host.depCounts === 'function' ? host.depCounts(r.sourceId, r.sessionId) || null : null; } catch (_) { return null; } };
  const alarmOf = (r) => { try { return typeof host.alarmed === 'function' && host.alarmed(r.sourceId, r.sessionId) === true; } catch (_) { return false; } };
  /* The clock's hover where it is not a prompt's (src/scheduled-tasks/alarms.js COMMAND_WORDS), '' else. */
  const alarmWordsOf = (r) => { try { return typeof host.alarmWords === 'function' ? String(host.alarmWords(r.sourceId, r.sessionId) || '') : ''; } catch (_) { return ''; } };
  /* The hover's lines for the counts the row shows at its right (src/page/session-row.js), each named by the count and
     in the words of the count's own tooltip, and none for a count the row does not show. The count of rows waiting on
     you takes every such row however long ago it was asked, where Needs input (session-rules.js needsYou) is only a
     dialog or a question asked since you last wrote, so its line says so. */
  const depLines = (d) => {
    if (!d) return [];
    const rows = (n) => `${n} row${n === 1 ? '' : 's'}`;
    const wait = (n) => (n === 1 ? 'waits' : 'wait');
    return [d.user > 0 ? `${d.user}: ${rows(d.user)} of its plan ${wait(d.user)} on you, including any asked before you last wrote in it and not yet closed` : '',
      d.others > 0 ? `\u2192${d.others}: ${rows(d.others)} of its plan ${wait(d.others)} on other conversations` : '',
      d.waitedBy > 0 ? `\u2190${d.waitedBy}: ${rows(d.waitedBy)} of other conversations' plans ${wait(d.waitedBy)} on it` : ''];
  };
  function rowView(r, sectionLabel, depth, per, deletion) {
    const src = per.sources.get(r.sourceId) || NO_SOURCE;
    const caps = src.caps;
    const dot = r.detail ? rules.dotOf(r) : '';
    const unread = r.detail && rules.unread(r);
    const why = rules.deleteBlocker(r);
    const span = deletion && deletion.left ? `${deletion.left} left` : r.lastActiveAt ? `${age(r.lastActiveAt, now())}` : '';
    const where = [];
    if (r.here) where.push(`Open in this window${look.where.get(r.key) === 'sidebar' ? ', in the sidebar' : ''}`);
    /* Another program that has it open while this window does too is named after this window, in the words it has once
       the tab is closed. */
    /* How long a process there has run is said as of now from its start, not as its source said it when it last
       listed the row: a source lists a row again only when something changes or a minute later, and one whose
       background process was stopped not at all. */
    /* A place whose process the lines of the row's processes name (processesSaid, for two or more) has its own line
       alone, so that its process, start and command are not said twice. */
    const named = new Set(Array.isArray(r.procs) && r.procs.length > 1 ? r.procs.map((p) => p.pid) : []);
    for (const x of [...r.elsewhere, ...(r.alsoIn || [])]) {
      where.push(`${x.running ? 'Runs' : 'Open'} in ${x.label}`);
      if (named.has(placePid(x))) continue;
      for (const d of processLines.detailNow(x, now())) where.push(`  ${d}`);
    }
    /* Held by the background process this window runs it in (`inHost`), with no tab here, no other place and nothing
       running or waiting in it: the row ends in that process's icon (awayOf 'background'), and its hover says where it
       is and when it stops (heldLines), in Recently closed and in its group alike. One that runs a turn, background
       work or waits has the dot of it instead. */
    const held = !!r.inHost && !r.elsewhere.length && !rules.busy(r);
    if (held) where.push(...heldLines(r.sourceId));
    else if (rules.stripeOf(r) === 'live') where.push('Running in the background, no tab open');
    const deps = depsOf(r);
    /* The hover starts with the whole title, which a narrow list cuts short on the row. */
    const hover = [withoutMarks(r.title), `${src.label} · ${sectionLabel}`, `Session ID: ${r.sessionId}`,
      r.createdAt ? `Started ${stampOf(r.createdAt)}` : '', r.lastActiveAt ? `Last active ${stampOf(r.lastActiveAt)}` : '',
      deletion ? deletion.hover : '', dotWords(r, dot), supervisorsLine(r), ...depLines(deps), ...where, r.worktree ? `Worktree: ${r.worktree}` : '',
      r.project ? `Project: ${r.project}` : '', ...processesSaid(r, src.label),
      ...r.badges.map((b) => b.tooltip || b.text), ...r.hover].filter(Boolean);
    return {
      key: r.key, s: r.sourceId, id: r.sessionId, title: withoutMarks(r.title) || '(untitled)', time: span, detail: r.detail, dot, stripe: rules.stripeOf(r),
      due: !!(deletion && deletion.left), dueSoon: !!(deletion && deletion.left && deletion.soon),
      color: THEME_COLOR[r.color] || '', pinned: r.pinned, unread, steward: r.steward, ...(alarmOf(r) ? Object.assign({ alarm: true }, alarmWordsOf(r) ? { alarmWords: alarmWordsOf(r) } : {}) : {}),
      /* Rows of its plan that wait on the user and on other conversations, and rows of others that wait on it (src/dep-graph.js countsOf). */
      deps,
      badges: r.badges, branch: r.branch, worktree: r.worktree, project: r.project, processes: r.processes, depth: depth || 0, hover: hover.join('\n'),
      archived: r.archived, grouped: !!r.group && per.groups.has(r.group),
      here: r.here, elsewhere: r.elsewhere.length > 0, away: held ? 'background' : awayOf(r.elsewhere), runs: rules.runs(r), needs: rules.passes(r, 'needs'), alive: rules.programRuns(r),
      /* The panel that has it, as its source names it, for the hover of the icon at the row's end. */
      ...(awayOf(r.elsewhere) === 'panel' ? { awayWhere: panelHere(r.elsewhere).label } : {}),
      ctx: { row: true, here: r.here, opened: r.here || r.elsewhere.some((x) => x.kind === 'vscode'), canOpen: caps.open.length > 0,
        archived: r.archived, pinned: r.pinned, unread, renamable: caps.rename, tempable: r.here && src.temp,
        grouped: !!r.group, canTab: caps.open.includes('tab'), canSidebar: caps.open.includes('sidebar'), chatOpen: CHAT_SOURCES.includes(r.sourceId),
        stoppable: stopsNow(r, caps),
        ...Object.fromEntries(r.actions.map((a) => [`own_${a}`, true])) },
      copyable: true, archivable: !r.archived, pinnable: !r.pinned && !r.archived, groupable: !r.archived, tempable: r.here && src.temp,
      /* One that something has open keeps Delete..., which then says why it waits (remove()), as in the Claude Code panel. */
      deletable: caps.delete && !r.pinned, deleteWhy: why,
    };
  }

  /* The hover's lines for a conversation open in more than one process: each of them when its source names them,
     else how many. */
  /* The pid of the process of place `x` of a row's `elsewhere`: its own, or the one its first detail line names, as
     Codex's places name theirs ("process 4242, started …"); 0 when it names none. */
  const placePid = (x) => (Number.isInteger(x.pid) && x.pid > 0 ? x.pid
    : Number((/^(?:process|pid) (\d+)\b/.exec(String((Array.isArray(x.detail) && x.detail[0]) || '')) || [])[1]) || 0);
  const processesSaid = (r, label) => {
    const each = processLines.processLines(label, r.procs, stampOf);
    return each.length ? each : r.processes ? [`Open in ${r.processes} processes at once`] : [];
  };

  /* The icon at the row's end for where else it is open: 'window' for another VS Code window, 'panel' for the official
     Claude Code or Codex panel in this window, whose tab a click brings to the front (opening()), 'background' for the
     agent's own background process alone, 'terminal' for anything else (a terminal, a command-line run, a desktop app),
     '' for nowhere. A row the background process this window runs it in holds idle with no tab, whose place is not in
     its `elsewhere`, has 'background' too (rowView `held`). */
  const panelHere = (places) => places.find((x) => x.thisWindow === true && !!x.official) || null;
  const awayOf = (places) => (!places.length ? '' : places.some((x) => x.kind === 'vscode') ? 'window'
    : panelHere(places) ? 'panel' : places.every((x) => x.background === true) ? 'background' : 'terminal');
  function stampOf(ms) {
    if (!ms) return '?';
    const d = new Date(ms), p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  /* Background conversations, when shown, go straight under the conversation that started them. */
  function nest(list) {
    const byParent = new Map();
    const keys = new Set(list.map((r) => r.sessionId + '\n' + r.sourceId));
    const top = [];
    for (const r of list) {
      if (r.kind !== 'user' && r.parentId && keys.has(r.parentId + '\n' + r.sourceId)) {
        const k = r.parentId + '\n' + r.sourceId;
        if (!byParent.has(k)) byParent.set(k, []);
        byParent.get(k).push(r);
      } else top.push(r);
    }
    const out = [];
    const walk = (r, depth) => { out.push([r, depth]); for (const c of (byParent.get(r.sessionId + '\n' + r.sourceId) || []).sort((a, b) => a.createdAt - b.createdAt)) walk(c, Math.min(depth + 1, 3)); };
    for (const r of top) walk(r, 0);
    return out;
  }

  function buildModel() {
    const s = settings();
    const visible = [...rows.values()].filter((r) => !r.hidden);
    const groups = store.groups().map((g, i, all) => ({ id: g.id, name: g.name, made: true, first: i === 0, last: i === all.length - 1, folded: g.folded }));
    const groupOf = new Map(groups.map((g) => [g.id, g]));
    const per = { groups: new Set(groupOf.keys()),
      sources: new Map(entries().map((e) => [e.id, { caps: capsOf(e.source), label: sources.labelOf(e.source), temp: sources.supports(e.source, 'temporary') && !temporaryWhy(e.source) }])) };
    const parts = rules.sections(visible, { groups, recent: +s.recentlyClosed || 0, before: placed });
    /* An archived row counts down to its deletion with the same rule and settings as sweep(), the hourly check. */
    const deleting = { days: +s.deleteAfterDays, on: s.deleteArchived !== false, now: now() };
    placed = rules.placesOf(parts);
    const sections = parts.map((p) => ({
      key: p.key, label: p.label, kind: p.key.startsWith('group:') ? 'group' : p.key, groupId: p.groupId || '',
      made: !!p.made, first: !!(groupOf.get(p.groupId) || {}).first, last: !!(groupOf.get(p.groupId) || {}).last, folded: !!(groupOf.get(p.groupId) || {}).folded,
      rows: (p.key === 'closed' ? p.rows.map((r) => [r, 0]) : nest(p.rows)).map(([r, d]) => Object.assign(
        rowView(r, p.label, d, per, p.key === 'archived' ? rules.deletionOf(r, { ...deleting, refused: (per.sources.get(r.sourceId) || NO_SOURCE).caps.deleteWhy || '' }) : undefined),
        p.key === 'closed' ? { time: `closed ${age(r.closedAt, now())}` } : {})),
    }));
    const shown = byAgent(entries());
    /* `temporaryWhy`: why the hourglass is off for an agent that starts temporary conversations but cannot delete them
       now (capsOf deleteWhy). */
    const srcs = shown.map((e) => { const c = per.sources.get(e.id).caps; return { id: e.id, label: per.sources.get(e.id).label, logo: sources.logoOf(e.source), rowIcons: sources.rowIconsOf(e.source), create: c.create,
      temporary: c.temporary.length > 0, temporaryAt: c.temporary, ...(c.temporary.length || !c.deleteWhy ? {} : { temporaryWhy: c.deleteWhy }) }; });
    const accounts = [];
    for (const e of shown) {
      const info = accountRaw(e);
      if (info && typeof info === 'object') accounts.push({ id: e.id, label: sources.labelOf(e.source), info: accountOf(info) });
    }
    const last = (host.globalMemento && host.globalMemento.get(LAST_NEW_KEY)) || {};
    const newSource = newSourceOf(srcs);
    return {
      sections, counts: rules.counts(visible), groups: groups.map((g) => ({ id: g.id, name: g.name })), sources: srcs, accounts,
      /* `sources` holds every agent, whose rows and filter need it; `newSources` the ids of those offered for a new
         conversation (newListOf). */
      newSource, newSources: newListOf(srcs, newSource), newWhere: last.where === 'sidebar' ? 'sidebar' : 'tab',
      problems: shown.map((e) => ({ id: e.id, label: sources.labelOf(e.source), text: (lists.get(e.id) || {}).problem || '' })).filter((p) => p.text),
      notices: shown.map((e) => { const n = noticeOf(e); return n ? Object.assign({ id: e.id, label: sources.labelOf(e.source) }, n) : null; }).filter(Boolean),
      /* The temporary conversations counting down to their deletion, each a line above the sections with Keep, Delete Now
         and Open (src/temp-words.js countdownLine). */
      temps: countdowns().map((c) => ({ key: c.key, text: c.text })),
      /* The New bar's hourglass (armTemp). */
      tempNext: { on: tempNext.on, seq: tempNext.seq },
      front: look.front, restricted: !!(host.trusted && !host.trusted()), menu: menuItems(),
      colors: COLORS.map((name) => ({ name, color: THEME_COLOR[name] })), empty: visible.length === 0,
      /* Nothing to show yet while a source that lists its conversations has not answered once, as the Claude Code
         panel's list says Loading sessions... until its first list arrives. */
      loading: visible.length === 0 && entries().some((e) => { const st = lists.get(e.id) || {}; return !!gated(e.source, 'sessions', 'listSessions') && !st.at && !st.problem; }),
    };
  }

  /* accountInfo() and sessionsNotice() answer at once. A source that returns a Promise instead gets no part and no
     note. */
  const settled = (v) => {
    if (v && typeof v.then === 'function') { Promise.resolve(v).catch(() => { /* not used */ }); return null; }
    return v;
  };
  function accountRaw(e) {
    const fn = e && sources.optional(e.source, 'accountInfo');
    if (!fn) return null;
    try { return settled(fn({ sessionId: lastFront.get(e.id) || '' })); } catch (_) { return null; }
  }

  /* How much of a row's hover the part keeps: enough for a list of a few lines, such as Claude Code's Detached sessions
     row naming ten sessions and counting the rest. */
  const ROW_TIP_MAX = 1200;
  function accountOf(info) {
    const rowsOf = (v) => (Array.isArray(v) ? v : []).slice(0, 12).map((r) => ({ label: str(sources.get(r, 'label'), 60), value: str(String(sources.get(r, 'value') ?? ''), 120), tooltip: str(sources.get(r, 'tooltip'), ROW_TIP_MAX) })).filter((r) => r.label);
    return {
      rows: rowsOf(sources.get(info, 'rows')),
      bars: (Array.isArray(sources.get(info, 'bars')) ? sources.get(info, 'bars') : []).slice(0, 4).map((b) => Object.assign({ label: str(sources.get(b, 'label'), 60),
        percent: Math.max(0, Math.min(100, Number(sources.get(b, 'percent')) || 0)), resetsAt: moment(sources.get(b, 'resetsAt')), tooltip: str(sources.get(b, 'tooltip'), 300) },
        /* A bar its source grades itself, as Claude Code grades its usage meter: kept only for a level the page draws. */
        BAR_LEVELS.includes(sources.get(b, 'level')) ? { level: sources.get(b, 'level') } : {})).filter((b) => b.label),
      links: (Array.isArray(sources.get(info, 'links')) ? sources.get(info, 'links') : []).slice(0, 3).map((l, i) => ({ i, label: str(sources.get(l, 'label'), 60) })).filter((l) => l.label),
      conversation: sources.get(info, 'conversation') ? { title: str(sources.get(sources.get(info, 'conversation'), 'title'), 120), rows: rowsOf(sources.get(sources.get(info, 'conversation'), 'rows')) } : null,
    };
  }

  /* A source's note above the list (feature 'sessionsNotice'), as { text, actions: [{ i, label }] }, or null. */
  function rawNotice(e) {
    const fn = sources.optional(e.source, 'sessionsNotice');
    if (!fn) return null;
    try { return settled(fn()); } catch (_) { return null; }
  }
  function noticeOf(e) {
    const n = rawNotice(e);
    const text = str(sources.get(n, 'text'), 300).trim();
    if (!text) return null;
    const acts = sources.get(n, 'actions');
    return { text, actions: (Array.isArray(acts) ? acts : []).slice(0, 3).map((a, i) => ({ i, label: str(sources.get(a, 'label'), 40) }))
      .filter((a) => a.label) };
  }
  function noticeAction(sourceId, i) {
    const e = entryOf(sourceId);
    const acts = e ? sources.get(rawNotice(e), 'actions') : null;
    const a = Array.isArray(acts) ? acts[i] : null;
    const command = str(sources.get(a, 'command'), 200);
    if (!command) return;
    const args = sources.get(a, 'arguments');
    Promise.resolve(vscode.commands.executeCommand(command, ...(Array.isArray(args) ? args : []))).catch((err) => say(`session list: ${command}: ${(err && err.message) || err}`));
  }

  /* Link `i` of a source's Account & usage part: { command, args }, or null. */
  function linkOf(sourceId, i) {
    const info = accountRaw(entryOf(sourceId));
    const links = sources.get(info, 'links');
    const l = Array.isArray(links) ? links[i] : null;
    const command = str(sources.get(l, 'command'), 200);
    if (!command) return null;
    return { command, args: Array.isArray(sources.get(l, 'arguments')) ? sources.get(l, 'arguments') : [] };
  }

  /* For a link whose dialog the list draws in place, what it shows while accountLink() waits for its figures, as Claude
     Code's dialog draws the usage windows it already holds until get_usage answers: { usageDialog } from the view command
     asked with `waiting`; undefined for any other link, or when it gives none. */
  function accountWaiting(sourceId, i) {
    const l = linkOf(sourceId, i);
    const inPlace = l ? IN_PLACE[l.command] : '';
    const [first, ...rest] = l ? l.args : [];
    if (!inPlace || !first || typeof first !== 'object') return Promise.resolve(undefined);
    return Promise.resolve(vscode.commands.executeCommand(inPlace, { ...first, waiting: true }, ...rest)).then((r) => {
      const view = r && typeof r === 'object' && r.view && typeof r.view === 'object' ? r.view : null;
      return view ? { usageDialog: view } : undefined;
    }, () => undefined);
  }

  function accountLink(sourceId, i) {
    const l = linkOf(sourceId, i);
    if (!l) return;
    const { command, args } = l;
    const failed = (err) => say(`session list: ${command}: ${(err && err.message) || err}`);
    const run = () => Promise.resolve(vscode.commands.executeCommand(command, ...args)).catch(failed);
    /* A link whose dialog the list draws in place, as Claude Code's Sessions view opens Account and usage beside the
       list: { usageDialog } for the page; the link's own command when the figures are not there. */
    const inPlace = IN_PLACE[command];
    if (!inPlace) { run(); return undefined; }
    return Promise.resolve(vscode.commands.executeCommand(inPlace, ...args)).then((r) => {
      const view = r && typeof r === 'object' && r.view && typeof r.view === 'object' ? r.view : null;
      /* `link`: the link the dialog was opened by, which its Open session to fix runs (accountOpen). */
      if (view) return { usageDialog: view, link: { command, args } };
      run();
      return undefined;
    }, (err) => { failed(err); run(); return undefined; });
  }

  /* Open session to fix in the dialog drawn in place: `link`, the link the dialog was opened by (accountLink), not the
     one at its place in the list now, which may be Log out or another conversation's. It opens the Account and usage
     of that conversation's chat page, whose Fix sends the fix there, as Claude Code's session list opens the session's
     own dialog; a link whose dialog is not drawn in place runs nothing. */
  function accountOpen(link) {
    const command = link && typeof link.command === 'string' ? link.command : '';
    if (!IN_PLACE[command]) return undefined;
    const args = Array.isArray(link.args) ? link.args : [];
    return Promise.resolve(vscode.commands.executeCommand(command, ...args)).then((r) => {
      if (r === false) tell('That conversation could not be opened to show its Account and usage.');
      return r;
    }, (err) => say(`session list: ${command}: ${(err && err.message) || err}`));
  }

  /* ── refreshing ── */
  let refreshing = null, again = false;
  /* Each source's reading in progress, so that one is never read twice at once. */
  const inFlight = new Map();
  const readOnce = (e) => {
    if (!inFlight.has(e.id)) {
      inFlight.set(e.id, listOne(e).catch((err) => say(`session list: reading ${e.id}: ${(err && err.message) || err}`)).finally(() => inFlight.delete(e.id)));
    }
    return inFlight.get(e.id);
  };
  /* The rows read so far, shown without the rest of a refresh, the conversations on the screen seen as at its end. */
  const showSoFar = () => {
    if (closed) return;
    look = lookNow();
    elsewhereByKey = otherWindows(entries().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) })), { now: now() });
    build();
    markSeen();
    countsValue = rules.counts([...rows.values()].filter((r) => !r.hidden));
    modelValue = null;
    fire();
    noteNew();
  };
  async function refresh({ relist = false } = {}) {
    if (closed) return;
    if (refreshing) {
      again = true;
      /* A refresh in progress can be waiting for a slow source: a source that changed meanwhile and is not being read is
         read now, and its rows shown, rather than after it. */
      for (const e of entries()) {
        const st = lists.get(e.id);
        if (st && (st.dirty || st.late) && !inFlight.has(e.id)) readOnce(e).then(() => showSoFar());
      }
      return refreshing;
    }
    refreshing = (async () => {
      const t = now();
      const was = look;
      let partial = false;
      const slow = setTimeout(() => { partial = true; showSoFar(); }, PARTIAL_MS);
      try {
        /* The sources are read at once, each into its own list. */
        await Promise.all(entries().filter((e) => { const st = lists.get(e.id); return relist || !st || st.dirty || !!st.late || t - st.at >= relistMs; })
          .map((e) => readOnce(e).then(() => { if (partial) showSoFar(); })));
      } finally { clearTimeout(slow); }
      for (const id of [...lists.keys()]) if (!entries().some((e) => e.id === id)) lists.delete(id);
      moveKept();
      carryEarlier();
      if (history.pending()) history.flush();
      look = lookNow();
      if (look.front) { const [fs0, fid] = JSON.parse(look.front); lastFront.set(fs0, fid); }
      noteClosed(tabLook, look);
      tabLook = look;
      elsewhereByKey = otherWindows(entries().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) })), { now: now() });
      build();
      checkTemps(was);
      publishShown(false);
      tellDue();
      tellTemp();
      markSeen();
      seenQuiet();
      placeNew();
      countsValue = rules.counts([...rows.values()].filter((r) => !r.hidden));
      modelValue = null;
      fire();
      noteNew();
      sweep().catch((err) => say(`session list: sweep: ${(err && err.message) || err}`));
      deleteDueTemps().catch((err) => say(`session list: deleting temporary conversations: ${(err && err.message) || err}`));
    })();
    try { await refreshing; } finally { refreshing = null; }
    if (again) { again = false; return refresh(); }
  }

  function schedule(ms = 300) {
    if (closed) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; refresh().catch((err) => say(`session list: ${(err && err.message) || err}`)); }, ms);
  }

  const subs = [];
  /* Each source's own listeners, apart from the list's: a source taken out of the registry is unsubscribed (detach)
     rather than kept, with the source it holds, until the list goes; one registered again gets a set of its own. */
  const own = new Map();
  const watch = (e) => {
    const mine = [];
    own.set(e, mine);
    const d = sources.listen(e.source, 'onDidChangeSessions', () => { const st = lists.get(e.id); if (st) st.dirty = true; closeTempsNow(); schedule(); });
    if (d) mine.push(d);
    const a = sources.listen(e.source, 'onDidChangeAccountInfo', () => schedule());
    if (a) mine.push(a);
    /* Its row icons changed, as when it gives the New bar the icon of an agent not installed, or takes it back. */
    const icons = sources.listen(e.source, 'onDidChangeRowIcons', () => schedule());
    if (icons) mine.push(icons);
    /* A source reports a tab's conversation once it knows it, which can be after the tab opened, with onDidFocus: the
       tabs are looked at again then rather than at the next tab event or tick. */
    const f = sources.listen(e.source, 'onDidFocus', () => { closeTempsNow(); schedule(); });
    if (f) mine.push(f);
    /* What is on the screen besides the conversation in front changed, as a sidebar shown or hidden (markSeen). */
    if (sources.supports(e.source, 'onScreen')) { const o = sources.listen(e.source, 'onDidChangeScreen', () => { closeTempsNow(); schedule(); }); if (o) mine.push(o); }
    if (sources.supports(e.source, 'sessionsNotice')) { const n = sources.listen(e.source, 'onDidChangeSessionsNotice', () => schedule()); if (n) mine.push(n); }
    if (sources.supports(e.source, 'sessionClose')) {
      const c = sources.listen(e.source, 'onDidCloseSession', (ev) => {
        const id = sources.get(ev, 'sessionId'), where = sources.get(ev, 'where');
        if (sources.usableId(id)) { remember([keyOf(e.id, id)], () => (where === 'sidebar' ? 'sidebar' : 'tab')); closeTempsNow(); schedule(); }
      });
      if (c) mine.push(c);
    }
  };
  const watched = new Set();
  function attach() { for (const e of entries()) if (!watched.has(e)) { watched.add(e); watch(e); const st = lists.get(e.id); if (st) st.dirty = true; } }
  /* A source taken out of the registry: its listeners go, and what the list keeps of it goes at the next refresh, which
     drops the lists of the ids no longer registered. */
  function detach(e) {
    const mine = own.get(e);
    own.delete(e);
    watched.delete(e);
    for (const d of mine || []) { try { d.dispose(); } catch (_) { /* gone */ } }
  }
  subs.push(store.onDidChange(() => schedule(30)));
  if (vscode.window.tabGroups && typeof vscode.window.tabGroups.onDidChangeTabs === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabs(() => { noteTabs(); closeTempsNow(); schedule(50); }));
  /* The window coming back to the focus puts its conversation in front again (markSeen). */
  if (typeof vscode.window.onDidChangeWindowState === 'function') subs.push(vscode.window.onDidChangeWindowState(() => schedule(50)));

  const sessionList = {
    refresh: (o) => { attach(); return refresh(o); },
    /* `ms`, when it is a finite number, is how long to wait before the refresh; otherwise the usual debounce. */
    schedule: (ms) => { attach(); schedule(Number.isFinite(ms) ? ms : undefined); },
    detach: (e) => { if (e) detach(e); schedule(); },
    model: () => modelValue || (modelValue = buildModel()),
    /* The key of the conversation in front as the tabs and the sources say now, which the model has from its last
       refresh. */
    frontNow: () => (closed ? '' : lookNow().front),
    /* The model's counts, without building the model. */
    counts: () => countsValue || rules.counts([...rows.values()].filter((r) => !r.hidden)),
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    act, groupAct, addToGroupFrom, create, chooseNew, rename, open: openRow, accountLink, accountWaiting, accountOpen, noticeAction, sweep,
    /* The source id the New bar shows (newSourceOf); '' with no agent registered. */
    newAgent,
    missingAgents,
    wantAgents,
    /* fn(sourceId) once newAgent() has changed. */
    onDidChangeNewAgent(fn) { newListeners.add(fn); return { dispose: () => newListeners.delete(fn) }; },
    /* host.newDefault() may give another agent now: the bar is drawn again. */
    newDefaultChanged: () => { noteNew(); schedule(0); },
    renameGroup: (id, name) => { if (store.renameGroup(id, name)) schedule(0); },
    moveTo: (keys, groupKey) => {
      if (host.trusted && !host.trusted()) return;
      const pairs = keys.filter((k) => rows.has(k) && !rows.get(k).archived).map((k) => JSON.parse(k));
      if (groupKey === 'ungrouped') store.setGroup(pairs, null);
      else if (groupKey.startsWith('group:') && store.groupKnown(groupKey.slice(6))) store.setGroup(pairs, groupKey.slice(6));
      schedule(0);
    },
    /* The page left Delete... out of an archived row's menu. What the list holds for the row now may differ from what
       the page saw. */
    noteNoDelete(items) {
      for (const it of (Array.isArray(items) ? items : []).slice(0, 50)) {
        const r = it && typeof it.key === 'string' ? rows.get(it.key) : null;
        if (!r) continue;
        const e = entryOf(r.sourceId);
        const caps = e ? capsOf(e.source) : { delete: false };
        const given = typeof it.why === 'string' ? it.why.slice(0, 200) : '';
        const why = given || rules.deleteBlocker(r) || (caps.delete ? caps.deleteWhy || 'nothing the list holds now' : 'its agent does not delete conversations');
        say(`session list: Delete... left out of the menu of ${r.sourceId} ${r.sessionId}: ${why}; here ${r.here}, open elsewhere ${r.elsewhere.length}, `
          + `activity ${r.activity || 'none'}, running ${r.running === true}, pinned ${!!r.pinned}, detail ${!!r.detail}`);
      }
    },
    wantDetail(keys) {
      for (const e of entries()) {
        const ids = keys.map((k) => rows.get(k)).filter((r) => r && r.sourceId === e.id && !r.detail).map((r) => r.sessionId);
        const fn = sources.get(e.source, 'wantSessionDetail');
        if (ids.length && typeof fn === 'function') { try { fn.call(e.source, ids.slice(0, 200)); } catch (_) { /* the rows keep no dot */ } }
      }
    },
    /* The rows inside the page's scrolled view now (`keys`, none while the page is hidden): each source with
       sessionsInView is told its own, in no particular order, when they differ from what it was told last. */
    inView(keys) {
      for (const e of entries()) {
        const fn = sources.get(e.source, 'sessionsInView');
        if (typeof fn !== 'function') continue;
        const ids = [...new Set(keys.map((k) => rows.get(k)).filter((r) => r && r.sourceId === e.id).map((r) => r.sessionId))].sort().slice(0, 200);
        const sig = ids.join('\n');
        if (toldInView.get(e.source) === sig) continue;
        toldInView.set(e.source, sig);
        try { fn.call(e.source, ids); } catch (_) { /* what it reads for those rows stays unread */ }
      }
    },
    /* The conversation closed last in a window of this project, or else in any other window, of those Recently closed
       can list. */
    reopenLast() {
      const can = closedList().filter((x) => !look.here.has(x.k) && (rows.get(x.k) || {}).closedAt > 0);
      const c = can.find((x) => x.p === project.key) || can[0];
      if (c) return openRow(c.k, c.where);
      return null;
    },
    /* Rows and their keys, for the find command and the tests. */
    rows: () => [...rows.values()],
    /* What Needs you counts, as of the last build: [{ key, sourceId, sessionId, title, cwd, waitingFor, dialog,
       questions }], frozen. */
    needing: () => needList,
    /* [sourceId, sessionId] of the hidden rows that Needs you would keep. */
    quiet: () => quietList,
    /* [sourceId, sessionId] of the shown rows that run a turn, run background work or wait for an answer, as of the
       last build, those no tab shows among them (as the conversation host runs them). */
    busy: () => busyList,
    /* Whether the list has a row for that conversation, hidden or not. */
    has: (sourceId, sessionId) => rows.has(keyOf(sourceId, sessionId)),
    /* That row as of the last build, or null. */
    row: (sourceId, sessionId) => rows.get(keyOf(sourceId, sessionId)) || null,
    opensHere: (sourceId, sessionId) => {
      const r = rows.get(keyOf(sourceId, sessionId));
      return !!r && !r.elsewhere.some((x) => x.kind === 'vscode');
    },
    /* `how`, for a supervisor's resume: { background }, its tab opens behind the one in front, the focus left where it
       is; { unshown }, it opens with no tab or page. */
    openFor: (sourceId, sessionId, how) => opening(keyOf(sourceId, sessionId), undefined, true, how),
    listedElsewhere: (sourceId, sessionId) => {
      if (host.trusted && !host.trusted()) return [];
      const k = keyOf(sourceId, sessionId), others = shownElsewhere();
      return [...others].filter(([, keys]) => keys.has(k)).map(([pk]) => others.labels.get(pk) || pk);
    },
    /* The process ids of the other open windows on this machine whose session list has that conversation. */
    listingWindows: (sourceId, sessionId) => {
      if (host.trusted && !host.trusted()) return [];
      return (shownElsewhere().pids.get(keyOf(sourceId, sessionId)) || []).slice();
    },
    /* The same windows, each with the project of its session list: [{ pid, project, label }]. */
    listingProjects: (sourceId, sessionId) => {
      if (host.trusted && !host.trusted()) return [];
      const others = shownElsewhere();
      return (others.pids.get(keyOf(sourceId, sessionId)) || []).map((p) => Object.assign({ pid: p }, others.windows.get(p) || { project: '', label: '' }));
    },
    manages: () => !closed && (host.trusted ? host.trusted() : true),
    deletionDue: dueOf,
    onDidChangeDeletionDue(fn) { dueListeners.add(fn); return { dispose: () => dueListeners.delete(fn) }; },
    isTemporary, temporaryIds, addTemporary, keepTemp, deleteTempNow, deleteDueTemps, closedTemporary, tempAction, armTemp, takeTemporaryNext,
    temporaryNext: () => tempNext.on,
    onDidChangeTemporary(fn) { tempListeners.add(fn); return { dispose: () => tempListeners.delete(fn) }; },
    folderChanged() {
      const next = projectOf(folders(), workspaceFile());
      if (next.key === project.key) return;
      store.dispose();
      project = next;
      placed = null;
      store = createStore({ dir: shared('session-list'), key: project.key, label: project.label, now, log: say, writable: () => !host.trusted || host.trusted(), localId });
      subs.push(store.onDidChange(() => schedule(30)));
      watchStore();
      for (const st of lists.values()) st.dirty = true;
      schedule(0);
    },
    store: () => store,
    project: () => project,
    archiveFor,
    takePlaceFor,
    renameFor,
    closeFor,
    markUnreadFor,
    unreadFor,
    processesFor,
    dispose() {
      closed = true;
      if (timer) clearTimeout(timer);
      if (seenTimer) clearTimeout(seenTimer);
      if (tempTimer) clearTimeout(tempTimer);
      if (tickTimer) clearTimeout(tickTimer);
      clearInterval(shownTimer);
      if (storeWatch) { try { storeWatch.close(); } catch (_) { /* gone */ } storeWatch = null; }
      try { fs.unlinkSync(shownFile()); } catch (_) { /* never written */ }
      for (const d of subs) { try { d.dispose(); } catch (_) { /* gone */ } }
      for (const e of [...own.keys()]) detach(e);
      store.dispose();
      history.dispose();
    },
  };
  return sessionList;
}

module.exports = { createSessionList, sessionOf, capsOf, resultsOf, PAGE, MAX_SESSIONS, PAGE_MS, ACTION_MS, RELIST_MS, MISSES_SHOWN, STALE_SHOWN_MS, SWEEP_EVERY_MS, SWEEP_TITLES, CLOSED_KEY, CARRIED_KEY, CLOSED_KEEP, LAST_NEW_KEY, HELD_MINUTES, heldLines,
  NEW_ORDER, byAgent, TEMP_SETTLE_MS, TEMP_NEW_MS, TEMP_GONE_MS, importMark, viewMark, IMPORT_AT };
