// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The views and what keeps them current: the work plan of the conversation in front, the Conversations tree with its
 * status bar entry, and the Answer view with the delivery of answers. No source is built in: every conversation comes
 * from a registered source.
 *
 * Built by src/host.js once something uses this extension. In Restricted Mode they read and draw only: no answer is
 * sent or taken, no icon is written, VS Code's files are left alone.
 */
const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const sources = require('./sources');
const sessionWindows = require('./session-windows');
const { readPlanAt, closedFileOf, countOpen, countUnknown, doingTitles, MAX_PLAN_BYTES } = require('./workplan');
const { WorkPlanProvider, ageSince, cutTitle } = require('./workplan-view');
const { ConversationsProvider, questionOf, briefOf, briefKey, rowIcon } = require('./conversations-view');
const conversations = require('./conversations');
const conversationsText = require('./conversations-text');
const folders = require('./folders');
const sourceIcons = require('./sourceicons');
const { AnswerView, questionKey } = require('./answer-view');
const answers = require('./answers');
const answerLogs = require('./answer-log');
const tempWords = require('./temp-words');
const messages = require('./messages');
const { sharedHome, privateDir } = require('./files');
const attention = require('./attention');
const { ownDomain } = require('../chat/src/claude-workplan/pythons');
const waitReason = require('./wait-reason');
const windowOpen = require('./window-open');
const setModelCore = require('./set-model');
const planSummary = require('./plan-summary');
const planArchive = require('./plan-archive');
const supervisorLabel = require('./supervisor-label');
const titleMarks = require('./title-marks');
const { startSessionList } = require('./session-list-host');
const sweepWords = require('./sweep-words');
const sessionStore = require('./session-store');
const sessionRules = require('./session-rules');
const noticeTime = require('./notice-time');
const longDialog = require('./long-dialog');
const routeText = require('./open-route-text');
const { createUnshown } = require('./unshown-runs');
const { createEndedWork, createFailedTurns } = require('./supervisors/turn-ends');
const { dataDirOf } = require('./engines/data-dir');
const windowEvents = require('./supervisors/window-events');
const supervisorKeys = require('./supervisors/keys');
const { createResources, TRASH_DAYS } = require('./resources');
const { createResourcesView } = require('./resources-view');
const { createAgentFilesView, VIEW_ID: AGENT_FILES_VIEW } = require('./agent-files-view');
const { createViewCheck } = require('./view-check');
const { createDepGraph } = require('./dep-graph-host');
const { createDepGraphView } = require('./dep-graph-view');
const { createGlobalConversationsView } = require('./global-conversations-view');

const CONFIG = 'agentTower';
const REFRESH_MS = 30000;
/*
 * How often the answers folder is read when nothing has told this window to look. It has to be well under the 15
 * seconds a sender waits (src/answers.js TAKE_MS) or an answer is withdrawn as undelivered while a window that could
 * have delivered it sits waiting for its next turn. fs.watch() is the normal way this window hears about one, and this
 * is what covers the cases where it hears nothing: the server out of inotify watches, the folder removed and made
 * again, a home folder on a network file system, or a file that arrived while no conversation it could go to was open.
 */
const ANSWER_POLL_MS = 2000;
/* The messages folder is also read on this interval, in case fs.watch() misses a change: well under the 15 seconds
   a request waits for a window to take it (shared/plugin/hooks/messaging.py). */
const MESSAGE_POLL_MS = 1000;
/* How long events that each ask for the same redraw are gathered up for. */
const DEBOUNCE_MS = 250;
/* A plan file that does not parse and was written this recently is taken to be half-written rather than broken. */
const WRITING_MS = 2000;
/* How long a pass of the Conversations tree waits for a source's list before drawing that source's previous one, and
   after how long a list still outstanding is shown as a problem. */
const LIST_WAIT_MS = 3000;
const SLOW_MS = 20000;
/* How long after the views are made this window's registered views are compared with package.json's
   (src/view-check.js). */
const VIEW_CHECK_MS = 2000;
const ZONE_KEY = 'agentTower.timeZone';
/* Where the chat pages keep the zone their pages reported (chat/index.js). */
const CHAT_ZONE_KEY = `${require('../chat/src/brand').prefix}.timeZone`;
/* Context key for the pen on the Work plan view's rows (package.json): true while the source of the conversation
   shown can put text in its message box. */
const PREFILL_KEY = 'agentTower.workPlanCanPrefill';
const PREFILL_WAIT_MS = 10000;
/* Context key for Archive Closed Rows in the Work plan view's title bar (package.json): true while the plan shown has
   closed rows its agent's plugin would move (src/plan-archive.js). */
const ARCHIVE_KEY = 'agentTower.workPlanCanArchive';
/* The most conversations one Archive Closed Rows takes, as the Supervisor panel can hand it a long list. */
const MAX_ARCHIVED = 200;
/* How long a source's runSessionAction('close') may take (docs/protocol.md, closeConversation); after that the outcome
   is 'uncertain'. */
const CLOSE_ANSWER_MS = 20000;
const ROW_TITLE_CHARS = 80;
/* A window shows a few conversations at a time, so the limit is far above what is ever in use. */
const MAX_SUMMARIES = 200;
const MAX_COUNTED = 2000;
const EMPTY_LIST = { list: [], problem: '' };
const NO_CONVERSATIONS = { running: [], stopped: [] };
const foldCase = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
/* `s` as one line of Markdown that renders as the plain text: runs of white space become one space, and every ASCII
   punctuation mark gets a backslash, which CommonMark allows before any of them, so that no title starts a list, a
   heading, a link, an emphasis or HTML. */
const mdText = (s) => String(s).replace(/\s+/g, ' ').replace(/[!-/:-@[-`{-~]/g, '\\$&');

/*
 * `host` is what src/host.js passes: vscode, context, say, registry, trusted(). `opts.home` replaces the shared folder,
 * `opts.limit` is the webview request limit (src/request-limit.js), started once the window is trusted, and
 * `opts.listWaitMs`, `opts.slowMs`, `opts.refreshMs` and `opts.viewCheckMs` replace the timings, in tests.
 */
function create(host, opts = {}) {
  const { context, registry, say } = host;
  const trusted = () => host.trusted();
  const listWait = Number.isFinite(opts.listWaitMs) ? opts.listWaitMs : LIST_WAIT_MS;
  const prefillWait = Number.isFinite(opts.prefillWaitMs) ? opts.prefillWaitMs : PREFILL_WAIT_MS;
  const slowAfter = Number.isFinite(opts.slowMs) ? opts.slowMs : SLOW_MS;
  const cfg = () => vscode.workspace.getConfiguration(CONFIG);
  const subs = [];
  const keep = (d) => { if (d) subs.push(d); return d; };
  /* The views added after the first release of Agent Tower are made so that one failing leaves the rest; a window that
     lacks one of them is told to reload (src/view-check.js). */
  const viewCheck = createViewCheck({ vscode, memento: context.globalState, say });
  let closing = false;
  let active = true;
  /* On close each pending timeout's callback runs at once, so no promise waiting on one is left pending. */
  const waits = new Map();
  const after = (fn, ms) => { const t = setTimeout(() => { waits.delete(t); fn(); }, ms); waits.set(t, fn); return t; };
  const cancel = (t) => { clearTimeout(t); waits.delete(t); };

  /* ── The work plan of the conversation in front ── */
  const focus = new sources.Focus();
  /* The front last written to the output channel. Both the deferred draw (drawFocus) and a read of the plans
     (refreshPlans) can move the work plan view to a new front, so both call sayFront(), which writes a line only when
     the front has changed. */
  let saidFront = '(none)';
  const sayFront = () => {
    const now = focus.sourceId ? `${focus.sourceId} ${focus.sessionId || '(no session yet)'}` : '(none)';
    if (now === saidFront) return;
    saidFront = now;
    say('active conversation: ' + now);
  };
  /*
   * Plans are read again for every conversation of this workspace on every pass, and a plan file can be 8 MB. A file
   * whose inode, modification time and size are all what they were last time is taken as unchanged, and its parse is
   * kept.
   * A writer that renames a new file into place gives it a new inode; one that rewrote the file in place within the
   * same millisecond and kept its size exactly would not be noticed, and the refresh command drops the whole cache for
   * that.
   */
  const plans = new Map();
  /* The rows of each plan's archive as last parsed (src/workplan.js archivedRows), so an unchanged archive is not
     parsed again each time its plan is written. Kept while its plan is in `plans`. */
  const archives = new Map();
  /* Each pass of the Conversations tree is numbered and every plan read stamped with it; one not read for two passes
     is let go, so a window open for weeks does not keep every plan it was ever shown. */
  let pass = 0;
  /* Most conversations have no plan file and a session list build asks about every row, so a missing file costs no
     exception, and neither its archive nor the reader looks at it again. */
  const statOf = (file) => { try { return fs.statSync(file, { throwIfNoEntry: false }) || null; } catch (_) { return null; } };
  /* A file event's path and a source's planPath can differ in letter case on a file system that ignores case, for
     example in the drive letter. */
  const sameFile = (a, b) => !!a && !!b && foldCase(path.normalize(a)) === foldCase(path.normalize(b));
  const planFileFor = (sourceId, session) => {
    const source = sourceId && session ? registry.get(sourceId) : null;
    return source ? sources.planFileOf(source, session) || '' : '';
  };
  let viewRead = { sourceId: '', session: '', file: '' };
  /* A setting that turns a source's plans on or off changes what its planPath gives without changing any file, and the
     source reports it only by firing onDidChangeConversations. */
  const planPathMoved = (id) => {
    if (focus.sourceId === id && viewRead.sourceId === id && viewRead.session === focus.sessionId
      && planFileFor(id, focus.sessionId) !== viewRead.file) return [id, focus.sessionId];
    if (!summaryBus.wanted()) return null;
    for (const s of summaries.values()) if (s.sourceId === id && planFileFor(id, s.sessionId) !== (s.file || '')) return [id, s.sessionId];
    return null;
  };
  const planOf = (sourceId, session) => {
    const source = registry.get(sourceId);
    const file = source ? sources.planFileOf(source, session) : '';
    if (!file) return { file: '', plan: null };
    const st = statOf(file);
    if (!st) { plans.delete(file); return { file, plan: null }; }
    /* The rows moved to the archive beside the plan are part of it (src/workplan.js), so a change to that file is one. */
    const ast = statOf(closedFileOf(file));
    const also = ast ? `${ast.ino}:${ast.mtimeMs}:${ast.size}` : '';
    const had = plans.get(file);
    if (had) had.pass = pass;
    if (st && had && had.session === session && had.ino === st.ino && had.mtimeMs === st.mtimeMs && had.size === st.size && had.also === also) {
      return { file, plan: had.plan };
    }
    const plan = readPlanAt(file, session, MAX_PLAN_BYTES, archives);
    /*
     * The protocol asks nothing of how a plan file is written, so a reader can land in the middle of one. A file that
     * does not parse and was written moments ago is being written right now: the plan that last parsed is shown for a
     * little longer rather than a warning row that will be gone by the next pass, and a conversation that has stopped
     * does not drop out of the list and come back. A file that still does not parse after that says so.
     */
    if (plan && plan.error && had && had.plan && !had.plan.error && st && Date.now() - st.mtimeMs < WRITING_MS) {
      rereadAfter(WRITING_MS - (Date.now() - st.mtimeMs) + 50);
      return { file, plan: had.plan };
    }
    if (st) plans.set(file, { session, ino: st.ino, mtimeMs: st.mtimeMs, size: st.size, also, plan, pass });
    else plans.delete(file);
    return { file, plan };
  };
  /* A half-written file shows its last good parse for a moment; since no file event may follow, the file is read again
     once that moment is over. */
  let rereadTimer = 0;
  const rereadAfter = (ms) => {
    if (rereadTimer || closing) return;
    rereadTimer = setTimeout(() => { rereadTimer = 0; refreshPlans(); }, Math.max(0, ms));
  };
  /*
   * The plan the work plan view shows is kept while it shows it, though no pass of the tree may read it: its
   * conversation can be one no source lists, or one outside this window's folders. Let go, it would be read in full
   * again with its file unchanged, and a half-written file would have no last good parse to show. The view's last read
   * names it only while that read was of the conversation still in front.
   */
  const letGo = () => {
    const shown = viewRead.file && viewRead.sourceId === focus.sourceId && viewRead.session === focus.sessionId ? viewRead.file : '';
    for (const [file, had] of plans) if (had.pass < pass - 1 && file !== shown) plans.delete(file);
    const kept = new Set([...plans.keys()].map(closedFileOf));
    for (const closed of archives.keys()) if (!kept.has(closed)) archives.delete(closed);
  };
  const planMtime = (file) => { const had = plans.get(file); if (had) return had.mtimeMs; const st = statOf(file); return st ? st.mtimeMs : 0; };
  const workplan = new WorkPlanProvider({ read: (session, sourceId) => {
    const { file, plan } = planOf(sourceId, session);
    viewRead = { sourceId, session, file };
    return plan;
  }, waitedFor: (sourceId, sessionId) => waitedFor(sourceId, sessionId),
  text: () => conversationsText.textFor(conversationsText.language(vscode.env.language)) });
  workplan.setScoped(true);
  const view = keep(vscode.window.createTreeView('agentTower.workPlan', { treeDataProvider: workplan }));
  let viewSays;
  /* The value last given to PREFILL_KEY; null until the first paint, so that one always sets it. */
  let canPrefill = null;
  /* The view's description: the agent of the conversation whose plan it shows and, once the session list has that
     conversation, its title, so that two conversations of one agent are told apart. */
  const PLAN_VIEW_TITLE = 60;
  const planViewSays = (s) => {
    const label = sources.labelOf(s);
    /* The session list's row, else the source's last list; either may not be made yet while the views start. */
    let r = null;
    try {
      r = focus.sessionId && listed ? listed.row(focus.sourceId, focus.sessionId) || listed.row(focus.sourceId, String(focus.sessionId).toLowerCase()) : null;
      if (!(r && r.title) && focus.sessionId) { const entry = registry.entry(focus.sourceId); r = entry ? listedBy(entry, focus.sessionId) : null; }
    } catch (_) { r = null; }
    const t = titleMarks.withoutMarks(String((r && r.title) || '')).replace(/\s+/g, ' ').trim();
    return t ? `${label} \u00b7 ${cutTitle(t, PLAN_VIEW_TITLE)}` : label;
  };
  const paintPlanView = () => {
    const s = focus.sourceId ? registry.get(focus.sourceId) : null;
    const says = s ? planViewSays(s) : undefined;
    if (says !== viewSays) { viewSays = says; view.description = says; }
    workplan.setProblem(s ? sources.noticeOf(s) : null);
    const can = !!s && !!focus.sessionId && trusted() && !!sources.optional(s, 'prefill');
    if (can !== canPrefill) {
      canPrefill = can;
      Promise.resolve(vscode.commands.executeCommand('setContext', PREFILL_KEY, can)).catch(() => {});
    }
  };
  /* Badge: the discussing and todo rows of the plan shown. */
  const paintBadge = () => {
    const plan = workplan.shown();
    const n = plan ? countOpen(plan.nodes) : {};
    const open = (n.todo || 0) + (n.discussing || 0);
    view.badge = open ? { value: open, tooltip: `${open} still open in this conversation` } : undefined;
    paintArchive();
  };
  /* Archive Closed Rows is enabled while the plan shown has rows it would move and is one it may change (archiveOne,
     below). The value last given to ARCHIVE_KEY; null until the first paint. */
  let canArchive = null;
  const paintArchive = () => {
    const plan = workplan.shown();
    const s = workplan.source ? registry.get(workplan.source) : null;
    const entry = workplan.source ? registry.entry(workplan.source) : null;
    const can = !!plan && !plan.error && !plan.newer && !!s && !!entry && planArchive.toArchive(plan.nodes) > 0
      && planArchive.inOwnFolder(plan.file, sources.planDirOf(s)) && !!planArchive.scriptFor(entry.id);
    if (can === canArchive) return;
    canArchive = can;
    Promise.resolve(vscode.commands.executeCommand('setContext', ARCHIVE_KEY, can)).catch(() => {});
  };
  /* The reader's zone: what the Answer view's page reported, else what a source knows (the chat pages' sources say what
     their pages reported), else what a chat page reported in an earlier session, for the time before the chat pages
     register. This is the one place that gives notifications their zone (src/notice-time.js), for the chat pages'
     notifications as for the views'. */
  const readerZone = () => {
    const own = context.globalState && context.globalState.get(ZONE_KEY, '');
    if (own) return own;
    for (const s of registry.all()) { const z = sources.timeZoneOf(s); if (z) return z; }
    return (context.globalState && context.globalState.get(CHAT_ZONE_KEY, '')) || '';
  };
  noticeTime.setReaderZone(readerZone);

  /* ── Conversations ── */
  const conversationsTree = keep(new ConversationsProvider());
  const conversationsView = keep(vscode.window.createTreeView('agentTower.conversations', { treeDataProvider: conversationsTree }));
  keep(vscode.window.registerFileDecorationProvider(conversationsTree.decorations));
  const conversationsOn = () => cfg().get('conversationsView', true) !== false;
  const conversationsLang = () => conversationsText.language(vscode.env.language);
  const statusEntry = keep(vscode.window.createStatusBarItem('agentTower.conversations', vscode.StatusBarAlignment.Right, 100));
  statusEntry.name = 'Agent Tower Conversations';
  /* Whether the attention colour reads on the status bar of the theme in use (src/status-bar-ink.js). */
  const attentionReads = require('./status-bar-ink').reader(vscode, (f) => fs.readFileSync(f, 'utf8'));
  /* The session list (src/session-list.js). */
  let listed = null;
  const keyOfPair = (c) => `${c.sourceId}\n${c.sessionId}`;
  /*
   * The folder test resolves symbolic links, and it is asked about the folder of every conversation on every pass, so
   * the answers are kept. It is built again, with nothing kept, whenever the workspace folders change; a symbolic link
   * repointed while the window stays open is not noticed.
   */
  let folderKey = null, folderIn = null;
  const folderTestFor = (list) => {
    const key = JSON.stringify(list);
    if (key !== folderKey || !folderIn) { folderKey = key; folderIn = folders.folderTest(list, new Map()); }
    return folderIn;
  };
  /*
   * The conversations that need the user, each once. Those of this window's project are what the session list's Needs
   * you filter keeps as of its last build (src/session-rules.js needsYou), which also takes in the waits other windows
   * report; the list's Needs you count and its badge show that number. The status bar entry and the Conversations view's
   * badge add the conversations of the other projects open on this machine: what the session list of each other window
   * keeps, by that project's own rules (src/attention.js), and the waits any window reports for a conversation that no
   * session list here has and none elsewhere hides. A source that keeps no session list adds, while the Conversations
   * view is on, its conversations there that need the user, and any of its conversations a window reports waiting.
   * [{ key, sourceId, sessionId, title, cwd, waitingFor, dialog, questions, listKey, elsewhere, project }], `listKey` being
   * the session list's key of a row it has, `elsewhere` true for a conversation of another project and `project` that
   * project's name, '' when it is not known.
   */
  const needing = () => {
    const out = new Map();
    for (const r of listed ? listed.needing() : []) out.set(keyOfPair(r), Object.assign({}, r, { key: keyOfPair(r), listKey: r.key, elsewhere: false, project: '' }));
    const outside = (id) => { const s = registry.get(id); return !s || !sources.supports(s, 'sessions'); };
    const tree = conversationsOn() ? conversationsTree.data : NO_CONVERSATIONS;
    for (const c of tree.running.concat(tree.stopped)) {
      if (!c.needs || !outside(c.sourceId) || out.has(keyOfPair(c))) continue;
      const waitingFor = c.activity === 'waiting' ? c.waitingFor || null : null;
      out.set(keyOfPair(c), { key: keyOfPair(c), sourceId: c.sourceId, sessionId: c.sessionId, title: c.title, cwd: c.cwd || '', waitingFor,
        dialog: sessionRules.dialogOf({ activity: c.activity, waitingFor }), questions: c.asksYou ? c.questions.length : 0, elsewhere: false, project: '' });
    }
    const ours = (it) => !!listed && listed.has(it.sourceId, it.sessionId);
    const roots = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
    const inFolder = folderTestFor(roots);
    const away = needs.elsewhere();
    for (const r of away.rows) {
      if (ours(r) || out.has(keyOfPair(r))) continue;
      out.set(keyOfPair(r), { key: keyOfPair(r), sourceId: r.sourceId, sessionId: r.sessionId, title: r.title, cwd: r.cwd, waitingFor: r.waitingFor,
        dialog: r.dialog, questions: r.questions, elsewhere: true, project: r.project || (r.cwd ? path.basename(r.cwd) : '') });
    }
    /* A window reports no questions with a wait, so those of the plan are read here. */
    const asked = (it) => { const got = planOf(it.sourceId, it.sessionId); return got.plan && !got.plan.error ? folders.planQuestions(got.plan.nodes).length : 0; };
    for (const it of needs.waiting()) {
      if (out.has(keyOfPair(it))) continue;
      if (!outside(it.sourceId) && (ours(it) || away.quiet.has(it.key))) continue;
      const elsewhere = !!it.cwd && !inFolder(it.cwd);
      out.set(keyOfPair(it), { key: keyOfPair(it), sourceId: it.sourceId, sessionId: it.sessionId, title: it.title, cwd: it.cwd || '',
        waitingFor: it.waitingFor || null, dialog: sessionRules.dialogOf(it), questions: asked(it), elsewhere, project: elsewhere && it.cwd ? path.basename(it.cwd) : '' });
    }
    return [...out.values()];
  };
  /* One entry counts the conversations that need the user (needing() above), with the Conversations view's badge
     showing the same number in the same words. It counts conversations, not questions: the plan bar a feature extension
     draws counts the questions of one. With the Conversations view turned off it shows only while some conversation
     needs the user, and a click opens their list rather than the hidden view. */
  /* This runs on every refresh of the notifications, once a second. VS Code passes each assignment to a status bar
     item's text, tooltip and command, its show(), and a tree view's title on to the renderer even when nothing changed,
     so each goes out only when it differs from the last one given. A badge VS Code compares itself. */
  const given = { title: undefined, command: undefined, text: undefined, tooltip: undefined, label: undefined, color: undefined, shown: null };
  const give = (key, value, set) => { if (given[key] === value) return; given[key] = value; set(value); };
  const paintConversations = () => {
    const t = conversationsText.textFor(conversationsTree.lang);
    give('title', t.view, (v) => { conversationsView.title = v; });
    const listedView = conversationsOn();
    const running = conversationsTree.data.running;
    const all = needing();
    const count = all.length;
    conversationsView.badge = count ? { value: count, tooltip: t.status(count) } : undefined;
    if (!active || (!listedView && !count)) { give('shown', false, () => statusEntry.hide()); return; }
    give('command', listedView ? 'agentTower.showConversations' : 'agentTower.showAttention', (v) => { statusEntry.command = v; });
    /* The conversations that run, each once: those the Conversations view has running, and those the session list has
       running or waiting, as the list's own dots and counts have them. A conversation the conversation host runs on after
       its tab was closed is then still counted. A temporary one counts toward no total, as the list leaves it out of its
       own (docs/temporary-conversations.md). */
    const temp = (c) => !!listed && typeof listed.isTemporary === 'function' && listed.isTemporary(c.sourceId, c.sessionId) === true;
    const live = new Set(running.filter((c) => !temp(c)).map(keyOfPair));
    for (const [sourceId, sessionId] of listed ? listed.busy() : []) live.add(keyOfPair({ sourceId, sessionId }));
    const said = count ? t.status(count) : t.statusIdle(live.size);
    give('text', '$(comment-discussion) ' + said, (v) => { statusEntry.text = v; });
    const group = (head, list, line) => (list.length
      ? [head, ...list.slice(0, 10).map(line), ...(list.length > 10 ? [t.statusMore(list.length - 10)] : [])] : []);
    const why = (it) => { const b = waitReason.brief(it.waitingFor); return b ? ` (${b})` : ''; };
    /* The hover names each conversation once, as the count does, and ends the line of a conversation from another
       project with that project's name. One that waits on its plan's questions is listed with them; one that waits for
       something else is listed with the waiting ones, its questions after what it waits for. */
    const asked = (it) => (it.questions ? ` · ${t.questions(it.questions)}` : '');
    const where = (it) => (it.elsewhere ? ` · ${t.inProject(it.project)}` : '');
    const plain = all.filter((it) => !it.dialog && it.questions > 0);
    const waiting = all.filter((it) => it.dialog || !(it.questions > 0));
    const groups = count ? [group(t.statusAsking, plain, (it) => `${it.title} · ${t.questions(it.questions)}${where(it)}`),
      group(t.statusWaits, waiting, (it) => `${it.title}${why(it)}${asked(it)}${where(it)}`)].filter((g) => g.length) : [];
    /* The hover is Markdown so that each group's heading is bold, and every line goes through mdText(). A screen reader
       gets the same lines as plain text rather than the Markdown source VS Code would read
       out. */
    give('tooltip', count ? [mdText(t.statusWho(count)), ...groups.map(([head, ...lines]) => [`**${mdText(head)}**`, ...lines.map(mdText)].join('  \n'))].join('\n\n')
      : mdText(t.statusTip(live.size)), (v) => { statusEntry.tooltip = new vscode.MarkdownString(v); });
    give('label', `${said}, ${count ? [t.statusWho(count), ...groups.flat()].join('\n') : t.statusTip(live.size)}`,
      (v) => { statusEntry.accessibilityInformation = { label: v }; });
    /* While a conversation needs the user the entry's icon and words are in Agent Tower's own colour, on the status
       bar's background; otherwise the entry keeps the bar's colours. The colour (package.json contributes.colors) is
       the theme's chart blue in a dark or a light theme and the bar's text colour in a high contrast one. On a bar
       where the chart blue does not read, such as the blue bar of Dark+ and Light+ or Dark Modern's while a program is
       debugged, the entry keeps the bar's own text colour then too, unless the user has set the colour in
       workbench.colorCustomizations. */
    const ink = count ? (attentionReads() ? 'attention' : 'bar') : '';
    give('color', ink, (v) => { statusEntry.color = v === 'attention' ? new vscode.ThemeColor('agentTower.statusBar.attentionForeground') : undefined; });
    give('shown', true, () => statusEntry.show());
  };
  /* The bar's colour changes with the theme and while a program is debugged: the entry's colour follows at once rather
     than with the next refresh. */
  for (const on of [vscode.window.onDidChangeActiveColorTheme, vscode.debug && vscode.debug.onDidStartDebugSession,
    vscode.debug && vscode.debug.onDidTerminateDebugSession]) {
    if (typeof on === 'function') keep(on(() => paintConversations()));
  }

  /* ── Conversations that need the user, in any window (src/attention.js) ── */
  const windowId = `${Date.now().toString(36)}-${require('crypto').randomBytes(4).toString('hex')}`;
  const shared = (name) => path.join(opts.home || sharedHome(), name);
  const notifySettings = () => ({ enabled: cfg().get('notifications.enabled', true) !== false,
    finished: cfg().get('notifications.finished', true) !== false, waiting: cfg().get('notifications.waiting', true) !== false,
    system: cfg().get('systemNotifications', false) === true });
  /* A change in which conversations wait, or for what, goes into the session list at once, and the count is taken from
     the list, so that a row's dot and the count change together. */
  let waitsSaid = '[]';
  const paintAttention = () => {
    const said = JSON.stringify(needs.waiting().map((it) => [it.key, it.waitingFor]).sort());
    if (said !== waitsSaid) { waitsSaid = said; if (listed) listed.schedule(0); }
    paintConversations();
  };
  /* A plain message, since a progress notification can have only one button. Its time is when this window first saw
     the change: for a notice held back while no window had the focus, earlier than the notification itself. */
  const notify = (text, it) => {
    Promise.resolve(noticeTime.infoAt(vscode, it && it.queuedAt, text, 'Open', 'Dismiss'))
      .then((pick) => (pick === 'Open' ? commands.openAttention(it.sourceId, it.sessionId) : undefined))
      .catch((e) => say('attention: ' + ((e && e.message) || e)));
  };
  /* Under a display with no window manager, VS Code reports every window it has focused once as focused from then on.
     A window test therefore sets a global of this process to say whether this window has the focus; it is read only
     when the window was started with AGENT_TOWER_TEST_FOCUS=1. */
  const testFocus = process.env.AGENT_TOWER_TEST_FOCUS === '1';
  const windowFocused = () => {
    if (testFocus && typeof globalThis.__agentTowerTestFocused === 'boolean') return globalThis.__agentTowerTestFocused;
    try { return vscode.window.state.focused === true; } catch (_) { return false; }
  };
  const lookedAt = (it) => {
    const source = registry.get(it.sourceId);
    return !!source && windowFocused() && sources.call(source, 'isFocused', [it.sessionId], false) === true;
  };
  /* Whether a supervisor manages a conversation (host.stewardsOf, as the session list's hovers name them) and whether
     the session list has it as temporary: a stop of such a conversation is not announced (src/attention.js). */
  const ledOf = (it) => typeof host.stewardsOf === 'function' && host.stewardsOf(it.sourceId, it.sessionId).length > 0;
  const temporaryOf = (it) => !!listed && typeof listed.isTemporary === 'function' && listed.isTemporary(it.sourceId, it.sessionId) === true;
  /* The pages that put up the notifications of the operating system (src/system-notices.js), which the chat pages link
     themselves to through the core; a test without the core's host has none. */
  const noticePages = host.systemNotices || null;
  /* The one notification of what the session list archived and deleted on its own (src/sweep-words.js), in the focused
     window of the project, at the time of the latest of the passes it tells of; Show Archived opens Archived sessions
     in the list. With agentTower.notifications.enabled off it is dropped, as the notifications of conversations are. */
  const tellSwept = (list) => {
    const w = notifySettings().enabled ? sweepWords.wordsOf(list.map((n) => n.data)) : null;
    if (!w) return;
    const at = list.reduce((t, n) => Math.max(t, n.at), 0);
    Promise.resolve(noticeTime.infoAt(vscode, at || undefined, w.text, ...(w.archived ? [sweepWords.SHOW_ARCHIVED] : [])))
      .then((pick) => (pick === sweepWords.SHOW_ARCHIVED && sessionList ? sessionList.showArchived() : undefined))
      .catch((e) => say('session list: ' + ((e && e.message) || e)));
  };
  const needs = keep(attention.createAttention({ dir: shared(attention.ATTENTION_DIR), windowId, focused: windowFocused,
    lookedAt, shownHere: (it) => showsHere(it.sourceId, it.sessionId), led: ledOf, temporary: temporaryOf, settings: notifySettings, canWrite: trusted, show: notify,
    project: () => (listed ? listed.project().key : ''), showNotices: (kind, list) => { if (kind === 'swept') tellSwept(list); },
    paint: paintAttention, several: () => registry.size > 1, log: say, system: noticePages,
    warmupMs: Number.isFinite(opts.attentionWarmupMs) ? opts.attentionWarmupMs : attention.WARMUP_MS,
    batchMs: Number.isFinite(opts.attentionBatchMs) ? opts.attentionBatchMs : attention.BATCH_MS }));
  /* A click on a notification of the operating system opens the conversation as Open on a notification here does
     (openAnywhere, below), and brings this window to the front when it opened here: the click came from outside VS Code,
     and a window that shows the conversation comes to the front of its own accord. */
  if (noticePages) {
    keep(noticePages.onClick((n) => {
      Promise.resolve().then(async () => {
        const it = needs.all().find((x) => x.sourceId === n.sourceId && x.sessionId === n.sessionId) || {};
        const r = await openAnywhere({ sourceId: n.sourceId, sessionId: n.sessionId, title: it.title || n.title || '', cwd: it.cwd || '' });
        if (r === 'here') windowOpen.bringToFront(vscode, say, process.platform, context.globalStorageUri, opts.frontRun);
      }).catch((e) => say('attention: ' + ((e && e.message) || e)));
    }));
  }
  /* This window has nothing on the screen when a source's entry for it says no page has reported in for a while (an
     extension host kept alive after its computer slept, while a new window took over). */
  const OPEN_MS = 2000;
  const drawnFor = new Map();
  const drawnHere = (sourceId, source) => {
    const had = drawnFor.get(sourceId);
    if (had && Date.now() - had.at < OPEN_MS) return had.drawn;
    const drawn = sessionWindows.drawnHere(sources.planDirOf(source));
    drawnFor.set(sourceId, { at: Date.now(), drawn });
    return drawn;
  };
  /* The conversations of each source in this window's tabs, worked out once per synchronous run and dropped on the next
     microtask: once a second, the attention refresh asks about all the conversations the windows report. */
  let tabSessions = null;
  const inTabs = (sourceId, source) => {
    if (!tabSessions) { tabSessions = new Map(); queueMicrotask(() => { tabSessions = null; }); }
    let ids = tabSessions.get(sourceId);
    if (!ids) {
      ids = new Set();
      for (const g of (vscode.window.tabGroups || {}).all || []) {
        for (const t of g.tabs || []) { const id = sources.call(source, 'sessionForTab', [t], null); if (typeof id === 'string') ids.add(id); }
      }
      tabSessions.set(sourceId, ids);
    }
    return ids;
  };
  const showsHere = (sourceId, sessionId) => {
    const source = registry.get(sourceId);
    if (!source) return false;
    if (!drawnHere(sourceId, source)) return false;
    if (sources.call(source, 'isFocused', [sessionId], false) === true) return true;
    const shows = sources.optional(source, 'shows');
    if (shows) { try { if (shows(sessionId) === true) return true; } catch (_) { /* not shown */ } }
    return inTabs(sourceId, source).has(sessionId);
  };
  const revealHere = async (sourceId, sessionId, row) => {
    const source = registry.get(sourceId);
    if (!source) return false;
    try { return (await sources.call(source, 'reveal', [sessionId, row], false)) === true; } catch (_) { return false; }
  };
  const answerReadyMs = Number.isFinite(opts.answerReadyMs) ? opts.answerReadyMs : windowOpen.READY_MS;
  const answerReadyEvery = Number.isFinite(opts.answerReadyEvery) ? opts.answerReadyEvery : 250;
  const opener = keep(windowOpen.createWindowOpen({ dir: shared(windowOpen.OPEN_DIR), windowId, here: showsHere, reveal: revealHere,
    front: () => windowOpen.bringToFront(vscode, say, process.platform, context.globalStorageUri, opts.frontRun),
    log: say, waitMs: Number.isFinite(opts.openWaitMs) ? opts.openWaitMs : windowOpen.WAIT_MS,
    canShow: (sourceId, sessionId) => trusted() && !closing && !!listed && listed.opensHere(sourceId, sessionId) && !leavesAnswer(sourceId, sessionId),
    show: (sourceId, sessionId, row) => showHere(sourceId, sessionId, row),
    showMs: Number.isFinite(opts.showWaitMs) ? opts.showWaitMs : windowOpen.SHOW_MS,
    laterMs: Number.isFinite(opts.showLaterMs) ? opts.showLaterMs : windowOpen.LATER_MS,
    canPrepare: (sourceId, sessionId) => opensForAnswer(sourceId, sessionId) && !leavesAnswer(sourceId, sessionId),
    prepare: (sourceId, sessionId, row, how) => readyHere(sourceId, sessionId, row, how), readyMs: answerReadyMs,
    focused: () => !!(vscode.window.state && vscode.window.state.focused === true), tell: (r) => tellHere(r),
    canClose: (sourceId, sessionId) => trusted() && !closing && showsHere(sourceId, sessionId),
    close: (sourceId, sessionId, confirmed) => closeHere(sourceId, sessionId, confirmed),
    closeMs: Number.isFinite(opts.closeWaitMs) ? opts.closeWaitMs : windowOpen.CLOSE_MS,
    canModel: (sourceId, sessionId) => trusted() && !closing && showsHere(sourceId, sessionId),
    model: (sourceId, sessionId, args) => models.here(sourceId, sessionId, args, true),
    modelMs: Number.isFinite(opts.modelWaitMs) ? opts.modelWaitMs : windowOpen.MODEL_MS }));
  /* setModel({ sourceId, sessionId, model, effort, by }) (src/set-model.js). Never rejects. */
  const models = setModelCore.create({ registry, trusted, closing: () => closing, shows: showsHere, elsewhere: (t) => opener.modelElsewhere(t),
    unshown: (sourceId, sessionId) => aliveUnshown(sourceId, sessionId),
    say, later: after, cancel, sourceMs: Number.isFinite(opts.modelSourceMs) ? opts.modelSourceMs : setModelCore.SOURCE_MS });
  /* ── An answer to a conversation that is not running ── */
  const canTake = (sourceId, sessionId) => {
    const source = registry.get(sourceId);
    return !!source && sources.call(source, 'canDeliver', [sessionId], false) === true;
  };
  /* Whether the session list has the conversation as temporary, closed and counting down to its deletion. */
  const closedTemp = (sourceId, sessionId) => { try { return !!listed && typeof listed.closedTemporary === 'function' && listed.closedTemporary(sourceId, sessionId) === true; } catch (_) { return false; } };
  const opensForAnswer = (sourceId, sessionId) => trusted() && !closing && !!registry.get(sourceId) && !closedTemp(sourceId, sessionId)
    && (showsHere(sourceId, sessionId) || (!!listed && listed.opensHere(sourceId, sessionId)));
  /* A source's page stops reporting in both cases: when this window has nothing on the screen, and when its user
     closed the page. So a window whose page has been silent still takes another window's request for an answer,
     unless a window that lists the conversation in its session list got a message from its page more recently, or
     has written no `pageAt` yet: that window is then the one on the screen, as after the computer slept and a new
     window took over. */
  const leavesAnswer = (sourceId, sessionId) => {
    const source = registry.get(sourceId);
    if (!source || !listed || drawnHere(sourceId, source)) return false;
    return sessionWindows.seenLater(sources.planDirOf(source), listed.listingWindows(sourceId, sessionId));
  };
  /* Resolves { ready, reason, opened, shown }: `opened` can be true while `ready` is false, and `shown` says this
     window showed it before the call. `how`, for a supervisor's resume: { open, by } (src/supervisors/relay.js openOf):
     'none' opens it with no tab; 'tab' behind the tab in front, telling the user (afterOpen); 'show' in front, this
     window brought to the front. */
  const openHereFor = async (sourceId, sessionId, row, ready, what = 'answer', how = null) => {
    const no = (reason, opened = false, shown = false) => ({ ready: false, reason, opened, shown });
    if (closing || !trusted() || !registry.get(sourceId)) return no('the window that was going to open it no longer can');
    const shown = showsHere(sourceId, sessionId);
    if (shown) { if (!canTake(sourceId, sessionId)) await revealHere(sourceId, sessionId, row); }
    else if (listed && listed.opensHere(sourceId, sessionId)) {
      const place = how ? how.open : '';
      const r = await listed.openFor(sourceId, sessionId, place === 'none' ? { unshown: true } : place === 'tab' ? { background: true } : undefined);
      if (r.outcome !== 'done' && r.outcome !== 'here') return no(`it could not be opened: ${r.reason || r.outcome}`);
      if ((place === 'tab' || place === 'show') && r.outcome === 'done') afterOpen({ sourceId, sessionId, title: row && row.title, by: how.by, show: place === 'show' });
    } else return no('the window that was going to open it no longer can');
    if (!ready) return { ready: canTake(sourceId, sessionId), reason: '', opened: true, shown };
    const end = Date.now() + answerReadyMs;
    while (!canTake(sourceId, sessionId)) {
      if (closing) return no('the window opening it closed before it could take messages', true, shown);
      if (Date.now() >= end) {
        return no(`it opened but could not take messages within ${Math.round(answerReadyMs / 1000)} seconds; send the ${what} again once it has loaded`, true, shown);
      }
      await new Promise((r) => after(r, answerReadyEvery));
    }
    return { ready: true, reason: '', opened: true, shown };
  };
  /* For another window's show request (src/window-open.js showElsewhere): opens the conversation here from the session
     list, which has it. Resolves whether it is shown here now. */
  const showHere = async (sourceId, sessionId, row) => {
    if (closing || !trusted() || !listed || !registry.get(sourceId)) return false;
    if (showsHere(sourceId, sessionId)) return revealHere(sourceId, sessionId, row);
    if (!listed.opensHere(sourceId, sessionId)) return false;
    const r = await listed.openFor(sourceId, sessionId);
    say(`show ${sourceId}/${sessionId} for another window: ${r.outcome}${r.reason ? ' (' + r.reason + ')' : ''}`);
    return r.outcome === 'done' || r.outcome === 'here';
  };
  /* A conversation open here without a page already takes messages; a supervisor's resume that asks for a tab still
     gets one. */
  const readyHere = (sourceId, sessionId, row, how) => (registry.get(sourceId) && !closing && trusted() && canTake(sourceId, sessionId)
    && !(how && (how.open === 'tab' || how.open === 'show'))
    ? Promise.resolve({ ready: true, reason: '', opened: true, shown: showsHere(sourceId, sessionId) })
    : openHereFor(sourceId, sessionId, row, true, 'answer', how || null));

  /* ── A tab opened for a supervisor ── */
  /* With `show`, the user asked to look at it: this
     window comes to the front. Otherwise its tab opened behind the one in front of its group, the focus left where it
     was, and the user is told in the window they are in: the one with the system's focus (tellElsewhere), or this one
     when no window has it. */
  const SHOW_OPENED = 'Show';
  const titleHere = (sourceId, sessionId) => { try { const r = listed && listed.row(sourceId, sessionId); return (r && typeof r.title === 'string' && r.title) || ''; } catch (_) { return ''; } };
  const afterOpen = ({ sourceId, sessionId, title = '', by = '', show = false }) => {
    if (show) {
      try { windowOpen.bringToFront(vscode, say, process.platform, context.globalStorageUri, opts.frontRun); } catch (e) { say('open: bringing this window to the front: ' + ((e && e.message) || e)); }
      return;
    }
    const told = { sourceId, sessionId, title: String(title || titleHere(sourceId, sessionId) || ''), by: String(by || ''), where: '', pid: process.pid };
    if (vscode.window.state && vscode.window.state.focused === true) { tellHere(told); return; }
    opener.tellElsewhere(Object.assign({}, told, { where: vscode.workspace.name || '' }))
      .then((r) => { if (!r || !r.taken) tellHere(told); }, () => tellHere(told));
  };
  /* The notification: its Show button brings the conversation to the front, here or in the window of process `pid`
     that opened it, which then comes to the front (src/window-open.js showElsewhere). */
  const tellHere = ({ sourceId, sessionId, title, by, where, pid }) => {
    say(`open: told that a supervisor opened ${sourceId}/${sessionId} in the background${where ? ` in "${where}"` : ''}`);
    const elsewhere = Number.isInteger(pid) && pid > 0 && pid !== process.pid;
    Promise.resolve(noticeTime.info(vscode, routeText.openedBehind(title, by, elsewhere ? where : ''), SHOW_OPENED)).then(async (pick) => {
      if (pick !== SHOW_OPENED) return;
      if (!elsewhere) { await revealHere(sourceId, sessionId, { title: title || '', cwd: '' }); return; }
      const got = await opener.showElsewhere({ sourceId, sessionId, title: title || '', cwd: '', to: pid });
      if (!got.taken || !got.shown) noticeTime.info(vscode, routeText.notShownThere(title || sessionId, where));
    }).catch((e) => say('open: ' + ((e && e.message) || e)));
  };

  /* ── Closing and reopening a conversation for another extension (docs/protocol.md) ── */
  /* What a close would cut short; '' when nothing, as for a conversation that goes on with no page of it here
     (`outlivesPage`). */
  const busyOf = (c) => {
    if (!c || c.running === false || c.outlivesPage === true) return '';
    const a = sources.ACTIVITIES.includes(c.activity) ? c.activity : sources.activityOfState(c.state);
    return a === 'working' ? 'it is working' : a === 'background' ? 'it is running background work' : a === 'waiting' ? 'it is waiting for an answer' : '';
  };
  const CLOSE_OUTCOMES = ['closed', 'busy', 'notShown', 'refused', 'failed', 'uncertain'];
  const closeAnswerMs = Number.isFinite(opts.closeAnswerMs) ? opts.closeAnswerMs : CLOSE_ANSWER_MS;
  /* Runs in the window that shows the conversation. */
  const closeHere = async (sourceId, sessionId, confirmed) => {
    const entry = registry.entry(sourceId);
    if (closing || !trusted() || !entry || !listed) return { outcome: 'failed', reason: 'the window that shows it can no longer close it' };
    await Promise.race([ask(entry), new Promise((r) => after(r, listWait))]).catch(() => {});
    const busy = busyOf(listedBy(entry, sessionId) || listed.row(sourceId, sessionId));
    if (busy && !confirmed) return { outcome: 'busy', reason: busy };
    let late = 0;
    const r = await Promise.race([listed.closeFor(sourceId, sessionId),
      new Promise((resolve) => { late = after(() => resolve(null), closeAnswerMs); })]);
    cancel(late);
    say(`close ${sourceId}/${sessionId}${confirmed ? ' (confirmed)' : ''}: ${r ? r.outcome : 'no answer'}${r && r.reason ? ' (' + r.reason + ')' : ''}`);
    if (!r) return { outcome: 'uncertain', reason: `${sources.labelOf(entry.source)} did not answer within ${Math.round(closeAnswerMs / 1000)} seconds` };
    return { outcome: r.outcome === 'done' ? 'closed' : r.outcome === 'refused' ? 'refused' : 'failed', reason: r.outcome === 'done' ? '' : r.reason };
  };
  const nobodyCloses = (sourceId, sessionId) => (typeof host.shownAnywhere === 'function' && host.shownAnywhere(sourceId, sessionId)
    ? 'a VS Code window shows it but did not take the request; it may run an older Agent Tower, so reload that window'
    : 'no VS Code window on this machine shows it');
  /* closeConversation({ sourceId, sessionId, confirmed }). Never rejects. */
  const closeConversation = async (target) => {
    const end = (outcome, reason) => Object.freeze({ outcome: CLOSE_OUTCOMES.includes(outcome) ? outcome : 'failed', reason: String(reason || '').slice(0, 300) });
    try {
      const sourceId = sources.get(target, 'sourceId'), sessionId = sources.get(target, 'sessionId');
      if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) return end('refused', 'the target has no usable sourceId and sessionId');
      const confirmed = sources.get(target, 'confirmed') === true;
      if (closing) return end('refused', 'this window is closing');
      if (!trusted()) return end('refused', 'Agent Tower closes nothing in Restricted Mode');
      if (showsHere(sourceId, sessionId)) { const r = await closeHere(sourceId, sessionId, confirmed); return end(r.outcome, r.reason); }
      const got = await opener.closeElsewhere({ sourceId, sessionId, confirmed });
      if (!got.taken) return end('notShown', nobodyCloses(sourceId, sessionId));
      return end(got.outcome, got.reason);
    } catch (e) { return end('failed', String((e && e.message) || e)); }
  };
  /*
   * resumeConversation({ sourceId, sessionId, text, title, cwd }). Opens the conversation in this window if the Opening
   * here rule in docs/protocol.md allows it, else asks the other windows, and sends `text` once it can take messages.
   * A supervisor's resume also gives `beforeSend()`, called once the conversation is open and before `text` is sent
   * (src/supervisors/window.js). Never rejects.
   */
  const resumeConversation = async (target) => {
    const end = (outcome, reason, opened) => Object.freeze({ outcome, reason: String(reason || '').slice(0, 300), opened: opened === true });
    try {
      const sourceId = sources.get(target, 'sourceId'), sessionId = sources.get(target, 'sessionId'), text = sources.get(target, 'text');
      if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) return end('refused', 'the target has no usable sourceId and sessionId');
      if (text !== undefined && text !== null && (typeof text !== 'string' || text.length > answers.MAX_MESSAGE)) {
        return end('refused', `the text is not a string of at most ${answers.MAX_MESSAGE} characters`);
      }
      const words = typeof text === 'string' && text.trim() ? text : '';
      if (closing) return end('refused', 'this window is closing');
      if (!trusted()) return end('refused', 'Agent Tower opens nothing in Restricted Mode');
      const SHOWN = 'a VS Code window already shows it; a plain send reaches it there';
      if (showsHere(sourceId, sessionId)) return end('alreadyOpen', SHOWN);
      const str = (k) => { const v = sources.get(target, k); return typeof v === 'string' ? v : ''; };
      const row = { title: str('title'), cwd: str('cwd') };
      /* A supervisor's resume says where it goes (`open`, src/supervisors/window.js): with no tab unless it asked for one. */
      const how = ['none', 'tab', 'show'].includes(str('open')) ? { open: str('open'), by: str('by').slice(0, 200) } : null;
      let r;
      if (opensForAnswer(sourceId, sessionId)) r = await openHereFor(sourceId, sessionId, row, !!words, 'message', how);
      else {
        r = await opener.prepareElsewhere(Object.assign({ sourceId, sessionId }, row, how || {}));
        if (!r.taken) return end('notOpened', nobodyOpens({ sourceId, sessionId }, 'ask again'));
      }
      if (r.shown) return end('alreadyOpen', SHOWN);
      const opened = r.opened === true || r.ready === true;
      say(`resume ${sourceId}/${sessionId}: ${opened ? 'opened' : 'not opened'}${r.reason ? ' (' + r.reason + ')' : ''}`);
      if (!opened) return end('notOpened', r.reason);
      /* A supervisor's resume (src/supervisors/window.js) has it ticked for the supervisor now, before the message. */
      const beforeSend = sources.get(target, 'beforeSend');
      if (typeof beforeSend === 'function') { try { beforeSend(); } catch (_) { /* ticked once this answers */ } }
      if (!words) return end('opened', '', true);
      if (!r.ready) return end('notReceived', r.reason, true);
      const sent = await deliver({ sourceId, sessionId, text: words });
      return end(sent.outcome, sent.reason, true);
    } catch (e) { return end('failed', String((e && e.message) || e), false); }
  };
  /* Whether a conversation's agent goes on in the conversation host while no other VS Code window shows it (src/host.js),
     the host's state and the other windows' entries read afresh: a tab this window closed a moment ago is no reason to
     ask them first, nor is a conversation the host began to hold since its state was last read. The caller looks at
     this window's own tabs (showsHere). */
  const aliveUnshown = (sourceId, sessionId) => {
    try {
      const held = typeof host.hostAliveNow === 'function' ? host.hostAliveNow : host.hostAlive;
      if (typeof held !== 'function' || held(sourceId, sessionId) !== true) return false;
      if (typeof host.shownElsewhereNow === 'function') return !host.shownElsewhereNow(sourceId, sessionId);
      return !(typeof host.shownAnywhere === 'function' && host.shownAnywhere(sourceId, sessionId));
    } catch (_) { return false; }
  };
  /* ── Which window a conversation belongs in ── */
  const ownFolders = () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath);
  /* The workspace folders another window of this machine wrote in its window entry (src/session-windows.js). */
  const windowFolders = (pid) => sessionWindows.foldersOf(registry.list().map((e) => sources.planDirOf(e.source)), pid);
  /* How closely `list` holds folder `dir`: the length of the real path of the nearest of them that is `dir` or above
     it, or -1 when none is. */
  const nearness = (list, dir) => {
    if (!dir) return -1;
    let best = -1;
    for (const f of list || []) { if (folders.folderTest([f])(dir)) best = Math.max(best, folders.realPath(f).length); }
    return best;
  };
  /* `row` ({ title, cwd }) with the title and cwd filled in, which a link does not give (its address has the session id
     alone): as this window's session list, the list of every conversation (host.everyone), the attention lists or the
     source's last list here has the conversation, otherwise from the source's rowOf() or its machine-wide list. A cwd
     left '' is not known. */
  const rowFor = async (sourceId, sessionId, row) => {
    const out = { title: row.title, cwd: row.cwd };
    const take = (c) => {
      if (!c) return false;
      if (!out.title && typeof c.title === 'string') out.title = c.title;
      if (!out.cwd && typeof c.cwd === 'string') out.cwd = c.cwd;
      return !!out.cwd;
    };
    if (out.cwd && out.title) return out;
    const same = (c) => !!c && c.sessionId === sessionId;
    if (take(listed ? listed.row(sourceId, sessionId) : null)) return out;
    let all = [];
    try { all = (host.everyone && typeof host.everyone.list === 'function' && host.everyone.list()) || []; } catch (_) { all = []; }
    if (take(all.find((x) => x.sourceId === sourceId && same(x)))) return out;
    for (const l of attentionLists) if (l.sourceId === sourceId && take(l.conversations.find(same))) return out;
    if (take(needs.items().find((x) => x.sourceId === sourceId && same(x)))) return out;
    const entry = registry.entry(sourceId);
    if (!entry || out.cwd) return out;
    if (take((entry.list && entry.list.last && Array.isArray(entry.list.last.list) ? entry.list.last.list : []).find(same))) return out;
    let own = null;
    try { own = await Promise.resolve(sources.call(entry.source, 'rowOf', [sessionId], null)); } catch (_) { own = null; }
    if (take(own)) return out;
    const got = await listAll(entry, []);
    take((got.list || []).find(same));
    return out;
  };
  /*
   * The window a conversation that no window shows belongs in (docs/notifications.md, "Open the conversation from a
   * notification"): of this window and the other windows whose session list has it, the one whose workspace folders
   * hold its folder most closely, this one on a tie; failing that this window if its own session list has it, then
   * another window whose list has it. Returns { here: true }, { pid, label } or null when none.
   */
  const homeOf = (sourceId, sessionId, cwd) => {
    const others = listed ? listed.listingProjects(sourceId, sessionId) : [];
    const mine = nearness(ownFolders(), cwd);
    let best = null, bestAt = -1;
    for (const w of others) { const at = nearness(windowFolders(w.pid), cwd); if (at > bestAt) { best = w; bestAt = at; } }
    if (mine >= 0 && mine >= bestAt) return { here: true };
    if (best && bestAt >= 0) return best;
    if (listed && listed.has(sourceId, sessionId)) return { here: true };
    return others[0] || null;
  };
  /* Sends the conversation to window `home` ({ pid, label }) and says in the status bar where it opened. Resolves
     whether that window shows it now. */
  const showAt = async (target, row, home) => {
    const got = await opener.showElsewhere(Object.assign({}, target, row, { to: home.pid }));
    say(`open ${target.sourceId}/${target.sessionId}: sent to the window of ${home.label} (process ${home.pid}): `
      + `${!got.taken ? 'it did not take the request' : got.shown ? 'shown there' : 'not shown there' + (got.reason ? ' (' + got.reason + ')' : '')}`);
    if (!got.taken || !got.shown) return false;
    try { vscode.window.setStatusBarMessage(routeText.openedIn(home.label), routeText.STATUS_MS); } catch (_) { /* nowhere to say it */ }
    return true;
  };
  /* For the session list's Open on a row (src/session-list.js opening): a row of another worktree whose own window
     lists it goes there. Resolves whether it was sent. */
  const sendHome = async (target) => {
    if (closing || !trusted() || !listed) return false;
    const row = { title: String(target.title || ''), cwd: String(target.cwd || '') };
    const home = homeOf(target.sourceId, target.sessionId, row.cwd);
    if (!home || home.here) return false;
    return showAt({ sourceId: target.sourceId, sessionId: target.sessionId }, row, home);
  };
  /* Opens it here when the user asks, as with the notification's Open Here: the source opens one it never listed
     (`asked`), else the session list opens it from its row. */
  const openHereAsked = async (target, row, openHere) => {
    let ok = false;
    if (openHere) { try { ok = (await openHere(target.sessionId, row, { asked: true })) === true; } catch (e) { say('open: ' + ((e && e.message) || e)); } }
    if (!ok && listed && listed.opensHere(target.sourceId, target.sessionId)) {
      const r = await listed.openFor(target.sourceId, target.sessionId);
      ok = r.outcome === 'done' || r.outcome === 'here';
    }
    if (!ok) noticeTime.info(vscode, routeText.notOpenedHere(row.title || target.sessionId));
    return ok;
  };
  /* No window of its project is open: the notification says which project it belongs to and offers to open it here or
     to open its folder in a new window, which opens it once it has started (src/window-open.js leaveShow). The pick is
     taken in the background, so that the caller does not wait for the user. */
  const askWhere = (target, row, openHere, project, folder) => {
    const name = row.title || target.sessionId;
    const buttons = [routeText.OPEN_HERE].concat(folder ? [routeText.OPEN_NEW] : []);
    Promise.resolve(noticeTime.info(vscode, project ? routeText.noWindow(name, project) : routeText.noProject(name), ...buttons)).then(async (pick) => {
      if (pick === routeText.OPEN_HERE) await openHereAsked(target, row, openHere);
      else if (pick === routeText.OPEN_NEW) {
        opener.leaveShow(Object.assign({}, target, row, { cwd: row.cwd || folder }));
        await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(folder), { forceNewWindow: true });
      }
    }).catch((e) => say('open: ' + ((e && e.message) || e)));
  };
  const isDir = (p) => { try { return !!p && fs.statSync(p).isDirectory(); } catch (_) { return false; } };
  /* Why a link to a conversation of a source that can open one here does not open it here at once, for the log: the
     window then tries its own tab and asks the other windows, which takes up to openWaitMs when none answers. */
  const notAtOnce = (sourceId, sessionId, held) => {
    if (held) return 'it belongs in another window, or no window of its project is open';
    const source = registry.get(sourceId);
    if (source && drawnHere(sourceId, source)) {
      if (sources.call(source, 'isFocused', [sessionId], false) === true) return 'this window has it in front';
      const shows = sources.optional(source, 'shows');
      try { if (shows && shows(sessionId) === true) return 'this window has a page of it'; } catch (_) { /* no page */ }
      if (inTabs(sourceId, source).has(sessionId)) return 'this window has a tab of it';
    }
    let alive = false;
    try { alive = typeof host.hostAlive === 'function' && host.hostAlive(sourceId, sessionId) === true; } catch (_) { alive = false; }
    return alive ? 'another VS Code window shows it' : 'the conversation host does not hold it';
  };
  /* Whether, going by the window entries read now, no other window shows the conversation: for a source whose windows
     write entries (it has a plan folder), so that this window does not wait for an answer nobody will give. */
  const noneShows = (source, sourceId, sessionId) => {
    if (!sources.planDirOf(source) || typeof host.shownElsewhereNow !== 'function') return false;
    try { return host.shownElsewhereNow(sourceId, sessionId) !== true; } catch (_) { return false; }
  };
  /*
   * Opens a conversation from wherever the user is (docs/notifications.md, "Open the conversation from a
   * notification"): in the window that shows it, through the source's own open() when it has one; else in the window it
   * belongs in, which is the window of its project (homeOf): this one, where it opens through the source's openHere(),
   * or another, which is asked to open it and come to the front while the status bar here says so. When no window of
   * its project is open, a notification says so and offers to open it here or in a new window of its folder. With
   * `onlyOpen`, as a supervisor's label or badge opens its supervisor, one of this window's project that no window
   * shows and the conversation host does not hold is not opened here, and a notification says it is open nowhere.
   */
  const openAnywhere = async (target, { onlyOpen = false } = {}) => {
    const source = registry.get(target.sourceId);
    if (!source) return 'nowhere';
    const { sourceId, sessionId } = target;
    const row = { title: String(target.title || ''), cwd: String(target.cwd || '') };
    const openHere = sources.optional(source, 'openHere');
    const shown = showsHere(sourceId, sessionId);
    /* Its agent goes on in the conversation host with no page of it in any window (src/host.js openAnywhere): no window
       is asked, and one of this window's project opens here again at once. */
    const held = !shown && aliveUnshown(sourceId, sessionId);
    let home;
    const homeNow = async () => {
      if (home === undefined) { Object.assign(row, await rowFor(sourceId, sessionId, row)); home = homeOf(sourceId, sessionId, row.cwd); }
      return home;
    };
    let triedHere = false;
    if (openHere && held && trusted() && ((await homeNow()) || {}).here) {
      triedHere = true;
      try { if ((await openHere(sessionId, row)) === true) return 'here'; } catch (e) { say('open: ' + ((e && e.message) || e)); }
    } else if (openHere) say(`open ${sourceId}/${sessionId}: not opened here at once, as ${notAtOnce(sourceId, sessionId, held)}`);
    let r;
    if (typeof sources.get(source, 'open') === 'function') {
      try { r = await sources.call(source, 'open', [sessionId, row], 'nowhere'); } catch (_) { r = 'nowhere'; }
    } else if (held || (!shown && noneShows(source, sourceId, sessionId))) r = (!held && (await revealHere(sourceId, sessionId, row))) ? 'here' : 'nowhere';
    else r = await opener.open(Object.assign({}, target, row));
    if (r !== 'nowhere') return r;
    const nowhere = () => { noticeTime.info(vscode, `"${row.title || sessionId}" is not open in any VS Code window on this machine.`); return 'nowhere'; };
    /* In Restricted Mode no session list writes what it lists: it opens here when its source can. */
    if (!trusted() || !listed) {
      if (openHere && !onlyOpen && !triedHere) {
        try { if ((await openHere(sessionId, row)) === true) return 'here'; } catch (e) { say('open: ' + ((e && e.message) || e)); }
      }
      return nowhere();
    }
    const at = await homeNow();
    if (at && !at.here) {
      if (await showAt(target, row, at)) return 'there';
      Promise.resolve(noticeTime.info(vscode, routeText.notTaken(row.title || sessionId, at.label), routeText.OPEN_HERE))
        .then((pick) => (pick === routeText.OPEN_HERE ? openHereAsked(target, row, openHere) : undefined))
        .catch((e) => say('open: ' + ((e && e.message) || e)));
      return 'nowhere';
    }
    if (at && at.here) {
      if (onlyOpen) return nowhere();
      if (openHere && !triedHere) {
        try { if ((await openHere(sessionId, row)) === true) return 'here'; } catch (e) { say('open: ' + ((e && e.message) || e)); }
      }
      if (listed.opensHere(sourceId, sessionId)) {
        const o = await listed.openFor(sourceId, sessionId);
        if (o.outcome === 'done' || o.outcome === 'here') return 'here';
      }
      return nowhere();
    }
    const folder = isDir(row.cwd) ? row.cwd : '';
    say(`open ${sourceId}/${sessionId}: no window of its project is open${row.cwd ? ' (' + row.cwd + ')' : ', and its folder is not known'}`);
    askWhere(target, row, openHere, row.cwd ? path.basename(row.cwd) || row.cwd : '', folder);
    return 'nowhere';
  };
  /* ── The session list ── */
  /* Brings forward the window that shows a conversation, without opening it here when none does. */
  const openElsewhere = async (target) => {
    const source = registry.get(target.sourceId);
    if (!source) return 'nowhere';
    const row = { title: String(target.title || ''), cwd: String(target.cwd || '') };
    try {
      if (typeof sources.get(source, 'open') === 'function') return await sources.call(source, 'open', [target.sessionId, row], 'nowhere');
      return await opener.open(Object.assign({}, target, row), { elsewhere: true });
    } catch (e) { say('open: ' + ((e && e.message) || e)); return 'nowhere'; }
  };
  const waitsElsewhere = () => {
    const by = new Map();
    for (const x of needs.waitingElsewhere()) if (!by.has(keyOfPair(x))) by.set(keyOfPair(x), { waitingFor: x.waitingFor || null });
    return (sourceId, sessionId) => by.get(keyOfPair({ sourceId, sessionId })) || null;
  };
  /* What conversations registered as their own (src/resources.js): removed with a conversation, and in the Resources
     view. The system's trash is the window's file system's; a remote window without one gets Agent Tower's. */
  const resources = opts.resources || createResources({ say,
    systemTrash: vscode.workspace.fs && typeof vscode.workspace.fs.delete === 'function'
      ? (p) => vscode.workspace.fs.delete(vscode.Uri.file(p), { recursive: true, useTrash: true }) : null });
  const purgeTrash = () => { if (!trusted()) return; try { resources.purgeTrash(); } catch (e) { say(`resources: emptying the trash: ${(e && e.message) || e}`); } };
  keep({ dispose: ((t, u) => () => { clearTimeout(t); clearInterval(u); })(setTimeout(purgeTrash, 60000), setInterval(purgeTrash, 6 * 3600e3)) });
  /* Who waits on whom across conversations (src/dep-graph-host.js), made once the session list is there; the list asks it
     for each row's small counts. */
  let depGraph = null;
  /* The scheduled tasks' alarm clocks (src/scheduled-tasks/window.js alarms), made with the scheduled tasks below; a
     row of a conversation a task will send to carries the clock, which the row draws and the filter Scheduled keeps, and
     so does its row in the Conversations view (refreshConversations). */
  let alarms = null;
  /* The scheduled tasks that wait for the user's approval (src/scheduled-tasks/window.js approvals), made with them below:
     the session list's view adds them to its count, the one on the activity bar. */
  let approvals = null;
  const sessionList = startSessionList({ vscode, context, registry, say, trusted, shared, planOf, waits: waitsElsewhere, openElsewhere, sendHome, resources,
    systemNotices: noticePages,
    approvals: () => (approvals ? approvals.count() : 0),
    depCounts: (sourceId, sessionId) => (depGraph ? depGraph.countsOf(sourceId, sessionId) : null),
    alarmed: (sourceId, sessionId) => !!alarms && alarms.has(sourceId, sessionId) === true,
    alarmWords: (sourceId, sessionId) => (alarms && typeof alarms.wordsOf === 'function' ? alarms.wordsOf(sourceId, sessionId) : ''),
    stewards: (sourceId, sessionId) => stewardsFor(sourceId, sessionId),
    /* What a pass of the automatic archiving and deleting did, told once on this machine (tellSwept above). */
    swept: (data) => needs.announce('swept', data),
    /* The agent the chat pages' settings pick for new conversations (src/host.js newAgent.setDefault). */
    newDefault: () => (typeof host.newDefault === 'function' ? host.newDefault() : ''),
    /* The chat pages' look for the agents' programs, as a menu of the agents opens (src/host.js newAgent.onDidWantAgents). */
    lookForAgents: () => (typeof host.lookForAgents === 'function' ? host.lookForAgents() : undefined),
    viewFailed: viewCheck.failed }, opts.sessionList || {});
  keep(sessionList);
  listed = sessionList.list;
  /* The Global Conversations tab, made below: while it is open, the graph reads the plan of every conversation it lists. */
  let globalView = null;
  const listedEverywhere = () => (globalView && globalView.isOpen() ? needs.all().map((it) => supervisorKeys.keyOf(it.sourceId, it.sessionId)).filter(Boolean) : []);
  depGraph = keep(createDepGraph({ vscode, registry, say, sessionList: sessionList.list, home: opts.home,
    hostAlive: (sourceId, sessionId) => typeof host.hostAlive === 'function' && host.hostAlive(sourceId, sessionId) === true, wantedKeys: listedEverywhere }));
  /* The list draws only the counts; the rest of the graph changing does not draw it again. */
  keep(depGraph.onDidChangeCounts(() => sessionList.list.schedule()));
  const depView = keep(createDepGraphView({ vscode, extensionUri: context.extensionUri, graph: depGraph, say,
    open: (target) => commands.openConversation(target), memento: context.workspaceState, rows: () => sessionList.list.rows() }));
  globalView = keep(createGlobalConversationsView({ vscode, extensionUri: context.extensionUri, registry, graph: depGraph, attention: needs, say,
    rows: () => sessionList.list.rows(), onRowsChange: (fn) => sessionList.list.onDidChange(fn),
    elsewhere: () => sessionWindows.elsewhere(registry.list().map((e) => ({ sourceId: e.id, planDir: sources.planDirOf(e.source) }))),
    open: (target) => commands.openConversation(target), openGraph: (target) => depView.show(target), memento: context.globalState }));
  /* The Resources view: what the conversation selected in the Conversations view registered, or while none is, the one
     in front (src/resources-view.js). */
  const resourceTitle = (sourceId, sessionId) => {
    const r = listed && (listed.row(sourceId, sessionId) || (sourceId === 'claude-code' ? listed.row(sourceId, String(sessionId).toLowerCase()) : null));
    const t = String((r && r.title) || sessionId).replace(/\s+/g, ' ').trim();
    return `“${t.length > 60 ? `${t.slice(0, 59)}…` : t}”`;
  };
  const resourcesView = keep(createResourcesView({ vscode, resources, trusted, say, titleOf: resourceTitle,
    workspace: () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath) }));
  resourcesView.provider.setFront(focus.sourceId, focus.sessionId);
  /* The Agent Files view, alone in its activity bar container: the skills, rules, agents, commands and prompts the
     agents read (src/agent-files-view.js). What it deletes goes to Agent Tower's trash when the window has none, which
     purgeTrash above empties. */
  try {
    keep(createAgentFilesView({ vscode, trusted, say, home: require('os').homedir(), env: process.env,
      folders: () => (vscode.workspace.workspaceFolders || []).filter((f) => f.uri && f.uri.scheme === 'file').map((f) => f.uri.fsPath),
      trashDirFor: typeof resources.trashDirFor === 'function' ? (p) => resources.trashDirFor(p) : null, trashDays: TRASH_DAYS }));
  } catch (e) { viewCheck.failed(AGENT_FILES_VIEW, e); }
  keep({ dispose: ((t) => () => clearTimeout(t))(setTimeout(() => {
    if (!closing) viewCheck.check().catch((e) => say(`views: ${(e && e.message) || e}`));
  }, Number.isFinite(opts.viewCheckMs) ? opts.viewCheckMs : VIEW_CHECK_MS)) });
  /* The conversation of the row selected in the Conversations view: a conversation's row, or a question or doing row
     under it. None for no selection, the Stopped group or the problem row, and none for a conversation the list no
     longer has, as after it was deleted, so the Resources view goes back to the one in front. */
  const chosenRow = () => {
    const el = (conversationsView.selection || [])[0];
    const c = el && el.c;
    const sourceId = c ? (c.source && c.source.id) || c.sourceId || '' : '';
    const known = !!c && conversationsTree.data.running.concat(conversationsTree.data.stopped)
      .some((x) => x.sessionId === c.sessionId && ((x.source && x.source.id) || x.sourceId || '') === sourceId);
    return known ? { sourceId, sessionId: c.sessionId } : { sourceId: '', sessionId: '' };
  };
  const followChosen = () => { const t = chosenRow(); resourcesView.provider.setChosen(t.sourceId, t.sessionId); };
  keep(conversationsView.onDidChangeSelection(followChosen));
  let attentionLists = [];
  /* The background work the conversations of this window's chat pages started that ended without finishing, from their
     events (src/supervisors/window-events.js, turn-ends.js), for the supervisors' notices while the conversation host
     does not carry them out: this window's session table has it (supervisors/window.js endedWorkOf), and so does its
     attention file, from which the window that shows a conversation's lead tells the lead of it. The sessions a
     conversation stopped itself are kept in the Claude engine's folder, which the conversation host reads too. */
  const unfinished = createEndedWork({ dir: dataDirOf('claude') });
  /* And whether their latest turn ended with an error (turn-ends.js createFailedTurns), which goes the same ways. */
  const failedTurns = createFailedTurns();
  keep(windowEvents.onEvent((x) => { unfinished.event(x.key, x.ev); failedTurns.event(x.key, x.ev); }));
  const endedWorkOf = (sourceId, sessionId) => unfinished.of(supervisorKeys.keyOf(sourceId, sessionId));
  const failedOf = (sourceId, sessionId) => failedTurns.of(supervisorKeys.keyOf(sourceId, sessionId));
  const withEnded = (sourceId, list) => list.map((c) => {
    const w = c ? endedWorkOf(sourceId, c.sessionId) : [];
    const f = c ? failedOf(sourceId, c.sessionId) : null;
    return w.length || f ? Object.assign({}, c, w.length ? { endedWork: w } : {}, f ? { failed: f } : {}) : c;
  });
  /* The sources' lists with the conversations the conversation host runs with no window showing them, which no source
     lists, taken from the session list's rows (src/unshown-runs.js). */
  const unshown = createUnshown();
  const labelOfId = (sourceId) => { const s = registry.get(sourceId); return s ? sources.labelOf(s) : sourceId; };
  const withUnshown = (lists) => unshown.lists(lists, listed ? listed.rows() : [], labelOfId);
  /* After each build, what the list counts and hides goes into this window's attention file (setNeeds), and the rows
     of conversations no window shows go into its report. */
  keep(listed.onDidChange(() => {
    needs.setNeeds({ project: listed.project().label, rows: listed.needing(), quiet: listed.quiet(), domain: ownDomain(),
      facts: listed.rows().filter((r) => r.here && !r.temp).map((r) => ({ sourceId: r.sourceId, sessionId: r.sessionId, procs: r.procs, createdAt: r.createdAt, archived: r.archived })) });
    needs.publish(withUnshown(attentionLists));
    paintConversations();
    /* The work plan view's description names the conversation by the title the list has. */
    paintPlanView();
  }));

  const listAll = async (entry, fallback) => {
    const kept = { list: fallback, askedAt: (entry.list && entry.list.lastAskedAt) || 0 };
    if (typeof sources.get(entry.source, 'listAllConversations') !== 'function') return kept;
    const askedAt = Date.now();
    try {
      const got = sources.conversations(await Promise.race([sources.call(entry.source, 'listAllConversations', [], []),
        new Promise((r) => after(() => r(null), listWait))]));
      return got ? { list: got, askedAt } : kept;
    } catch (_) { return kept; }
  };
  /* A question put after the user last wrote makes a conversation wait for them in every window, so the plan of each
     running conversation whose source gives lastUserAt is read here, whichever folder it is in. */
  const withQuestions = (sourceId, list) => list.map((c) => (c.running && c.lastUserAt > 0
    ? conversations.withPlan(c, planOf(sourceId, c.sessionId).plan) : c));
  /* The list given to a dependent extension that links to conversations (src/host.js): each source's machine-wide list
     and this window's, then the conversations the other live windows report in their attention files (reportedAway),
     each conversation once, with the title colour the user gave it in any project's session list, and `supervises: true`
     when its source lists 'supervise' in the features read on that pass. One taken from another window's report has no
     `supervises`: whether its agent can supervise is that window's to say (its work plan plugin, src/host/engine-source.js),
     not what this window's source says. Listeners hear of a change only when a conversation comes, goes, or changes its
     title, folder, colour, `supervises` or `alive` (false for one whose page is open with its program stopped). */
  const everyone = host.everyone || { wanted: () => false, set() {} };
  let everyoneKey = JSON.stringify([]);
  /* The lists from the last pass, and the key of the other windows' reports those lists were built from, so that a
     change in those reports alone is published at the next attention read (republishEveryone). */
  let everyoneLists = null, everyoneAway = '';
  const ownReport = `${windowId}.json`;
  /* What the other live windows report of the conversations they run or show, whatever project those are in, as this
     window last read their attention files: a source that gives no machine-wide list (listAllConversations) lists only
     this window's. Each conversation is filed under the id of its source here. */
  const reportedAway = () => {
    let all = [];
    try { all = needs.all(); } catch (_) { all = []; }
    const out = [];
    for (const it of all) {
      if (![...it.from].some((n) => n !== ownReport)) continue;
      const entry = registry.entry(it.sourceId);
      if (!entry) continue;
      out.push({ entry, c: { sessionId: it.sessionId, title: it.title, steward: it.steward, cwd: it.cwd, lastActiveAt: it.lastActiveAt } });
    }
    return out;
  };
  const awayKey = (away) => JSON.stringify(away.map(({ entry, c }) => [entry.id, c.sessionId, c.title, c.cwd, c.steward]));
  const publishEveryone = (gathered) => {
    const away = reportedAway();
    everyoneLists = gathered;
    everyoneAway = awayKey(away);
    const out = [], seen = new Set();
    let colors = new Map();
    try { colors = sessionStore.colorsIn(shared(sessionStore.STORE_DIR)); } catch (_) { /* listed without colours */ }
    const put = (entry, c, label, supervises) => {
      const key = entry.id + '\n' + c.sessionId;
      if (seen.has(key)) return;
      seen.add(key);
      const color = colors.get(sessionStore.storeKey(entry.id, c.sessionId));
      out.push(Object.assign({ sourceId: entry.id, label, sessionId: c.sessionId, title: c.title, steward: c.steward, cwd: c.cwd,
        lastActiveAt: c.lastActiveAt }, color ? { color } : {}, supervises ? { supervises: true } : {}, c.alive === false ? { alive: false } : {}));
    };
    for (const { entry, list, all } of gathered) {
      const label = sources.labelOf(entry.source);
      const supervises = sources.supports(entry.source, 'supervise');
      for (const c of all.concat(list)) put(entry, c, label, supervises);
    }
    for (const { entry, c } of away) {
      if (registry.has(entry)) put(entry, c, sources.labelOf(entry.source), false);
    }
    const key = JSON.stringify(out.map((c) => [c.sourceId, c.sessionId, c.title, c.cwd, c.color || '', c.supervises === true, c.alive === false]));
    everyone.set(out, key !== everyoneKey);
    everyoneKey = key;
  };
  /* After an attention read: the list rebuilt from the last pass's per-source lists, when what the other windows report
     has changed since it was made. */
  const republishEveryone = () => {
    if (closing || !everyoneLists || !everyone.wanted() || awayKey(reportedAway()) === everyoneAway) return;
    publishEveryone(everyoneLists.filter((g) => registry.has(g.entry)));
  };
  /* After each list pass: what every source lists. A source's listAllConversations() is asked only while the
     notifications or a dependent extension listening for every conversation want the whole machine; otherwise this
     window's own lists serve. Either way the result goes into this window's attention file, notifications on or off:
     the status bars of the other windows count what it reports, and whether to show a notification is decided in
     src/attention.js. */
  const publishAttention = async (pairs) => {
    const wide = notifySettings().enabled || everyone.wanted(), linking = everyone.wanted();
    const gathered = await Promise.all(pairs.map(async ({ entry, list }) => {
      const got = wide ? await listAll(entry, list) : { list, askedAt: (entry.list && entry.list.lastAskedAt) || 0 };
      return { entry, list, all: got.list, askedAt: got.askedAt };
    }));
    if (closing) return;
    if (linking) publishEveryone(gathered.filter((g) => registry.has(g.entry)));
    if (summaries.size && summaryBus.wanted()) {
      const pairs = [], seen = new Set();
      for (const { entry, list, all } of gathered) {
        for (const c of all.concat(list)) {
          const k = summaryKey(entry.id, c.sessionId);
          if (seen.has(k) || pairs.length >= MAX_COUNTED) continue;
          seen.add(k);
          pairs.push([entry.id, c.sessionId, c.title]);
        }
      }
      countedPairs = pairs;
      if (passManaged()) recheckSummaries();
    }
    attentionLists = gathered.map(({ entry, all, askedAt }) => ({ sourceId: entry.id, label: sources.labelOf(entry.source),
      conversations: withEnded(entry.id, withQuestions(entry.id, all)), askedAt }));
    needs.publish(withUnshown(attentionLists));
    needs.refresh();
    /* The work plan view's description names the conversation by the title its source's list has now. */
    paintPlanView();
  };
  const attentionTick = setInterval(() => {
    try { needs.refresh(); } catch (e) { say('attention: ' + ((e && e.message) || e)); }
    try { republishEveryone(); } catch (e) { say('conversations: ' + ((e && e.message) || e)); }
    opener.take().catch((e) => say('open: ' + ((e && e.message) || e)));
  }, Number.isFinite(opts.attentionMs) ? opts.attentionMs : 1000);
  keep({ dispose: () => clearInterval(attentionTick) });
  /* What was kept while no window had the focus is shown the moment this window gets it. */
  if (typeof vscode.window.onDidChangeWindowState === 'function') {
    keep(vscode.window.onDidChangeWindowState(() => { try { needs.refresh(); } catch (e) { say('attention: ' + ((e && e.message) || e)); } }));
  }

  /* Each source's list is asked for when it registers, when it fires onDidChangeConversations, on the tick and on a
     folder or settings change. A pass waits LIST_WAIT_MS for it and otherwise draws its previous list; a list that
     arrives later triggers one repaint from the cached lists, which asks no source. A call still outstanding is never
     abandoned: no other call goes to that source until it settles, however long it takes, and after SLOW_MS the tree
     says it is still waiting. */
  let convBusy = false, convAgain = null;
  const said = (e) => {
    const m = sources.get(e, 'message');
    if (typeof m === 'string' && m) return m;
    try { return String(e); } catch (_) { return 'it failed'; }
  };
  /* Never rejects: a failing source must not stop the other sources' lists from being drawn. */
  const listOf = (source) => {
    let answer;
    try { answer = Promise.resolve(sources.call(source, 'listConversations', [], [])); } catch (e) { answer = Promise.reject(e); }
    return answer.then((got) => {
      const problem = sources.get(got, 'problem');
      return { list: sources.conversations(got), problem: typeof problem === 'string' ? problem.slice(0, 500) : '' };
    }, (e) => ({ list: [], problem: said(e) })).catch(() => ({ list: [], problem: 'its list could not be read' }));
  };
  const listState = (entry) => entry.list
    || (entry.list = { last: null, pending: null, askNext: true, askAgain: false, repaint: false, slow: false });
  const ask = (entry) => {
    const st = listState(entry);
    if (st.pending) { st.askAgain = true; return st.pending; }
    st.askNext = false;
    st.slow = false;
    st.askedAt = Date.now();
    const asked = st.askedAt;
    let asking = null;
    const slowTimer = after(() => {
      if (st.pending !== asking || closing) return;
      st.slow = true;
      refreshConversations(false, true);
    }, slowAfter);
    asking = listOf(entry.source).then((r) => {
      cancel(slowTimer);
      if (st.pending === asking) st.pending = null;
      st.slow = false;
      if (closing || !registry.has(entry)) return r;
      st.last = r;
      st.lastAskedAt = asked;
      /* No sooner than the debounce after this list was asked for: a source that reports a change from inside every
         list it gives would otherwise be listed again the moment each list settles, for as long as the window is open.
         A list that took longer than that is followed at once. */
      if (st.askAgain) {
        st.askAgain = false; st.repaint = false; st.askNext = true;
        const left = soon - (Date.now() - st.askedAt);
        if (left > 0) convAfter(left); else refreshConversations(false);
      }
      else if (st.repaint) { st.repaint = false; refreshConversations(false, true); }
      return r;
    });
    st.pending = asking;
    return asking;
  };
  const listFor = (entry, cachedOnly) => {
    const st = listState(entry);
    if (cachedOnly || !st.askNext || st.pending) {
      if (st.pending && !cachedOnly) st.repaint = true;
      return Promise.resolve(st.last || EMPTY_LIST);
    }
    const asking = ask(entry);
    return new Promise((resolve) => {
      let done = false;
      const timer = after(() => { if (done) return; done = true; st.repaint = true; resolve(st.last || EMPTY_LIST); }, listWait);
      asking.then((r) => { if (done) return; done = true; cancel(timer); resolve(r); });
    });
  };
  const askAll = () => { for (const entry of registry.list()) listState(entry).askNext = true; };
  const rowIcons = new Map(), rowIconUris = new Map();
  const iconUri = (f) => { if (!rowIconUris.has(f)) rowIconUris.set(f, vscode.Uri.file(f)); return rowIconUris.get(f); };
  const iconsDir = () => path.join(context.globalStorageUri.fsPath, 'conversation-icons');
  /* A row's logo with the dot of its activity, drawn into a file of its own (src/sourceicons.js). */
  const logoIcon = (source, activity) => {
    if (!trusted()) return undefined;
    const logo = sources.logoOf(source);
    if (!logo) return undefined;
    const files = sourceIcons.iconsFor(logo, activity, iconsDir(), rowIcons);
    if (!files) return undefined;
    return { light: iconUri(files.light), dark: iconUri(files.dark) };
  };
  const refreshConversations = async (askAgain, cachedOnly = false) => {
    if (closing) return;
    if (askAgain) askAll();
    if (convBusy) { convAgain = convAgain === null ? !!cachedOnly : convAgain && !!cachedOnly; return; }
    convBusy = true;
    try {
      if (!conversationsOn()) {
        conversationsTree.set(NO_CONVERSATIONS, '', conversationsLang());
        followChosen();
        paintConversations();
        /* With the view off, the notifications and the session list read plans, so this is a pass too: plans read in
           neither it nor the one before are let go. */
        pass++;
        const asked = registry.list();
        const got = await Promise.all(asked.map((entry) => listFor(entry, cachedOnly)));
        if (!closing) await publishAttention(asked.map((entry, i) => ({ entry, list: got[i].list })).filter((x) => registry.has(x.entry)));
        letGo();
        return;
      }
      const asked = registry.list();
      const got = await Promise.all(asked.map((entry) => listFor(entry, cachedOnly)));
      if (closing) return;
      publishAttention(asked.map((entry, i) => ({ entry, list: got[i].list })).filter((x) => registry.has(x.entry)))
        .catch((e) => say('attention: ' + ((e && e.message) || e)));
      const roots = (vscode.workspace.workspaceFolders || []).map((f) => f.uri.fsPath);
      const lists = [], problems = [];
      const inFolder = folderTestFor(roots);
      asked.forEach((entry, i) => {
        if (!registry.has(entry)) return;
        lists.push({ sourceId: entry.id, conversations: got[i].list });
        if (got[i].problem) problems.push([entry.source, got[i].problem]);
        if (listState(entry).slow) problems.push([entry.source, `it has not listed its conversations for ${Math.round(slowAfter / 1000)} seconds; still waiting`]);
      });
      const several = registry.size > 1;
      pass++;
      const data = conversations.assemble({ lists, folders: roots, planOf, modified: planMtime, inFolder });
      letGo();
      for (const c of data.running.concat(data.stopped)) {
        const source = registry.get(c.sourceId);
        c.source = { id: c.sourceId, label: sources.labelOf(source) || c.sourceId };
        c.briefs = sources.supports(source, 'brief');
        /* A conversation a scheduled task will send to has the alarm clock at its row's end (src/conversations-view.js). */
        if (alarms && alarms.has(c.sourceId, c.sessionId) === true) {
          c.alarm = true;
          const words = typeof alarms.wordsOf === 'function' ? alarms.wordsOf(c.sourceId, c.sessionId) : '';
          if (words) c.alarmWords = words;
        }
        /* A row has its source's icon of its state, the letter icon its tab and its session list row have
           (src/conversations-view.js rowIcon): a supervisor's always, with its supervisor's icon, any other with more
           than one source registered. With more than one source, a row of a source that gives no such icons has its
           logo with its dot. */
        const own = c.steward || several ? rowIcon(sources.rowIconsOf(source), c, iconUri) : undefined;
        if (own) c.icon = own;
        else if (several) { try { const icon = logoIcon(source, c.dot || ''); if (icon) c.icon = icon; } catch (_) { /* the row keeps the plain dot */ } }
      }
      const problem = problems.map(([source, what]) => (several ? sources.labelOf(source) + ': ' + what : what)).join('\n');
      conversationsTree.set(data, problem, conversationsLang());
      followChosen();
      answerView.setLanguage(conversationsLang());
      /* The question on screen is only as good as the last pass: the row it is on may have been reworded, finished, or
         its conversation stopped. */
      answerView.revise((key) => questionNow(data, key));
      answerView.prune((key) => questionNow(data, key));
      answerView.reviseBrief((key) => briefNow(data, key));
      if (courier) courier.recall((sent) => stillAsked(data, sent.target));
      paintConversations();
    } catch (e) {
      say('conversations: ' + ((e && e.message) || e));
    } finally {
      convBusy = false;
      if (convAgain !== null && !closing) { const cached = convAgain; convAgain = null; refreshConversations(false, cached); }
    }
  };

  /* The question named `key` as the latest list has it, or null when no row is asking it any more. A question the
     Answer view was given whose conversation the list leaves out is read from its plan, and stays open to an answer
     while its row still asks it. */
  const questionNow = (data, key) => {
    for (const c of data.running.concat(data.stopped)) {
      for (const q of c.questions) if (questionKey(c.sourceId, c.sessionId, q.row) === key) return questionOf(c, q);
    }
    const aside = asideQuestions.get(key);
    if (!aside) return null;
    const c = conversationOf(aside.sourceId, aside.sessionId, aside);
    const q = c && c.questions.find((x) => x.row === aside.row);
    return q ? questionOf(c, q) : null;
  };

  /* The last 50 questions given to the Answer view, by key, each with the title and folder its conversation had
     then. */
  const asideQuestions = new Map();
  const remember = (q) => {
    const key = questionKey(q.sourceId, q.sessionId, q.row);
    const open = q.open || {};
    asideQuestions.delete(key);
    asideQuestions.set(key, { sourceId: q.sourceId, sessionId: q.sessionId, row: q.row,
      title: String(open.title || q.conversation || ''), cwd: String(open.cwd || '') });
    while (asideQuestions.size > 50) asideQuestions.delete(asideQuestions.keys().next().value);
  };
  /*
   * One conversation in the shape the Conversations view gives it, with its questions and `doing` rows, from its plan
   * as it is now and its source's last list. The list alone will not do for a plan bar: it may be older than the plan,
   * or leave the conversation out for being outside this window's folders. A conversation its source has not listed
   * counts as not running, under the title and folder in `known` when given. Null when the source is not registered.
   */
  const listedBy = (entry, sessionId) => {
    const st = listState(entry);
    return ((st.last && st.last.list) || []).find((x) => x.sessionId === sessionId) || null;
  };
  const conversationOf = (sourceId, sessionId, known = {}) => {
    const entry = registry.entry(sourceId);
    if (!entry) return null;
    const raw = listedBy(entry, sessionId) || { sessionId, cwd: known.cwd || '', title: known.title || '', state: 'idle', running: false };
    const { plan, file } = planOf(sourceId, sessionId);
    return Object.assign(conversations.entry(raw, plan, !!file), { sourceId });
  };

  /* A conversation that a plan row waits for (`awaits` in src/workplan.js), as this window's sources list it now:
     { title, doing }, or null when none of them lists it. */
  const waitedFor = (sourceId, sessionId) => {
    const entry = registry.entry(sourceId);
    const listed = entry ? listedBy(entry, sessionId) : null;
    if (!listed) return null;
    const { plan } = planOf(sourceId, sessionId);
    return { title: String(listed.title || ''), doing: plan && !plan.error ? doingTitles(plan.nodes) : [] };
  };

  /* The conversation whose brief is named `key`, as the latest list has it, or null when it is not in the list. */
  const briefNow = (data, key) => {
    const c = data.running.concat(data.stopped).find((x) => briefKey(x.sourceId, x.sessionId) === key);
    return c ? briefOf(c) : null;
  };

  /*
   * Whether the row an answer was written for still asks what it was answering. True whenever the latest pass cannot
   * tell: its conversation is not in the list (a source whose list failed this pass) or its plan did not parse.
   */
  const stillAsked = (data, target) => {
    if (!target) return true;
    const c = data.running.concat(data.stopped).find((x) => x.sourceId === target.sourceId && x.sessionId === target.sessionId);
    if (!c || !c.hasPlan) return true;
    const q = c.questions.find((x) => x.row === target.row);
    return !!q && (q.question || '') === target.question;
  };

  /* Each registered source's watchPlans (attach, below), which follows its plan folder when the folder moves. */
  const planWatches = new Map();
  /*
   * `touched` is the [sourceId, sessionId] of each plan file that changed, or null when the change could be anywhere.
   * The window's tick passes an empty list, because the session list has its own timer, and its refresh reads each plan
   * through planOf. Each pass first has every source's plan folder watched where the source keeps it now (attach, below).
   */
  const refreshPlans = (touched = null) => {
    if (closing) return;
    for (const rewatch of [...planWatches.values()]) { try { rewatch(); } catch (e) { say('work plan watcher: ' + ((e && e.message) || e)); } }
    workplan.setTimeZone(readerZone());
    const moved = workplan.setFocus(focus.sessionId, focus.sourceId);
    sayFront();
    conversationsTree.setFront(focus.sourceId, focus.sessionId);
    /* The registration is read again on each pass, as a conversation registers without changing its plan. */
    if (resourcesView && !resourcesView.provider.setFront(focus.sourceId, focus.sessionId)) resourcesView.provider.refresh().catch(() => {});
    paintPlanView();
    if (workplan.refresh() || moved) paintBadge();
    recheckSummaries();
    refreshConversations(false);
    /* A question added to or answered in a plan can change the list's dots. */
    if (listed && (!touched || touched.some(([sourceId, sessionId]) => listed.has(sourceId, sessionId)))) listed.schedule(0);
  };

  /*
   * ── Plan summaries (planSummary in docs/protocol.md) ──
   *
   * Whenever the plans are read again (a plan folder changed, the tick, a source registered or went) and something
   * listens, each summary asked for is worked out again from the same cached parse, and a listener hears
   * { sourceId, sessionId } for each that changed.
   */
  const summaryBus = host.planSummaries || { wanted: () => false, fire() {} };
  const summaries = new Map();
  /* stewardsOf() may name an OpenCode conversation by its other id (src/source-ids.js); the key uses the registered
     one. */
  const summaryKey = (sourceId, sessionId) => { const e = registry.entry(sourceId); return keyOf(e ? e.id : sourceId) + '/' + keyOf(sessionId); };
  const keyOf = (v) => sources.keyPart(v);
  const stewardsFor = (sourceId, sessionId) => {
    try { return typeof host.stewardsOf === 'function' ? host.stewardsOf(sourceId, sessionId) : []; } catch (e) { say('supervisors: ' + ((e && e.message) || e)); return []; }
  };
  const listedFor = (sourceId, sessionId) => {
    try { return typeof host.managedBy === 'function' ? host.managedBy(sourceId, sessionId) : null; } catch (e) { say('supervisors: ' + ((e && e.message) || e)); return null; }
  };
  const openFor = (sourceId, sessionId) => {
    try { return typeof host.shownAnywhere === 'function' && host.shownAnywhere(sourceId, sessionId) === true; } catch (_) { return false; }
  };
  let managed = new Map(), countedPairs = [];
  const passManaged = () => {
    const next = supervisorLabel.managedFromPass(countedPairs, stewardsFor, summaryKey);
    const changed = next.size !== managed.size || [...next].some(([k, m]) => JSON.stringify(m) !== JSON.stringify(managed.get(k)));
    managed = next;
    return changed;
  };
  const managedNow = (sourceId, sessionId) => {
    const listed = listedFor(sourceId, sessionId);
    if (listed) return listed;
    const m = managed.get(summaryKey(sourceId, sessionId));
    const withOpen = (list) => list.map((c) => Object.assign({}, c, { open: openFor(c.sourceId, c.sessionId) }));
    return m ? { leads: withOpen(m.leads), observes: withOpen(m.observes) } : null;
  };
  /* A conversation with no plan to count still has its supervisors drawn (planSummary.unplanned): who leads it, or what
     it leads, shows on its page whether or not it keeps a plan. */
  const summaryNow = (sourceId, sessionId) => {
    if (!registry.get(sourceId)) return null;
    const s = planSummary.summarize(planOf(sourceId, sessionId).plan, { waitedFor });
    const sup = supervisorLabel.summaryPart(stewardsFor(sourceId, sessionId), managedNow(sourceId, sessionId), { sourceId, sessionId });
    if (!sup) return s;
    return Object.assign({}, s || planSummary.unplanned(), { supervisors: sup });
  };
  const freeze = (v) => {
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) freeze(v[k]); Object.freeze(v); }
    return v;
  };
  const summaryFor = (sourceId, sessionId) => {
    if (closing || !sources.usableId(sourceId) || !sources.usableId(sessionId)) return null;
    const now = summaryNow(sourceId, sessionId);
    const key = summaryKey(sourceId, sessionId);
    summaries.delete(key);
    summaries.set(key, { sourceId, sessionId, last: now, file: planFileFor(sourceId, sessionId) });
    while (summaries.size > MAX_SUMMARIES) summaries.delete(summaries.keys().next().value);
    return now ? freeze(JSON.parse(JSON.stringify(now))) : null;
  };
  if (typeof host.onStewards === 'function') {
    keep(host.onStewards(() => {
      if (closing) return;
      passManaged();
      recheckSummaries();
      if (listed) listed.schedule();
    }));
  }
  function recheckSummaries() {
    if (closing || !summaries.size || !summaryBus.wanted()) return;
    for (const s of summaries.values()) {
      s.file = planFileFor(s.sourceId, s.sessionId);
      let now = null;
      try { now = summaryNow(s.sourceId, s.sessionId); } catch (e) { say('plan summary: ' + ((e && e.message) || e)); continue; }
      if (planSummary.same(now, s.last)) continue;
      s.last = now;
      summaryBus.fire(Object.freeze({ sourceId: s.sourceId, sessionId: s.sessionId }));
    }
  }
  /*
   * One write of one plan file arrives as several create and change events, and a source that keeps its conversation
   * list current can fire onDidChangeConversations as fast as it likes. Each pass reads the plan file of every
   * conversation of this workspace, on the extension host thread the Claude Code and Codex panels share, so the events
   * are gathered up first and the work is done once.
   */
  const soon = Number.isFinite(opts.debounceMs) ? opts.debounceMs : DEBOUNCE_MS;
  let plansTimer = 0, convTimer = 0;
  /* The plans the gathered events were about, for refreshPlans; null once one of them named no file. */
  let plansTouched = [];
  const plansSoon = (pair) => {
    if (closing) return;
    if (!pair) plansTouched = null;
    else if (plansTouched) plansTouched.push(pair);
    if (plansTimer) return;
    plansTimer = setTimeout(() => { plansTimer = 0; const touched = plansTouched; plansTouched = []; refreshPlans(touched); }, soon);
  };
  const convAfter = (ms) => {
    if (closing || convTimer) return;
    convTimer = setTimeout(() => { convTimer = 0; refreshConversations(false); }, ms);
  };
  const convSoon = () => convAfter(soon);

  /* ── Answers ── */
  const answersDir = () => path.join(opts.home || sharedHome(), 'answers');
  /* The record of the answers sent from the Answer view of every window (src/answer-log.js). It is kept in its folder
     from when the answers folder is, and read again while a question is on screen: when the folder changes, and on the
     answers folder's poll in case that goes unseen. */
  const answerLogDir = () => path.join(opts.home || sharedHome(), answerLogs.DIR);
  const answerLog = new answerLogs.AnswerLog({ windowId, say: (l) => say('answer record: ' + l) });
  let logWatch = null, logSoon = 0;
  const readLog = () => {
    if (closing || !trusted() || !answerView.wantsLog()) return;
    try { if (answerLog.read()) answerView.logChanged(); } catch (e) { say('answer record: ' + ((e && e.message) || e)); }
  };
  const dropLogWatch = () => {
    if (!logWatch) return;
    try { logWatch.close(); } catch (_) { /* closed already */ }
    logWatch = null;
  };
  const watchLog = () => {
    dropLogWatch();
    try {
      const w = fs.watch(answerLogDir(), () => {
        if (logSoon || closing) return;
        logSoon = setTimeout(() => { logSoon = 0; readLog(); }, 50);
      });
      logWatch = w;
      w.on('error', () => { if (logWatch === w) dropLogWatch(); });
    } catch (e) { say('answer record folder: ' + ((e && e.message) || e)); }
  };
  const localClock = (ms) => {
    const zone = readerZone() || undefined;
    try { return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }); }
    catch (_) { return new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  };
  const answerView = new AnswerView({
    age: (since) => ageSince(since),
    clock: localClock,
    open: (target) => commands.openConversation(target),
    onTimeZone: (zone) => {
      if (!zone || !context.globalState || context.globalState.get(ZONE_KEY, '') === zone) return;
      Promise.resolve(context.globalState.update(ZONE_KEY, zone)).catch(() => {});
      if (workplan.setTimeZone(zone)) workplan.refresh();
    },
    send: (q, text) => {
      if (!trusted()) { answerView.setRestricted(true); return; }
      if (!q.running && !canTake(q.sourceId, q.sessionId)) { answerStopped(q, text).catch((e) => say('answer: ' + ((e && e.message) || e))); return; }
      sendAnswer(q, text);
    },
    log: answerLog,
  });
  const sendAnswer = (q, text, ticket) => {
    try {
      const c = courierNow();
      if (!c) throw new Error('no answer folder');
      const body = answers.message(q.row, q.question, text);
      if (ticket === undefined) ticket = answerView.begin(q.key);
      else answerView.setState(q.key, { kind: 'waiting' }, ticket);
      const target = { sourceId: q.sourceId, sessionId: q.sessionId, row: q.row, question: q.question || '' };
      c.send({ sourceId: q.sourceId, sessionId: q.sessionId, row: q.row, text: body }, { key: q.key, ticket, target });
    } catch (e) {
      say('answer: ' + ((e && e.message) || e));
      Promise.resolve(vscode.env.clipboard.writeText(answers.message(q.row, q.question, text))).catch(() => {});
      answerView.setState(q.key, { kind: 'error' }, ticket);
    }
  };
  const nobodyOpens = (q, again = 'send the answer again') => {
    const labels = listed ? listed.listedElsewhere(q.sourceId, q.sessionId) : [];
    if (labels.length) {
      return `the VS Code window of ${labels.map((l) => `"${l}"`).join(', ')} lists it but did not answer; it may run an older Agent Tower, `
        + `so reload that window and ${again}`;
    }
    return `no VS Code window on this machine has its project open; open the folder it was started in, then ${again}`;
  };
  const answerStopped = async (q, text) => {
    const ticket = answerView.begin(q.key, 'opening');
    const row = { title: String((q.open && q.open.title) || q.conversation || ''), cwd: String((q.open && q.open.cwd) || '') };
    let r;
    try {
      if (opensForAnswer(q.sourceId, q.sessionId)) r = await readyHere(q.sourceId, q.sessionId, row);
      else {
        const got = await opener.prepareElsewhere(Object.assign({ sourceId: q.sourceId, sessionId: q.sessionId }, row));
        r = got.taken ? got : { ready: false, reason: nobodyOpens(q) };
      }
    } catch (e) { r = { ready: false, reason: String((e && e.message) || e).slice(0, 200) }; }
    if (closing) return;
    /* The row asks something else now: the answer is dropped, not sent and not copied. */
    if (!answerView.holds(q.key, ticket)) { answerView.record(ticket, { kind: 'notReceived', reason: 'its row asked something else', copied: false }); return; }
    if (r.ready) {
      const now = questionNow(conversationsTree.data, q.key);
      if (!now || (now.question || '') !== (q.question || '')) r = { ready: false, reason: 'its row stopped asking that question while the conversation was opening' };
    }
    say(`answer to ${q.sourceId}/${q.sessionId} row ${q.row}: ${r.ready ? 'opened, sending' : 'not sent (' + r.reason + ')'}`);
    if (r.ready) { sendAnswer(q, text, ticket); return; }
    Promise.resolve(vscode.env.clipboard.writeText(answers.message(q.row, q.question, text))).catch(() => {});
    answerView.setState(q.key, { kind: 'notReceived', reason: r.reason }, ticket);
  };
  answerView.setLanguage(conversationsLang());
  answerView.setRestricted(!trusted());
  keep(vscode.window.registerWebviewViewProvider('agentTower.answer', answerView, { webviewOptions: { retainContextWhenHidden: true } }));

  /* Created only once a source is registered and the window is trusted, which is also when the folder is made. */
  let courier = null, answersWatch = null, answersSoon = 0, answersPoll = 0;
  /* deliver() calls waiting for their outcome. */
  const deliveries = new Set();
  const answerPollMs = Number.isFinite(opts.answerPollMs) ? opts.answerPollMs : ANSWER_POLL_MS;
  const delivery = answers.throughSources((id) => registry.get(id),
    { typed: (text) => require('./supervisors/typed').noteTyped(path.join(opts.home || sharedHome(), 'supervisors'), text) });
  const pumpSoon = () => {
    if (answersSoon || !courier) return;
    answersSoon = setTimeout(() => {
      answersSoon = 0;
      try { if (courier) courier.pump(); } catch (e) { say('answer: ' + ((e && e.message) || e)); }
    }, 50);
  };
  /* Whether any registered source could take an answer at all. canDeliver() needs a conversation to ask about, so this
     is as close as this window can get without one: no source that can be handed an answer, nothing to poll for. */
  const mayDeliver = () => {
    for (const s of registry.all()) if (typeof sources.get(s, 'deliverAnswer') === 'function') return true;
    return false;
  };
  const dropWatch = () => {
    if (!answersWatch) return;
    try { answersWatch.close(); } catch (_) { /* closed already */ }
    answersWatch = null;
  };
  const watchAnswers = (dir) => {
    dropWatch();
    try {
      const w = fs.watch(dir, pumpSoon);
      answersWatch = w;
      /* A watcher that errors is gone for good; the poll makes a new one. */
      w.on('error', () => { if (answersWatch === w) dropWatch(); });
    } catch (e) { say('answer folder: ' + ((e && e.message) || e)); }
  };
  const pollAnswers = () => {
    if (closing || !courier) return;
    if (!answersWatch) {
      try { require('./files').privateDir(answersDir()); } catch (_) { /* tried again next time */ }
      watchAnswers(answersDir());
    }
    try { courier.pump(); } catch (e) { say('answer: ' + ((e && e.message) || e)); }
    if (!logWatch) {
      try { require('./files').privateDir(answerLogDir()); } catch (_) { /* tried again next time */ }
      watchLog();
    }
    readLog();
  };
  /* The interval also runs while a deliver() call waits, so that a watcher that stopped working cannot hold its
     outcome back until the last check. */
  const tuneAnswerPoll = () => {
    const want = !!courier && !closing && (mayDeliver() || deliveries.size > 0);
    if (want && !answersPoll) answersPoll = setInterval(pollAnswers, answerPollMs);
    else if (!want && answersPoll) { clearInterval(answersPoll); answersPoll = 0; }
  };
  const courierNow = () => {
    if (courier) return courier;
    if (closing || !trusted() || !registry.size) return null;
    const dir = answersDir();
    courier = new answers.Courier({
      dir,
      canShow: delivery.canShow,
      hand: delivery.hand,
      claiming: () => trusted() && !closing,
      finish: (sent, result) => {
        if (sent.delivery) { sent.delivery.resolve(result); return; }
        /* The window is closing: nothing is shown or copied, and the record keeps what became of it. */
        if (result.closing) { answerView.record(sent.ticket, { kind: result.outcome, reason: result.reason || '', copied: false }); return; }
        /* One taken back because its row asks something else is not shown in the view, which has moved on to the new
           question with the draft still in the box, so nothing is put on the clipboard behind the reader's back. */
        if (result.outcome === 'notReceived' && !result.recalled) Promise.resolve(vscode.env.clipboard.writeText(sent.text)).catch(() => {});
        answerView.setState(sent.key, { kind: result.outcome, reason: result.reason || '', ...(result.recalled ? { copied: false } : {}) }, sent.ticket);
        say(`answer ${sent.id}: ${result.outcome}${result.reason ? ' (' + result.reason + ')' : ''}`);
      },
    });
    try {
      require('./files').privateDir(dir);
      courier.sweep();
      watchAnswers(dir);
    } catch (e) { say('answer folder: ' + ((e && e.message) || e)); }
    try {
      answerLog.open(answerLogDir());
      watchLog();
      readLog();
    } catch (e) { say('answer record folder: ' + ((e && e.message) || e)); }
    tuneAnswerPoll();
    return courier;
  };
  /*
   * A message from a dependent extension into a conversation (deliver in docs/protocol.md). Never rejects.
   */
  /*
   * answerDraft({ sourceId, sessionId, row, text, from }) (docs/protocol.md): a supervisor's suggested answer to the
   * question on that row becomes its draft in this window's Answer view, which opens on that question. Nothing is sent.
   */
  const answerDraft = async (target) => {
    const end = (outcome, reason) => Object.freeze({ outcome, reason: reason || '' });
    try {
      const sourceId = sources.get(target, 'sourceId'), sessionId = sources.get(target, 'sessionId');
      const row = sources.get(target, 'row'), text = sources.get(target, 'text'), from = sources.get(target, 'from');
      if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) return end('notReceived', 'the target has no usable sourceId and sessionId');
      if (typeof row !== 'string' || !/^\d+(\.\d+)*$/.test(row)) return end('notReceived', 'the row must be a number such as 3 or 2.1');
      if (typeof text !== 'string' || !text.trim() || text.length > answers.MAX_MESSAGE) {
        return end('notReceived', `there is no text, or it is longer than ${answers.MAX_MESSAGE} characters`);
      }
      if (closing) return end('notReceived', 'this window is closing');
      if (!trusted()) return end('notReceived', 'Agent Tower takes no answers in Restricted Mode');
      const entry = registry.entry(sourceId);
      if (!entry) return end('notAsked', 'no extension in this window lists that conversation');
      if (!listedBy(entry, sessionId)) await Promise.race([ask(entry), new Promise((r) => after(r, listWait))]).catch(() => {});
      const c = conversationOf(sourceId, sessionId);
      const q = c && c.questions.find((x) => x.row === row);
      if (!q) return end('notAsked', `row ${row} of that conversation's plan is not waiting for the user's answer`);
      const question = questionOf(c, q);
      remember(question);
      const r = answerView.suggest(question, text, typeof from === 'string' ? from.slice(0, 200) : '');
      if (r.outcome === 'drafted') answerView.show(question);
      say(`suggested answer for row ${row} of ${sourceId}/${sessionId}: ${r.outcome}${r.reason ? ' (' + r.reason + ')' : ''}`);
      return end(r.outcome, r.reason);
    } catch (e) {
      return end('notReceived', String((e && e.message) || e).slice(0, 200));
    }
  };

  const deliver = (target, { message = false } = {}) => new Promise((resolve) => {
    const end = (outcome, reason) => resolve(Object.freeze({ outcome, reason: reason || '' }));
    try {
      const sourceId = sources.get(target, 'sourceId'), sessionId = sources.get(target, 'sessionId'), text = sources.get(target, 'text');
      if (!sources.usableId(sourceId) || !sources.usableId(sessionId)) { end('notReceived', 'the target has no usable sourceId and sessionId'); return; }
      if (typeof text !== 'string' || !text.trim() || text.length > answers.MAX_MESSAGE) {
        end('notReceived', `there is no text, or it is longer than ${answers.MAX_MESSAGE} characters`);
        return;
      }
      if (closing) { end('notReceived', 'this window is closing'); return; }
      if (!trusted()) { end('notReceived', 'Agent Tower sends nothing in Restricted Mode'); return; }
      /* A temporary conversation whose tab closed is done with: nothing wakes it until the user keeps it. */
      if (closedTemp(sourceId, sessionId)) { end('notReceived', tempWords.REFUSED); return; }
      const c = courierNow();
      if (!c) { end('notReceived', 'the answers folder cannot be used in this window'); return; }
      const pending = {
        resolve: (r) => {
          if (!deliveries.delete(pending)) return;
          tuneAnswerPoll();
          const o = answers.deliveryOutcome(r);
          say(`message for ${sourceId}: ${o.outcome}${o.reason ? ' (' + o.reason + ')' : ''}`);
          end(o.outcome, o.reason);
        },
      };
      deliveries.add(pending);
      try { c.send(Object.assign({ sourceId, sessionId, text }, message ? { message: true } : {}), { delivery: pending }); }
      catch (e) {
        deliveries.delete(pending);
        end('notReceived', 'the message could not be written: ' + String((e && e.message) || e).slice(0, 160));
        return;
      }
      tuneAnswerPoll();
    } catch (e) {
      end('notReceived', String((e && e.message) || e).slice(0, 200));
    }
  });

  /* ── Messages between conversations (src/messages.js) ── */
  /* Made once the window is trusted and a source that lists 'messages' is registered. While both hold, the folder is
     read when it changes and every MESSAGE_POLL_MS. */
  let mailbox = null, mailWatch = null, mailPoll = 0, mailSoon = 0;
  const mailPollMs = Number.isFinite(opts.messagePollMs) ? opts.messagePollMs : MESSAGE_POLL_MS;
  const mailHome = () => opts.home || sharedHome();
  const maxPerTenMinutes = () => {
    const v = cfg().get('messages.maxPerTenMinutes', messages.DEFAULT_MAX);
    return Number.isInteger(v) && v >= 0 && v <= messages.MAX_LIMIT ? v : messages.DEFAULT_MAX;
  };
  const takesMessages = () => registry.all().some((s) => sources.supports(s, 'messages'));
  /* Every conversation this window knows of on this machine: its sources' lists, the machine-wide ones among them, and
     what every window writes in its attention file. `open` when a window shows it. */
  const messageIndex = () => {
    const out = new Map();
    const add = (sourceId, label, c, here) => {
      const key = keyOfPair({ sourceId, sessionId: c.sessionId });
      const it = out.get(key) || { sourceId, sessionId: c.sessionId, title: '', label: '', open: false, running: false, lastActiveAt: 0 };
      if (!it.title && typeof c.title === 'string') it.title = c.title;
      if (!it.label && label) it.label = label;
      it.open = it.open || here === true;
      it.running = it.running || c.running !== false;
      it.lastActiveAt = Math.max(it.lastActiveAt, Number(c.lastActiveAt) || 0);
      out.set(key, it);
    };
    for (const l of attentionLists) for (const c of l.conversations || []) add(l.sourceId, l.label, c, false);
    for (const entry of registry.list()) for (const c of (listState(entry).last || EMPTY_LIST).list) add(entry.id, sources.labelOf(entry.source), c, false);
    for (const it of needs.all()) add(it.sourceId, it.source, it, it.here);
    for (const it of out.values()) if (!it.open && showsHere(it.sourceId, it.sessionId)) it.open = true;
    return [...out.values()];
  };
  /* While the conversation host carries the messages out (src/agent-host/owner.js), this window takes none. */
  const hostTakesMail = () => { try { const o = require('./agent-host/owner'); return !!o.holder(o.fileOf(mailHome())); } catch (_) { return false; } };
  const pumpMail = () => { try { if (mailbox) mailbox.pump(); } catch (e) { say('message: ' + ((e && e.message) || e)); } };
  const mailSoonly = () => {
    if (mailSoon || !mailbox) return;
    mailSoon = setTimeout(() => { mailSoon = 0; pumpMail(); }, 50);
  };
  const dropMailWatch = () => { if (!mailWatch) return; try { mailWatch.close(); } catch (_) { /* closed already */ } mailWatch = null; };
  const watchMail = () => {
    dropMailWatch();
    try {
      const w = fs.watch(mailbox.dir, mailSoonly);
      mailWatch = w;
      w.on('error', () => { if (mailWatch === w) dropMailWatch(); });
    } catch (e) { say('messages folder: ' + ((e && e.message) || e)); }
  };
  const sayMax = () => {
    if (!mailbox) return;
    messages.writeMax(mailHome(), maxPerTenMinutes()).catch((e) => say('messages: the limit could not be written: ' + ((e && e.message) || e)));
  };
  const tuneMail = () => {
    const want = !closing && trusted() && takesMessages();
    if (want && !mailbox) {
      mailbox = messages.createMessages({ home: mailHome(), registry, deliver: (t) => deliver(t, { message: true }), index: messageIndex,
        showsSender: showsHere, max: maxPerTenMinutes, claiming: () => trusted() && !closing && !hostTakesMail(), say,
        claimLaterMs: opts.messageClaimLaterMs, verifyMs: opts.messageVerifyMs, countNow: opts.messageNow });
      try { privateDir(mailbox.dir); mailbox.sweep(); } catch (e) { say('messages folder: ' + ((e && e.message) || e)); }
      sayMax();
    }
    if (want && !mailPoll) {
      mailPoll = setInterval(() => {
        if (!mailWatch && mailbox) { try { privateDir(mailbox.dir); } catch (_) { /* tried again next time */ } watchMail(); }
        pumpMail();
      }, mailPollMs);
      if (mailbox) { watchMail(); pumpMail(); }
    } else if (!want && mailPoll) { clearInterval(mailPoll); mailPoll = 0; dropMailWatch(); }
  };

  /* ── Which conversation is in front ── */
  /* Focus can change inside another extension's message handler, so the redraw is deferred to read no file there.
     `focus` is updated at once, so the deferred redraw shows the latest signal. */
  let drawTimer = 0;
  const drawFocus = () => {
    if (closing) return;
    paintPlanView();
    conversationsTree.setFront(focus.sourceId, focus.sessionId);
    if (resourcesView) resourcesView.provider.setFront(focus.sourceId, focus.sessionId);
    const moved = workplan.setFocus(focus.sessionId, focus.sourceId);
    sayFront();
    if (!moved) return;
    workplan.refresh();
    paintBadge();
  };
  const showFocus = () => {
    if (closing || drawTimer) return;
    drawTimer = setTimeout(() => { drawTimer = 0; drawFocus(); }, 0);
  };
  const claimTab = (again) => {
    const groups = vscode.window.tabGroups;
    const group = groups && groups.activeTabGroup;
    if (focus.claim(group ? group.activeTab : undefined, registry.list(), again)) showFocus();
  };
  {
    const groups = vscode.window.tabGroups;
    for (const name of ['onDidChangeTabs', 'onDidChangeTabGroups']) {
      if (groups && typeof groups[name] === 'function') keep(groups[name](() => claimTab(false)));
    }
  }

  /* ── Sources coming and going ── */
  const changed = (e) => {
    /* A source that registers late is offered the tab already in front even when another source has the focus: that
       tab may be its own, opened before its extension had finished starting, and nothing else would offer it again
       until the reader switched tabs and back. */
    let again = !focus.sourceId || !!e.added;
    if (e.removed && focus.drop(e.removed)) { showFocus(); again = true; }
    if (again) claimTab(true);
    if (e.added) listState(e.entry).askNext = true;
    paintPlanView();
    recheckSummaries();
    refreshConversations(false);
    if (e.added) { courierNow(); pumpSoon(); }
    tuneAnswerPoll();
    tuneMail();
  };
  const attach = (entry) => {
    const { id, source } = entry;
    const hold = (d) => { if (d) entry.subs.push(d); };
    /* A focus report is taken a moment later, and only if the source still says that conversation is in front: the
       report can describe a moment that has already passed. */
    hold(sources.listen(source, 'onDidFocus', (e) => {
      if (!registry.has(entry)) return;
      const sessionId = sources.get(e, 'sessionId');
      if (sessionId !== undefined && sessionId !== '' && !sources.usableId(sessionId)) return;
      /* The tab in front is offered round again first. A source fires this when a tab that answered '' has a
         conversation at last, and there may be no tab event to go with it. The report is taken after, so a source
         reporting a conversation of its own that is not in a tab still has the last word. */
      claimTab(true);
      const mine = focus.mark();
      after(() => {
        if (closing || !registry.has(entry)) return;
        /* The reader has switched tabs since this report was made, and that is the later signal. */
        if (focus.newerThan(mine)) return;
        if (sessionId && typeof sources.get(source, 'isFocused') === 'function'
          && sources.call(source, 'isFocused', [sessionId], false) !== true) return;
        if (focus.report(id, sessionId || '')) showFocus();
      }, 0);
      /* A conversation coming to the front is the usual reason this window can now deliver an answer that arrived
         while it could not. */
      pumpSoon();
    }));
    hold(sources.listen(source, 'onDidChangeConversations', () => {
      if (!registry.has(entry)) return;
      const st = listState(entry);
      if (st.pending) st.askAgain = true; else st.askNext = true;
      const moved = planPathMoved(id);
      const rewatch = planWatches.get(entry);
      if (rewatch && rewatch()) plansSoon(null);
      else if (moved) plansSoon(moved);
      convSoon();
      pumpSoon();
    }));
    hold(sources.listen(source, 'onDidChangePlanNotice', () => { if (registry.has(entry)) paintPlanView(); }));
    /*
     * The plan directory itself is the base and the pattern has no path separator in it. A pattern that has one, as
     * `<directory>/*.json` relative to the parent would, makes VS Code watch the base recursively
     * (extHostFileSystemEventService.ts ensureWatching turns `recursive` on for a pattern containing GLOB_SPLIT, which
     * is '/'), and the parent of a plan directory is a conversation store holding a transcript per conversation. A
     * directory that does not exist yet is not a reason to watch the parent: a non-recursive request for a missing path
     * is suspended and polled until it appears, then resumed (baseWatcher.ts suspendWatchRequest). Watchers outside the
     * workspace are not guaranteed to fire at all, which is what the tick is for.
     */
    /*
     * A plan folder can also hold files its source rewrites every few seconds, such as a supervisor table, so only an
     * event for a plan file starts a pass: one planOf has already read, or the planPath of a conversation this window
     * shows, taking the file's name as its session id. A planPath that joins any id onto the folder would take a
     * supervisor table for the plan of a conversation of that name. An event that names no file could be about
     * anything.
     */
    const shown = (sessionId) => (focus.sourceId === id && focus.sessionId === sessionId)
      || (!!listed && listed.has(id, sessionId)) || summaries.has(summaryKey(id, sessionId))
      || conversationsTree.data.running.concat(conversationsTree.data.stopped).some((c) => c.sourceId === id && c.sessionId === sessionId);
    const planEvent = (uri) => {
      const file = uri && uri.fsPath;
      if (!file) { plansSoon(null); return; }
      for (const [known, had] of plans) if (sameFile(known, file)) { plansSoon([id, had.session]); return; }
      const sessionId = path.basename(file, '.json');
      if (sources.usableId(sessionId) && shown(sessionId) && sameFile(sources.planFileOf(source, sessionId), file)) plansSoon([id, sessionId]);
    };
    /*
     * The folders are the ones planDir() and planReadDirs() give now, and a source may move them later: Codex's moves
     * when Agent Tower takes its work plan plugin over, after the source has registered, and planReadDirs() names
     * another copy's folder while that copy keeps the plans. Each pass and each change of the source's conversations
     * looks again, and the watchers are replaced when the folders differ. True when they moved.
     */
    let watched = null;
    const unwatch = () => { for (const w of watched ? watched.watchers : []) { try { w.dispose(); } catch (_) { /* already disposed */ } } };
    const watchPlans = () => {
      const dirs = [...new Set([sources.planDirOf(source), ...sources.planReadDirsOf(source)].filter(Boolean))];
      const key = JSON.stringify(dirs);
      if (watched && watched.key === key) return false;
      unwatch();
      watched = { key, watchers: [] };
      for (const dir of dirs) {
        try {
          const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(dir), '*.json'));
          watcher.onDidCreate(planEvent);
          watcher.onDidChange(planEvent);
          watcher.onDidDelete(planEvent);
          watched.watchers.push(watcher);
        } catch (e) { say('work plan watcher not available: ' + ((e && e.message) || e)); }
      }
      return true;
    };
    watchPlans();
    planWatches.set(entry, watchPlans);
    hold({ dispose: () => { planWatches.delete(entry); unwatch(); } });
    changed({ added: id, entry });
    sessionList.attach(entry);
    if (depGraph) depGraph.rescan();
  };
  const detach = (entry) => { changed({ removed: entry.id, entry }); sessionList.detach(entry); if (depGraph) depGraph.rescan(); };

  /* ── Commands, called through src/host.js ── */
  /* The two ids of a plan bar command's argument, or null when either is unusable. */
  const targetOf = (v) => {
    const sourceId = sources.get(v, 'sourceId'), sessionId = sources.get(v, 'sessionId');
    return sources.usableId(sourceId) && sources.usableId(sessionId) ? { sourceId, sessionId } : null;
  };
  /* What Archive Closed Rows would do with one plan, read before anything is moved, for the confirmation: { file,
     script, count }, `count` being the rows its agent's plugin would move (src/plan-archive.js toArchive()), or an
     outcome it ends with at once: 'noPlan' (no plan file), 'elsewhere' (the plan is in another copy of the plugin's
     folder, which nothing here writes), 'noPlugin' (its agent has no work plan plugin in this extension) or 'refused'
     (a plan the plugin would refuse, with why). */
  const archivePlanOf = (t) => {
    const source = registry.get(t.sourceId);
    const entry = registry.entry(t.sourceId);
    const file = source ? sources.planFileOf(source, t.sessionId) : '';
    const stop = (outcome, said = '') => ({ outcome, moved: null, said });
    if (!file || !statOf(file)) return stop('noPlan');
    if (!planArchive.inOwnFolder(file, sources.planDirOf(source))) return stop('elsewhere');
    const script = planArchive.scriptFor(entry ? entry.id : t.sourceId);
    if (!script) return stop('noPlugin');
    const plan = readPlanAt(file, t.sessionId, MAX_PLAN_BYTES);
    if (!plan || plan.error) return stop('refused', 'its work plan file does not parse');
    if (plan.newer) return stop('refused', `its work plan is in format ${plan.format}, which a newer Agent Tower writes`);
    return { file, script, count: planArchive.toArchive(plan.nodes) };
  };
  /* Runs the move for `p`, an archivePlanOf() with rows to move: { outcome, moved, said } as src/plan-archive.js
     archiveClosed() gives it. */
  const archiveRun = async (t, p) => {
    const r = await planArchive.archiveClosed({ script: p.script, file: p.file });
    say(`archive closed rows of ${t.sourceId} ${t.sessionId}: ${r.outcome}${r.said ? `, ${r.said.split('\n')[0]}` : ''}`);
    return r;
  };
  /* What a notification calls a conversation: its title as its source lists it, else "this conversation". */
  const archivedName = (t) => {
    const c = conversationOf(t.sourceId, t.sessionId);
    const title = c && typeof c.title === 'string' ? c.title.replace(/\s+/g, ' ').trim() : '';
    return title ? `"${cutTitle(title)}"` : 'this conversation';
  };
  const rowsWord = (n) => `${n} closed row${n === 1 ? '' : 's'}`;
  /* The button of the confirmation; VS Code adds Cancel. */
  const ARCHIVE_BUTTON = 'Archive';
  /*
   * Asks once, as a modal dialog in the way the other confirmations of these views do (Lead it from here, Remove,
   * Delete), before any plan is changed: how many rows go and where, the conversations one by one with their counts
   * when the Supervisor panel asked for several (`many`). `due` is [{ t, file, count }], every plan with rows to move.
   * True when the user chose Archive; Cancel, Escape or closing the dialog is false.
   */
  const confirmArchive = async (due, many) => {
    const total = due.reduce((n, d) => n + d.count, 0);
    const one = !many && due.length === 1;
    const message = one ? `Archive ${rowsWord(total)} of ${archivedName(due[0].t)}?`
      : `Archive ${rowsWord(total)} of ${due.length} conversation${due.length === 1 ? '' : 's'}?`;
    const where = one
      ? `They move out of the plan file into ${path.join('closed', path.basename(due[0].file))}, the archive beside it.`
      : 'Each plan\'s rows move out of its plan file into the file of the same name in the closed folder beside it.';
    /* Every conversation by name: the dialog keeps what fits on the screen, and Show Details opens the whole list. */
    const listed = one ? [] : due.map((d) => `${archivedName(d.t)}: ${rowsWord(d.count)}`).concat(['']);
    const detail = listed.concat([where, 'The Work plan view still shows them in their places, and no row number changes.']).join('\n');
    let pick;
    try { pick = await longDialog.ask(vscode, { message, detail, buttons: [ARCHIVE_BUTTON] }); } catch (_) { pick = undefined; }
    return pick === ARCHIVE_BUTTON;
  };
  /* Why a plan was not archived, in words that follow "not archived: ". */
  const notArchivedWhy = (r) => ({
    noPlan: 'it has no work plan',
    elsewhere: 'another copy of the work plan plugin keeps its plan, and Agent Tower changes none of that copy\'s plans',
    noPlugin: 'Agent Tower has no work plan plugin for its agent',
  })[r.outcome] || r.said || 'the plan command gave no reason';
  /* The notification for `results`, [{ t, outcome, moved, said }], one per plan; `many` when the Supervisor panel asked
     for several. The rows stay in the Work plan view, which reads the archive too, so the words say so. */
  const archiveWords = (results, many) => {
    const moved = results.filter((r) => r.outcome === 'moved');
    const failed = results.filter((r) => !['moved', 'none'].includes(r.outcome));
    const still = 'The Work plan view still lists them.';
    if (!many && results.length === 1) {
      const r = results[0], name = archivedName(r.t);
      if (r.outcome === 'moved') return `Moved ${r.moved === null ? 'the closed rows' : rowsWord(r.moved)} of ${name} out of its plan into the archive beside it. ${still}`;
      if (r.outcome === 'none') return `${name.replace(/^t/, 'T')} has no closed rows to archive: a closed row stays in the plan while a row under it is open.`;
      return `The closed rows of ${name} were not archived: ${notArchivedWhy(r)}.`;
    }
    const none = results.filter((r) => r.outcome === 'none');
    const total = moved.reduce((n, r) => n + (r.moved || 0), 0);
    const parts = [];
    if (moved.length) {
      parts.push(`Moved ${moved.some((r) => r.moved === null) ? 'the closed rows' : rowsWord(total)} of ${moved.length} conversation${moved.length === 1 ? '' : 's'} `
        + `out of their plans into the archives beside them. ${still}`);
    } else if (none.length) {
      parts.push(none.length === results.length ? `None of the ${results.length} conversations had closed rows to archive.`
        : `${none.length} of the ${results.length} conversations had no closed rows to archive.`);
    }
    const shown = failed.slice(0, 3).map((r) => `${archivedName(r.t)} (${notArchivedWhy(r)})`);
    if (failed.length) parts.push(`Not archived: ${shown.join('; ')}${failed.length > shown.length ? `, and ${failed.length - shown.length} more` : ''}.`);
    return parts.join(' ');
  };
  const commands = {
    refreshWorkPlan: () => { plans.clear(); archives.clear(); workplan.signature = ''; refreshPlans(); refreshConversations(true); },
    openWorkPlanFile: async (element) => {
      const file = (element && element.plan && element.plan.file) || (workplan.shown() && workplan.shown().file);
      if (!file) { noticeTime.info(vscode, 'The conversation in front has no work plan.'); return; }
      await vscode.window.showTextDocument(vscode.Uri.file(file));
    },
    /* Modal, because the description is the thing being read. It shows the whole description, which is bounded where it
       is read in (src/workplan.js). A row that waits for another conversation or another row of the plan has a button
       for it: a dialog can hold buttons and no links. */
    showWorkPlanDetail: async (row) => {
      if (!row) return;
      const t = conversationsText.textFor(conversationsLang());
      const head = [[row.state, row.note].filter(Boolean).join(' · ')];
      const a = row.awaits && typeof row.awaits === 'object' ? row.awaits : null;
      if (a && a.words) head.push(a.words);
      if (a && a.kind === 'session' && Array.isArray(a.doing) && a.doing.length) head.push(t.awaitsDoing(a.doing));
      if (a && a.kind === 'session' && a.gone) head.push(t.awaitsGone);
      if (row.question) head.push('Question: ' + row.question);
      if (row.times) head.push(row.times);
      if (row.path && row.path.length) head.push('in: ' + row.path.join(' › '));
      if (row.children) head.push(row.children + ' of its own to finish first');
      if (row.unknown) head.push('This version of Agent Tower does not know this state.');
      const body = row.detail || 'No description was written for this one.';
      const go = !a ? '' : a.kind === 'row' ? t.openRow(a.row) : t.openConversation(cutTitle(a.title || a.sessionId));
      /* A row's description can be of any length: the dialog keeps what fits on the screen, and Show Details opens
         the whole of it (src/long-dialog.js). */
      const pick = await longDialog.ask(vscode, { kind: 'info', message: row.title, detail: head.concat(['', body]).join('\n'), buttons: go ? [go] : [] });
      if (!go || pick !== go) return;
      if (a.kind === 'session') {
        await commands.openConversation({ sourceId: a.sourceId, sessionId: a.sessionId, title: a.title });
        return;
      }
      await commands.showWorkPlanOf({ sourceId: a.sourceId, sessionId: a.sessionId, row: a.row });
      const next = workplan.detailOf(workplan.elementAt(a.row));
      if (next) await commands.showWorkPlanDetail(next);
    },
    writeAboutRow: async (element) => {
      const node = element && element.node;
      if (!node || typeof element.num !== 'string') return;
      const t = conversationsText.textFor(conversationsLang());
      const title = String(node.title || '');
      const text = t.aboutRow(element.num, title.length > ROW_TITLE_CHARS ? title.slice(0, ROW_TITLE_CHARS - 1) + '\u2026' : title);
      const source = workplan.source ? registry.get(workplan.source) : null;
      const r = !trusted() ? { outcome: 'notReceived', reason: t.prefillRestricted }
        : source && sources.usableId(workplan.focus)
          ? await sources.prefill(source, workplan.focus, text, prefillWait) : { outcome: 'notReceived', reason: t.prefillNone };
      if (r.outcome === 'drafted') return;
      let copied = true;
      try { await vscode.env.clipboard.writeText(text); } catch (_) { copied = false; }
      if (!copied) { noticeTime.info(vscode, t.prefillLost(r.outcome === 'uncertain' ? '' : r.reason || t.prefillNone, text)); return; }
      noticeTime.info(vscode, r.outcome === 'uncertain' ? t.prefillUnsure : t.prefillCopied(r.reason || t.prefillNone));
    },
    /* The question's row in the Conversations tree is selected too, so that the tree beside the Answer view shows the
       same question when it was opened some other way than a click on that row (a plan bar's
       agentTower.answerQuestionOf); otherwise the tree keeps whatever was clicked last. The tree's focus moves to that
       row as well, or the row clicked last would keep the focus ring beside the selected one, and then the Answer view
       takes the focus. */
    answerQuestion: async (q) => {
      if (!q) return;
      if (q.sessionId && q.row) remember(q);
      answerView.show(q);
      /* The tree names a source by its registered id, which a link may give as OpenCode's other one. */
      const entry = q.sessionId && q.row ? registry.entry(q.sourceId) : null;
      const row = entry ? conversationsTree.questionElement(entry.id, q.sessionId, q.row) : null;
      if (row && typeof conversationsView.reveal === 'function') {
        await Promise.resolve(conversationsView.reveal(row, { select: true, focus: true })).catch((e) => say('reveal: ' + ((e && e.message) || e)));
      }
      await vscode.commands.executeCommand('agentTower.answer.focus');
      answerView.focusBox();
    },
    showBrief: async (b) => {
      if (!b) return;
      answerView.showBrief(b);
      await vscode.commands.executeCommand('agentTower.answer.focus');
    },
    /* The arrow on a conversation's row, which VS Code hands the tree element. */
    goToConversation: (element) => {
      const c = element && element.c;
      if (!c) return undefined;
      return commands.openConversation({ sourceId: (c.source && c.source.id) || c.sourceId || '', sessionId: c.sessionId, cwd: c.cwd, title: c.title });
    },
    showConversations: () => vscode.commands.executeCommand('agentTower.conversations.focus'),
    /* The dependency graph tab, one per window: a second click brings it to the front (src/dep-graph-view.js). A chat
       page's agent map view gives { sourceId, sessionId }, the conversation whose card is selected there; a button in
       an editor's title bar gives the editor's file, which is no conversation. */
    openDependencyGraph: (target) => depView.show(target),
    /* The Global Conversations tab, one per window: a second click brings it to the front (src/global-conversations-view.js). */
    openGlobalConversations: () => globalView.show(),
    /* A row of the Conversations view opens through openAnywhere, so a conversation in another window comes to the front
       there. A target with `onlyOpen` true (a supervisor's label or badge, chat/src/host/conversation-links.js) opens
       only one a window shows or the conversation host holds. */
    openConversation: async (target) => {
      const entry = target && target.sessionId ? registry.entry(target.sourceId) : null;
      if (!entry) return;
      /* The link's source id may be OpenCode's other one. */
      await openAnywhere({ sourceId: entry.id, sessionId: target.sessionId,
        title: typeof target.title === 'string' ? target.title : '', cwd: typeof target.cwd === 'string' ? target.cwd : '' },
      { onlyOpen: target.onlyOpen === true });
    },
    openAttention: async (sourceId, sessionId) => {
      if (typeof sourceId !== 'string' || typeof sessionId !== 'string') return;
      const it = needs.items().find((x) => x.sourceId === sourceId && x.sessionId === sessionId) || {};
      await openAnywhere({ sourceId, sessionId, title: it.title, cwd: it.cwd });
    },
    /* The work plan view moves to that conversation, as a focus report would move it, and comes into view; the next tab
       change moves it on as usual. */
    showWorkPlanOf: async (target) => {
      const t = targetOf(target);
      if (!t || !registry.get(t.sourceId)) return;
      focus.mark();
      const row = sources.get(target, 'row');
      const moved = focus.set(t.sourceId, t.sessionId);
      /* With a row to select, the view is redrawn here rather than on the next tick: the row is looked up in the plan
         the view draws. */
      if (moved && typeof row === 'string') { if (drawTimer) { clearTimeout(drawTimer); drawTimer = 0; } drawFocus(); } else if (moved) showFocus();
      await vscode.commands.executeCommand('agentTower.workPlan.focus');
      if (typeof row !== 'string' || typeof view.reveal !== 'function') return;
      workplan.refresh();
      const el = workplan.elementAt(row);
      if (el) await Promise.resolve(view.reveal(el, { select: true, focus: true, expand: true })).catch((e) => say('reveal: ' + ((e && e.message) || e)));
    },
    /*
     * Archive Closed Rows (src/plan-archive.js). The Work plan view's title bar gives nothing, and it acts on the plan the
     * view shows; a plan bar's menu gives { sourceId, sessionId }, and the Supervisor panel
     * { conversations: [{ sourceId, sessionId }, ...] }, the conversations its supervisor manages. Each plan is read
     * first, and one modal dialog asks before any is changed (confirmArchive); without a plan that has rows to move,
     * there is nothing to ask. Once the user chooses Archive the plans are archived one after another, and one
     * notification says what came of them all; on Cancel nothing is written and nothing is said. Nothing is archived in
     * Restricted Mode, where no group of the session list changes either.
     */
    archiveClosedRows: async (target) => {
      const asked = sources.get(target, 'conversations');
      const many = Array.isArray(asked);
      const one = many ? null : targetOf(target);
      const list = many ? asked.slice(0, MAX_ARCHIVED).map(targetOf).filter(Boolean)
        : one ? [one] : workplan.source && workplan.focus ? [{ sourceId: workplan.source, sessionId: workplan.focus }] : [];
      if (!list.length) {
        noticeTime.info(vscode, many ? 'None of these conversations has a work plan.' : 'The conversation in front has no work plan.');
        return;
      }
      if (!trusted()) { noticeTime.info(vscode, 'Closed rows are archived only in a trusted workspace.'); return; }
      const seen = new Set();
      const results = [];
      const due = [];
      for (const t of list) {
        const key = `${t.sourceId}\n${t.sessionId}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const p = archivePlanOf(t);
        if (p.outcome) results.push(Object.assign({ t }, p));
        else if (!p.count) results.push({ t, outcome: 'none', moved: 0, said: '' });
        else due.push(Object.assign({ t }, p));
      }
      if (due.length) {
        if (!await confirmArchive(due, many)) return;
        for (const d of due) results.push(Object.assign({ t: d.t }, await archiveRun(d.t, d)));
      }
      refreshPlans(results.filter((r) => r.outcome === 'moved').map((r) => [r.t.sourceId, r.t.sessionId]));
      const words = archiveWords(results, many);
      if (results.some((r) => !['moved', 'none'].includes(r.outcome))) noticeTime.warning(vscode, words);
      else noticeTime.info(vscode, words);
    },
    /* For the questions part of a plan bar: shows the first question of that conversation's plan in the Answer view,
       in the order the Conversations view lists them. */
    answerQuestionOf: async (target) => {
      const t = targetOf(target);
      if (!t) return;
      /* The source's last list may be older than the conversation. Ask the source once more, waiting as long as a pass
         of the Conversations view waits for a list. */
      const entry = registry.entry(t.sourceId);
      if (entry && !listedBy(entry, t.sessionId)) {
        await Promise.race([ask(entry), new Promise((r) => after(r, listWait))]).catch(() => {});
      }
      const c = conversationOf(t.sourceId, t.sessionId);
      const row = sources.get(target, 'row');
      const q = c && ((typeof row === 'string' && c.questions.find((x) => x.row === row)) || c.questions[0]);
      if (!q) { noticeTime.info(vscode, 'That conversation\'s plan has no question waiting for your answer.'); return; }
      await commands.answerQuestion(questionOf(c, q));
    },
    /* The conversations the status bar counts, then those that stopped with a reply not read yet. */
    showAttention: async () => {
      const t = conversationsText.textFor(conversationsLang());
      const counted = needing();
      const seen = new Set(counted.map((it) => it.key));
      const finished = needs.items().filter((it) => it.kind === 'finished' && !seen.has(keyOfPair(it)));
      if (!counted.length && !finished.length) { noticeTime.info(vscode, 'No conversation needs you now.'); return; }
      const several = registry.size > 1;
      const labelOf = (id) => { const s = registry.get(id); return s ? sources.labelOf(s) : id; };
      const what = (it) => (it.dialog || !(it.questions > 0) ? waitReason.description(it.waitingFor) : t.questions(it.questions));
      const where = (it) => (it.elsewhere ? ' · ' + t.inProject(it.project) : '');
      const pick = await vscode.window.showQuickPick(counted.map((it) => ({ label: it.title,
        description: `${what(it)}${where(it)}${several ? ' · ' + labelOf(it.sourceId) : ''}`, detail: it.cwd || undefined, it, counted: true }))
        .concat(finished.map((it) => ({ label: it.title, description: `finished${several ? ' · ' + it.source : ''}`,
          detail: it.cwd || undefined, it }))),
      { placeHolder: t.attentionPick });
      if (!pick) return;
      if (pick.it.listKey) await listed.open(pick.it.listKey);
      else if (pick.counted) await commands.openConversation(pick.it);
      else await commands.openAttention(pick.it.sourceId, pick.it.sessionId);
    },
    statusLines: () => [
      `Answers folder: ${answersDir()} (${courier ? 'in use' : 'not made yet'})`,
      `Answer record folder: ${answerLogDir()} (${answerLog.dir ? 'in use' : 'not made yet'})`,
      `Messages folder: ${path.join(mailHome(), messages.DIR)} (${mailbox ? `in use, ${maxPerTenMinutes() ? `at most ${maxPerTenMinutes()} between two conversations in 10 minutes` : 'with no limit between two conversations'}` : 'not used: no extension here supports messages between conversations'})`,
      `In front: ${focus.sourceId ? `${focus.sourceId} ${focus.sessionId || '(no session yet)'}` : 'nothing'}`,
      ...require('./session-list').byAgent(registry.list()).map((e) => `Source ${e.id}: ${sources.labelOf(e.source)}, from ${sources.extensionOf(e.source) || 'an unnamed extension'}, `
        + `plans in ${sources.planDirOf(e.source) || '(none given)'}${sources.planReadDirsOf(e.source).length ? `, read from ${sources.planReadDirsOf(e.source).join(', ')}` : ''}`),
      ...sessionList.statusLines(),
    ],
  };
  Object.assign(commands, sessionList.commands);

  /* ── Trust, settings, folders, the tick ── */
  if (typeof vscode.workspace.onDidGrantWorkspaceTrust === 'function') {
    keep(vscode.workspace.onDidGrantWorkspaceTrust(() => {
      answerView.setRestricted(false);
      paintPlanView();
      courierNow();
      pumpSoon();
      tuneMail();
      refreshConversations(false);
      if (opts.limit) opts.limit.start();
    }));
  }
  keep(vscode.workspace.onDidChangeWorkspaceFolders(() => refreshConversations(true)));
  keep(vscode.workspace.onDidChangeConfiguration((e) => {
    if (e.affectsConfiguration(`${CONFIG}.conversationsView`) || e.affectsConfiguration(`${CONFIG}.workPlanView`)
      || e.affectsConfiguration(`${CONFIG}.notifications`)) refreshConversations(true);
    if (e.affectsConfiguration(`${CONFIG}.messages`)) sayMax();
    /* Turned on, the pages say their permission again: it can have changed while nothing asked them. */
    if (e.affectsConfiguration(`${CONFIG}.systemNotifications`) && noticePages && notifySettings().system) {
      try { noticePages.ask(); } catch (err) { say('attention: ' + ((err && err.message) || err)); }
    }
  }));
  const tick = setInterval(() => {
    askAll();
    refreshPlans([]);
    try { if (courier) { courier.sweep(); courier.pump(); } } catch (e) { say('answer: ' + ((e && e.message) || e)); }
    /* A question no row asks any more, as the last pass of the tree knows, goes from the record a while later. */
    try { if (courier && trusted()) answerLog.sweep((target) => stillAsked(conversationsTree.data, target)); } catch (e) { say('answer record: ' + ((e && e.message) || e)); }
    try { if (mailbox) mailbox.sweep(); } catch (e) { say('message: ' + ((e && e.message) || e)); }
  }, Number.isFinite(opts.refreshMs) ? opts.refreshMs : REFRESH_MS);
  if (opts.limit && trusted()) opts.limit.start();
  /* vscode://xnervwang.agent-tower/open?session=<id>[&source=<source id>], the link a supervisor gives for a conversation
     it names (src/conversation-uri.js): it opens where it is shown, as a row of the Conversations view does. */
  if (vscode.window && typeof vscode.window.registerUriHandler === 'function') {
    try {
      keep(vscode.window.registerUriHandler({ handleUri: (uri) => {
        const target = require('./conversation-uri').targetOf(uri && uri.path, uri && uri.query);
        if (target) Promise.resolve(commands.openConversation(target)).catch((e) => say(`a conversation link: ${(e && e.message) || e}`));
      } }));
    } catch (e) { say(`conversation links: ${(e && e.message) || e}`); }
  }
  /* The supervisors (src/supervisors/window.js) and the Supervisor panel; `supervisors: false`, for tests, leaves both
     out of this window. */
  let supervisorsHere = null;
  if (opts.supervisors !== false) {
    try {
      supervisorsHere = keep(require('./supervisors/window').create({ vscode, host, showsHere, home: opts.home,
        view: opts.supervisorPanel !== false, front: () => ({ sourceId: focus.sourceId, sessionId: focus.sessionId }),
        procsOf: (sourceId, sessionId) => { const r = sessionList.list.row(sourceId, sessionId); return r && Array.isArray(r.procs) ? r.procs : []; },
        workOf: (sourceId, sessionId) => { const r = sessionList.list.row(sourceId, sessionId); return r && Array.isArray(r.work) ? r.work : undefined; },
        archivedOf: (sourceId, sessionId) => { const r = sessionList.list.row(sourceId, sessionId); return !!(r && r.archived); },
        createdOf: (sourceId, sessionId) => { const r = sessionList.list.row(sourceId, sessionId); return (r && r.createdAt) || 0; },
        titleOf: (sourceId, sessionId) => { const r = sessionList.list.row(sourceId, sessionId); return (r && typeof r.title === 'string' && r.title) || ''; },
        madeAhead: (sourceId, sessionId) => {
          const source = registry.get(sourceId), ahead = source ? sources.optional(source, 'madeAhead') : null;
          try { return !!ahead && ahead(sessionId) === true; } catch (_) { return false; }
        },
        opened: (o) => afterOpen(o), endedWorkOf, failedOf, resources }));
    } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
  }
  /* The scheduled tasks (src/scheduled-tasks/window.js): their view, their form and commands, while
     agentTower.chat.scheduledTasks is on; `scheduledTasks: false`, for tests, leaves them out of this window, and an
     object of window.js's test seams (link, machine, now, pollMs, autostart) is passed on to it. The session list is
     drawn again each time the alarm clocks change. */
  let scheduledHere = null;
  if (opts.scheduledTasks !== false) {
    try {
      const scheduled = require('./scheduled-tasks/window');
      const seams = opts.scheduledTasks && typeof opts.scheduledTasks === 'object' ? opts.scheduledTasks : {};
      scheduledHere = keep(scheduled.create({ vscode, context, say, trusted, folders: ownFolders, ...seams,
        rows: () => sessionList.list.rows(), others: () => (host.api && typeof host.api.allConversations === 'function' ? host.api.allConversations() : []),
        onRowsChange: (fn) => sessionList.list.onDidChange(fn),
        isTemporary: (sourceId, sessionId) => sessionList.list.isTemporary(sourceId, sessionId),
        newAgent: () => sessionList.list.newAgent(),
        lookForAgents: () => (typeof host.lookForAgents === 'function' ? host.lookForAgents() : undefined),
        missingAgents: () => sessionList.list.missingAgents(),
        front: () => ({ sourceId: focus.sourceId, sessionId: focus.sessionId }),
        /* For the notification of a task that waits for approval: whether this window has the focus, and whether it
           shows a conversation in front, where the task's card is (lookedAt above). */
        focused: windowFocused,
        shownInFront: (sourceId, sessionId) => lookedAt({ sourceId, sessionId }),
        readerZone: () => scheduled.readerZoneOf() || readerZone() }));
      if (scheduledHere && scheduledHere.alarms) {
        alarms = scheduledHere.alarms;
        keep(alarms.onDidChange(() => {
          sessionList.list.schedule(0);
          /* The Conversations view's rows, from the lists the sources gave last. */
          Promise.resolve().then(() => refreshConversations(false, true)).catch((e) => say(`conversations: ${(e && e.message) || e}`));
        }));
      }
      if (scheduledHere && scheduledHere.approvals) {
        approvals = scheduledHere.approvals;
        keep(approvals.onDidChange(() => { if (sessionList.view && typeof sessionList.view.post === 'function') sessionList.view.post(); }));
      }
    } catch (e) { say(`scheduled tasks: ${(e && e.message) || e}`); }
  }
  commands.newScheduledTask = () => (scheduledHere ? scheduledHere.newTask() : undefined);
  commands.showScheduledTasks = () => (scheduledHere ? scheduledHere.show() : undefined);
  commands.pauseAllScheduledTasks = () => (scheduledHere ? scheduledHere.pauseAll() : undefined);
  claimTab(true);
  refreshPlans();
  paintBadge();

  return {
    attach,
    detach,
    commands,
    setActive(on) { active = !!on; paintConversations(); },
    /* A dependent started listening for every conversation, so a pass runs at once. */
    listSoon() { askAll(); convSoon(); },
    planSummary: (sourceId, sessionId) => summaryFor(sourceId, sessionId),
    deliver,
    answerDraft,
    closeConversation,
    resumeConversation,
    setModel: (target) => models.setModel(target),
    /* Whether this window tells the user when a conversation starts to wait. While it does, a source can leave out its
       agent's own notice of the wait. */
    announcesWaits() { const s = notifySettings(); return !closing && !!active && trusted() && s.enabled && s.waiting; },
    /* The session list, for the interface sources are given (src/host.js). */
    sessionList: sessionList.list,
    /* Who waits on whom across conversations, for the core's depGraph (src/host.js). */
    depGraph,
    /* What this window's chat pages show of the scheduled tasks that send to their conversations, and their buttons
       (src/scheduled-tasks/window.js page), for the core's scheduledTasks (src/host.js); null without that part. */
    scheduledPages: () => (scheduledHere ? scheduledHere.page : null),
    /* For tests. */
    _parts: { workplan, view, conversationsTree, conversationsView, statusEntry, needs, opener, answerView, focus, courier: () => courier,
      mailbox: () => mailbox, messageIndex, supervisors: () => supervisorsHere, scheduledTasks: () => scheduledHere,
      deliveries: () => deliveries.size,
      plans: () => [...plans.keys()], summaries: () => [...summaries.values()].map((s) => [s.sourceId, s.sessionId]) },
    dispose() {
      closing = true;
      clearInterval(tick);
      if (answersPoll) { clearInterval(answersPoll); answersPoll = 0; }
      if (plansTimer) clearTimeout(plansTimer);
      if (convTimer) clearTimeout(convTimer);
      if (drawTimer) clearTimeout(drawTimer);
      if (rereadTimer) clearTimeout(rereadTimer);
      if (answersSoon) clearTimeout(answersSoon);
      if (logSoon) clearTimeout(logSoon);
      if (mailPoll) { clearInterval(mailPoll); mailPoll = 0; }
      if (mailSoon) clearTimeout(mailSoon);
      dropWatch();
      dropLogWatch();
      dropMailWatch();
      if (mailbox) mailbox.dispose();
      if (courier) courier.dispose();
      /* What is still on its way after that was waiting for its conversation to open, and is not sent. */
      answerLog.close();
      for (const [t, fn] of waits) { clearTimeout(t); try { fn(); } catch (_) { /* closing anyway */ } }
      waits.clear();
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* already disposed */ } }
    },
  };
}

module.exports = { create, mdText, REFRESH_MS, LIST_WAIT_MS, SLOW_MS, ZONE_KEY, MAX_SUMMARIES, CLOSE_ANSWER_MS };
