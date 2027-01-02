// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Agent Tower sources (docs/protocol.md) for the Claude Code, Codex and Antigravity conversations these chat pages run,
 * registered as 'claude-code', 'codex' and 'antigravity'. An agent whose program cannot rename or delete a
 * conversation, nor start a temporary one, has rows that offer none of these (its rename, remove and temporary false),
 * as Antigravity's agy cannot rename one. One whose program deletes only from some version on (src/engines/registry.js
 * deletesFrom: agy from 1.5.19) is asked at each listing why it cannot delete now (its engine's deleteRefusal()): while
 * it says why, the rows keep Delete... and the list deletes nothing of it, saying why (sessionActions `deleteWhy`), and
 * it starts no temporary conversation.
 *
 *   conversations  the ones of this engine open in this window (deps.manager)
 *   session list   this engine's rows of backend.listSessions() in the window's folders and their other worktrees,
 *                  with the state of those open here; open and create, in a tab or the sidebar
 *                  (src/host/chat-sidebar.js), rename, delete and Fork Conversation. The fields the Codex engine adds to its rows go on to
 *                  the Session: sub-agents and background runs with their parent, the branch and worktree, Codex's own
 *                  unread mark, the places it is open elsewhere (left out while it is open here), and its goal as a
 *                  badge with Pause, Resume and Clear Goal among the row's actions (changeGoal()). The Codex engine
 *                  reads goals only for the rows the session list has on the screen (sessionsInView), so a row
 *                  carries none until it has been in view
 *   read marks     Codex's: the list's read and unread marks are written back to it (noteSeen), and its archive,
 *                  sections and pins are imported once (importSessions)
 *   deletion       what deleting a Codex or Claude Code conversation removes, for the confirmation (describeDeletion):
 *                  for Codex its work plan and wake-up in the plan folder among them, and once Codex has deleted it,
 *                  those files go too (src/workplan removeThreadPlan); for Claude Code what its engine deletes besides
 *                  the transcript. One the engine refuses because another process holds it is refused rather than
 *                  failed. One Stop... opened here with no page is let go of here first, once nothing runs in it
 *   stop           Stop... on a row (describeStop, the 'stop' action): what chat/src/host/conversation-stop.js stops for
 *                  the agent, for a conversation open here, or one the conversation host runs with no window showing
 *                  it while its turn or background work runs there, which opens here with no page first
 *   notice         'sessionsNotice', for Codex and Antigravity: the row above the session list while its program is not
 *                  found, saying how to install it, with Install, which offers to (agentTower.installAgent), and a
 *                  button for the channels setting; gone once it is found
 *   tabs           a chat tab's resource names its conversation (deps.sessionOfUri); shownIn() names the sidebar for
 *                  the conversation the sidebar shows
 *   focus          reported when a chat tab of one of these conversations comes to the front
 *   on the screen  the one the sidebar shows while the sidebar is open, whatever tab is in front (onScreen), so that the
 *                  session list counts its replies seen
 *   plans          the work plan plugin's data folder in that agent's home (Claude Code's configuration folder,
 *                  Codex's CODEX_HOME), as planDirFor() picks it; 'brief' is listed while deps.brief(engine) says the
 *                  plugin keeps one, so that a row of the Conversations view shows where the conversation stands.
 *                  While another copy of the plugin keeps the plans in Agent Tower's place (deps.plansFrom), planPath()
 *                  and the plans the lists look for are in that copy's folder, given as planReadDirs() for the core
 *                  to watch (readDirOf()); planDir() stays this agent's own, for the window entries in it, and nothing
 *                  here writes in the other copy's
 *   answers        sent as a user message to a conversation open in this window; one waiting for an approval or an
 *                  answer to a form is refused, except that a Claude Code conversation takes the user's own answer then
 *                  as it takes what the user types in its box meanwhile
 *   messages       on Agent Tower's own channel ('messages', when deps.messages is given): a Claude Code conversation
 *                  sends with message.py send, a Codex one with the work plan server's tool, and madeRequest() finds the
 *                  call in its events (src/host/messages.js). A message from another conversation goes in as any
 *                  answer does, its first line saying it is not the user's, whether or not the conversation runs
 *                  tools without asking. For a Claude Code conversation, Claude Code's own crossSessionInbound
 *                  setting decides first, as for SendMessage (src/host/peer-inbound.js): 'refuse' and 'hold' refuse
 *                  the message with the reason, 'accept' sends it. Whatever is delivered to a Claude Code
 *                  conversation is refused while its chat page is up in a folder Claude Code does not trust
 *                  (deps.trustHeld), so that nothing starts before the user answers the page; only the user's own
 *                  answer from the Answer view waits in the message box then (deps.messages.draft), for the user to
 *                  send. Nothing that comes from elsewhere is put in a message box
 *   supervise      'supervise', when deps.supervise is given, deps.supervises(engine) does not say no (the work plan
 *                  plugin that gives the supervisor's tools is not loaded) and the work plan runs in the agent
 *                  (deps.planOn with `full`): the supervisor request kinds, confirmed from the conversation's
 *                  steward-relay.py commands or supervise_* calls (src/host/supervise.js)
 *   prefill        'prefill', when deps.prefill is given: the text the Work plan view's pen puts in the message box at
 *                  the user's click (docs/protocol.md Writing about a row)
 *   close          the session list's close action closes the conversation's chat tab here
 *   accountInfo    'accountInfo', when the engine gives accountInfo() (src/engines/contract.js): its part of Account &
 *                  usage, passed on as it is
 *   logo           the agent's official logo packed with Agent Tower (deps.logo), whether or not its official
 *                  extension is installed
 *   rowIcons       the icons of its rows in the session list, its chat tabs' icons for each state, and while its agent's
 *                  program is not found the grey one the New bar draws (deps.rowIcons), told as they change
 *                  (onDidChangeRowIcons)
 *
 * registerAll(deps) returns { dispose, temporaryPlacesOf(engine), accountChanged(), stewardsChanged() }. deps:
 *   vscode, core            VS Code's API and Agent Tower's agentTower interface (registerSource and the rest)
 *   backend                 src/host/backend.js: listSessions(), onDidChangeSessions(fn),
 *                           engineOf(id), renameSession(id, title), deleteSession(id), canFork(id), engines() (each engine's
 *                           channels() and program(), for the notice)
 *   manager                 src/host/session-manager.js: has(id), snapshot(id), list(), send(id, text) (a Promise of
 *                           whether the conversation took the message, src/delivery-receipt.js), panelOf(id),
 *                           onDidChange
 *   goesOn(id)              optional: whether the conversation goes on with no page of it in this window, as one in the
 *                           conversation host does (src/host/session-manager.js)
 *   onDidChangeHost(fn)     optional: { dispose }; fn() when the conversation host's conversations change
 *                           (src/host/host-states.js watchHost), for one that runs with no page of it here
 *   hostUnshown(id)         optional: whether the conversation host has conversation `id` open with no window showing
 *                           it; such a conversation takes a message here (canDeliver) once opened with no page
 *   openUnshown(id)         optional: Promise; opens the conversation here with no page of it (session-manager.js
 *                           openUnshown), for a message, a model change or a rename, in place of bringing a restored
 *                           tab to the front while the conversations run in the conversation host
 *   planAsks(id)            optional: whether conversation `id`'s plan asks the user a question since the user's last
 *                           message while no turn runs (src/host/plan-asks.js)
 *   hostEngine(id)          optional: the engine of conversation `id` as the conversation host has it open
 *                           (src/agent-host/alive.js engineOf), or '', for one the backend has not listed
 *   hosted(engine)          optional: Promise of what the conversation host says of that engine's conversations,
 *                           [{ id, state, waitingFor, lastReplyAt, lastTurnByUser?, lastTurnBySupervisor? }] (src/host/host-states.js hostConversations). A row
 *                           no page of this window shows takes its state from there: the engine's list says only whether
 *                           a turn runs, not that background work goes on after it
 *   open(id, where, how)    Promise<boolean>: opens the conversation in this window, `where` 'tab' or 'sidebar'; `how`
 *                           { background } for a tab behind the one in front, { unshown } for none, as Agent Tower opens
 *                           one for a supervisor
 *   firstPlace()            optional: 'sidebar' while a row of the list that names no place, and was not open before,
 *                           opens in the sidebar (agentTower.chat.preferredLocation), else 'tab'
 *   fork(id)                optional Promise<boolean>: copies the whole conversation and opens the copy; whether it
 *                           opened. Without it, the rows offer no Fork Conversation
 *   closeTabs(id)           Promise: closes the chat tabs of the conversation in this window, and the sidebar's when
 *                           it shows the conversation
 *   create(engine, where, how)  Promise of the new conversation's id, or ''; it opens in a tab or the sidebar; `how`
 *                           may carry the `model` (its id as the engines list it) and `effort` it starts with, and the
 *                           `folder` it works in, an absolute path, in place of the window's
 *   pickModel(engine, { model, effort })  optional: Promise of the model and effort a supervisor's new conversation
 *                           starts with, as chat/src/host/open-choice.js pick() gives them from what the engine lists
 *                           here, or { why }; without it a create that names a model is refused
 *   shownIn(id)             optional: 'sidebar' for the conversation the sidebar shows, else 'tab'
 *   programRuns(id)         optional: whether the program of a conversation open in this window runs now, or null
 *                           when that is not known (chat/index.js programRunsHere): its row's `alive`
 *   noted(rows)             optional: called with the engine's rows of this agent each time they are read for the
 *                           list, as session-source.js calls its noted() with OpenCode's records
 *   restored(id), load(id)  optional: whether a chat tab of this window holds the conversation without having shown it
 *                           since VS Code restored it behind another, and Promise<boolean>: bring that tab to the
 *                           front, which opens the conversation, resolving whether it opened. Such a conversation can
 *                           take a message: it is loaded first
 *   official(id)            optional: Promise<boolean>; brings to the front the tab of Claude Code's panel or Codex's
 *                           page in this window that holds the conversation, offering to move it here
 *                           (src/host/official-tabs.js), and resolves whether there was one
 *   officialThreads()       optional: the ids of the Codex conversations that tabs of Codex's panel in this window hold
 *   sidebarFront()          optional: the conversation the sidebar shows while the sidebar is on the screen, or '';
 *                           with no tab in front it is the one in front, as for the OpenCode source, and it is on
 *                           the screen whatever is in front
 *   sidebarAhead()          optional: while the sidebar is on the screen and was brought forward after every chat tab,
 *                           the conversation it shows, or '' when it shows none; otherwise null. Then that one is in
 *                           front, also while a chat tab is the active tab, as for the OpenCode source
 *   onDidChangeSidebar(fn)  optional: { dispose }; fn() when sidebarFront() or sidebarAhead() may have changed
 *   sidebarStandby()        optional: the conversation the sidebar made for its empty view, while the view shows it and
 *                           it has had no message, or ''. It is made ahead of a new conversation the user has not
 *                           started, so neither list has it (open()), and the source names it to Agent Tower
 *                           (madeAhead()) for the Supervisor panel to leave out as well; once its first message is sent
 *                           it is the user's and is listed
 *   bringForward(panel)     optional: brings a page of the conversation forward, for reveal(); else panel.reveal()
 *   isChatTab(tab), sessionOfUri(uri)   src/host/agenttower-source.js
 *   folders()               the window's folders as paths
 *   logo(engine)            optional: { light, dark } Uris of the agent's official logo packed with Agent Tower
 *                           (src/host/logo.js logoFiles)
 *   rowIcons(engine)        optional: { stopped, working, waiting, background } of { light, dark } Uris, the agent's
 *                           chat tab icons (src/host/logo.js tabIconSets), which its rows in the session list draw;
 *                           with `missing` too while its program is not found (src/host/logo.js missingIconSets)
 *   onDidChangeRowIcons(fn) optional: fn() once rowIcons(engine) gives or takes away `missing`
 *   messages                optional: { madeRequest(sessionId, kind, text, details), draft(sessionId, text, deadline) };
 *                           draft() puts the user's own answer in the chat tab's message box unsent
 *   trustHeld(sessionId)    optional: Promise<boolean>, whether the Claude Code conversation's chat page waits for the
 *                           user to answer whether its folder is trusted (ChatPanel holdsForTrust), when nothing is
 *                           delivered to it but the user's own answer, which waits in its box
 *   supervise               optional: { madeRequest(sessionId, kind, text, details) }
 *   prefill(sessionId, text, deadline)   optional: Promise<{ outcome, reason? }>, putting text in the chat tab's box
 *   steward(sessionId)      optional: whether the conversation is a supervisor, for `steward: true` in its listing
 *   setModel(sessionId, args)  optional: src/host/set-model.js's setModel, for the 'setModel' feature
 *   records                 optional: src/host/title-record.js createTitleRecords; with it a rename records who set the
 *                           title, and a supervisor's meets its rules (src/host/rename-record.js)
 *   planNotice(engine), onDidChangePlanNotice(fn)  optional: the row above that agent's plans, or null, and its change
 *   plansFrom(engine), onDidChangePlansFrom(fn)  optional: the data folders of the other copy of that agent's work plan
 *                           plugin that keeps the plans while Agent Tower's copy is left out for it
 *                           (src/host/claude-work-plan.js, src/host/codex-work-plan.js), [] while Agent Tower's keeps
 *                           them, and the change of that
 *   brief(engine)           optional: whether that agent's conversations keep a brief in their plans now
 *   planOn(engine, full), onDidChangePlanOn(fn)  optional: whether the work plan runs in that agent here; with
 *                           `full`, also whether the agent has the plugin to load and the workspace is trusted. While
 *                           it does not, planPath() gives null, 'setModel' is not listed and a stopped conversation is
 *                           not listed for its plan file; 'supervise' is listed only while it does with `full`.
 *                           Missing, it always does
 *   deleteRefusal(engine)   optional: why that agent's program, as this window's channels name it, cannot delete a
 *                           conversation now (src/engines/registry.js deleteRefusal), '' when it can, or null when this
 *                           window cannot tell, for an agent whose program deletes only from some version on; the engine
 *                           is asked when it is not given or says null
 *   missingNoted(engine), onDidChangeMissingNoted(fn)  optional: whether the session list says that agent's program
 *                           is missing when it is (false leaves the row out), and its change
 *   log(line)
 * For the checks also: env, home, exists(path), inbound({ config, cwd }) in place of peer-inbound.js.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { isMessage } = require('../../../src/message-line');
const engineRegistry = require('../../../src/engines/registry');
const { crossSessionInbound } = require('./peer-inbound');
const supervisorLine = require('../../../src/supervisor-line');
const { isNotice } = require('../notices');
const { startsAsTimer } = require('../timer-line');
const { reasonOf } = require('../../../src/wait-reason');
const { removeThreadPlan } = require('../workplan');
const { renameRecorded } = require('./rename-record');
const { sourceAnswer } = require('./set-model');
const { activityOfRow } = require('./codex-listed');
const { noteCodexTitles } = require('./codex-titles');
const { noteClaudeTitles } = require('./claude-titles');
const { noteAntigravityTitles } = require('./antigravity-titles');
const { dropConversation: dropCodexPastes } = require('./codex-files');
const codexDeliver = require('../../../src/agent-host/codex-deliver');
const { outcomeOf } = require('../../../src/delivery-receipt');
const { backgroundCount } = require('./background-count');
const conversationStop = require('./conversation-stop');
const { realPath } = require('../../../src/folders');

const PROTOCOL = 1;
/* Why a Claude Code conversation takes no message from another conversation (crossSessionInbound 'refuse'). */
const REFUSED = 'its user set Claude Code\'s "crossSessionInbound" to "refuse", so it takes no messages from other conversations';
/* Why a read-only sub-agent takes nothing from elsewhere: its page shows no message box. */
const NO_BOX = 'its chat page shows no message box for it';
/* Why a Claude Code conversation takes nothing delivered to it while its page waits for the user to trust its folder
   (trustHeld), and why the user's own answer waits in its box then. */
const UNTRUSTED = 'Claude Code does not trust its folder yet, so no session starts until the user answers in its chat page';
/* Why a Claude Code conversation takes no message from another conversation while its user set Claude Code's
   crossSessionInbound to 'hold', and who can still give it one: a supervisor's word is not such a message. */
const HELD = 'its user set Claude Code\'s "crossSessionInbound" to "hold", so it takes no messages from other conversations; its user, or a supervisor that leads it, can pass this one on';
const EXTENSION_ID = 'xnervwang.agent-tower';
/* The agents these pages register a source of their own for (src/engines/registry.js ownSource): Claude Code, Codex
   and Antigravity, OpenCode's being the pages' own source. `extension` is the agent's own extension, which the notice
   that Codex is missing shows. Rename and remove are false for an agent whose program cannot rename or delete a
   conversation (renames, deletes), and temporary false for one that cannot delete it. */
const AGENTS = Object.freeze(engineRegistry.ENGINES.filter((d) => d.ownSource).map((d) => Object.freeze({ engine: d.id, id: d.sourceIds[0], label: d.label,
  planDir: d.ownSource.planDir, home: d.ownSource.home, ...(d.officialExtension ? { extension: d.officialExtension } : {}),
  ...(d.renames ? {} : { rename: false }), ...(d.deletes ? {} : { remove: false, temporary: false }) })));
const PLACES = Object.freeze(['tab', 'sidebar']);
const SIDEBAR_FIRST = Object.freeze(['sidebar', 'tab']);
/* Where an agent starts a temporary conversation: Claude Code's only in a tab, Codex's in either. The list greys out
   the other half of its New bar while the hourglass is on. */
const TAB_ONLY = Object.freeze(['tab']);
const NOWHERE = Object.freeze([]);
const temporaryPlaces = (agent) => (agent.temporary === false ? NOWHERE : agent.engine === 'claude' ? TAB_ONLY : PLACES);
/* How long the answer of an agent's engine to why its program cannot delete is taken as it is (createEngineSource
   checkDeletes), the listings in between not asking again. */
const DELETES_KEPT_MS = 30000;
/* A Codex conversation's goal (src/engines/codex/goals.js): Pause, Resume and Clear Goal on its row. */
const GOAL_OWN = Object.freeze([Object.freeze({ id: 'goal.pause', title: 'Pause Goal' }), Object.freeze({ id: 'goal.resume', title: 'Resume Goal' }),
  Object.freeze({ id: 'goal.clear', title: 'Clear Goal' })]);
/* Fork Conversation on a row, as the OpenCode conversations' rows have it, while deps.fork is given. */
const FORK_OWN = Object.freeze({ id: 'fork', title: 'Fork Conversation' });
/* The first place of `open` is where the list opens a row that names none and has no last place (src/session-list.js). */
/* A Claude Code conversation picked in the list opens where agentTower.chat.preferredLocation says (`openAsSet`), as
   Claude Code's session list opens one; a Codex one also where it was last closed in this window. */
/* `deleteWhy`, why the agent's program cannot delete a conversation now ('' when it can): Delete... stays, and says it,
   and no temporary conversation starts. */
const actionsOf = (agent, fork, first = 'tab', deleteWhy = '') => Object.freeze({ open: first === 'sidebar' ? SIDEBAR_FIRST : PLACES,
  ...(agent.engine === 'codex' ? {} : { openAsSet: true }), create: PLACES,
  temporary: deleteWhy ? NOWHERE : temporaryPlaces(agent), rename: agent.rename !== false, delete: agent.remove !== false,
  ...(deleteWhy && agent.remove !== false ? { deleteWhy } : {}), close: true, stop: true,
  own: Object.freeze([...(fork ? [FORK_OWN] : []), ...(agent.engine === 'codex' ? GOAL_OWN : [])]) });
/* The goal's badge, by its status; a goal that is done has none. A goal Codex marks blocked is stalled, as Codex's own
   panel names it. */
const GOAL_WORD = Object.freeze({ active: 'goal', paused: 'goal paused', blocked: 'goal stalled', usageLimited: 'goal: usage limit',
  budgetLimited: 'goal: budget spent' });
/* The status in a sentence, for an action refused because the goal is not in a state it changes. */
const GOAL_STATE = Object.freeze({ active: 'in progress', paused: 'paused', blocked: 'stalled', usageLimited: 'stopped at the usage limit',
  budgetLimited: 'out of budget', complete: 'done' });
/* Each goal action: the engine's method, the word its refusals start with, and the statuses it changes. */
const GOAL_ACTIONS = Object.freeze({
  pause: { method: 'pauseGoal', done: 'paused', from: ['active'] },
  resume: { method: 'resumeGoal', done: 'resumed', from: ['paused', 'blocked', 'usageLimited', 'budgetLimited'] },
  clear: { method: 'clearGoal', done: 'cleared', from: ['active', 'paused', 'blocked', 'usageLimited', 'budgetLimited', 'complete'] },
});
const placeOf = (args) => (args && args.where === 'sidebar' ? 'sidebar' : 'tab');
/* How Agent Tower has a supervisor's conversation open (a session action's or openHere's `args`): { background }, a tab
   behind the one in front; { unshown }, no tab; undefined as the user opens it. */
const shownAs = (args) => (args && args.unshown === true ? { unshown: true } : args && args.background === true ? { background: true } : undefined);
/* A supervisor's create's `first` { text, supervisor: { sourceId, sessionId } } (docs/protocol.md), passed on as it came
   where it is well formed, for a start the window keeps while the agent is not installed (chat/src/host/kept-starts.js). */
const firstOf = (args) => {
  const f = args && args.first && typeof args.first === 'object' ? args.first : null;
  if (!f || typeof f.text !== 'string' || !f.text.trim()) return {};
  const s = f.supervisor && typeof f.supervisor === 'object' && typeof f.supervisor.sourceId === 'string' && typeof f.supervisor.sessionId === 'string'
    ? { sourceId: f.supervisor.sourceId, sessionId: f.supervisor.sessionId } : null;
  return { first: { text: f.text, supervisor: s } };
};
/* The model and effort a supervisor's create names (docs/protocol.md), each '' when it names none. */
const choiceOf = (args) => ({ model: args && typeof args.model === 'string' ? args.model : '', effort: args && typeof args.effort === 'string' ? args.effort : '' });
/* The folder a supervisor's new conversation works in when it is not the window's (Agent Tower's create `folder`, the
   worktree made for it), absolute; {} for none. */
const folderOf = (args) => (args && typeof args.folder === 'string' && path.isAbsolute(args.folder) ? { folder: args.folder } : {});
/* Agent Tower waits ten seconds for a prefill and takes no answer as 'uncertain'; these answer a little before that. */
const PREFILL_MS = 9500;
/* How long draft() may take to put the user's own answer in the box. */
const DRAFT_MS = 9500;
const SESSION_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;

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
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } } },
    dispose() { listeners.clear(); },
  };
}

/* Whether `dir` is `folder` or below it; case-insensitive on Windows. */
function within(dir, folder, platform = process.platform) {
  if (!dir || !folder) return false;
  const P = platform === 'win32' ? path.win32 : path.posix;
  const norm = (p) => {
    let s = P.normalize(String(p)).replace(/[\\/]+$/, '');
    if (platform === 'win32') s = s.replace(/\//g, '\\').toLowerCase();
    return s;
  };
  const d = norm(dir), f = norm(folder), sep = platform === 'win32' ? '\\' : '/';
  return !!f && (d === f || d.startsWith(f + sep));
}

/* A test of whether a folder is one of `folders` or below one: as named, or with the symbolic links on both sides
   resolved, as the session list passes the folders' real paths while the window, a conversation open here and an
   engine's row can name a folder through a link (/home/<user> a link to /local/home/<user>). Each path is resolved
   once per test. */
function inFolders(folders, platform = process.platform) {
  const list = (Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && f);
  const seen = new Map();
  const real = (p) => { if (!seen.has(p)) seen.set(p, realPath(p)); return seen.get(p); };
  return (dir) => !!dir && list.length > 0 && (list.some((f) => within(dir, f, platform)) || list.some((f) => within(real(String(dir)), real(f), platform)));
}

/* The title of a conversation that has none, in the Conversations view's entries and in the session list's rows: a
   Codex one is '(untitled)' in an entry and has no title in its row, which the list draws as '(untitled)'. */
const UNTITLED = Object.freeze({ codex: { entry: '(untitled)', row: '' } });
const untitledOf = (engine) => UNTITLED[engine] || { entry: 'New conversation', row: 'New conversation' };

/* Older Agent Tower versions read only `state`. `untitled` names one with no title. */
function toConversation(s, untitled = 'New conversation') {
  const activity = ['working', 'waiting', 'background'].includes(s.activity) ? s.activity : 'stopped';
  const out = {
    sessionId: s.sessionId,
    title: String(s.title || untitled).slice(0, 200),
    cwd: s.cwd || '',
    state: activity === 'waiting' ? 'prompt' : activity === 'working' ? 'working' : s.unseen ? 'unread' : 'idle',
    activity,
    unseen: !!s.unseen,
    running: s.running !== false,
    lastActiveAt: s.lastActiveAt || 0,
  };
  if (s.lastUserAt > 0) out.lastUserAt = s.lastUserAt;
  if (s.lastReplyAt > 0) out.lastReplyAt = s.lastReplyAt;
  /* When its latest turn ended, when that turn answered with quiet replies only (session-manager.js), which lastReplyAt
     leaves out: its supervisor is told of that turn's end. */
  if (s.quietAt > 0) out.quietAt = s.quietAt;
  if (s.lastTurnByUser === false) out.lastTurnByUser = false;
  if (s.lastTurnBySupervisor === true) out.lastTurnBySupervisor = true;
  /* Something of its own will wake it: a scheduled prompt, or what its engine's pending event lists (an alarm, a wait). */
  if (Number(s.waits) > 0 || (Array.isArray(s.scheduled) && s.scheduled.length)) out.alarm = true;
  if (activity === 'waiting') {
    out.waitingFor = reasonOf(s.waitingFor) || { kind: 'permission' };
  }
  return out;
}

/* Why a message cannot go to conversation `s` of `engine` now, worded for that agent, or '' when it can. A question
   its plan put to the user (`planQuestion`) counts as well. */
function busyReason(s, engine) {
  if (!s || s.activity !== 'waiting') return '';
  const w = s.waitingFor || {};
  if (w.kind === 'heldMessage') return '';
  const tool = typeof w.tool === 'string' ? w.tool.slice(0, 80) : '';
  if (engine === 'codex') return 'it is waiting for its user to approve a tool or answer a question';
  /* Antigravity's approvals and questions wait on its page in a window, as OpenCode's do. */
  if (engine === 'opencode' || engine === 'antigravity') {
    if (w.kind === 'question' || w.kind === 'planQuestion') return 'a question in its window is waiting for an answer';
    return tool ? `${tool} is waiting for approval in its window` : 'a tool is waiting for approval in its window';
  }
  if (w.kind === 'question') return 'it is waiting in its window for the user to answer its question';
  if (w.kind === 'plan') return 'it is waiting in its window for the user to approve its plan';
  if (w.kind === 'choice') return 'it is waiting in its window for the user to answer a dialog';
  if (w.kind === 'planQuestion') return 'it is waiting in its window for the user';
  return `it is waiting in its window for the user to approve ${tool || 'a tool'}`;
}

/* The badge and row actions of a goal: the badge says its status, dimmed unless it is active, and its hover what it has
   used of its budget and its objective; the actions are those of its status. A goal that is done has neither. */
function goalMarks(goal) {
  if (!goal || typeof goal !== 'object' || !GOAL_WORD[goal.status]) return null;
  const n = (x) => (Number(x) || 0).toLocaleString('en-US');
  const used = goal.tokenBudget ? `${n(goal.tokensUsed)} of ${n(goal.tokenBudget)} tokens` : `${n(goal.tokensUsed)} tokens, no budget`;
  const word = GOAL_WORD[goal.status];
  const can = Array.isArray(goal.actions) ? goal.actions : Object.keys(GOAL_ACTIONS).filter((a) => GOAL_ACTIONS[a].from.includes(goal.status));
  return {
    badge: { text: word, tooltip: `Goal (${word}, ${used}): ${String(goal.objective || '').slice(0, 240)}`, dim: goal.status !== 'active' },
    actions: Object.keys(GOAL_ACTIONS).filter((a) => can.includes(a) && GOAL_ACTIONS[a].from.includes(goal.status)).map((a) => `goal.${a}`),
  };
}

const PROC_KINDS = ['here', 'vscode', 'terminal', 'desktop', 'exec', 'other'];
/* A row's procs, at most 8, each { pid, startedAt, kind, label, host? }. */
function procsOf(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const p of v.slice(0, 8)) {
    if (!p || typeof p !== 'object' || !(Number.isInteger(p.pid) && p.pid > 0)) continue;
    const at = Number(p.startedAt);
    const e = { pid: p.pid, startedAt: Number.isFinite(at) && at > 0 ? at : 0, kind: PROC_KINDS.includes(p.kind) ? p.kind : 'other',
      label: String(p.label || '').slice(0, 80) };
    if ((e.kind === 'here' || e.kind === 'vscode') && Number.isInteger(p.host) && p.host > 0) e.host = p.host;
    out.push(e);
  }
  return out;
}

/* The kinds of work a row not open here can have left running: commands it detached, Codex's `codex exec` runs, and
   Claude Code's `claude -p` workers and `claude --bg` sessions. */
const LEFT_KINDS = Object.freeze(['detached', 'codexExec', 'workers', 'sessions']);
const leftTotal = (left) => LEFT_KINDS.reduce((sum, k) => sum + left[k], 0);

/* A row's leftRunning as counts, one for each of LEFT_KINDS, or null without any. */
function leftOf(v) {
  if (!v || typeof v !== 'object') return null;
  const n = (x) => Math.max(0, Math.floor(Number(x) || 0));
  const out = Object.fromEntries(LEFT_KINDS.map((k) => [k, n(v[k])]));
  return leftTotal(out) > 0 ? out : null;
}

/* The place an engine gives for Agent Tower's own background process (the conversation host) holding a conversation
   that no window using it shows: Claude Code's (src/engines/claude/sessions.js TOWER_HOST_PLACE) and Codex's
   (src/engines/codex/holders.js placeOf, 'agentTowerBackground'). Such a place is marked `background` for the session
   list, which opens the row here as one not open elsewhere: its chat page asks that process to let go of the
   conversation first (src/host/host-let-go.js). */
const BACKGROUND_PLACE = /^(?:the )?Agent Tower background process$/;
/* That place as Claude Code's engine names it, for an engine whose rows never name it (toSession `keptPlace`). */
const HOST_PLACE = 'the Agent Tower background process';
/* How often an open from the session list looks for the conversation's chat tab (openThere()). */
const OPEN_TAB_EVERY_MS = 250;
const backgroundPlace = (e) => String(e.kind || 'other') === 'other' && BACKGROUND_PLACE.test(String(e.label || ''));

/* `goal`, when given, is the goal the conversation open here knows, newer than the row's; `fork` puts Fork
   Conversation among the row's actions; `othersOnly` says the engine's places never include the process it runs here;
   `host` is what the conversation host says of it ({ activity, waitingFor, lastReplyAt, quietAt }, hostRuns()), or null;
   `untitled` the title of a row with none; `official`, the official agent whose tab in this window holds it as this
   window finds it, marks the place where another program has it open as that tab, when its engine did not; `steward`
   that the conversation is a supervisor, whose row the list draws with the supervisor's icon; `stoppable` that its row
   offers Stop... (docs/protocol.md Session); `keptPlace`, for an engine whose rows never name the conversation host's
   place, that one the host keeps with no page of it here gets that place (HOST_PLACE). */
function toSession(row, here, { goal = null, fork = false, othersOnly = false, host = null, untitled = 'New conversation', official = '', steward = false, keptIsLive = false, alive = null,
  stoppable = false, keptPlace = false } = {}) {
  /* `untitled` is the title of a new conversation, one with no message yet. */
  const spoke = Number(row.lastActiveAt) > 0 || Number(row.lastUserAt) > 0 || Number(row.lastReplyAt) > 0
    || !!(here && (Number(here.lastUserAt) > 0 || Number(here.lastReplyAt) > 0));
  const out = {
    sessionId: String(row.id),
    title: String((here && here.named && here.title) || row.title || (spoke ? '' : untitled)).slice(0, 500),
    cwd: String(row.cwd || ''),
    createdAt: Number(row.createdAt) || 0,
    lastActiveAt: Math.max(Number(row.lastActiveAt) || 0, (here && Number(here.lastActiveAt)) || 0),
    kind: ['background', 'subagent'].includes(row.kind) ? row.kind : 'user',
  };
  if (row.parentId) out.parentId = String(row.parentId);
  /* Its first message from the user, when that differs from its title (src/engines/contract.js listSessions
     `prompt`). */
  const prompt = typeof row.prompt === 'string' ? row.prompt.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
  if (prompt && prompt !== out.title) out.prompt = prompt;
  if (steward === true) out.steward = true;
  if (row.branch) out.branch = String(row.branch).slice(0, 200);
  if (row.worktree) out.worktree = String(row.worktree).slice(0, 100);
  /* The agent's own unread mark, which only the agent clears (noteSeen). */
  if (row.unseen === true) out.unseen = true;
  /* When this window's chat page of it last came to the front of a focused window (session-manager.js viewed()), which
     the session list counts as seen. */
  const viewed = Math.max(Number(row.viewedAt) || 0, (here && Number(here.viewedAt)) || 0);
  if (viewed) out.viewedAt = viewed;
  /* Its engine still runs it, as the conversation host does after its tab closed (src/engines/contract.js
     listSessions): the list does not count it closed. With `keptIsLive`, for an engine whose rows never set `live`, a
     conversation the host keeps (hostRuns `kept`) counts as live, as in OpenCode's source (session-source.js
     hostRuns). */
  if (row.live === true || (keptIsLive && host && host.kept === true)) out.live = true;
  /* For one open here, whether its program runs now (`alive`, docs/protocol.md Session), which its row's icon shows. */
  if (here && typeof alive === 'boolean') out.alive = alive;
  /* The engine's lines for the hover, such as what still runs after the turn, as the list takes them. */
  const hover = (Array.isArray(row.hover) ? row.hover : []).filter((l) => typeof l === 'string' && l.trim()).slice(0, 6).map((l) => l.slice(0, 200));
  if (hover.length) out.hover = hover;
  /* What one not open here left running: commands it detached and codex exec runs it started. */
  const left = leftOf(row.leftRunning);
  if (left) out.leftRunning = left;
  /* For a conversation open here, the number of background commands and sub-agents it runs; deleting it stops them. */
  const work = backgroundCount(here);
  if (work) out.backgroundCount = work;
  const marks = goalMarks(goal || row.goal);
  if (marks) out.badges = [marks.badge];
  const actions = [...(fork ? [FORK_OWN.id] : []), ...(marks ? marks.actions : [])];
  if (actions.length) out.actions = actions;
  if (stoppable === true) out.stoppable = true;
  /* Where else it is open. While this window has it open, Codex's places are this window's own app-server or one
     letting go of it; Claude Code's are other processes all the same. */
  if ((!here || othersOnly) && Array.isArray(row.elsewhere) && row.elsewhere.length) {
    /* With the official panel's marks (src/engines/contract.js elsewhere): which one, whether this window's, its pid. */
    out.elsewhere = row.elsewhere.slice(0, 8).filter((e) => e && typeof e === 'object').map((e) => ({ kind: String(e.kind || 'other'),
      label: String(e.label || '').slice(0, 80), detail: (Array.isArray(e.detail) ? e.detail : []).map((x) => String(x).slice(0, 200)), running: e.running === true,
      ...(e.official === 'claude' || e.official === 'codex' ? { official: e.official } : {}), ...(e.thisWindow === true ? { thisWindow: true } : {}),
      ...(Number.isInteger(e.pid) && e.pid > 0 ? { pid: e.pid } : {}), ...(backgroundPlace(e) ? { background: true } : {}),
      /* The start of its process, from which the list says how long it has run (src/process-lines.js detailNow). */
      ...(Number.isFinite(e.startedAt) && e.startedAt > 0 ? { startedAt: e.startedAt } : {}) }));
  }
  /* The conversation host keeping it while this window has no page of it open, for an engine whose rows never name
     that process (`keptPlace`): named and marked `background` as OpenCode's source does (session-source.js rowOf), so
     that, with the row `live`, the session list takes it for the host this window runs it in (src/session-list.js
     inHost). */
  if (keptPlace && keptIsLive && host && host.kept === true && !here && !(out.elsewhere || []).some((e) => e.background === true)) {
    out.elsewhere = [...(out.elsewhere || []), { kind: 'other', label: HOST_PLACE, detail: [], running: !!host.activity, background: true }];
  }
  /* The official tab of this window holding it, as this window finds it (`official`): the engine's place for it marked
     as that tab, or a place of its own when the engine names none, as Codex does for its page here. */
  if (official && (!here || othersOnly) && !(out.elsewhere || []).some((e) => e.thisWindow)) {
    const held = (out.elsewhere || []).find((e) => e.kind !== 'vscode');
    if (held) Object.assign(held, { official, thisWindow: true });
    else out.elsewhere = [...(out.elsewhere || []), { kind: 'other', label: official === 'codex' ? 'Codex\'s panel in this window' : 'Claude Code\'s panel in this window',
      detail: [], running: false, official, thisWindow: true }];
  }
  /* More than one process with it open, which the list draws as a warning. */
  if (Number.isInteger(row.processes) && row.processes > 1) out.processes = Math.min(row.processes, 99);
  /* Each process that has it open, the oldest first: its pid, start, place and, for this engine's own and another
     window's, the extension host that drives it. */
  const procs = procsOf(row.procs);
  if (procs.length) out.procs = procs;
  const lastUser = Math.max(Number(row.lastUserAt) || 0, (here && Number(here.lastUserAt)) || 0);
  /* The engine's last reply is that of a turn that ended with quiet replies only when it is no later than the end of
     that turn (`quietAt`) as this window or the conversation host saw it: there is nothing in it to read, and the session
     list counts the conversation seen up to then. */
  const quietAt = here ? Number(here.quietAt) || 0 : (host && Number(host.quietAt)) || 0;
  const listed = Number(row.lastReplyAt) || 0;
  const lastReply = Math.max(quietAt && listed <= quietAt ? 0 : listed, (here && Number(here.lastReplyAt)) || 0, (!here && host && Number(host.lastReplyAt)) || 0);
  if (lastUser) out.lastUserAt = lastUser;
  if (lastReply) out.lastReplyAt = lastReply;
  /* Open here with no message yet, as a new conversation's page before its first one, in a tab or in the sidebar (not
     the one the sidebar made for its empty view, which is not listed): the list's Next and Previous Conversation pass
     over it unless it is the one in front. */
  if (here && !lastUser && !lastReply && !(Number(row.lastActiveAt) > 0)) out.blank = true;
  if (quietAt) out.quietAt = quietAt;
  if (here) {
    const c = toConversation(here);
    out.activity = c.activity;
    out.running = true;
    if (c.waitingFor) out.waitingFor = c.waitingFor;
    if (here.unseen) out.unseen = true;
  } else if (host && host.activity) {
    /* The conversation host runs it with no page of it here: a turn, a wait for an answer, or background work after
       its turn, as its page showed while it was open. */
    out.activity = host.activity;
    if (host.waitingFor) out.waitingFor = host.waitingFor;
  } else if (row.status === 'working' || row.status === 'waiting') {
    /* Another process runs it, or the conversation host with no page of it here: the engine's list says so, and this
       window cannot drive it. What it waits for keeps the tool's name, as while its page was open. */
    out.activity = row.status === 'waiting' ? 'waiting' : 'working';
    if (row.waitingFor && row.waitingFor.kind) {
      out.waitingFor = reasonOf(row.waitingFor) || { kind: 'permission' };
    }
  } else if (left && leftTotal(left) > 0) {
    /* No turn runs, but something it started still does: the list draws the green ring. */
    out.activity = 'background';
  } else {
    out.activity = 'stopped';
    out.running = false;
  }
  /* Its engine has not yet read the times its last turn ended and its last reply landed (Codex's,
     src/engines/codex/session-list.js): nothing unread is counted until it has. One that runs, waits or has work
     running keeps the dot that shows it, whether Codex's own list, its marks or this window says so. */
  if (row.detail === false && !here && !host && out.activity === 'stopped') out.detail = false;
  return out;
}

/*
 * Pause, Resume or Clear Goal (`act` 'pause', 'resume' or 'clear') for Codex conversation `id`, through the Codex
 * engine of `backend` (src/host/backend.js). Resolves { outcome, reason }: 'done'; 'refused' when there is nothing to
 * change or Codex will not (another process has the conversation open, or this Codex has no goals), with the engine's
 * words for the user; or 'failed' with the error's message. Never rejects.
 */
async function changeGoal(backend, id, act) {
  const a = Object.prototype.hasOwnProperty.call(GOAL_ACTIONS, act) ? GOAL_ACTIONS[act] : null;
  if (!a) return { outcome: 'refused', reason: `${act} is not a goal action` };
  if (!id) return { outcome: 'refused', reason: 'There is no Codex conversation in front to change the goal of.' };
  let kind = '';
  try { kind = backend.engineOf(id); } catch (_) { kind = ''; }
  let e = null;
  try { e = typeof backend.engine === 'function' ? backend.engine('codex') : null; } catch (_) { e = null; }
  /* Before the engines run, the backend knows no conversation's engine. */
  if (kind !== 'codex' && (kind || e)) return { outcome: 'refused', reason: 'Only Codex conversations have goals.' };
  if (!e || typeof e[a.method] !== 'function') return { outcome: 'refused', reason: 'Codex has not started in this window yet.' };
  const said = (err) => ({ outcome: err && (err.code === 'elsewhere' || err.code === 'unsupported') ? 'refused' : 'failed',
    reason: String((err && err.message) || err).slice(0, 300) });
  try {
    /* Read first, so that a stale row or a command for the wrong state does not make or change a goal in Codex. */
    const goal = typeof e.goalOf === 'function' ? await e.goalOf(id) : undefined;
    if (goal === null) return { outcome: 'refused', reason: `Not ${a.done}: this conversation has no goal.` };
    if (goal && !a.from.includes(goal.status)) return { outcome: 'refused', reason: `Not ${a.done}: its goal is ${GOAL_STATE[goal.status] || goal.status}.` };
    const r = await e[a.method](id);
    if (act === 'clear' && r === false) return { outcome: 'refused', reason: `Not ${a.done}: this conversation has no goal.` };
    return { outcome: 'done', reason: '' };
  } catch (err) { return said(err); }
}

/* The agent's logo as { light, dark } file Uris, from `logo(engine)` (deps.logo); null without one. */
function logoOf(agent, logo) {
  try { return typeof logo === 'function' ? logo(agent.engine) || null : null; } catch (_) { return null; }
}

/*
 * The agent's work plan folder: Agent Tower's own plugin's data folder, in its home's plugin data folder. A folder not
 * there yet is still the answer: the core watches for it to appear.
 */
function planDirFor(agent, { env = process.env, home = os.homedir() } = {}) {
  return path.join(agent.home(env, home), 'plugins', 'data', agent.planDir);
}

/* The folders of `from` that can hold plans: absolute paths, a few at most. */
const usableDirs = (from) => (Array.isArray(from) ? from : []).filter((d) => typeof d === 'string' && d && path.isAbsolute(d)).slice(0, 4);

/*
 * The folder conversation `id`'s plan is read from: with the other copy's folders `from` (deps.plansFrom), the first of
 * them that has the plan, else the first of them; with none, `own`, this agent's.
 */
function readDirOf(from, own, id, exists = (p) => { try { return fs.existsSync(p); } catch (_) { return false; } }) {
  const dirs = usableDirs(from);
  if (!dirs.length) return own;
  if (dirs.length > 1) for (const d of dirs) if (exists(path.join(d, `${id}.json`))) return d;
  return dirs[0];
}

function createEngineSource(agent, deps) {
  const log = (line) => { try { if (deps.log) deps.log(`${agent.label} source: ${line}`); } catch (_) { /* not logged */ } };
  const vscode = deps.vscode;
  const env = deps.env || process.env;
  const home = deps.home || os.homedir();
  const exists = deps.exists || ((p) => { try { return fs.existsSync(p); } catch (_) { return false; } });
  const focused = emitter(), conversationsChanged = emitter(), sessionsChanged = emitter(), screenChanged = emitter();
  const subs = [];

  /* A conversation of this engine: as the backend knows it from the lists it read and the conversations it opened, or,
     for one it knows nothing of, as the conversation host has it open (deps.hostEngine), such as one of another
     window's folders whose tab closed while its agent goes on. */
  const engineKnown = (id) => {
    let e = '';
    try { e = String(deps.backend.engineOf(id) || ''); } catch (_) { e = ''; }
    if (!e && typeof deps.hostEngine === 'function') { try { e = String(deps.hostEngine(id) || ''); } catch (_) { e = ''; } }
    return e;
  };
  const mine = (id) => !!id && engineKnown(id) === agent.engine;
  const snapshotOf = (id) => { try { return deps.manager.has(id) ? deps.manager.snapshot(id) : null; } catch (_) { return null; } };
  /* Closing its page ends nothing of a conversation that goes on without it. */
  const outlives = (id) => { try { return typeof deps.goesOn === 'function' && deps.goesOn(id) === true; } catch (_) { return false; } };
  /* A Codex conversation open here that has no name yet has no title. */
  const unnamed = (s) => agent.engine === 'codex' && s && s.named === false;
  /* `alive: false` for one whose program has stopped though its page is open (programRuns), whose row the
     Conversations view draws with the framed icon. */
  const conversationOf = (s) => { const c = toConversation(unnamed(s) ? { ...s, title: '' } : s, untitledOf(agent.engine).entry); if (stewardOf(s.sessionId)) c.steward = true; if (outlives(s.sessionId)) c.outlivesPage = true;
    if (programRuns(s.sessionId) === false) c.alive = false; return c; };
  const trusted = () => { try { return !vscode || !vscode.workspace || vscode.workspace.isTrusted !== false; } catch (_) { return false; } };
  const activeTab = () => {
    try { const g = vscode.window.tabGroups.activeTabGroup; return g ? g.activeTab : undefined; } catch (_) { return undefined; }
  };
  const tabSession = (tab) => {
    try { return tab && deps.isChatTab(tab) ? deps.sessionOfUri(tab.input.uri) || '' : null; } catch (_) { return null; }
  };
  /* Whether a chat tab of this window holds the conversation. */
  const inTab = (id) => {
    try { return vscode.window.tabGroups.all.some((g) => g.tabs.some((t) => tabSession(t) === id)); } catch (_) { return false; }
  };
  /* The conversation the sidebar shows while it is on the screen, or ''. */
  const sidebarOne = () => { try { return typeof deps.sidebarFront === 'function' ? String(deps.sidebarFront() || '') : ''; } catch (_) { return ''; } };
  /* The conversation in front: the sidebar's while it is in front of the chat tabs (deps.sidebarAhead), unless a tab not
     ours is the active tab; else the chat tab's in front, or with no tab in front the sidebar's while it shows one. */
  const frontSession = () => {
    const tab = activeTab();
    if (typeof deps.sidebarAhead === 'function' && (!tab || tabSession(tab) !== null)) {
      let ahead = null;
      try { ahead = deps.sidebarAhead(); } catch (_) { ahead = null; }
      if (typeof ahead === 'string') return ahead;
    }
    if (tab) return tabSession(tab) || '';
    return sidebarOne();
  };

  const planDir = () => planDirFor(agent, { env, home });
  /* The other copy's folders the plans are read from (deps.plansFrom), none while Agent Tower's copy keeps them. */
  const plansFrom = () => { try { return typeof deps.plansFrom === 'function' ? usableDirs(deps.plansFrom(agent.engine)) : []; } catch (_) { return []; } };
  /* Where conversation `id`'s plan is read from. */
  const planFile = (id) => path.join(readDirOf(plansFrom(), planDir(), id, exists), `${id}.json`);
  /* A deleted conversation's plan and the files beside it in this agent's plan folder, for an agent whose program does
     not delete them (Antigravity's ids are UUIDs, as Codex's threads are: workplan removeThreadPlan). */
  const dropPlan = (id) => {
    try { const gone = removeThreadPlan(id, planDir()); if (gone.length) log(`deleted the plan files of ${id}: ${gone.join(', ')}`); } catch (e) { log(`could not delete the plan files of ${id}: ${(e && e.message) || e}`); }
  };
  /* A deleted Codex conversation's long pastes, which its page wrote in the conversation's own folder (codex-files.js). */
  const dropPastes = (id) => dropCodexPastes(id, agent.home(env, home)).then((gone) => {
    if (gone.length) log(`deleted the ${gone.length === 1 ? 'paste' : `${gone.length} pastes`} of ${id}`);
  }, (e) => log(`could not delete the pastes of ${id}: ${(e && e.message) || e}`));
  /* The goal the conversation open here knows (its goal() of src/engines/codex/goals.js), or null. */
  const goalHere = (id) => {
    try {
      const c = deps.manager.get ? (deps.manager.get(id) || {}).conversation : null;
      const g = c && typeof c.goal === 'function' ? c.goal() : null;
      return g && typeof g === 'object' && typeof g.then !== 'function' ? g : null;
    } catch (_) { return null; }
  };

  /* A conversation open here that waits for its first message with no thread (its standsBy(), as Codex's page for a
     new conversation): it is not listed, as Codex lists no conversation before its first message; the one that
     message starts is. */
  const waits = (id) => {
    try {
      const e = typeof deps.manager.get === 'function' ? deps.manager.get(id) : null;
      const c = e && e.conversation;
      return !!c && typeof c.standsBy === 'function' && c.standsBy() === true;
    } catch (_) { return false; }
  };
  /* The sidebar's conversation for its empty view before its first message (deps.sidebarStandby), or ''. */
  const standby = () => { try { return typeof deps.sidebarStandby === 'function' ? String(deps.sidebarStandby() || '') : ''; } catch (_) { return ''; } };
  /* The conversations open here that the lists have: not one that waits, nor the sidebar's for its empty view, which
     the user has not started either. */
  const open = () => { const spare = standby(); return deps.manager.list().filter((s) => mine(s.sessionId) && !waits(s.sessionId) && s.sessionId !== spare); };
  const briefOn = () => { try { return typeof deps.brief === 'function' && deps.brief(agent.engine) === true; } catch (_) { return false; } };
  const planOn = (full = false) => { try { return typeof deps.planOn !== 'function' || deps.planOn(agent.engine, full) !== false; } catch (_) { return true; } };
  /* The plan file a conversation's listing counts, while the work plan runs. */
  const keepsPlan = (id) => planOn() && exists(planFile(id));
  /* Whether the conversation is a supervisor (deps.steward, from src/host/supervisor-marks.js). */
  const stewardOf = (id) => { try { return deps.steward ? deps.steward(id) === true : false; } catch (_) { return false; } };
  const programRuns = (id) => { try { const v = deps.programRuns ? deps.programRuns(id) : null; return typeof v === 'boolean' ? v : null; } catch (_) { return null; } };
  const messages = deps.messages && typeof deps.messages === 'object' ? deps.messages : null;
  const supervise = deps.supervise && typeof deps.supervise === 'object' ? deps.supervise : null;
  /* Whether its agent can supervise now (deps.supervises): true when it does not say. */
  const supervisesNow = () => { try { return typeof deps.supervises !== 'function' || deps.supervises(agent.engine) !== false; } catch (_) { return true; } };
  const canPrefill = typeof deps.prefill === 'function';

  /* Resolves `doing` to an answer Agent Tower takes, or to 'uncertain' after `ms`. Never rejects. */
  function settled(doing, ms) {
    let timer = null;
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ outcome: 'uncertain', reason: 'this window took too long' }), ms); });
    const done = Promise.resolve().then(doing).then(
      (r) => (r && ['drafted', 'notReceived', 'uncertain'].includes(r.outcome) ? r : { outcome: 'uncertain', reason: 'an unexpected answer from this window\'s chat tab' }),
      (e) => ({ outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) }));
    return Promise.race([done, late]).finally(() => clearTimeout(timer));
  }

  /* A conversation in a restored chat tab that has not been shown yet (deps.restored), and loading it (deps.load). */
  const restored = (sessionId) => { try { return typeof deps.restored === 'function' && deps.restored(sessionId) === true; } catch (_) { return false; } };
  /* Whether the conversation's chat page keeps what is delivered in its message box (deps.trustHeld); false when it
     cannot tell. */
  const trustHeld = async (sessionId) => {
    if (typeof deps.trustHeld !== 'function') return false;
    try { return (await deps.trustHeld(sessionId)) === true; } catch (_) { return false; }
  };
  /* Whether the conversation host has the conversation open with no window showing it (deps.hostUnshown). */
  const hostUnshown = (sessionId) => { try { return typeof deps.hostUnshown === 'function' && deps.hostUnshown(sessionId) === true; } catch (_) { return false; } };
  /* Whether the session manager has it open here with no page since it opened it that way (session-manager.js
     openUnshown). */
  const unshownHere = (sessionId) => { try { return typeof deps.manager.unshown === 'function' && deps.manager.unshown(sessionId) === true; } catch (_) { return false; } };
  /* A conversation that runs in the conversation host takes a message without a page: one of a restored tab not shown
     yet, and one whose agent goes on there after its tab closed, opens here with no page (deps.openUnshown), and no tab
     comes to the front. With the conversations in this window, a restored tab is brought to the front (deps.load). */
  const opensUnshown = (sessionId) => outlives(sessionId) && typeof deps.openUnshown === 'function' && (restored(sessionId) || hostUnshown(sessionId));
  async function loaded(sessionId) {
    if (deps.manager.has(sessionId)) return true;
    if (opensUnshown(sessionId)) {
      try { await deps.openUnshown(sessionId); } catch (e) { log(`opening ${sessionId} with no page failed: ${(e && e.message) || e}`); }
      return deps.manager.has(sessionId);
    }
    if (!restored(sessionId) || typeof deps.load !== 'function') return false;
    try { await deps.load(sessionId); } catch (e) { log(`loading the restored tab of ${sessionId} failed: ${(e && e.message) || e}`); }
    return deps.manager.has(sessionId);
  }
  /* The engine's conversation open here, as the session manager holds it, or null. */
  const convOf = (sessionId) => {
    try { const e = typeof deps.manager.get === 'function' ? deps.manager.get(sessionId) : null; return (e && e.conversation) || null; } catch (_) { return null; }
  };
  /* Whether a row offers Stop... (conversation-stop.js). One open here: a Claude Code conversation while its program
     runs; one of an engine whose program other conversations share while its turn runs or waits, or it runs background
     work of its own. One the conversation host runs with no window showing it, while its turn or background work runs
     there: it opens here with no page to be stopped, as for a message (loaded()). */
  const stoppableRow = (id, here, host) => {
    if (here) {
      if (!conversationStop.canStop(agent.engine, convOf(id))) return false;
      if (['working', 'waiting'].includes(here.activity) || conversationStop.workOf(here).stops.length > 0) return true;
      return agent.engine === 'claude' && programRuns(id) === true;
    }
    return !!host && ['working', 'waiting', 'background'].includes(host.activity) && opensUnshown(id);
  };
  /* The sentence a read-only sub-agent gives for its message box sending nothing (a Codex sub-agent's readOnly()), or ''. */
  const readOnlyOf = (sessionId) => {
    try {
      const c = deps.manager.get ? (deps.manager.get(sessionId) || {}).conversation : null;
      const v = c && typeof c.readOnly === 'function' ? c.readOnly() : '';
      return typeof v === 'string' ? v : '';
    } catch (_) { return ''; }
  };
  /* Whether the conversation's plan asks the user a question since the user's last message while no turn runs. */
  const planAsks = (sessionId) => { try { return typeof deps.planAsks === 'function' && deps.planAsks(sessionId) === true; } catch (_) { return false; } };

  /* Whether Codex keeps a thread of the conversation, as it says itself (a Codex conversation's hasThread()); undefined
     when it does not say. */
  const hasThread = (sessionId) => {
    try {
      const c = deps.manager.get ? (deps.manager.get(sessionId) || {}).conversation : null;
      const v = c && typeof c.hasThread === 'function' ? c.hasThread() : undefined;
      return typeof v === 'boolean' ? v : undefined;
    } catch (_) { return undefined; }
  };

  /* Claude Code's crossSessionInbound for a Claude Code conversation (deps.inbound for the checks), '' otherwise. */
  const inboundOf = (sessionId) => {
    if (agent.engine !== 'claude') return '';
    try {
      const s = snapshotOf(sessionId);
      return (deps.inbound || crossSessionInbound)({ config: agent.home(env, home), cwd: s && s.cwd ? s.cwd : '' }) || '';
    } catch (_) { return ''; }
  };

  /* Why conversation `sessionId` takes no message while its plan has a question for the user asked after the user's
     latest message there, or '', for every agent, in the words of its waits (busyReason). */
  const planAsksWhy = (sessionId) => {
    try {
      const s = snapshotOf(sessionId) || {};
      const after = Number(s.lastUserAt) || 0;
      if (!after) return '';
      const plan = JSON.parse(fs.readFileSync(planFile(sessionId), 'utf8'));
      const asked = require('../../../src/folders').planQuestions(plan && plan.nodes).some((q) => Number(q.since) > after);
      return asked ? busyReason({ activity: 'waiting', waitingFor: { kind: 'planQuestion' } }, agent.engine) : '';
    } catch (_) { return ''; }
  };

  /* `answer`: the user's own answer from the Answer view (deliverAnswer), not a message, a supervisor's word or a notice. */
  async function deliver(sessionId, text, { answer = false } = {}) {
    if (!trusted()) return { outcome: 'notReceived', reason: 'the workspace is not trusted' };
    if (!mine(sessionId) || !(await loaded(sessionId))) return { outcome: 'notReceived', reason: 'the conversation is not open in this window' };
    const message = !!messages && isMessage(String(text));
    /* A Codex conversation that has had no message yet takes none from another conversation, as Codex's own extension's new tab. */
    const snap = message ? snapshotOf(sessionId) : null;
    if (snap && codexDeliver.unstarted(agent.engine, snap, () => lastRows.some((r) => String(r.id) === sessionId), hasThread(sessionId))) return { outcome: 'notReceived', reason: codexDeliver.UNSTARTED };
    /* A read-only sub-agent's page has no message box: what comes from elsewhere does not reach it. */
    const ro = readOnlyOf(sessionId);
    if (ro) return { outcome: 'notReceived', reason: NO_BOX };
    /* A Codex conversation whose plan asks the user a question it has not answered, with no turn running, takes no
       message from another conversation: it counts as waiting (deps.planAsks). */
    if (message && agent.engine === 'codex' && planAsks(sessionId)) return { outcome: 'notReceived', reason: codexDeliver.PLAN_ASKS, waiting: true };
    const inbound = message ? inboundOf(sessionId) : '';
    if (inbound === 'refuse') return { outcome: 'notReceived', reason: REFUSED };
    const own = answer && agent.engine === 'claude' && !isMessage(String(text)) && !supervisorLine.senderOf(String(text)) && !isNotice(String(text));
    const busy = own ? '' : busyReason(snapshotOf(sessionId), agent.engine);
    if (busy) return { outcome: 'notReceived', reason: busy, waiting: true };
    /* Nor does another conversation's message while a question the conversation's plan put to the user since the
       user's last message waits. */
    const asks = message ? planAsksWhy(sessionId) : '';
    if (asks) return { outcome: 'notReceived', reason: asks, waiting: true };
    /* A Claude Code conversation shown in a folder Claude Code does not trust starts nothing until the user answers its
       page. What comes meanwhile is refused, a timer's prompt included, except the user's own answer from the Answer
       view: those are the user's words, and they wait in the message box for the user to send once the page is
       answered. */
    if (agent.engine === 'claude' && await trustHeld(sessionId)) {
      if (!own || startsAsTimer(String(text)) || !messages || typeof messages.draft !== 'function') return { outcome: 'notReceived', reason: UNTRUSTED };
      return settled(() => Promise.resolve(messages.draft(sessionId, String(text), Date.now() + DRAFT_MS))
        .then((r) => (r && r.outcome === 'drafted' ? { outcome: 'drafted', reason: UNTRUSTED } : r)), DRAFT_MS);
    }
    /* Nor does another conversation's message where its user holds such messages; it does not go into the message box
       either. */
    if (message && inbound === 'hold') return { outcome: 'notReceived', reason: HELD };
    /* A Claude Code conversation another process has open, with no program of its own here, keeps what its page sends
       until that process lets it go (src/engines/claude/conversation.js wouldWait()); what is handed on from elsewhere
       is not taken then, so that its sender reaches that process through its inbox socket instead. */
    if (agent.engine === 'claude') {
      const e = typeof deps.manager.get === 'function' ? deps.manager.get(sessionId) : null;
      let away = null;
      try { away = e && e.conversation && typeof e.conversation.wouldWait === 'function' ? e.conversation.wouldWait() : null; } catch (_) { away = null; }
      if (away && away.reason === 'elsewhere') return { outcome: 'notReceived', reason: `it is open in ${away.where}, which has to let it go first`, waiting: true };
      /* Nor while it goes on in a program an earlier conversation host left, which nothing here reaches and which does
         not end by itself, as the host answers it (src/agent-host/module-api.js leftReason()): the conversation says
         so through leftHeld(), which a conversation the host runs gives this window among its fields. */
      let held = null;
      try { held = e && e.conversation && typeof e.conversation.leftHeld === 'function' ? e.conversation.leftHeld() : null; } catch (_) { held = null; }
      if (held && typeof held === 'object') return { outcome: 'notReceived', reason: require('../../../src/agent-host/module-api').leftReason(String(held.where || '')), waiting: true };
    }
    let taking;
    try {
      /* A Codex conversation takes what is handed to it into the turn that runs, as Codex's own extension hands it. */
      taking = deps.manager.send(sessionId, String(text), agent.engine === 'codex' ? { followUp: 'steer' } : undefined);
    } catch (e) {
      return { outcome: 'notReceived', reason: String((e && e.message) || e).slice(0, 200) };
    }
    /* Submitted once the conversation took it (src/delivery-receipt.js): one whose program stopped as it came, or that
       was let go of meanwhile, did not, and the answer says why. */
    return outcomeOf(await Promise.resolve(taking).catch(() => null));
  }

  /* The engine's rows the session list read last, kept for listConversations(): stopped conversations whose plans
     still have open rows belong in the Conversations view, and listing anew there would read the engine's records on
     every pass. */
  let lastRows = [];
  /* What the conversation host said of them at that listing (hostRuns). */
  let lastHosted = new Map();
  let elsewhereSig = '[]';
  /* The Codex conversations of the last listing that are not open here and count as running (codex-listed.js), or
     stopped with a plan file, as the Conversations view takes them. */
  function listedElsewhere() {
    const out = [];
    const t = Date.now();
    for (const r of lastRows) {
      if (deps.manager.has(r.id)) continue;
      const a = activityOfRow(r, t);
      if (!a || (!a.running && !keepsPlan(r.id))) continue;
      /* One the conversation host runs with no page here: its last reply, and whether a message from another
         conversation or a notice started its last turn, so that the reply is not announced as the user's. */
      const h = lastHosted.get(String(r.id)) || {};
      out.push(toConversation({ sessionId: r.id, title: r.title, cwd: String(r.cwd || ''), activity: a.activity, running: a.running, unseen: r.unseen === true,
        lastActiveAt: Number(r.lastActiveAt) || 0, lastUserAt: Number(r.lastUserAt) || 0, lastReplyAt: Math.max(Number(r.lastReplyAt) || 0, Number(h.lastReplyAt) || 0),
        lastTurnByUser: h.lastTurnByUser, lastTurnBySupervisor: h.lastTurnBySupervisor, waitingFor: a.waitingFor }, untitledOf(agent.engine).entry));
    }
    return out;
  }
  /* The line Codex's own list writes for each conversation deleted from it, in the chat pages' log. */
  const saidDeleted = (id) => {
    if (agent.engine !== 'codex') return;
    const r = lastRows.find((x) => String(x.id) === id);
    const snap = snapshotOf(id);
    const title = String((r && r.title) || (snap && snap.title) || '(untitled)').slice(0, 120);
    try { if (deps.log) deps.log(`Deleted "${title}" (${id}) from the session list`); } catch (_) { /* not logged */ }
  };
  /* Looks again whether the agent's program is there, for the row above the list (sessionsNotice, below); a Promise that
     never rejects. */
  let checkProgram = () => Promise.resolve();
  /* Why the agent's program cannot delete a conversation now, for an agent whose program deletes only from some version
     on (src/engines/registry.js deletesFrom): its engine's deleteRefusal() at the last listing, '' when it can, null
     before the engine has answered, which counts as not able to. Every other agent's is ''. */
  const versioned = !!(engineRegistry.byId(agent.engine) || {}).deletesFrom;
  let refusal = versioned ? null : '';
  let refusalAt = 0;
  let askingDeletes = null;
  const UNASKED = `${agent.label} has not said yet whether it can delete conversations here`;
  const deleteWhyNow = () => (refusal === null ? UNASKED : refusal);
  const noteRefusal = (why) => {
    refusalAt = Date.now();
    if (why === refusal) return;
    refusal = why;
    log(why ? `conversations cannot be deleted here: ${why}` : 'conversations can be deleted here');
    sessionsChanged.fire();
  };
  /* Reads it again at a listing: from this window's own channels when deps.deleteRefusal(engine) says (a string), as the
     conversation host runs this window's conversations on them too; else from the engine, at most every
     DELETES_KEPT_MS. A Promise that never rejects. A change is told as a change of the sessions, so that the list reads
     sessionActions again. */
  function checkDeletes() {
    if (!versioned) return Promise.resolve();
    let here = null;
    try { here = typeof deps.deleteRefusal === 'function' ? deps.deleteRefusal(agent.engine) : null; } catch (err) { log(`whether it can delete conversations: ${(err && err.message) || err}`); }
    if (typeof here === 'string') { noteRefusal(here); return Promise.resolve(); }
    if (askingDeletes) return askingDeletes;
    if (refusal !== null && Date.now() - refusalAt < DELETES_KEPT_MS) return Promise.resolve();
    askingDeletes = (async () => {
      let e = null;
      try { e = deps.backend && typeof deps.backend.engine === 'function' ? deps.backend.engine(agent.engine) : null; } catch (_) { e = null; }
      if (!e) return;
      let why = null;
      /* A conversation host of an earlier build has no such call: its engine deletes nothing. */
      if (typeof e.deleteRefusal !== 'function') why = engineRegistry.deleteRefusal(agent.engine, null);
      else { try { why = String((await e.deleteRefusal()) || ''); } catch (err) { log(`whether it can delete conversations: ${(err && err.message) || err}`); why = null; } }
      if (why !== null) noteRefusal(why);
    })().finally(() => { askingDeletes = null; });
    return askingDeletes;
  }
  /* What the conversation host says of this engine's conversations, by id: { activity, waitingFor } for one that runs a
     turn, waits for an answer or runs background work, lastReplyAt when its last reply landed, quietAt when its latest
     turn ended answering with quiet replies only, lastTurnByUser false when a message from another conversation or
     a notice started its last turn and the user wrote nothing in it, and lastTurnBySupervisor true when a supervisor's
     message for the user did. Every one the host keeps open is there, with
     `kept` (toSession keptIsLive). */
  async function hostRuns() {
    const out = new Map();
    if (typeof deps.hosted !== 'function') return out;
    let list = null;
    try { list = await deps.hosted(agent.engine); } catch (_) { list = null; }
    for (const c of Array.isArray(list) ? list : []) {
      if (!c || typeof c.id !== 'string') continue;
      const r = { kept: true };
      if (['working', 'waiting', 'background'].includes(c.state)) {
        r.activity = c.state;
        if (c.state === 'waiting') r.waitingFor = (c.waitingFor && typeof c.waitingFor === 'object' && reasonOf(c.waitingFor)) || { kind: 'permission' };
      }
      if (Number(c.lastReplyAt) > 0) r.lastReplyAt = Number(c.lastReplyAt);
      if (Number(c.quietAt) > 0) r.quietAt = Number(c.quietAt);
      if (c.lastTurnByUser === false) r.lastTurnByUser = false;
      if (c.lastTurnBySupervisor === true) r.lastTurnBySupervisor = true;
      out.set(c.id, r);
    }
    return out;
  }
  /* The Codex rows the session list last had on the screen (sessionsInView), for the Codex engine to read their goals
     (goalsOnScreen, src/engines/codex/goals.js): this window's own, named by its extension host's pid, as the
     conversation host's engine serves every window. Told again after each listing, as a conversation host that started
     again since knows none of them. */
  let inViewIds = [];
  const tellInView = () => {
    if (agent.engine !== 'codex') return;
    let e = null;
    try { e = deps.backend && typeof deps.backend.engine === 'function' ? deps.backend.engine(agent.engine) : null; } catch (_) { e = null; }
    if (!e || typeof e.goalsOnScreen !== 'function') return;
    const ids = inViewIds;
    Promise.resolve().then(() => e.goalsOnScreen(ids, String(process.pid))).catch((err) => log(`the goals of the rows on the screen: ${(err && err.message) || err}`));
  };
  async function listSessions(args = {}) {
    const folders = Array.isArray(args.folders) && args.folders.length ? args.folders : (deps.folders ? deps.folders() : []);
    const inHere = inFolders(folders);
    const checked = checkProgram();
    /* `hostPid`, this window's extension host, under which the official panels of this window run their processes
       also when the engine runs in the conversation host (src/engines/contract.js listSessions). `engines`: only this
       agent's rows are used, so an engine that runs a program only for its own rows (OpenCode) starts none for them. */
    const [rows, hosted] = await Promise.all([deps.backend.listSessions({ folders, hostPid: process.pid, engines: [agent.engine] }), hostRuns()]);
    await checked;
    /* The engines run once the backend has listed: whether this agent's program can delete conversations now. */
    await checkDeletes();
    lastRows = (Array.isArray(rows) ? rows : []).filter((r) => r && SESSION_ID.test(String(r.id || '')) && (r.engine || deps.backend.engineOf(r.id)) === agent.engine);
    lastHosted = hosted;
    if (inViewIds.length) tellInView();
    /* The conversations a tab of Codex's panel in this window holds (deps.officialThreads), which Codex's list names only
       as held by a Codex process. Claude Code's engine marks its panel's itself. */
    let heldHere = new Set();
    if (agent.engine === 'codex' && typeof deps.officialThreads === 'function') { try { heldHere = new Set(deps.officialThreads()); } catch (_) { heldHere = new Set(); } }
    /* The Codex conversations not open here that the Conversations view lists come from these rows. */
    if (agent.engine === 'codex') { const sig = JSON.stringify(listedElsewhere().map((c) => [c.sessionId, c.activity, c.running, c.title])); if (sig !== elsewhereSig) { elsewhereSig = sig; conversationsChanged.fire(); } }
    if (typeof deps.noted === 'function') { try { deps.noted(lastRows); } catch (e) { log(`noting the rows failed: ${(e && e.message) || e}`); } }
    /* Who gave each Codex conversation its title, beside its plan, as Codex's own list records it (codex-titles.js). */
    if (agent.engine === 'codex' && deps.records) { try { noteCodexTitles(deps.records, lastRows); } catch (e) { log(`recording the titles failed: ${(e && e.message) || e}`); } }
    /* And who gave each Claude Code conversation its title, by where the engine's row says it came from (claude-titles.js). */
    if (agent.engine === 'claude' && deps.records) { try { noteClaudeTitles(deps.records, lastRows); } catch (e) { log(`recording the titles failed: ${(e && e.message) || e}`); } }
    /* And of each Antigravity conversation, which agy names itself (antigravity-titles.js). */
    if (agent.engine === 'antigravity' && deps.records) { try { noteAntigravityTitles(deps.records, lastRows); } catch (e) { log(`recording the titles failed: ${(e && e.message) || e}`); } }
    const spare = standby();
    const sessions = (Array.isArray(rows) ? rows : [])
      /* A row may come without `engine`; backend.engineOf() has it from the listing. */
      .filter((r) => r && SESSION_ID.test(String(r.id || '')) && (r.engine || deps.backend.engineOf(r.id)) === agent.engine)
      /* The sidebar's conversation for its empty view, as open() leaves it out. */
      .filter((r) => !spare || String(r.id) !== spare)
      /* The engine marks a row in another working tree of a folder's repository with that tree's name. */
      .filter((r) => !folders.length || !!r.worktree || inHere(r.cwd))
      /* A conversation that has had no message, such as a copy whose tab closed while the conversation host keeps its
         program running, has no time: it is listed only while it is open here, as the agents list no empty one. */
      .filter((r) => Number(r.createdAt) > 0 || Number(r.lastActiveAt) > 0 || !!snapshotOf(r.id))
      .map((r) => { const here = snapshotOf(r.id); return toSession(r, here, { goal: here ? goalHere(r.id) : null, fork: forks(r), othersOnly: agent.engine === 'claude', host: hosted.get(String(r.id)) || null, untitled: untitledOf(agent.engine).row,
        official: heldHere.has(String(r.id)) ? agent.engine : '', steward: stewardOf(r.id), alive: here ? programRuns(r.id) : null,
        /* Codex's and Antigravity's rows never set `live`, and Antigravity's never name the host's place either. */
        keptIsLive: agent.engine === 'codex' || agent.engine === 'antigravity', keptPlace: agent.engine === 'antigravity',
        stoppable: stoppableRow(String(r.id), here, hosted.get(String(r.id)) || null) }); });
    /* A conversation open here that the engine's list does not have yet, such as a new one before its first message, and
       a conversation from another project whose page is in this window, which the list gets with that project's name
       (`project`) so that a tab open here is found in it. */
    for (const s of open()) {
      if (sessions.some((x) => x.sessionId === s.sessionId)) continue;
      const outside = folders.length > 0 && !inHere(s.cwd);
      if (outside && !s.cwd) continue;
      const row = toSession({ id: s.sessionId, title: unnamed(s) ? '' : s.title, cwd: s.cwd, createdAt: s.lastActiveAt }, s, { goal: goalHere(s.sessionId), fork: forks({ id: s.sessionId }), untitled: untitledOf(agent.engine).row,
        steward: stewardOf(s.sessionId), stoppable: stoppableRow(s.sessionId, s, null) });
      if (outside) row.project = path.basename(s.cwd) || s.cwd;
      sessions.push(row);
    }
    return { sessions, cursor: null };
  }

  /* Whether a row offers Fork Conversation: a conversation of the user's, not a subagent's, whose engine can copy it. */
  const forks = (r) => {
    if (typeof deps.fork !== 'function' || !r || r.parentId) return false;
    try { return deps.backend.canFork(String(r.id)) === true; } catch (_) { return false; }
  };
  /* The temporary conversations of an agent whose program deletes conversations (docs/protocol.md, Temporary
     conversations): started from the list's hourglass, marked on their tab (deps.temporary, src/host/temporary.js), and
     deleted once Agent Tower asks: by Codex's and Claude Code's engines (deleteTemporary), with their plans and, for
     Codex, those of their subagents; by Antigravity's deleteSession, its plan removed here (dropPlan). One whose
     program cannot delete now starts none (sessionActions `temporary`), and the ones it has wait as its delete says. */
  const temps = () => {
    try { return agent.temporary !== false && typeof deps.temporary === 'function' ? deps.temporary(agent.engine) : null; } catch (_) { return null; }
  };
  const canTemp = () => { const t = temps(); try { return !!t && t.supported() === true; } catch (_) { return false; } };
  async function removeTemporary(id, args) {
    const t = temps();
    if (!canTemp()) return { sessionId: id, outcome: 'refused', reason: 'Not deleted: this window does not keep temporary conversations.' };
    if (!t.registered(id)) return { sessionId: id, outcome: 'refused', reason: 'Not deleted: it is not a temporary conversation.' };
    if (deps.manager.has(id)) return { sessionId: id, outcome: 'refused', reason: 'it is open in this window' };
    let e = null;
    try { e = deps.backend && typeof deps.backend.engine === 'function' ? deps.backend.engine(agent.engine) : null; } catch (_) { e = null; }
    if (e && typeof e.deleteTemporary !== 'function' && typeof e.deleteSession === 'function') return removeBySession(e, id);
    if (!e || typeof e.deleteTemporary !== 'function') return { sessionId: id, outcome: 'refused', reason: `Not deleted: ${agent.label} has not started in this window yet.` };
    const r = (await (args && args.keepScratch === true ? e.deleteTemporary(id, { keepScratch: true }) : e.deleteTemporary(id))) || {};
    const outcome = ['done', 'refused', 'failed'].includes(r.outcome) ? r.outcome : 'failed';
    if (outcome === 'done') {
      saidDeleted(id);
      /* Claude Code's engine deletes the plan files with the conversation, as it does for any it deletes. */
      for (const x of agent.engine === 'codex' ? [id, ...(Array.isArray(r.children) ? r.children : [])] : []) {
        try { removeThreadPlan(String(x), planDir()); } catch (err) { log(`could not delete the plan files of ${x}: ${(err && err.message) || err}`); }
        await dropPastes(String(x));
      }
      if (typeof deps.forget === 'function') { try { deps.forget(id); } catch (_) { /* nothing kept */ } }
    }
    const children = outcome === 'done' && Array.isArray(r.children) ? r.children.map(String).filter((x) => SESSION_ID.test(x)) : [];
    return { sessionId: id, outcome, reason: String(r.reason || '').slice(0, 300), ...(children.length ? { children } : {}) };
  }
  /* A temporary conversation of an engine with no deleteTemporary (Antigravity's): its deleteSession, then its plan and
     the files beside it, as the conversation host deletes one (src/agent-host/temp-delete.js); the core removes its
     scratch folders once this answers 'done' (docs/protocol.md). One its program never saved, as one closed before its
     first message, counts as deleted; one its program cannot delete now is refused with the reason. */
  async function removeBySession(e, id) {
    try { await e.deleteSession(id); } catch (err) {
      const code = err && err.code;
      if (code !== 'noConversation') {
        return { sessionId: id, outcome: code === 'unsupported' || code === 'elsewhere' ? 'refused' : 'failed', reason: String((err && err.message) || err).slice(0, 300) };
      }
    }
    dropPlan(id);
    if (typeof deps.forget === 'function') { try { deps.forget(id); } catch (_) { /* nothing kept */ } }
    if (typeof deps.dropped === 'function') { try { deps.dropped([id]); } catch (_) { /* nothing kept */ } }
    return { sessionId: id, outcome: 'done', reason: '' };
  }

  /* Opens `id` through the window (deps.open), true once it has opened, or for a tab once a chat tab of it is in this
     window: deps.open() resolves when the conversation has opened in its tab, which takes about a minute for one whose
     program elsewhere still holds it as it lets go, as Codex keeps its lock after the Agent Tower background process
     or another window let go of it. The tab says what becomes of it from then on. */
  function openThere(id, where, how) {
    const opening = Promise.resolve().then(() => deps.open(id, where, how));
    if (where === 'sidebar') return opening.then((r) => r === true);
    return new Promise((resolve, reject) => {
      let over = false;
      const timer = setInterval(() => { if (inTab(id)) end(resolve, true); }, OPEN_TAB_EVERY_MS);
      function end(fn, v) { if (over) return; over = true; clearInterval(timer); fn(v); }
      opening.then((r) => end(resolve, r === true), (e) => { if (over) log(`opening ${id}: ${(e && e.message) || e}`); else end(reject, e); });
    });
  }

  async function runOne(action, id, args) {
    try {
      if (action === FORK_OWN.id) {
        if (!mine(id)) return { sessionId: id, outcome: 'refused', reason: `this is not a ${agent.label} conversation` };
        if (!forks({ id })) return { sessionId: id, outcome: 'refused', reason: `${agent.label} cannot fork this conversation from here` };
        return { sessionId: id, outcome: (await deps.fork(id)) === true ? 'done' : 'failed', reason: '' };
      }
      if (agent.engine === 'codex' && /^goal\.(pause|resume|clear)$/.test(action)) {
        if (!mine(id)) return { sessionId: id, outcome: 'refused', reason: `this is not a ${agent.label} conversation` };
        return { sessionId: id, ...(await changeGoal(deps.backend, id, action.slice(5))) };
      }
      if (action === 'open') {
        if (!mine(id)) return { sessionId: id, outcome: 'refused', reason: `this is not a ${agent.label} conversation` };
        const where = placeOf(args);
        /* Agent Tower's for a supervisor: `background`, its tab opens behind the one in front; `unshown`, no tab. */
        const how = shownAs(args);
        if ((await (how && how.unshown ? Promise.resolve().then(() => deps.open(id, where, how)) : openThere(id, where, how))) === true) return { sessionId: id, outcome: 'done', reason: '' };
        return { sessionId: id, outcome: 'failed', reason: `${agent.label} could not open that conversation ${where === 'sidebar' ? 'in the sidebar' : 'in a tab'}` };
      }
      if (action === 'rename') {
        const title = String((args && args.title) || '').replace(/\s+/g, ' ').trim();
        if (!title) return { sessionId: id, outcome: 'refused', reason: 'the title is empty' };
        if (deps.records) {
          const by = args && args.by != null && args.by !== '' ? args.by : 'user';
          return { sessionId: id, ...(await renameRecorded(deps.records, id, title, { by, steward: args && args.steward }, (i, t) => deps.backend.renameSession(i, t))) };
        }
        await deps.backend.renameSession(id, title);
        return { sessionId: id, outcome: 'done', reason: '' };
      }
      if (action === 'delete') {
        if (args && args.temporary === true) return removeTemporary(id, args);
        /* One open here with no page, as Stop... opens one the conversation host runs (loaded()), is let go of here
           once nothing runs in it, which its snapshot here says sooner than the host's state file does. */
        let letGo = false;
        if (deps.manager.has(id)) {
          if (!unshownHere(id)) return { sessionId: id, outcome: 'refused', reason: 'it is open in this window' };
          if (toConversation(snapshotOf(id) || {}).activity !== 'stopped') return { sessionId: id, outcome: 'refused', reason: 'it is still running' };
          deps.manager.letGo(id);
          if (deps.manager.has(id)) return { sessionId: id, outcome: 'refused', reason: 'it is open in this window' };
          letGo = true;
        }
        const snap = letGo ? null : await listSessions({ folders: [] }).then((r) => r.sessions.find((s) => s.sessionId === id), () => null);
        if (snap && (snap.activity === 'working' || snap.activity === 'waiting')) return { sessionId: id, outcome: 'refused', reason: 'it is running in another process' };
        let r = null;
        /* keepScratch: the scratch folders stay, for Agent Tower to remove those the user leaves ticked. */
        try { r = await (args && args.keepScratch === true ? deps.backend.deleteSession(id, { keepScratch: true }) : deps.backend.deleteSession(id)); } catch (e) {
          /* Another process holds it, or is letting go of it: the engine's words say which, and when to try again. So
             do they of a program too old to delete it, and of one that keeps no such conversation. */
          if (e && (e.code === 'elsewhere' || e.code === 'unsupported' || e.code === 'noConversation')) return { sessionId: id, outcome: 'refused', reason: String(e.message || 'it is open in another process').slice(0, 300) };
          throw e;
        }
        saidDeleted(id);
        /* The sub-agents Codex deleted with it (its engine's deleteSession gives their ids), whose records go
           with it. */
        const children = agent.engine === 'codex' && r && Array.isArray(r.children) ? r.children.map(String).filter((x) => SESSION_ID.test(x) && x !== id) : [];
        /* Its plan, wake-up and the other files beside them, which the confirmation listed: nothing else clears them. */
        if (agent.engine === 'codex') {
          for (const x of [id, ...children]) {
            try {
              const gone = removeThreadPlan(x, planDir());
              if (gone.length) log(`deleted the plan files of ${x}: ${gone.join(', ')}`);
            } catch (e) { log(`could not delete the plan files of ${x}: ${(e && e.message) || e}`); }
            await dropPastes(x);
          }
        }
        /* An Antigravity conversation's plan and the files beside it, which agy does not keep. */
        if (agent.engine === 'antigravity') dropPlan(id);
        /* Lets the window forget what it keeps for each by id, such as its Focus view (deps.dropped). */
        if (typeof deps.dropped === 'function') { try { deps.dropped([id, ...children]); } catch (_) { /* nothing kept */ } }
        return { sessionId: id, outcome: 'done', reason: '', ...(children.length ? { children } : {}) };
      }
      /* Agent Tower's closeConversation() sends this only for a conversation that is not busy, or once confirmed. A
         tab VS Code restored with its window and nobody has looked at yet has no page, and closes as a shown one does,
         as a supervisor asks it to through the conversation host (src/agent-host/host-supervisors.js close). */
      if (action === 'close') {
        if (!source.shows(id) && !restored(id)) return { sessionId: id, outcome: 'refused', reason: 'Not closed: it is not shown in this window.' };
        if (typeof deps.closeTabs !== 'function') return { sessionId: id, outcome: 'refused', reason: 'Not closed: this window cannot close conversation tabs.' };
        await deps.closeTabs(id);
        return { sessionId: id, outcome: 'done', reason: '' };
      }
      /* Stop... once the user confirmed it (docs/protocol.md): what conversation-stop.js stops for this engine, the
         messages that wait to go in taken back first with `discardHeld`. One the conversation host runs with no page
         here opens here with no page first, as for a message. */
      if (action === 'stop') {
        if (!mine(id)) return { sessionId: id, outcome: 'refused', reason: `this is not a ${agent.label} conversation` };
        if (!(await loaded(id))) return { sessionId: id, outcome: 'refused', reason: 'Not stopped: it is not open in this window.' };
        const discard = !!args && args.discardHeld === true;
        log(`stopping ${id} from the session list${discard ? ', discarding the messages that wait to go in' : ''}`);
        const r = await conversationStop.stopNow({ engine: agent.engine, conv: convOf(id), snap: snapshotOf(id), discard });
        if (r.outcome !== 'done') log(`stopping ${id}: ${r.reason}`);
        return { sessionId: id, ...r };
      }
      return { sessionId: id, outcome: 'refused', reason: `${action} is not an action of this source` };
    } catch (e) {
      return { sessionId: id, outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) };
    }
  }

  async function runSessionAction(action, sessionIds, args) {
    if (!trusted()) return { results: (sessionIds || []).map((id) => ({ sessionId: id, outcome: 'refused', reason: 'the workspace is not trusted' })) };
    if (action === 'create') {
      const temporary = !!args && args.temporary === true;
      if (temporary && !canTemp()) return { results: [{ sessionId: '', outcome: 'refused', reason: 'Not started: this window cannot start temporary conversations.' }] };
      if (temporary && deleteWhyNow()) return { results: [{ sessionId: '', outcome: 'refused', reason: `Not started: ${agent.label} cannot start temporary conversations: ${deleteWhyNow()}.` }] };
      try {
        /* A model or effort a supervisor named, checked against what this agent lists (deps.pickModel), the refusal
           naming the choices; the conversation starts with them. */
        const want = choiceOf(args);
        let picked = null;
        if (want.model || want.effort) {
          picked = typeof deps.pickModel === 'function' ? await deps.pickModel(agent.engine, want) : null;
          if (!picked || picked.why) {
            return { results: [{ sessionId: '', outcome: 'refused', reason: (picked && picked.why) || `${agent.label} cannot start a conversation with a chosen model in this window` }] };
          }
        }
        /* A temporary one asked for where this agent starts none opens in a tab. */
        const where = temporary && !temporaryPlaces(agent).includes(placeOf(args)) ? 'tab' : placeOf(args);
        const how = Object.assign(temporary ? { temporary: true } : {}, shownAs(args) || {}, firstOf(args), folderOf(args),
          picked && picked.model ? { model: picked.model } : {}, picked && picked.effort ? { effort: picked.effort } : {});
        const id = await deps.create(agent.engine, where, Object.keys(how).length ? how : undefined);
        if (temporary && typeof id === 'string' && id) temps().answered(id);
        const chose = Object.assign(picked && picked.model ? { model: engineRegistry.bareModel(picked.model) } : {}, picked && picked.effort ? { effort: picked.effort } : {});
        return { results: [Object.assign({ sessionId: typeof id === 'string' ? id : '', outcome: 'done', reason: '' }, chose)] };
      } catch (e) {
        return { results: [{ sessionId: '', outcome: 'failed', reason: String((e && e.message) || e).slice(0, 300) }] };
      }
    }
    const results = [];
    for (const id of Array.isArray(sessionIds) ? sessionIds : []) results.push(await runOne(action, String(id), args || {}));
    return { results };
  }

  const source = {
    protocol: PROTOCOL,
    get features() {
      return Object.freeze(['sessions', 'shows', 'shownIn', 'openHere', ...(typeof deps.sidebarFront === 'function' ? ['onScreen'] : []),
        ...(typeof deps.sidebarStandby === 'function' ? ['madeAhead'] : []), ...(briefOn() ? ['brief'] : []), ...(messages ? ['messages'] : []), ...(supervise && supervisesNow() && planOn(true) ? ['supervise'] : []),
        ...(canPrefill ? ['prefill'] : []), ...(typeof source.accountInfo === 'function' ? ['accountInfo'] : []),
        ...(typeof deps.setModel === 'function' && planOn() ? ['setModel'] : []),
        ...(typeof source.noteSeen === 'function' ? ['sessionSeen'] : []), ...(typeof source.importSessions === 'function' ? ['sessionImport'] : []),
        ...(typeof source.sessionsNotice === 'function' ? ['sessionsNotice'] : []), ...(canTemp() ? ['temporary'] : [])]);
    },
    id: agent.id,
    label: agent.label,
    extensionId: EXTENSION_ID,
    get logo() { return logoOf(agent, deps.logo); },
    get rowIcons() { return logoOf(agent, deps.rowIcons); },
    onDidChangeRowIcons: (fn) => (typeof deps.onDidChangeRowIcons === 'function' ? deps.onDidChangeRowIcons(fn) : { dispose() {} }),
    planDir,
    planPath: (sessionId) => (typeof sessionId === 'string' && SESSION_ID.test(sessionId) && planOn() ? planFile(sessionId) : null),
    /* The other copy's folders planPath() points into while it keeps the plans, for the core to watch. */
    planReadDirs: () => plansFrom(),
    onDidFocus: focused.event,
    onDidChangeConversations: conversationsChanged.event,
    onDidChangeSessions: sessionsChanged.event,
    get sessionActions() {
      let first = 'tab';
      try { first = typeof deps.firstPlace === 'function' ? deps.firstPlace() : 'tab'; } catch (_) { /* a tab */ }
      return actionsOf(agent, typeof deps.fork === 'function', first, deleteWhyNow());
    },
    /* The row above the plan, such as the offer of Python when none was found (deps.planNotice). */
    planNotice: () => { try { return deps.planNotice ? deps.planNotice(agent.engine) || null : null; } catch (_) { return null; } },
    onDidChangePlanNotice: (fn) => (typeof deps.onDidChangePlanNotice === 'function' ? deps.onDidChangePlanNotice(fn) : { dispose() {} }),

    /* A chat tab of another engine's conversation belongs to that engine's source. */
    sessionForTab(tab) {
      const id = tabSession(tab);
      if (id === null) return null;
      return id && mine(id) ? id : null;
    },
    isFocused(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return false;
      return frontSession() === sessionId && mine(sessionId);
    },
    /* The sidebar's conversation while the sidebar is on the screen, also beside a tab in front: the session list
       counts its replies seen. */
    onScreen(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return false;
      return sidebarOne() === sessionId && mine(sessionId);
    },
    onDidChangeScreen: screenChanged.event,
    /* The sidebar's conversation for its empty view before its first message (deps.sidebarStandby), which neither list
       has (open()): the Supervisor panel, which also learns of it from the conversation host, leaves it out too. */
    madeAhead(sessionId) {
      if (typeof sessionId !== 'string' || !sessionId) return false;
      return standby() === sessionId && mine(sessionId);
    },
    /* The ones open here, and the stopped ones of the last listing that have a plan file: Agent Tower keeps those whose
       plans have open rows (running: false). */
    async listConversations() {
      const here = open().map(conversationOf);
      /* The sidebar's conversation for its empty view counts as seen, so that the rows below do not list it either. */
      const spare = standby();
      const seen = new Set([...here.map((c) => c.sessionId), ...(spare ? [spare] : [])]);
      const stopped = (r) => ({ sessionId: r.id, title: String(r.title || untitledOf(agent.engine).entry).slice(0, 200), cwd: String(r.cwd || ''), state: 'idle',
        activity: 'stopped', unseen: false, running: false, lastActiveAt: Number(r.lastActiveAt) || 0,
        ...(r.lastUserAt > 0 ? { lastUserAt: r.lastUserAt } : {}), ...(r.lastReplyAt > 0 ? { lastReplyAt: r.lastReplyAt } : {}),
        ...((lastHosted.get(String(r.id)) || {}).lastTurnByUser === false ? { lastTurnByUser: false } : {}),
        ...((lastHosted.get(String(r.id)) || {}).lastTurnBySupervisor === true ? { lastTurnBySupervisor: true } : {}) });
      if (agent.engine === 'codex') {
        for (const c of listedElsewhere()) if (!seen.has(c.sessionId)) { seen.add(c.sessionId); here.push(c); }
      } else {
        for (const r of lastRows) {
          if (seen.has(r.id) || r.status === 'working' || r.status === 'waiting' || !keepsPlan(r.id)) continue;
          seen.add(r.id);
          here.push(stopped(r));
        }
      }
      /* A chat tab here that VS Code restored and has not shown since holds its conversation, as the window's entry
         counts it (window-sessions.js): listed, stopped, so that the Supervisor panel and the Conversations view take it
         as open here. */
      for (const r of lastRows) {
        if (seen.has(r.id) || !restored(r.id)) continue;
        seen.add(r.id);
        here.push(stopped(r));
      }
      return here;
    },
    /* A chat tab of this window that has no page of the conversation, as one VS Code restored and has not shown since,
       is opened (deps.open), which brings that tab to the front. With no chat tab of it, an official tab of this window
       that holds it comes to the front instead, with the offer to move it here (deps.official). */
    reveal(sessionId) {
      if (!mine(sessionId)) return Promise.resolve(false);
      const p = deps.manager.panelOf ? deps.manager.panelOf(sessionId) : null;
      if (p) {
        try { if (typeof deps.bringForward === 'function') deps.bringForward(p); else p.reveal(p.viewColumn); return Promise.resolve(true); } catch (_) { return Promise.resolve(false); }
      }
      if (restored(sessionId) || inTab(sessionId)) return Promise.resolve().then(() => deps.open(sessionId, 'tab')).then((r) => r === true, () => false);
      if (typeof deps.official !== 'function') return Promise.resolve(false);
      return Promise.resolve().then(() => deps.official(sessionId)).then((r) => r === true, () => false);
    },
    shows: (sessionId) => mine(sessionId) && !!(deps.manager.panelOf && deps.manager.panelOf(sessionId)),
    shownIn: (sessionId) => {
      if (!source.shows(sessionId)) return '';
      try { return deps.shownIn ? deps.shownIn(sessionId) : 'tab'; } catch (_) { return ''; }
    },
    /* { title, cwd } of conversation `sessionId` where no list here has it, for Agent Tower to tell its project and its
       title, as for a link: for Claude Code, from its transcript in any project folder of Claude Code's configuration
       folder (src/engines/claude/sessions.js); `cwd` is the folder a program continuing it starts in. null when not
       known. */
    rowOf(sessionId) {
      if (agent.engine !== 'claude' || !SESSION_ID.test(String(sessionId || ''))) return null;
      try {
        const claude = require('../../../src/engines/claude/sessions');
        const file = claude.transcriptOf(String(sessionId), { env });
        if (!file) return null;
        const s = claude.summarize(file) || {};
        const hints = [s.startCwd, s.cwd].filter((h) => typeof h === 'string' && h);
        const cwd = claude.startFolderOf(file, { hints }) || '';
        const title = claude.userTitleOf(file) || claude.sidecarTitleOf(file) || (typeof s.title === 'string' ? s.title : '');
        return cwd || title ? { title, cwd } : null;
      } catch (e) { log(`the row of ${sessionId}: ${(e && e.message) || e}`); return null; }
    },
    /* With `asked` (the user picked Open Here in Agent Tower's notice that no window of its project is open), a
       conversation the backend has neither listed nor opened is opened as well; the backend works out which agent it
       belongs to while opening it. */
    openHere(sessionId, _row, how) {
      const asked = !!how && how.asked === true && SESSION_ID.test(String(sessionId || ''));
      if (!trusted() || (!mine(sessionId) && !asked)) return Promise.resolve(false);
      /* For a supervisor: `background`, its tab opens behind the one in front, the focus left where it is; `unshown`, no
         tab. */
      return Promise.resolve().then(() => deps.open(sessionId, 'tab', shownAs(how))).then((r) => r === true, () => false);
    },
    canDeliver: (sessionId) => trusted() && mine(sessionId) && (deps.manager.has(sessionId) || restored(sessionId) || opensUnshown(sessionId)),
    deliverAnswer: (sessionId, text) => deliver(sessionId, text, { answer: true }).then(({ waiting, ...r }) => r),
    listSessions: (args) => listSessions(args).catch((e) => { log(`listing failed: ${(e && e.message) || e}`); return { sessions: [], cursor: null }; }),
    runSessionAction: (action, ids, args) => runSessionAction(action, ids, args).catch((e) => ({ results: (ids || []).map((id) => ({ sessionId: id, outcome: 'failed', reason: String((e && e.message) || e) })) })),
  };

  if (messages) {
    /* The work plan plugin's command and tool write requests on Agent Tower's channel. Claude Code's own SendMessage
       between its sessions is not offered here. */
    source.messaging = Object.freeze({ generic: true, channels: Object.freeze([]) });
  }
  if (messages || supervise) {
    /* 'send' goes to deps.messages and the supervisor kinds to deps.supervise, told which agent asks. A send from a
       Claude Code conversation that neither the backend nor the conversation host knows, such as a claude --bg session
       started in another folder, goes there too: the message check confirms it from that conversation's transcript.
       Never rejects; anything but true refuses the request. */
    source.madeRequest = (sessionId, kind, text, details) => Promise.resolve()
      .then(() => {
        const unknownClaude = kind === 'send' && agent.engine === 'claude' && !!sessionId && !engineKnown(sessionId);
        if (!mine(sessionId) && !unknownClaude) return false;
        const by = kind === 'send' ? messages : supervise;
        return by && typeof by.madeRequest === 'function' ? by.madeRequest(sessionId, kind, text, details, { engine: agent.engine }) : false;
      })
      .then((r) => r === true, () => false);
  }
  /* The rows the session list has on the screen, for the Codex engine to read their goals (tellInView). Returns nothing
     at once. */
  if (agent.engine === 'codex' && deps.backend && typeof deps.backend.engine === 'function') {
    source.sessionsInView = (sessionIds) => {
      inViewIds = [...new Set((Array.isArray(sessionIds) ? sessionIds : []).filter((id) => typeof id === 'string' && mine(id)))].slice(0, 200);
      tellInView();
    };
  }
  /* Account & usage: the engine's own figures, when it gives them. The engine is looked up when asked, since the
     backend makes the engines only once a conversation needs one; a change of the conversations here asks again. */
  let accountChanged = null;
  if (deps.backend && typeof deps.backend.engine === 'function') {
    const changed = emitter();
    subs.push(changed);
    let following = false;
    const usage = () => {
      let e = null;
      try { e = deps.backend.engine(agent.engine); } catch (_) { e = null; }
      if (!e || typeof e.accountInfo !== 'function') return null;
      if (!following && typeof e.onDidChangeAccountInfo === 'function') {
        following = true;
        try { const d = e.onDidChangeAccountInfo(() => changed.fire()); if (d) subs.push(typeof d === 'function' ? { dispose: d } : d); } catch (_) { /* no change events */ }
      }
      return e;
    };
    source.onDidChangeAccountInfo = changed.event;
    source.accountInfo = (args) => {
      const e = usage();
      if (!e) return null;
      try {
        const id = args && typeof args.sessionId === 'string' && mine(args.sessionId) ? args.sessionId : '';
        const r = e.accountInfo(id);
        if (!r || typeof r !== 'object' || typeof r.then === 'function') return null;
        /* Codex's part also links Codex Settings and, while signed in, Log out (src/host/codex-commands.js). */
        return agent.engine === 'codex' ? require('./codex-commands').accountLinks(r) : r;
      } catch (_) { return null; }
    };
    accountChanged = () => changed.fire();
  }
  /* Codex's own read marks, its archive, sections and pins, when its engine keeps them (markSeen(), importSessions()).
     The engine is looked up when asked, as for Account & usage. */
  /* What the list marks read or unread reaches this window's tabs of the conversations open here (deps.seenInList):
     their own unread mark, which only the source clears, and the envelope after their tab's title. */
  const seenHere = (ids, seen) => {
    if (typeof deps.seenInList !== 'function' || !ids.length) return;
    try { deps.seenInList(ids, seen !== false); } catch (e) { log(`read marks here: ${(e && e.message) || e}`); }
  };
  if (typeof deps.seenInList === 'function') source.noteSeen = (sessionIds, seen) => seenHere((Array.isArray(sessionIds) ? sessionIds : []).map(String).filter(mine), seen);
  if (deps.backend && typeof deps.backend.engine === 'function' && agent.engine === 'codex') {
    const engine = () => { try { return deps.backend.engine(agent.engine); } catch (_) { return null; } };
    source.noteSeen = (sessionIds, seen) => {
      const e = engine();
      const ids = (Array.isArray(sessionIds) ? sessionIds : []).map(String).filter(mine);
      seenHere(ids, seen);
      if (!e || typeof e.markSeen !== 'function' || !ids.length || !trusted()) return;
      Promise.resolve().then(() => e.markSeen(ids, seen !== false)).then((r) => {
        for (const x of Array.isArray(r) ? r : []) if (x && x.outcome === 'failed') log(`read mark of ${x.sessionId}: ${x.reason}`);
      }, (err) => log(`read marks: ${(err && err.message) || err}`));
    };
  }
  /* What the agent's own list kept, Codex's or Claude Code's and Claude Code Plus's (importSessions()). null while the
     engine is not running yet: Agent Tower asks again after the next change of the list. A Claude Code engine without
     the call, as in a conversation host of an earlier build, answers null too, so that the import waits for one that
     has it. */
  if (deps.backend && typeof deps.backend.engine === 'function' && (agent.engine === 'codex' || agent.engine === 'claude')) {
    source.importSessions = (args) => {
      let e = null;
      try { e = deps.backend.engine(agent.engine); } catch (_) { e = null; }
      if (!e) return Promise.resolve(null);
      if (typeof e.importSessions !== 'function') return Promise.resolve(agent.engine === 'claude' ? null : { archived: [], groups: [], pinned: [], colors: {} });
      const folders = args && Array.isArray(args.folders) ? args.folders : (deps.folders ? deps.folders() : []);
      return Promise.resolve().then(() => e.importSessions({ folders })).catch(() => null);
    };
  }
  /* What deleting a conversation removes, for the confirmation, as its engine says. The Codex engine is given the plan
     folder, so that it lists the conversation's plan and wake-up there, which the delete action removes; the Claude Code
     engine finds the work plan's files for itself. */
  if (deps.backend && typeof deps.backend.engine === 'function' && (agent.engine === 'codex' || agent.engine === 'claude')) {
    source.describeDeletion = (sessionIds) => {
      let e = null;
      try { e = deps.backend.engine(agent.engine); } catch (_) { e = null; }
      const ids = (Array.isArray(sessionIds) ? sessionIds : []).map(String).filter(mine);
      if (!e || typeof e.describeDeletion !== 'function' || !ids.length) return Promise.resolve([]);
      const opts = agent.engine === 'codex' ? [{ planDir: planDir() }] : [];
      return Promise.resolve().then(() => e.describeDeletion(ids, ...opts)).then((r) => (Array.isArray(r) ? r : []), (err) => {
        log(`what deleting removes: ${(err && err.message) || err}`);
        return [];
      });
    };
  }
  /* What Stop... stops and leaves running in each conversation, and the messages that wait to go in, for its
     confirmation (docs/protocol.md describeStop). One the conversation host runs with no page here opens here with no
     page first, as runOne('stop') opens it; one that cannot be stopped from here is left out. */
  source.describeStop = async (sessionIds) => {
    if (!trusted()) return [];
    const out = [];
    for (const id of (Array.isArray(sessionIds) ? sessionIds : []).map(String).filter((x) => SESSION_ID.test(x) && mine(x)).slice(0, 20)) {
      try {
        if (!(await loaded(id))) continue;
        const conv = convOf(id);
        if (!conversationStop.canStop(agent.engine, conv)) continue;
        out.push({ sessionId: id, ...(await conversationStop.planOf({ engine: agent.engine, conv, snap: snapshotOf(id) })) });
      } catch (e) { log(`what stopping ${id} stops: ${(e && e.message) || e}`); }
    }
    return out;
  };
  /* The row above the session list while Codex's or Antigravity's program is not found where the engine looks for it
     (its program()), and no channel of its channels setting names one. It is looked for again each time the list is
     read, and when deps.onDidChangeMissingNoted fires, and the row goes once it is found. A look the engine could not
     answer, as while no conversation host answers (src/engines/index.js askProgram()), changes nothing and tells the
     window nothing. Its Install offers to install the program (chat/src/host/agent-install.js).
     Like OpenCode's, it is left out while deps.missingNoted(engine) is false, as in a window where no conversation of
     that agent has been started or opened: many who use these pages never use Codex or Antigravity. */
  const MISSING_NOTICES = {
    codex: { text: 'Codex was not found. Install it with the button here, or install OpenAI\'s Codex extension, or set the program to start in agentTower.chat.codex.channels.',
      install: 'Install Codex', setting: 'agentTower.chat.codex.channels' },
    antigravity: { text: 'The Antigravity CLI (agy) was not found. Install it with the button here, or set the program to start in agentTower.chat.antigravity.channels.',
      install: 'Install Antigravity CLI', setting: 'agentTower.chat.antigravity.channels' },
  };
  if (deps.backend && typeof deps.backend.engines === 'function' && Object.prototype.hasOwnProperty.call(MISSING_NOTICES, agent.engine)) {
    const noticeChanged = emitter();
    subs.push(noticeChanged);
    /* Whether the program was looked for and not found; null before the first look. */
    let missing = null;
    let shown = false;
    const noted = () => { try { return typeof deps.missingNoted !== 'function' || deps.missingNoted(agent.engine) !== false; } catch (_) { return true; } };
    const update = () => {
      const next = missing === true && noted();
      if (next !== shown) { shown = next; noticeChanged.fire(); }
    };
    let looking = null;
    checkProgram = () => {
      if (looking) return looking;
      let unsaid = false;
      looking = (async () => {
        let e = null;
        try { e = (deps.backend.engines() || []).find((x) => x && x.id === agent.engine) || null; } catch (_) { e = null; }
        /* Without the engine nothing is known of its program. */
        if (!e) { missing = null; return; }
        let channels = [];
        try { channels = typeof e.channels === 'function' ? e.channels() || [] : []; } catch (_) { channels = []; }
        if ((Array.isArray(channels) ? channels : []).some((c) => c && typeof c.program === 'string' && c.program.trim())) { missing = false; return; }
        let found = '';
        const ask = typeof e.askProgram === 'function' ? () => e.askProgram() : typeof e.program === 'function' ? () => e.program() : () => '';
        try { found = String((await ask()) || ''); } catch (_) { unsaid = true; return; }
        missing = !found;
      })().catch(() => { missing = null; }).finally(() => {
        looking = null;
        update();
        /* The window shows its button for new Codex conversations once the program is known to be there. */
        if (!unsaid && missing !== null && typeof deps.programFound === 'function') { try { deps.programFound(agent.engine, missing === false); } catch (_) { /* no button */ } }
      });
      return looking;
    };
    if (typeof deps.onDidChangeMissingNoted === 'function') {
      try { const d = deps.onDidChangeMissingNoted(() => { update(); checkProgram(); }); if (d) subs.push(typeof d === 'function' ? { dispose: d } : d); } catch (_) { /* looked for with each list */ }
    }
    source.onDidChangeSessionsNotice = noticeChanged.event;
    const said = MISSING_NOTICES[agent.engine];
    source.sessionsNotice = () => (shown ? {
      text: said.text,
      actions: [{ label: said.install, command: 'agentTower.installAgent', arguments: [agent.engine] },
        { label: 'Open Settings', command: 'workbench.action.openSettings', arguments: [said.setting] }],
    } : null);
  }
  if (typeof deps.setModel === 'function') {
    /* Never rejects, and always answers with every field Agent Tower reads (src/host/set-model.js does the change). */
    source.setModel = (sessionId, args) => {
      const end = sourceAnswer;
      if (!trusted()) return Promise.resolve(end({ outcome: 'refused', reason: 'the workspace is not trusted' }));
      if (!mine(sessionId)) return Promise.resolve(end({ outcome: 'refused', reason: `this is not a ${agent.label} conversation` }));
      return Promise.resolve().then(() => deps.setModel(sessionId, args)).then(end, (e) => end({ outcome: 'failed', reason: String((e && e.message) || e) }));
    };
  }
  if (canPrefill) {
    /* Never rejects, as Agent Tower requires. */
    source.prefill = (sessionId, text) => {
      if (!trusted()) return Promise.resolve({ outcome: 'notReceived', reason: 'the workspace is not trusted' });
      if (!mine(sessionId)) return Promise.resolve({ outcome: 'notReceived', reason: 'no such conversation' });
      if (typeof text !== 'string' || !text) return Promise.resolve({ outcome: 'notReceived', reason: 'there is no text to put in' });
      return settled(() => deps.prefill(sessionId, text, Date.now() + PREFILL_MS), PREFILL_MS);
    };
  }

  /* Another program in its channels may delete or not: the next listing asks again at once, and the list lists anew. */
  if (versioned && vscode && vscode.workspace && typeof vscode.workspace.onDidChangeConfiguration === 'function') {
    try {
      subs.push(vscode.workspace.onDidChangeConfiguration((e) => {
        if (!e || typeof e.affectsConfiguration !== 'function' || !e.affectsConfiguration(`agentTower.chat.${agent.engine}.channels`)) return;
        refusalAt = 0;
        sessionsChanged.fire();
      }));
    } catch (_) { /* asked again DELETES_KEPT_MS after the last time */ }
  }
  /* Change events: the engine's list, and the conversations open here. */
  if (deps.backend && typeof deps.backend.onDidChangeSessions === 'function') {
    subs.push(deps.backend.onDidChangeSessions((e) => { if (!e || !e.sessionId || mine(e.sessionId)) sessionsChanged.fire(); }));
  }
  /* A turn that ends, or a window that lets go, in the conversation host: the engine itself tells no window that does not
     have the conversation open. */
  if (typeof deps.onDidChangeHost === 'function') subs.push(deps.onDidChangeHost(() => sessionsChanged.fire()));
  /* The plans moving to or from another copy's folder: the core reads planPath() and planReadDirs() again when the
     conversations change, and the lists look for the plans there. */
  if (typeof deps.onDidChangePlansFrom === 'function') {
    try { const d = deps.onDidChangePlansFrom(() => conversationsChanged.fire()); if (d) subs.push(typeof d === 'function' ? { dispose: d } : d); } catch (_) { /* read again with the next change */ }
  }
  /* The work plan turned on or off in the agent: the core reads planPath() and the features again with the conversations,
     and the lists their plans; the session list its rows. */
  if (typeof deps.onDidChangePlanOn === 'function') {
    try {
      const d = deps.onDidChangePlanOn(() => { conversationsChanged.fire(); sessionsChanged.fire(); });
      if (d) subs.push(typeof d === 'function' ? { dispose: d } : d);
    } catch (_) { /* read again with the next change */ }
  }
  if (deps.manager && typeof deps.manager.onDidChange === 'function') {
    subs.push(deps.manager.onDidChange((e) => {
      if (e && e.sessionId && !mine(e.sessionId)) return;
      if (accountChanged) accountChanged();
      conversationsChanged.fire();
      sessionsChanged.fire();
      /* A tab restored after a reload names its conversation before the engine is known; once it opens here, the tab
         in front may turn out to be this engine's. */
      refocus();
    }));
  }
  let front = '';
  function refocus() {
    const id = frontSession();
    const next = id && mine(id) ? id : '';
    if (next && next !== front) focused.fire({ sessionId: next });
    front = next;
  }
  try {
    if (vscode && vscode.window && vscode.window.tabGroups) {
      if (typeof vscode.window.tabGroups.onDidChangeTabs === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabs(refocus));
      if (typeof vscode.window.tabGroups.onDidChangeTabGroups === 'function') subs.push(vscode.window.tabGroups.onDidChangeTabGroups(refocus));
    }
  } catch (_) { /* no tab events: the core still asks isFocused() */ }
  if (typeof deps.onDidChangeSidebar === 'function') subs.push(deps.onDidChangeSidebar(() => { refocus(); screenChanged.fire(); }));

  return {
    source,
    refocus,
    /* Where the agent starts temporary conversations now: none while its program cannot delete them (deleteWhyNow). */
    temporaryPlaces: () => (deleteWhyNow() ? NOWHERE : temporaryPlaces(agent)),
    /* Account & usage reads this source's part again, as after a log out. */
    accountChanged: () => { if (accountChanged) accountChanged(); },
    /* Which conversations are supervisors changed: the list and the Conversations view read the rows again. */
    stewardsChanged: () => { conversationsChanged.fire(); sessionsChanged.fire(); },
    dispose() {
      for (const s of subs.splice(0)) { try { s.dispose(); } catch (_) { /* gone */ } }
      focused.dispose(); conversationsChanged.dispose(); sessionsChanged.dispose(); screenChanged.dispose();
    },
  };
}

/* Registers a source for each agent. Never throws. */
function registerAll(deps) {
  const made = [];
  const log = (line) => { try { if (deps && deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const core = deps && deps.core;
  if (!core || typeof core.registerSource !== 'function') return { dispose() {} };
  for (const agent of AGENTS) {
    try {
      const s = createEngineSource(agent, deps);
      let r;
      try { r = core.registerSource(s.source); } catch (e) { r = { accepted: false, code: 'failed', reason: String((e && e.message) || e) }; }
      if (r && r.accepted && r.registration) {
        log(`${agent.label} source: registered with Agent Tower as ${agent.id}`);
        made.push({ s, registration: r.registration, agent });
      } else {
        log(`${agent.label} source: Agent Tower did not accept it (${(r && r.code) || 'failed'}): ${(r && r.reason) || ''}`);
        s.dispose();
      }
    } catch (e) {
      log(`${agent.label} source could not be made: ${(e && e.message) || e}`);
    }
  }
  return {
    /* Where engine `engine`'s agent starts temporary conversations now, [] for one registered here that starts none now
       and for one not registered. */
    temporaryPlacesOf(engine) {
      const m = made.find((x) => x.agent.engine === engine);
      try { return m ? m.s.temporaryPlaces() : []; } catch (_) { return []; }
    },
    /* Account & usage reads every source's part again. */
    accountChanged() { for (const m of made) { try { m.s.accountChanged(); } catch (_) { /* read again with the next change */ } } },
    /* Every source lists its rows again, with the supervisors as they are now. */
    stewardsChanged() { for (const m of made) { try { m.s.stewardsChanged(); } catch (_) { /* read again with the next change */ } } },
    dispose() {
      for (const m of made.splice(0)) {
        try { m.registration.dispose(); } catch (_) { /* gone */ }
        m.s.dispose();
      }
    },
  };
}

module.exports = { registerAll, createEngineSource, planDirFor, readDirOf, logoOf, toConversation, toSession, changeGoal, busyReason, within, inFolders, temporaryPlaces, AGENTS, REFUSED,
  UNTRUSTED, HELD };
