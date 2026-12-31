// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Sets up the session list in a window, for src/views.js: the list (src/session-list.js) with what it needs from this
 * window, its webview view (src/session-list-view.js), its title bar commands and Ctrl+Shift+T, and the context key
 * that gives Ctrl+Shift+T to the list only when the last thing this window closed was a conversation.
 *
 * A conversation counts as asking the user something when a question row in its plan is newer than the user's last
 * message, as in the Conversations view (src/conversations.js activityOf). Plans are read only for conversations active
 * in the last ASKS_DAYS days, since the list may hold thousands, plus any that are open or running, however old.
 */
const sources = require('./sources');
const noticeTime = require('./notice-time');
const { planQuestions } = require('./folders');
const { createSessionList } = require('./session-list');
const { SessionListView } = require('./session-list-view');
const rules = require('./session-rules');

const VIEW_ID = 'agentTower.sessions';
/* The list's container's tree view that is never shown and carries the activity bar's count until the list's view is made. */
const COUNT_VIEW_ID = 'agentTower.sessionsCount';
const SETTINGS = 'agentTower.sessions';
const TEMP_SETTINGS = 'agentTower.temporaryConversations';
const CLOSED_KEY = 'agentTower.lastClosedWasConversation';
const ASKS_DAYS = 14;
/* The Claude Code extension's setting for the same rule, 0 (Never), 1, 2, 7 or 14 days, a user setting (scope
   application). */
const CLAUDE_ARCHIVE = { section: 'claudeCode', key: 'archiveInactiveSessions' };
const CLAUDE_ARCHIVE_SETTING = `${CLAUDE_ARCHIVE.section}.${CLAUDE_ARCHIVE.key}`;

/*
 * The days without a message after which the list archives a conversation on its own, 0 to 3650, 0 for never:
 * agentTower.sessions.archiveAfterDays where the user, the workspace or a folder set it, else the Claude Code extension's
 * claudeCode.archiveInactiveSessions where the user set it, which is read whether or not that extension is in this
 * window, else the list's default of 14.
 */
function archiveAfterDays(vscode) {
  const days = (v) => {
    const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.max(0, Math.min(3650, Math.floor(n))) : null;
  };
  try {
    const own = vscode.workspace.getConfiguration(SETTINGS);
    const i = typeof own.inspect === 'function' ? own.inspect('archiveAfterDays') : undefined;
    if (!i || [i.globalValue, i.workspaceValue, i.workspaceFolderValue].some((v) => v !== undefined)) {
      const d = days(own.get('archiveAfterDays', 14));
      return d === null ? 14 : d;
    }
  } catch (_) { return 14; }
  try {
    const theirs = vscode.workspace.getConfiguration(CLAUDE_ARCHIVE.section);
    const i = typeof theirs.inspect === 'function' ? theirs.inspect(CLAUDE_ARCHIVE.key) : undefined;
    const d = i ? days(i.globalValue) : null;
    if (d !== null) return d;
  } catch (_) { /* the list's default then */ }
  return 14;
}

/* The key of the conversation Next Conversation (`dir` 1) or Previous Conversation (-1) opens, as the Claude Code
   panel's Next and Previous Session step through its list: the row after or before the one in front (`front`, else
   `model.front`), in the order the list shows its groups and Ungrouped, from the last round to the first; with none of
   them in front, the first or the last. A row `skip(key)` holds for, one with no message yet, is passed over unless it
   is the one in front, as the Claude Code panel lists a new session's page only on the page that shows it. '' for a
   list with no such row. */
function stepped(model, dir, { front = model ? model.front : '', skip = null } = {}) {
  const keys = ((model && model.sections) || []).filter((s) => s.kind === 'group' || s.kind === 'ungrouped')
    .flatMap((s) => (s.rows || []).map((r) => r && r.key)).filter((k) => k && (k === front || !(skip && skip(k))));
  if (!keys.length) return '';
  const at = keys.indexOf(front);
  if (at < 0) return dir < 0 ? keys[keys.length - 1] : keys[0];
  return keys[(at + (dir < 0 ? -1 : 1) + keys.length) % keys.length];
}

/*
 * `host` is { vscode, context, registry, say, trusted(), shared(name), planOf(sourceId, sessionId), waits(),
 * openElsewhere(target), sendHome(target), newDefault(), lookForAgents(), resources, swept(data), viewFailed(id, error) }
 * from src/views.js; `planOf` gives { plan }, and `waits`, `openElsewhere`, `sendHome`, `newDefault`, `lookForAgents` and
 * `swept` become the list's `waits`, `open`, `sendHome`, `newDefault`, `lookForAgents` and `swept` (src/session-list.js),
 * and `resources` (src/resources.js) its own. `viewFailed` hears of the count view failing to be made, which leaves the
 * list without the count on the activity bar (src/view-check.js). showArchived() of what this returns brings the list
 * into view with its Archived sessions open, for the notification of what the list archived on its own.
 */
function startSessionList(host, opts = {}) {
  const { vscode, context, registry, say } = host;
  const now = opts.now || Date.now;
  const subs = [];
  const keep = (d) => { if (d) subs.push(d); return d; };
  const settings = () => {
    const c = vscode.workspace.getConfiguration(SETTINGS);
    const num = (k, d, min, max) => { const v = Number(c.get(k, d)); return Number.isFinite(v) ? Math.max(min, Math.min(max, Math.floor(v))) : d; };
    return { archiveAfterDays: archiveAfterDays(vscode), deleteArchived: c.get('deleteArchived', true) !== false,
      deleteAfterDays: num('deleteAfterDays', 90, 1, 3650), recentlyClosed: num('recentlyClosed', 10, 0, 50),
      hideBackground: c.get('hideBackground', true) !== false,
      newConversationAgents: (() => { const v = c.get('newConversationAgents', {}); return v && typeof v === 'object' ? v : {}; })(),
      tempMinutes: (() => { const v = Number(vscode.workspace.getConfiguration(TEMP_SETTINGS).get('deleteAfterMinutes', 10)); return Number.isFinite(v) ? Math.max(1, Math.min(1440, Math.floor(v))) : 10; })() };
  };
  /* How many questions of the plan were asked after the user's last message; 0 without a lastUserAt. */
  const asksOf = (sourceId, s, { near = false } = {}) => {
    if (!(s.lastUserAt > 0) || (!near && now() - (s.lastActiveAt || 0) > ASKS_DAYS * 86400e3)) return 0;
    const got = host.planOf(sourceId, s.sessionId);
    const plan = got && got.plan;
    if (!plan || plan.error) return 0;
    return planQuestions(plan.nodes).filter((q) => q.since > s.lastUserAt).length;
  };
  let lastClosed = false;
  const setClosed = (on) => {
    if (on === lastClosed) return;
    lastClosed = on;
    Promise.resolve(vscode.commands.executeCommand('setContext', CLOSED_KEY, on)).catch(() => {});
  };
  const list = createSessionList({
    vscode, registry, say, trusted: host.trusted, settings, memento: context.workspaceState, globalMemento: context.globalState,
    storageDir: context.storageUri && context.storageUri.scheme === 'file' ? context.storageUri.fsPath : '',
    asksOf, waits: host.waits, open: host.openElsewhere, sendHome: host.sendHome, shared: host.shared, closed: () => setClosed(true),
    stewards: host.stewards, depCounts: host.depCounts, alarmed: host.alarmed, alarmWords: host.alarmWords, language: () => vscode.env.language, newDefault: host.newDefault, lookForAgents: host.lookForAgents, resources: host.resources,
    swept: host.swept,
  }, opts.list || {});
  /* A conversation in the agent and place the New bar would use, started here rather than by the page (newSession
     below). Temporary while the bar's hourglass is on, as from the page. */
  const startHere = async () => {
    await list.refresh();
    const m = list.model();
    return m.newSource ? list.create(m.newSource, m.newWhere, '', { temporary: list.takeTemporaryNext(m.newSource) }) : 'nowhere';
  };
  let counter = null;
  if (typeof vscode.window.createTreeView === 'function') {
    try { counter = keep(vscode.window.createTreeView(COUNT_VIEW_ID, { treeDataProvider: { getChildren: () => [], getTreeItem: (x) => x } })); } catch (e) {
      if (typeof host.viewFailed === 'function') host.viewFailed(COUNT_VIEW_ID, e);
      else say(`session list: the count view could not be made: ${(e && e.message) || e}`);
    }
  }
  const view = new SessionListView(vscode, { list, extensionUri: context.extensionUri, say, counter, notices: host.systemNotices || null,
    approvals: typeof host.approvals === 'function' ? host.approvals : () => 0,
    missed: () => { startHere().catch((e) => say(`session list: New Session: ${(e && e.message) || e}`)); } });
  keep(vscode.window.registerWebviewViewProvider(VIEW_ID, view));
  keep({ dispose: () => view.dispose() });

  const groups = vscode.window.tabGroups;
  if (groups && typeof groups.onDidChangeTabs === 'function') {
    keep(groups.onDidChangeTabs((e) => {
      const gone = (e && e.closed) || [];
      if (!gone.length) return;
      const isConversation = (t) => (registry.entries || []).some((en) => sources.supports(en.source, 'sessions')
        && sources.usableId(sources.call(en.source, 'sessionForTab', [t], null)));
      setClosed(gone.some(isConversation));
    }));
  }
  keep(vscode.workspace.onDidChangeConfiguration((e) => {
    const claudeArchive = e.affectsConfiguration(CLAUDE_ARCHIVE_SETTING);
    if (e.affectsConfiguration(TEMP_SETTINGS) && !e.affectsConfiguration(SETTINGS) && !claudeArchive) { list.schedule(); return; }
    if (!e.affectsConfiguration(SETTINGS) && !claudeArchive) return;
    list.schedule();
    /* A new rule for archiving or deleting is applied at once rather than at the next hourly pass; Claude Code's setting
       for archiving is the rule while the list's own is not set. */
    if (claudeArchive || ['archiveAfterDays', 'deleteArchived', 'deleteAfterDays'].some((k) => e.affectsConfiguration(`${SETTINGS}.${k}`))) {
      setTimeout(() => { list.refresh().then(() => list.sweep({ now: true })).catch((err) => say(`session list: sweep: ${(err && err.message) || err}`)); }, 500);
    }
  }));
  keep(vscode.workspace.onDidChangeWorkspaceFolders(() => list.folderChanged()));
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') {
    keep(vscode.workspace.onDidGrantWorkspaceTrust(() => { list.store().flush(); list.schedule(); }));
  }
  const tick = setInterval(() => list.schedule(), Number.isFinite(opts.tickMs) ? opts.tickMs : 30000);
  keep({ dispose: () => clearInterval(tick) });

  const reveal = () => Promise.resolve(vscode.commands.executeCommand(`${VIEW_ID}.focus`)).catch(() => {});
  /* Next and Previous Conversation: from the conversation in front now, which the model has only from its last refresh,
     past the conversations with no message yet, which their source marks `blank` or of kind 'empty'. */
  const step = (dir) => {
    const byKey = new Map(list.rows().map((r) => [r.key, r]));
    const skip = (key) => { const r = byKey.get(key); return !!r && (r.blank === true || r.kind === 'empty'); };
    const k = stepped(list.model(), dir, { front: list.frontNow(), skip });
    return k ? list.open(k) : undefined;
  };
  const commands = {
    searchSessions: async () => { if (!view.visible) await reveal(); view.tell({ type: 'search' }); },
    filterSessions: async () => { if (!view.visible) await reveal(); view.tell({ type: 'filter' }); },
    newSessionGroup: async () => {
      if (!view.visible) await reveal();
      const r = await list.groupAct('newGroup');
      if (r && r.renameGroup) view.tell({ type: 'startRenameGroup', groupId: r.renameGroup });
    },
    /* New Session in the title bar, as the Claude Code panel's Sessions view has it: what a click on the New bar's half
       in the button colour does. The page starts it, so that the hourglass and a disabled half count, once it has said
       it is ready and has been sent a model; until then, as in a view not drawn yet, this starts one in the agent and
       place the bar would use, as it does when the page answers that it has no model to start from (`missed`). */
    newSession: async () => {
      if (view.drawn() && view.tell({ type: 'newSession' })) return 'asked';
      if (!view.visible) await reveal();
      return startHere();
    },
    /* Find Conversation: the list's conversations of every agent, by title, branch, or four or more characters of the
       id (src/session-rules.js matches); picking one opens it. The box shows each conversation's id on its detail line,
       where VS Code highlights what was typed only while matchOnDetail is on. */
    findConversation: () => {
      const qp = vscode.window.createQuickPick();
      qp.placeholder = 'Search titles, or four or more characters of a conversation id';
      const labels = new Map((registry.entries || []).map((e) => [e.id, sources.labelOf(e.source)]));
      const items = (q) => list.rows().filter((r) => !r.hidden && rules.matches(r, q)).sort(rules.compare).slice(0, 200)
        .map((r) => ({ label: r.title || '(untitled)', description: `${labels.get(r.sourceId) || r.sourceId}${r.archived ? ' · archived' : ''}`,
          detail: r.sessionId, key: r.key, alwaysShow: true }));
      qp.items = items('');
      if (typeof qp.onDidChangeValue === 'function') {
        qp.onDidChangeValue((typed) => {
          const q = String(typed || '').trim();
          qp.matchOnDetail = rules.matchesIds(q);
          qp.items = items(q);
        });
      }
      qp.onDidAccept(() => { const it = qp.selectedItems[0]; qp.hide(); if (it) list.open(it.key).catch((e) => say(`find: ${(e && e.message) || e}`)); });
      qp.onDidHide(() => qp.dispose());
      qp.show();
    },
    /* New Temporary Conversation: in the agent and place the New bar would use, or, when that agent has no temporary
       conversations, in the first agent that has them. */
    newTemporaryConversation: async () => {
      await list.refresh();
      const m = list.model();
      const src = (m.sources || []).find((x) => x.id === m.newSource);
      if (!src || !src.temporary) {
        const can = (m.sources || []).filter((x) => x.temporary && (x.create || []).length);
        if (!can.length) { noticeTime.info(vscode, 'None of the agents in this window can start temporary conversations.'); return 'nowhere'; }
        return list.create(can[0].id, m.newWhere, '', { temporary: true });
      }
      return list.create(src.id, m.newWhere, '', { temporary: true });
    },
    nextConversation: () => step(1),
    previousConversation: () => step(-1),
    /* Ctrl+Shift+T after a conversation was closed reopens it; when no closed conversation is left, it reopens the
       editor VS Code would have. */
    reopenClosedConversation: async () => {
      const r = await list.reopenLast();
      if (r !== null) return;
      setClosed(false);
      await vscode.commands.executeCommand('workbench.action.reopenClosedEditor');
    },
  };

  return {
    list, view, commands,
    showArchived: async () => { view.showSection('archived'); if (!view.visible) await reveal(); },
    attach: () => list.schedule(),
    detach: (entry) => list.detach(entry),
    statusLines: () => {
      const p = list.project();
      return [`Session list: project ${p.label} (${p.key}), ${list.rows().length} conversations, ${list.manages() ? 'archives and deletes on its own here' : 'read only here'}`];
    },
    dispose() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } list.dispose(); },
  };
}

module.exports = { startSessionList, stepped, archiveAfterDays, VIEW_ID, SETTINGS, CLOSED_KEY, ASKS_DAYS, CLAUDE_ARCHIVE_SETTING };
