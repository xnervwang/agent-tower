// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in this window. The window runs the supervisors service (src/supervisors/service.js) with what only a
 * window has: the session table it
 * builds from the core's list of every conversation (allConversations()) and the attention files of every window, and
 * the core's own calls for what a request does (deliver(), rename(), closeConversation(), resumeConversation(),
 * setModel(), answerDraft(), archive(), confirmRequest(), and a new conversation through its source's session actions).
 * It acts for the supervisors it shows: their requests, notices and switches. It also writes its window entry beside
 * the table (<dir>/windows/<pid>.json: its name, folders and the conversations it shows, by key), which the shared
 * Python reads to find the windows, and shows the Supervisor panel (src/supervisors/view.js). It writes the length of a
 * batch of notices, agentTower.supervisors.noticeBatchMinutes, beside the table as well (notice-batch.js), when it
 * starts keeping the supervisors and whenever the setting changes, for whichever place sends the notices.
 *
 * The conversation host runs the service itself (src/agent-host/modules.js) while agentTower.chat.runInBackground is on
 * and every conversation on this machine is one of this extension's chat pages, of an agent that runs there
 * (src/agent-host/remote.js HOST_ENGINES): the window
 * asks it to, and asks it to hand back when that stops holding. While the host holds the record of
 * src/agent-host/owner.js, this window carries nothing out: it keeps the panel, whose changes it hands
 * to the host, and does what only a window can do when the host asks (the window actions of
 * src/agent-host/window-actions.js). A host that goes away leaves the record holding nothing, and the windows carry
 * the requests out again.
 */
const fs = require('fs');
const path = require('path');
const sources = require('../sources');
const attention = require('../attention');
const { sharedHome } = require('../files');
const keys = require('./keys');
const service = require('./service');
const windowEntries = require('../../chat/src/shared/window-entries');
const { ownDomain } = require('../../chat/src/claude-workplan/pythons');
const owner = require('../agent-host/owner');
const { engineOfSource } = require('../agent-host/module-api');
const brand = require('../../chat/src/brand');
const engineRegistry = require('../engines/registry');
const openWorktree = require('./open-worktree');
const { createLastTyped } = require('./typed');
const windowEvents = require('./window-events');
const processStop = require('./process-stop');
const { mergeEnded, newerFailed } = require('./turn-ends');
const noticeBatch = require('./notice-batch');
const tokenMode = require('../token-mode');
const { whyNot } = require('../../chat/src/host/supervises-with');

const CONTEXT = 'agentTower.supervisorsKept';
const BATCH_SETTING = 'agentTower.supervisors.noticeBatchMinutes';
/* The id of this extension, which the sources of its own chat pages give as theirs. */
const SELF = `${brand.publisher}.${brand.packageName}`;
const STEP_MS = 30000;
/* How long after a judgment that changed with the conversations the window judges again before it asks the host to
   switch (steer()). */
const CONFIRM_MS = 5000;
const PASS_MS = 3000;
const READY_MS = 60000;
const ACTION_MS = 60000;
/* How often, and how far apart, a window tries again to open a conversation the host asks it to show. */
const OPEN_TRIES = 5;
const OPEN_RETRY_MS = 1000;

/* The folder as the system names it: on Windows with each folder's long name, which a short one (RUNNER~1) is not. */
const { realPath } = require('../folders');
/* The session action's arguments for a supervisor's new conversation (src/supervisors/relay.js openOf): 'none' opens it
   with no page, 'tab' behind the tab in front, 'show' in front; and its first message with the supervisor that asks
   (`first`), which a source that cannot start it now, as one whose agent is not installed here, may keep, to start it
   once it can and tell the supervisor (docs/protocol.md). `asker` is the supervisor's key as keys.js parse() gives it.
   `choice` is the model and effort the supervisor named, each only when it named one, which the source checks against
   what its agent lists and starts the conversation with. `folder`, the worktree made for the conversation, is the folder
   it works in instead of the window's; it takes no `first`, since a start kept until its agent is installed would make
   the conversation in a worktree already taken back. */
const placeArgs = (open) => (open === 'show' ? { where: 'tab' } : open === 'tab' ? { where: 'tab', background: true } : { where: 'tab', unshown: true });
const choiceArgs = (choice = {}) => Object.assign(typeof choice.model === 'string' && choice.model ? { model: choice.model } : {},
  typeof choice.effort === 'string' && choice.effort ? { effort: choice.effort } : {});
const createArgs = (open, asker, text, choice, folder = '') => ({ ...placeArgs(open), ...choiceArgs(choice),
  ...(folder ? { folder } : { first: { text: String(text || ''), supervisor: asker ? { sourceId: asker.sourceId, sessionId: asker.sessionId } : null } }) });
const foldCase = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/*
 * deps: vscode, host (src/host.js: api(), registry, say, trusted(), closing()), showsHere(sourceId, sessionId),
 * front() -> { sourceId, sessionId } of the conversation in front, home (the shared folder, whose supervisors/ holds the
 * table), view (true to show the panel), now(), procsOf(sourceId, sessionId) (optional: the processes the session list
 * has for a conversation, src/session-list.js sessionOf, each with its `where`), workOf(sourceId, sessionId) (optional:
 * the background work its engine follows, as the session list has it, undefined when its source does not list it),
 * archivedOf(sourceId, sessionId) (optional: whether the session list has it archived), createdOf(sourceId, sessionId)
 * (optional: when it started, as the session list has it, 0 when not known), endedWorkOf(sourceId, sessionId) (optional:
 * the background work it started that ended without finishing, as this window's chat pages heard of it, src/views.js);
 * failedOf(sourceId, sessionId) (optional: { at, error } when its latest turn ended with an error, as this window's chat
 * pages heard it, or null, src/views.js);
 * madeAhead(sourceId, sessionId) (optional: whether its source says it made the conversation ahead of one the user has
 * not started, as a chat sidebar's for its empty view, docs/protocol.md madeAhead);
 * wakes (optional: src/schedules/wakes.js createWakes(), which says which conversations a scheduled task will wake);
 * test seams: hostEngines (in place of
 * remote.js HOST_ENGINES), link(options) (in place of remote.js connectWindow), onEvent(fn) (in place of window-events.js
 * onEvent), confirmMs (in place of CONFIRM_MS).
 */
function create(deps) {
  const { vscode, host } = deps;
  const say = (l) => { try { host.say(l); } catch (_) { /* not logged */ } };
  const now = () => (deps.now ? deps.now() : Date.now());
  const shared = deps.home || sharedHome();
  const dir = path.join(shared, 'supervisors');
  const api = () => host.api || null;
  const subs = [];
  let svc = null, timer = 0, stepTimer = 0, watcher = null, publish = null, view = null, listening = null, closed = false, typedLast = null, tableMoved = null;
  /* Whether the conversation host carries the requests out now (owner.js), read before each pass; and whether this
     window wants it to. */
  const ownerFile = owner.fileOf(shared);
  let hostKeeps = false, wantNow = false, link = null;
  const readHost = () => { try { hostKeeps = !!owner.holder(ownerFile); } catch (_) { hostKeeps = false; } return hostKeeps; };

  const parse = (key) => keys.parse(key);
  const showsKey = (key) => { const p = parse(key); return !!p && deps.showsHere(p.sourceId, p.sessionId) === true; };
  /* Why conversation `key` cannot be a supervisor, as the Supervisor panel judges it in this window: its source here
     lists no 'supervise' (view.js, which the chat pages' sources decide with chat/src/host/supervises-with.js), the
     reason as that file words it; '' when it can, and null when no source here has it. */
  const cannotSupervise = (key) => {
    const p = parse(key);
    let source = null;
    try { source = p ? host.registry.get(p.sourceId) : null; } catch (_) { source = null; }
    if (!source) return null;
    if (sources.supports(source, 'supervise')) return '';
    return whyNot(engineOfSource(p.sourceId), { unloaded: () => tokenMode.unloadsPlugin(tokenMode.modeNow(vscode)) });
  };
  const folders = () => ((vscode.workspace.workspaceFolders || []).map((f) => f.uri && f.uri.fsPath).filter(Boolean));
  /* What conversations registered as their own (src/resources.js), where the worktree of one a supervisor opens is
     recorded. */
  let ownResources = null;
  const resources = () => deps.resources || ownResources || (ownResources = require('../resources').createResources({ say }));

  const archivedOf = (sourceId, sessionId) => {
    try { return typeof deps.archivedOf === 'function' && deps.archivedOf(sourceId, sessionId) === true; } catch (_) { return false; }
  };
  /* The title this window's session list has for a conversation that the core's list and the windows' reports give no
     title, as the conversation host's state file does for one whose program has not said its title yet. */
  const listTitleOf = (sourceId, sessionId) => {
    try { const v = typeof deps.titleOf === 'function' ? deps.titleOf(sourceId, sessionId) : ''; return typeof v === 'string' ? v : ''; } catch (_) { return ''; }
  };
  const createdOf = (sourceId, sessionId) => {
    try { const v = typeof deps.createdOf === 'function' ? Number(deps.createdOf(sourceId, sessionId)) : 0; return v > 0 ? v : 0; } catch (_) { return 0; }
  };
  const workOf = (sourceId, sessionId) => {
    try { const w = typeof deps.workOf === 'function' ? deps.workOf(sourceId, sessionId) : undefined; return Array.isArray(w) ? w : undefined; } catch (_) { return undefined; }
  };
  const endedWorkOf = (sourceId, sessionId) => {
    try { const w = typeof deps.endedWorkOf === 'function' ? deps.endedWorkOf(sourceId, sessionId) : []; return Array.isArray(w) ? w : []; } catch (_) { return []; }
  };
  const failedOf = (sourceId, sessionId) => {
    try { return typeof deps.failedOf === 'function' ? deps.failedOf(sourceId, sessionId) || null : null; } catch (_) { return null; }
  };
  /* The conversations a scheduled task will wake, which count as having an alarm of their own. */
  const wakes = deps.wakes || require('../schedules/wakes').createWakes({});
  const wokenByTask = (sourceId, sessionId) => { try { return wakes.has(sourceId, sessionId) === true; } catch (_) { return false; } };
  const procsOf = (sourceId, sessionId) => {
    try { const p = typeof deps.procsOf === 'function' ? deps.procsOf(sourceId, sessionId) : []; return Array.isArray(p) ? p : []; } catch (_) { return []; }
  };
  /* A conversation made ahead of one the user has not started, such as a chat sidebar's for its empty view, which the
     session list leaves out: the table leaves it out too until its first message. This window's sources name theirs
     (deps.madeAhead). Its entry beside the table lists them as `ahead` (aheadHere, from the last table) for the other
     windows and the conversation host, which see it only as a new conversation a window shows; they go by an entry's
     `ahead` only while the conversation has had no message. */
  let aheadHere = [];
  const madeAheadHere = (sourceId, sessionId) => { try { return typeof deps.madeAhead === 'function' && deps.madeAhead(sourceId, sessionId) === true; } catch (_) { return false; } };
  const aheadElsewhere = () => {
    try {
      return new Set(windowEntries.others(dir, { self: process.pid, domain: ownDomain() })
        .flatMap((w) => (Array.isArray(w.ahead) ? w.ahead.filter((k) => typeof k === 'string') : [])));
    } catch (_) { return new Set(); }
  };
  /* The session table: every conversation the core knows of, with what the windows report it doing. */
  const sessionsNow = () => {
    const out = new Map();
    let all = [];
    try { all = (api() && api().allConversations()) || []; } catch (_) { all = []; }
    let merged = new Map();
    /* What the windows of this machine say of the conversations they show (attention.js facts), for one this window's
       session list has no row of: its processes, start and archive. Another machine's process ids name nothing here. */
    const facts = new Map();
    try {
      const read = attention.readAll(path.join(shared, attention.ATTENTION_DIR), now());
      merged = read.merged;
      const domain = ownDomain();
      for (const n of read.needed.values()) if (n.facts && n.domain === domain) for (const [k, f] of n.facts) if (!facts.has(k)) facts.set(k, f);
    } catch (_) { merged = new Map(); }
    const add = (sourceId, sessionId, c, it) => {
      const key = keys.keyOf(sourceId, sessionId);
      if (!key) return;
      const had = out.get(key) || {};
      let plan = had.plan || '';
      if (!plan) { try { plan = (api() && api().planPathOf(sourceId, sessionId)) || ''; } catch (_) { plan = ''; } }
      const here = deps.showsHere(sourceId, sessionId) === true;
      const shownElsewhere = (() => { try { return typeof host.shownAnywhere === 'function' && host.shownAnywhere(sourceId, sessionId); } catch (_) { return false; } })();
      /* Its agent goes on in the conversation host with no page of it: open as one a window shows (src/host.js
         openAnywhere). */
      const alive = (() => { try { return typeof host.hostAlive === 'function' && host.hostAlive(sourceId, sessionId) === true; } catch (_) { return false; } })();
      const activity = it ? it.activity : had.activity || 'stopped';
      out.set(key, Object.assign(had, {
        key, sourceId, sessionId, label: (c && c.label) || (it && it.source) || had.label || keys.labelOf(key),
        /* The core's list has a title whole; a window's report cuts it to its MAX_TITLE (src/attention.js), with no
           ellipsis, so it does not replace one the core's list gave. */
        title: (c && c.title) || had.title || (it && it.title) || listTitleOf(sourceId, sessionId) || '', cwd: (c && c.cwd) || (it && it.cwd) || had.cwd || '',
        activity, running: true, waitingFor: it ? it.waitingFor : had.waitingFor || null,
        /* The core's list carries no unseen; the windows' reports (the attention files) do. */
        unseen: (it && it.unseen === true) || (c && c.unseen === true) || had.unseen === true,
        lastUserAt: Math.max(Number(had.lastUserAt) || 0, Number(it && it.lastUserAt) || 0),
        /* Something of its own will wake it: a scheduled prompt or an alarm, as its window reports it, or a scheduled
           task of Agent Tower's that sends to it. */
        alarm: !!(it && it.alarm) || had.alarm === true || wokenByTask(sourceId, sessionId),
        lastActiveAt: Math.max(Number(had.lastActiveAt) || 0, Number(c && (typeof c.lastActiveAt === 'number' ? c.lastActiveAt : Date.parse(c.lastActiveAt || ''))) || 0, Number(it && it.lastActiveAt) || 0),
        /* When its latest turn ended, for a turn that ran between two passes (notices.js): the later of its source's
           lastReplyAt and quietAt as the windows report them, quietAt being the end of a turn that answered with quiet
           replies only, which lastReplyAt leaves out. */
        endedAt: Math.max(Number(had.endedAt) || 0, Number(it && it.lastReplyAt) || 0, Number(it && it.quietAt) || 0),
        /* When it started, which "New conversations" goes by (service.js syncSwitches). */
        createdAt: had.createdAt || createdOf(sourceId, sessionId) || (facts.get(attention.keyOf(sourceId, sessionId)) || {}).createdAt || 0,
        plan, open: here || shownElsewhere || alive || !!(it && it.here) || had.open === true, here: here || had.here === true,
        /* The Supervisor panel (view.js) lists one a window shows, or one the conversation host runs a turn in,
           waits in or runs background work for with no window showing it. One the host only keeps, idle, after its tab
           closed is closed there, as the session list counts it, though it stays `open` for the leads and the list's
           room (service.js), since a message still reaches it. */
        onPanel: here || shownElsewhere || !!(it && it.here) || had.onPanel === true || (alive && ['working', 'waiting', 'background'].includes(activity)),
        supervises: (c && c.supervises === true) || had.supervises === true,
        /* Its page is open in this window but its program has stopped (its source's `alive` false), which its supervisor
           icon shows (view.js runsOf). */
        programStopped: !!(c && c.alive === false),
        procs: (had.procs && had.procs.length ? had.procs : null) || (() => { const p = procsOf(sourceId, sessionId); return p.length ? p : (facts.get(attention.keyOf(sourceId, sessionId)) || {}).procs || []; })(),
        /* The background work its engine follows, as the session list has it (src/session-list.js). */
        work: had.work || workOf(sourceId, sessionId),
        /* Archived in the session list, for an archive request, which answers one archived already so (service.js
           archiveAll). */
        archived: had.archived === true || archivedOf(sourceId, sessionId) || (facts.get(attention.keyOf(sourceId, sessionId)) || {}).archived === true,
        /* A new conversation: the host says it has had no message yet (src/agent-host/state.js `empty`). */
        empty: (c && c.empty === true) || had.empty === true,
      }));
      /* The background work it started that ended without finishing (the notices' `ended`), as this window's chat pages,
         the other windows (their attention files) and the conversation host (its state file, below) heard of it. */
      const ended = mergeEnded(had.endedWork, it && it.endedWork, endedWorkOf(sourceId, sessionId));
      if (ended.length) out.get(key).endedWork = ended;
      /* Its latest turn ended with an error (the notices' `failed`), as the same places heard it, the newest winning. */
      const failed = newerFailed(had.failed, it && it.failed, failedOf(sourceId, sessionId));
      if (failed) out.get(key).failed = failed;
    };
    for (const c of all) if (c && typeof c.sourceId === 'string' && typeof c.sessionId === 'string') add(c.sourceId, c.sessionId, c, merged.get(attention.keyOf(c.sourceId, c.sessionId)));
    for (const it of merged.values()) add(it.sourceId, it.sessionId, null, it);
    /* A conversation whose agent goes on in the conversation host with no page of it is in no window's list: the host's
       state file names it, with what it does. After a turn that answered with quiet replies only it is stopped with
       nothing unread, which no window reports, so that turn's end comes from the host's quietAt, also for one a source
       lists. */
    let hosted = [];
    try { hosted = typeof host.hostAliveList === 'function' ? host.hostAliveList() || [] : []; } catch (_) { hosted = []; }
    for (const h of hosted) {
      const key = keys.keyOf(h.sourceId, h.sessionId);
      if (!key) continue;
      if (out.has(key)) {
        const c = out.get(key);
        c.endedAt = Math.max(c.endedAt, Number(h.quietAt) || 0);
        const ended = mergeEnded(c.endedWork, h.endedWork);
        if (ended.length) c.endedWork = ended;
        const failed = newerFailed(c.failed, h.failed);
        if (failed) c.failed = failed;
        if (h.empty === true) c.empty = true;
        /* A window shows it, as the host counts the windows attached to it, before that window's own report says so. */
        if (Number(h.attached) > 0) c.onPanel = true;
        continue;
      }
      /* A conversation with no message yet that no window shows, such as a New Conversation tab closed before its first
         message, is left out; the host keeps it for a while like any conversation no window shows. */
      if (h.empty === true && !(Number(h.attached) > 0)) continue;
      add(h.sourceId, h.sessionId, { title: h.title, cwd: h.cwd, lastActiveAt: h.lastActiveAt, label: engineRegistry.labelOf(h.engine), empty: h.empty === true },
        { activity: h.state, waitingFor: h.waitingFor || null, lastReplyAt: h.lastReplyAt || 0, quietAt: h.quietAt || 0, lastActiveAt: h.lastActiveAt, endedWork: h.endedWork,
          failed: h.failed || null });
      if (Number(h.attached) > 0) out.get(key).onPanel = true;
    }
    const elsewhere = aheadElsewhere();
    aheadHere = [];
    for (const [key, c] of out) {
      if (madeAheadHere(c.sourceId, c.sessionId)) { aheadHere.push(key); out.delete(key); } else if (c.empty === true && elsewhere.has(key)) out.delete(key);
    }
    return [...out.values()];
  };

  /* Tells this window's chat pages that the supervisors may have changed (src/host.js stewardsMoved) while the
     conversation host keeps them and changes the table: each pass when who supervises which conversation moved, and
     `anyway` after a change made from this window's panel, as the service tells them of each change it makes itself. */
  const tellMoved = (anyway) => {
    try {
      const moved = !!tableMoved && tableMoved();
      if ((moved || anyway) && typeof host.stewardsMoved === 'function') host.stewardsMoved();
    } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
  };
  const target = (key) => { const p = parse(key); return p ? { sourceId: p.sourceId, sessionId: p.sessionId } : null; };
  const call = (name, arg, none) => {
    const a = api();
    if (!a || typeof a[name] !== 'function') return Promise.resolve(none);
    return Promise.resolve(a[name](arg)).catch((e) => Object.assign({}, none, { reason: String((e && e.message) || e).slice(0, 200) }));
  };
  const no = (reason) => ({ outcome: 'notReceived', reason });

  /* What the window that opened a conversation's tab for a supervisor does next (deps.opened, src/views.js afterOpen):
     with `open` 'tab' tells the user where its tab opened behind, with 'show' comes to the front; 'none' opened no tab. */
  const opened = (sourceId, sessionId, o = {}) => {
    if (o.open !== 'tab' && o.open !== 'show') return;
    try { if (typeof deps.opened === 'function') deps.opened({ sourceId, sessionId, title: String(o.title || ''), by: String(o.by || ''), show: o.open === 'show' }); }
    catch (e) { say(`supervisors: after opening ${sessionId}: ${(e && e.message) || e}`); }
  };
  /* A new conversation of the agent supervisor `asker` named (`agent`, its own agent's when it named none), in this
     window, when its first folder is `folder`: with no tab unless `open` asks for one, and with the model and effort it
     named, which only this extension's own sources take. */
  const open = async (asker, folder, text, { temp = false, open: place = 'none', by = '', agent = '', model = '', effort = '', worktree = '', base = '', first: tickFirst = null } = {}) => {
    const p = parse(asker);
    const first = folders()[0];
    /* One in a new worktree belongs to this window when its first folder is in the same repository. */
    if (worktree && (!first || !openWorktree.sameRepo(first, folder))) {
      return { outcome: 'refused', reason: `the VS Code window that shows this supervisor does not have a folder of the git repository of ${folder} as its first folder; open it there, or open that repository in this window first` };
    }
    if (!worktree && (!first || foldCase(realPath(first)) !== foldCase(realPath(folder)))) {
      return { outcome: 'refused', reason: `the VS Code window that shows this supervisor does not have ${folder} as its first folder; open it there, or open that folder in this window first` };
    }
    const sourceId = agent ? engineRegistry.sourceIdOf(agent) : p ? p.sourceId : '';
    const label = agent ? engineRegistry.labelOf(agent) || agent : keys.labelOf(asker) || 'its agent';
    const source = sourceId ? host.registry.get(sourceId) : null;
    if (!source || !sources.supports(source, 'sessions')) return no(`${label} cannot start a conversation in this window`);
    if ((model || effort) && !ownSource(sourceId)) {
      return { outcome: 'refused', reason: `${label}'s conversations here come from another extension, which cannot start one with a model chosen for it; open it without a model` };
    }
    if (worktree && !ownSource(sourceId)) {
      return { outcome: 'refused', reason: `${label}'s conversations here come from another extension, which cannot start one in another folder; open it without a worktree` };
    }
    /* A temporary one only from a source that can have one now: one whose agent's program cannot delete conversations
       now, as an agy before 1.5.19, says why (src/sources.js temporaryWhy), and nothing is started. */
    const tempWhy = temp ? sources.temporaryWhy(source) : '';
    if (tempWhy) return { outcome: 'refused', reason: engineRegistry.noTemporary(label, tempWhy) };
    /* Everything is checked before the worktree is made (open-worktree.js prepare()); one whose conversation does not
       start is taken back. */
    const prep = worktree ? await openWorktree.prepare(folder, { name: worktree, base }) : null;
    if (prep && prep.why) return { outcome: 'refused', reason: prep.why };
    const tree = prep ? await openWorktree.make(prep) : null;
    if (tree && tree.why) return no(tree.why);
    const takeBack = async (why) => {
      if (!tree) return why;
      const u = await openWorktree.undo(prep);
      return `${why}; ${u.removed ? `the worktree ${prep.dir} was taken back${u.why ? `, but ${u.why}` : ''}` : u.why}`;
    };
    let r = null;
    try {
      r = await Promise.race([Promise.resolve(sources.call(source, 'runSessionAction', ['create', [], createArgs(place, p, text, { model, effort }, tree ? tree.dir : '')], null)), sleep(ACTION_MS).then(() => null)]);
    } catch (_) { r = null; }
    const made = r && Array.isArray(r.results) ? r.results[0] : null;
    const sid = made && typeof made.sessionId === 'string' ? made.sessionId : '';
    if (made && made.outcome === 'refused') return { outcome: 'refused', reason: await takeBack(made.reason || 'the new conversation was not started') };
    if (!made || made.outcome !== 'done') return no(await takeBack((made && made.reason) || 'the new conversation was not started'));
    if (!sid && tree) return no(await takeBack('the new conversation was not started'));
    if (!sid) return { outcome: 'uncertain', reason: 'a new conversation was started, but its id was not known' };
    /* The worktree is the new conversation's before it is given anything to do, so that deleting the conversation
       removes it; one that cannot be registered is taken back. */
    if (tree) {
      const why = await openWorktree.register(resources(), sourceId, sid, prep, tree);
      if (why) return Object.assign(no(await takeBack(`the worktree could not be registered as the new conversation's (${why}), so the conversation was not given its message`)), { sessionId: sid, sessionKey: keys.keyOf(sourceId, sid) });
    }
    const until = now() + READY_MS;
    while (now() < until && sources.call(source, 'canDeliver', [sid], false) !== true) await sleep(250);
    /* Ticked for the supervisor before its first message, so that the turn it starts finds its lead (relay.js). */
    if (typeof tickFirst === 'function') { try { tickFirst(keys.keyOf(sourceId, sid)); } catch (_) { /* ticked once it answers */ } }
    const d = await call('deliver', { sourceId, sessionId: sid, text }, no('nothing in this window delivers it'));
    opened(sourceId, sid, { by, open: place });
    /* What it started with, as the source says: the agent named, and the model and effort it took. */
    const said = Object.assign(agent ? { agent } : {}, ...['model', 'effort'].map((k) => (typeof made[k] === 'string' && made[k] ? { [k]: made[k] } : {})));
    const out = Object.assign({ outcome: d.outcome, reason: d.reason || '', sessionId: sid, sessionKey: keys.keyOf(sourceId, sid) }, said,
      tree ? { worktree: { path: tree.dir, branch: prep.branch } } : {});
    if (temp) {
      let t = null;
      try { t = await api().addTemporary(sourceId, sid, { by: 'supervisor' }); } catch (e) { t = { ok: false, reason: String((e && e.message) || e) }; }
      out.temporary = !!(t && t.ok);
      if (!out.temporary) out.temporaryReason = (t && t.reason) || 'Agent Tower did not say why';
    }
    return out;
  };

  const archive = async (asker, list) => {
    const bySource = new Map();
    for (const k of list) { const p = parse(k); if (p) (bySource.get(p.sourceId) || bySource.set(p.sourceId, []).get(p.sourceId)).push(p.sessionId); }
    const out = [];
    for (const [sourceId, ids] of bySource) {
      const got = await call('archive', { sourceId, sessionIds: ids }, []);
      for (const r of Array.isArray(got) ? got : []) out.push({ sessionId: keys.keyOf(sourceId, r.sessionId) || r.sessionId, outcome: r.outcome, reason: r.reason || '' });
    }
    return out;
  };

  const writeBatch = () => {
    let v = noticeBatch.DEFAULT_MINUTES;
    try { v = vscode.workspace.getConfiguration('agentTower.supervisors').get('noticeBatchMinutes', noticeBatch.DEFAULT_MINUTES); } catch (_) { /* the default */ }
    try { noticeBatch.write(dir, v); } catch (e) { say(`supervisors: the length of a batch of notices could not be written: ${(e && e.message) || e}`); }
  };

  const start = () => {
    if (svc || closed) return;
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    writeBatch();
    if (typeof vscode.workspace.onDidChangeConfiguration === 'function') {
      subs.push(vscode.workspace.onDidChangeConfiguration((e) => { if (e && typeof e.affectsConfiguration === 'function' && e.affectsConfiguration(BATCH_SETTING)) writeBatch(); }));
    }
    /* The messages this window's chat pages get: which one a supervisor got last, and when a supervisor's message
       reached a conversation, as the host keeps them for its own (host-supervisors.js). */
    typedLast = createLastTyped({ onEvent: deps.onEvent || windowEvents.onEvent, dir });
    svc = service.create({
      dir, pid: process.pid, now: deps.now, log: say, sessions: sessionsNow, actsFor: (k) => !hostKeeps && showsKey(k),
      lastTyped: (k) => typedLast.of(k), latestOf: (k, before) => typedLast.latest(k, before), typedAt: (k, at) => typedLast.typedAt(k, at), knows: (k, at) => typedLast.knows(k, at),
      arrivedAt: (k) => typedLast.arrivedAt(k), arrivedFrom: (k) => typedLast.arrivedFrom(k),
      limits: () => require('../messages').limitNotices(shared),
      deliver: (k, text) => call('deliver', Object.assign({}, target(k), { text }), no('nothing in this window delivers it')),
      rename: (k, title, by) => call('rename', Object.assign({}, target(k), { title, by: by.by, steward: by.steward }), { outcome: 'refused', reason: 'this window cannot rename it' }),
      close: (k, confirmed) => call('closeConversation', Object.assign({}, target(k), { confirmed }), { outcome: 'refused', reason: 'this window cannot close it' }),
      /* With no tab unless `open` asks for one; the window that opens a tab tells the user, or comes to the front
         (src/views.js resumeConversation). */
      resume: (k, text, o = {}) => {
        const c = svc.sessions().find((x) => x.key === k) || {};
        const how = { open: ['tab', 'show'].includes(o.open) ? o.open : 'none', by: String(o.by || '') };
        /* `beforeSend`, which src/views.js calls once it is open and before the message goes: ticked for the supervisor
           then (relay.js). */
        const before = typeof o.first === 'function' ? { beforeSend: o.first } : {};
        return call('resumeConversation', Object.assign({}, target(k), { text, title: c.title || '', cwd: c.cwd || '' }, how, before), { outcome: 'refused', reason: 'this window cannot open it', opened: false });
      },
      open, archive,
      setModel: (k, a) => call('setModel', Object.assign({}, target(k), a), { outcome: 'refused', reason: 'this window cannot change its model' }),
      draft: (k, row, text, from) => call('answerDraft', Object.assign({}, target(k), { row, text, from }), no('this window has no Answer view')),
      confirm: (...a) => { const x = api(); return x && typeof x.confirmRequest === 'function' ? x.confirmRequest(...a) : Promise.resolve(false); },
      cannotSupervise: (k) => cannotSupervise(k) || '',
    });
    host.supervisors = { stewardsOf: (sourceId, sessionId) => svc.stewardsOf(keys.keyOf(sourceId, sessionId)),
      managedBy: (sourceId, sessionId) => svc.managedBy(keys.keyOf(sourceId, sessionId)), onDidChange: (fn) => svc.onDidChange(fn) };
    subs.push(svc.onDidChange(() => { if (typeof host.stewardsMoved === 'function') host.stewardsMoved(); if (view) view.paint(); }));
    try { listening = api() ? api().onDidChangeAllConversations(() => steerSoon()) : null; } catch (_) { listening = null; }
    publish = windowEntries.publisher(dir, () => ({ name: vscode.workspace.name || '', folders: folders(),
      sessions: (svc ? svc.sessions() : []).filter((c) => c.here).map((c) => c.key), ...(aheadHere.length ? { ahead: aheadHere.slice() } : {}) }), { log: say, domain: ownDomain() });
    try { watcher = fs.watch(path.join(dir, 'relay'), () => { if (svc && !hostKeeps) svc.take().catch(() => {}); }); watcher.on('error', () => { watcher = null; }); } catch (_) { watcher = null; }
    /* While the host keeps them, the host's changes to the table reach this window's chat pages (table-watch.js). */
    tableMoved = require('./table-watch').createTableWatch({ dir, stewardsOf: (k) => svc.stewardsOf(k) });
    /* An idle process whose window is gone is stopped by itself (process-stop.js autoStop),
       here while this window carries the requests out, by the way a chat page offers; while the host does, the host
       stops it. */
    const oldStop = processStop.autoStop({ dir, log: say, can: (c) => processStop.available(c.sourceId), stop: (c, p) => processStop.stop(c.sessionId, p, c.sourceId) });
    const stopOld = () => (hostKeeps ? Promise.resolve() : oldStop.run(svc.sessions(), svc));
    const tick = async () => {
      if (!svc || closed) return;
      const was = hostKeeps;
      /* What this window took and had not started goes back for the host to take. */
      if (readHost() && !was) svc.release();
      if (hostKeeps) { svc.refresh(); tellMoved(false); }
      else { try { await svc.pass(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); } }
      try { await stopOld(); } catch (e) { say(`supervisors: stopping an old process: ${(e && e.message) || e}`); }
      try { publish(); } catch (_) { /* written next pass */ }
      if (view) view.paint();
    };
    timer = setInterval(tick, PASS_MS);
    tick();
    Promise.resolve(vscode.commands.executeCommand('setContext', CONTEXT, true)).catch(() => {});
    say(`supervisors: Agent Tower keeps them, in ${dir}`);
  };

  /* Whether the conversation host should carry the requests out: the chat pages run their conversations there, and
     every conversation on this machine is of an agent that runs there, under a source this extension registered. A
     conversation under another extension's source runs in that extension, where the host can neither confirm its
     requests nor reach it. Null while no conversation is known yet, as when the window has just started and its
     sources have not listed theirs: that tells nothing either way. */
  const ownSource = (sourceId) => { try { return sources.extensionOf(host.registry.get(sourceId)) === SELF; } catch (_) { return false; } };
  /* The judgment as the comment above says, { want, setting }: `setting` whether agentTower.chat.runInBackground was on
     for it; null while no conversation is known. */
  const judge = () => {
    let on = true;
    try { on = vscode.workspace.getConfiguration('agentTower.chat').get('runInBackground', true) !== false; } catch (_) { on = true; }
    if (!on) return { want: false, setting: false };
    const inHost = deps.hostEngines || require('../agent-host/remote').HOST_ENGINES;
    let all = [];
    try { all = (api() && api().allConversations()) || []; } catch (_) { return { want: false, setting: true }; }
    if (!all.length) return null;
    return { want: all.every((c) => !!c && inHost.includes(engineOfSource(c.sourceId)) && ownSource(c.sourceId)), setting: true };
  };
  /* The judgment this window last acted on, and one that changed with the conversations since, waiting for the next
     to agree: a list that lacks a conversation for a moment, or has one only for a moment, asks the host nothing. A
     window's first judgment, and one that changed with the setting, which the user turned, are acted on at once. */
  const confirmMs = deps.confirmMs >= 0 ? deps.confirmMs : CONFIRM_MS;
  let judged = null, changed = null, confirmTimer = 0;
  const confirmLater = (ms) => {
    if (confirmTimer || closed) return;
    confirmTimer = setTimeout(() => { confirmTimer = 0; if (!closed && host.trusted()) steer().catch((e) => say(`supervisors: ${(e && e.message) || e}`)); }, Math.max(0, ms));
  };
  /* The judgment to act on now: true or false, or null when there is none yet (judge() says nothing, or one that
     changed waits for the next). */
  const settled = () => {
    const j = judge();
    if (!j) return null;
    if (!judged || j.want === judged.want || j.setting !== judged.setting) { changed = null; judged = j; return j.want; }
    if (!changed || changed.want !== j.want) changed = { want: j.want, at: now() };
    const left = confirmMs - (now() - changed.at);
    if (left > 0) { confirmLater(left); return null; }
    changed = null;
    judged = j;
    return j.want;
  };
  const linkNow = () => {
    if (!link) {
      const make = deps.link || ((o) => require('../agent-host/remote').connectWindow(o));
      link = make({ log: say, actions: windowActions, shouldReconnect: () => !closed && readHost() });
    }
    return link;
  };
  /* Asks the host to take over or to hand back, as the settled judgment says. A host that does not run takes nothing
     over. A host that listens to another window answers with why it is not as asked; the same answer again is not
     logged again. */
  let lastSaid = '';
  const steer = async () => {
    const want = settled();
    readHost();
    wantNow = want === null ? hostKeeps : want;
    /* While the host keeps them it may ask this window for what only a window can do, so this window stays connected. */
    if (wantNow === hostKeeps) { if (hostKeeps && !linkNow().connected) await linkNow().running().catch(() => false); return; }
    let r = null;
    try { r = await linkNow().module('modules.run', { on: wantNow }); } catch (e) { r = null; if (!(e && ['ENOENT', 'ECONNREFUSED', 'closed', 'noSecret', 'timedOut', 'unsupported'].includes(e.code))) say(`supervisors: the conversation host: ${(e && e.message) || e}`); }
    if (r) {
      const line = `supervisors: the conversation host ${r.running ? 'carries the requests out' : 'handed them back'}${r.reason ? ` (${r.reason})` : ''}`;
      if (line !== lastSaid) say(line);
      lastSaid = line;
    }
    readHost();
  };
  /* A conversation of an agent that does not run in the host may have appeared: ask again soon, not at the next step. */
  let steerTimer = 0;
  const steerSoon = () => {
    if (steerTimer || closed) return;
    steerTimer = setTimeout(() => { steerTimer = 0; if (!closed && host.trusted()) steer().catch((e) => say(`supervisors: ${(e && e.message) || e}`)); }, 1000);
  };
  const step = async () => {
    if (closed || !host.trusted()) return;
    try { await steer(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
    start();
  };
  /* ── What the conversation host asks of this window ── */
  const notHere = (reason) => ({ outcome: 'notHere', reason });
  const shownHere = (sourceId, sessionId) => { try { return deps.showsHere(sourceId, sessionId) === true; } catch (_) { return false; } };
  const firstIs = (folder) => { const first = folders()[0]; return !!first && !!folder && foldCase(realPath(first)) === foldCase(realPath(folder)); };
  const windowActions = {
    close: async ({ sourceId, sessionId }) => {
      const r = await call('closeConversation', { sourceId, sessionId, confirmed: true }, { outcome: 'notShown', reason: '' });
      return r && r.outcome === 'notShown' ? notHere('this window does not show it') : r;
    },
    reveal: async ({ sourceId, sessionId }) => {
      if (!shownHere(sourceId, sessionId)) return notHere('this window does not show it');
      const source = host.registry.get(sourceId);
      const shown = source ? await Promise.resolve(sources.call(source, 'reveal', [sessionId], false)).catch(() => false) : false;
      return shown === true ? { outcome: 'shown', reason: '' } : notHere('it could not be brought to the front');
    },
    /* A tab the host asks for, behind the one in front unless `open` is 'show'; this window then tells the user, or comes
       to the front (opened()). With `near`, the host's nearness of the windows whose workspace folders hold `folder`
       most closely (src/agent-host/host-supervisors.js), this window takes it where its own folders hold `folder` that
       closely; without it, where `folder` is its first folder. */
    openHere: async ({ sourceId, sessionId, folder, open: place = 'tab', by = '', title = '', near }) => {
      if (typeof near === 'number' && near >= 0) {
        if (require('../folders').nearness(folders(), folder) < near) return notHere('another window\'s workspace holds it more closely');
      } else if (!firstIs(folder)) return notHere('another folder is this window\'s first');
      if (shownHere(sourceId, sessionId)) return { outcome: 'shown', reason: '' };
      const source = host.registry.get(sourceId);
      if (!source) return notHere('this window could not open it');
      const openIt = () => Promise.resolve(sources.call(source, 'openHere', place === 'show' ? [sessionId] : [sessionId, { title: '', cwd: '' }, { background: true }], false)).catch(() => false);
      /* A source takes only a conversation it has listed, and one the host has just started is not in its list yet: the
         list is read again before each further try. */
      let ok = await openIt();
      for (let i = 0; ok !== true && i < OPEN_TRIES; i++) {
        if (i) await sleep(OPEN_RETRY_MS);
        await Promise.resolve(sources.call(source, 'listSessions', [{ folders: folders(), cursor: null, limit: 200 }], null)).catch(() => null);
        ok = await openIt();
      }
      if (ok !== true) return notHere('this window could not open it');
      opened(sourceId, sessionId, { by, open: place === 'show' ? 'show' : 'tab', title });
      return { outcome: 'opened', reason: '' };
    },
    draft: ({ sourceId, sessionId, row, text, from }) => call('answerDraft', { sourceId, sessionId, row, text, from }, no('this window has no Answer view')),
    deliver: ({ sourceId, sessionId, text }) => (shownHere(sourceId, sessionId) ? call('deliver', { sourceId, sessionId, text }, no('nothing in this window delivers it')) : notHere('this window does not show it')),
    archive: async ({ sourceId, sessionIds }) => ({ outcome: 'done', reason: '', results: await call('archive', { sourceId, sessionIds }, []) }),
    /* As the chat tab's own picker does, so the tab shows the new model and the user is told here. */
    setModel: ({ sourceId, sessionId, model, effort, by }) => (deps.showsHere(sourceId, sessionId) === true
      ? call('setModel', { sourceId, sessionId, model, effort, by }, { outcome: 'failed', reason: 'this window cannot change its model' })
      : notHere('this window does not show it')),
    /* A supervisor's new conversation the host could not start because its agent is not installed there: the source of
       this window, whose first folder is the one asked for, takes the create with its first message (`first`, its own
       create's arguments), which a source whose agent is not installed keeps until the user installs it here; 'kept'
       then. Where this window finds the agent and the source starts the conversation, its first message is delivered,
       and the answer names it. */
    keepStart: async ({ sourceId, folder, text, open: place = 'none', supervisor, model = '', effort = '' }) => {
      if (!firstIs(folder)) return notHere('another folder is this window\'s first');
      const source = host.registry.get(sourceId);
      if (!source || !sources.supports(source, 'sessions')) return notHere('this window cannot start a conversation of that agent');
      const asker = supervisor && typeof supervisor.sourceId === 'string' && typeof supervisor.sessionId === 'string' ? supervisor : null;
      let r = null;
      try { r = await Promise.race([Promise.resolve(sources.call(source, 'runSessionAction', ['create', [], createArgs(place, asker, text, { model, effort })], null)), sleep(ACTION_MS).then(() => null)]); } catch (_) { r = null; }
      const made = r && Array.isArray(r.results) ? r.results[0] : null;
      if (made && made.outcome === 'refused') return { outcome: 'refused', reason: made.reason || 'the new conversation was not started' };
      if (!made || made.outcome !== 'done') return { outcome: 'notReceived', reason: (made && made.reason) || 'the new conversation was not started' };
      if (!made.sessionId) return { outcome: 'kept', reason: '' };
      const d = await call('deliver', { sourceId, sessionId: made.sessionId, text: String(text || '') }, no('nothing in this window delivers it'));
      return { outcome: d.outcome, reason: d.reason || '', sessionId: made.sessionId };
    },
    temporary: async ({ sourceId, sessionId }) => {
      let t = null;
      try { t = await api().addTemporary(sourceId, sessionId, { by: 'supervisor' }); } catch (e) { t = { ok: false, reason: String((e && e.message) || e) }; }
      return { outcome: t && t.ok ? 'done' : 'refused', ok: !!(t && t.ok), reason: (t && t.reason) || '' };
    },
    /* Whether a conversation can be a supervisor, as this window's Supervisor panel judges it, for a move of
       conversations to it that the host carries out: 'yes', or 'no' with the reason; another window is asked when no
       source here has it. */
    canSupervise: ({ sourceId, sessionId }) => {
      const why = cannotSupervise(keys.keyOf(sourceId, sessionId));
      return why === null ? notHere('no source in this window has it') : why ? { outcome: 'no', reason: why } : { outcome: 'yes', reason: '' };
    },
  };
  /* While the host keeps the supervisors, the panel's changes are requests to it. The chat pages are told as soon as it
     has answered, as they are when this window keeps the supervisors, rather than at the next pass, which misses a
     change of the switches alone. */
  const forward = (op) => (...args) => linkNow().module('supervisors.panel', { op, args })
    .catch((e) => ({ outcome: 'failed', reason: `the conversation host did not take it: ${String((e && e.message) || e).slice(0, 200)}` }))
    .then((r) => { tellMoved(true); return r; });
  const hostPanel = Object.fromEntries(['tick', 'setSwitch', 'selectAll', 'clear', 'untickClosed', 'leadFromHere'].map((op) => [op, forward(op)]));
  const panelService = () => (svc && hostKeeps ? Object.assign({}, svc, { panel: hostPanel }) : svc);

  stepTimer = setInterval(step, STEP_MS);
  step();
  if (deps.view !== false) {
    try {
      view = require('./view').create({ vscode, host, front: deps.front, service: panelService, kept: () => !!svc, say });
      subs.push(view);
    } catch (e) { say(`supervisor panel: ${(e && e.message) || e}`); }
  }

  return {
    service: () => svc,
    dir,
    view: () => view,
    hostKeeps: () => hostKeeps,
    step,
    dispose() {
      closed = true;
      clearTimeout(steerTimer);
      clearTimeout(confirmTimer);
      if (link) { try { link.dispose(); } catch (_) { /* gone */ } link = null; }
      clearInterval(timer);
      clearInterval(stepTimer);
      if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } }
      if (listening) { try { listening.dispose(); } catch (_) { /* gone */ } }
      if (svc) { svc.dispose(); try { windowEntries.withdraw(svc.dir, process.pid, ownDomain()); } catch (_) { /* gone */ } }
      if (typedLast) typedLast.dispose();
      for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } }
      if (host.supervisors) host.supervisors = null;
    },
  };
}

module.exports = { create, createArgs, choiceArgs, CONTEXT };
