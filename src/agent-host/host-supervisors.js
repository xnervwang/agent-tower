// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The supervisors in the conversation host: the supervisors service (src/supervisors/service.js) with what the host has: its session table (moduleApi sessions(), with when each conversation's turn last ended from its events and whether it ended with an error, src/supervisors/turn-ends.js), its conversations for what a request does, and
 * checks.js for whether a conversation made the request. The windows keep only the Supervisor panel and what only a
 * window can do, which the host asks of them (window actions): closing a tab, showing a conversation in a window, a
 * draft on a plan row, archiving, a temporary conversation.
 *
 * It acts for every supervisor whose agent runs in the host, whether or not a window shows it, so that a supervisor a
 * timer wakes with every window closed still moves the others on. What a request does here:
 *
 *   send, notices      the host's deliver(): not while the conversation waits for an approval or an answer. A supervisor's
 *                      message to one no window shows goes to it here as the user's message, and no tab opens for it
 *   rename             the engine renames it
 *   close              the tab that shows it is closed, a busy conversation's only when confirmed, and the conversation
 *                      goes on in the host, its turn and background work too, until the host lets go of it as of any
 *                      conversation no window shows (host.js review). One with no tab open has nothing to close and
 *                      nothing to confirm: a temporary one this host keeps is closed (its countdown starts now, or once
 *                      its turn ends), another goes on as it is, and the answer says so
 *   resume             the host opens it (if it does not already hold it open with no window showing it) and hands it
 *                      the message, with no tab. With --tab or --show a window whose workspace folders hold its folder
 *                      most closely (nearestOf) opens its tab (behind the one in front, or in front), and with --show it
 *                      is handed the message once the chat page attached, so that the page holds it while Claude Code
 *                      does not trust the folder; with no such window, or none that opens it, it goes on with no tab,
 *                      and the answer says so and why. Refused only while a window shows it, naming that window
 *   open               a new conversation of the agent the supervisor named (its own when it named none) in `folder`, with
 *                      the model and effort it named when that agent lists them (module API models()), else those the
 *                      settings of that agent's new conversations give (src/engines/start-choice.js), started in the
 *                      host (create(), as a scheduled task's new conversation is, src/agent-host/schedule-dispatch.js)
 *                      and given its first message the same way, whether or not a window has `folder` open: with no
 *                      tab, the user finds it in the session list. --tab and --show need a window whose workspace folders
 *                      hold `folder` to open its tab in (the one that holds it most closely), and are refused with nothing
 *                      started while none does. With a
 *                      worktree (--worktree), the host first makes it in the folder's repository
 *                      (src/supervisors/open-worktree.js), starts the conversation in it, registers it as the
 *                      conversation's before the first message, and takes it back when the conversation does not
 *                      start; its tab opens in a window whose first folder is in that repository. A temporary one
 *                      (--temp) is this host's to count down and delete (`temps`, below), not a window's; one of an
 *                      agent whose program cannot delete a conversation here (module API deleteRefusal(), as an agy
 *                      before 1.5.19 or one whose version cannot be read) is refused with that reason, nothing started
 *   model              a window that shows the conversation changes it as its chat tab does, and tells the user there;
 *                      with none, the host changes the conversation's own model and effort
 *   draft, archive     a window does them; with none open they are not received
 *   transfer           refused when the conversation the others move to cannot be a supervisor, as a window's
 *                      Supervisor panel judges it (the window action canSupervise, asked first of the windows showing
 *                      it); carried out when no window can say
 *
 * After each pass, as a window does while it carries the requests out (src/supervisors/process-stop.js autoStop): of a
 * conversation that two or more processes run, one idle in an extension host whose window is gone while another has a
 * window is stopped, with its engine's stopProcess() (moduleApi stopProcess), and its lead is told. The session table's
 * `procs` come from the engines' list, which is read in the background and may be some seconds old, so it is read again
 * before a stop.
 *
 * The temporary conversations it opens are kept by a keeper of src/agent-host/schedule-temps.js of their own
 * (`by: 'supervisorHost'`, `reopen`), its list in <shared>/supervisors/temps.json: registered as temporary before the
 * first message, they are deleted deleteAfterMinutes (agentTower.temporaryConversations.deleteAfterMinutes, which the
 * windows write into enabled.json) after their last turn ends, whether or not a window is open, unless a window shows
 * one, which makes it the user's; a turn or a message after the countdown began cancels it. While the keeper has one
 * to count down or delete it holds the host (holdsHost()), for host.js not to end as idle and leave it undeleted.
 *
 * A conversation a scheduled task of Agent Tower's will wake (src/schedules/wakes.js) counts as having an alarm of its
 * own, as in a window's table, so its supervisor is not told it stopped or that its rows wait on something outside it.
 *
 * start() begins the passes (PASS_MS) and the relay folder's watch; stop() ends them, waits for what it carries out to
 * finish, and hands back what it took and had not started (src/supervisors/relay.js release()). The windows' panel
 * changes come as the module request 'supervisors.panel' { op, args }.
 *
 * No editor API here.
 */
const fs = require('fs');
const path = require('path');
const keys = require('../supervisors/keys');
const service = require('../supervisors/service');
const { createTurnEnds } = require('../supervisors/turn-ends');
const { createLastTyped } = require('../supervisors/typed');
const processStop = require('../supervisors/process-stop');
const { sharedHome, writeAtomic } = require('../files');
const sessionStore = require('../session-store');
const engineRegistry = require('../engines/registry');
const { dataDirOf } = require('../engines/data-dir');
const openChoice = require('../../chat/src/host/open-choice');
const openWorktree = require('../supervisors/open-worktree');
const windowEntries = require('../../chat/src/shared/window-entries');
const { ownDomain } = require('../../chat/src/claude-workplan/pythons');
const { WHY } = require('../../chat/src/host/supervises-with');

const PASS_MS = 3000;
const SETTLE_MS = 30000;
/* How long a conversation a window has just opened may take for its chat page to attach, and how often that is read. */
const ATTACH_MS = 15000;
const ATTACH_STEP_MS = 100;
const PANEL_OPS = Object.freeze(['tick', 'setSwitch', 'selectAll', 'clear', 'untickClosed', 'leadFromHere']);

const no = (reason) => ({ outcome: 'notReceived', reason });
/* The keeper's one list of the temporary conversations supervisors opened here (schedule-temps.js keeps a list a task). */
const TEMP_LIST = 'supervisors';
const TEMPS_FILE = 'temps.json';
const GRACE_MS = 10 * 60e3;

/* What the keeper keeps, in `file`, as schedule-temps.js reads and writes a store (src/schedules/store.js tempsAll,
   putTemps): the file replaced whole, through a new file renamed over it. */
function tempStore(file) {
  return {
    tempsAll() {
      let d = null;
      try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = null; }
      return d && Array.isArray(d.items) && d.items.length ? [{ id: TEMP_LIST, items: d.items }] : [];
    },
    putTemps(id, items) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeAtomic(file, JSON.stringify({ items: Array.isArray(items) ? items : [] }), 0o600);
    },
  };
}

/*
 * api: the host's moduleApi(); checks: checks.js; engines: the engines running in the host; shared (the shared folder,
 * whose supervisors/ holds the table); passMs, now(), log(line); wakes (src/schedules/wakes.js createWakes(), over the
 * host's folder when left out); tempGraceMs() (the wait once a temporary one's turn ended, from enabled.json when left
 * out), tempPassMs (how often the keeper looks; 0 for never, as a check passes by hand), tempShared (the session list's
 * folder, <shared>/session-list when left out).
 */
function createHostSupervisors(api, deps) {
  const say = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const now = () => (deps.now ? deps.now() : Date.now());
  const engines = deps.engines || ['opencode'];
  const dir = path.join(deps.shared || sharedHome(), 'supervisors');
  let svc = null, running = false, passTimer = 0, watcher = null, disposed = false;
  /* When each conversation's turn last ended, which tells the notices of a turn that ran between two passes. The
     sessions a conversation stopped itself are kept in the Claude engine's folder, which the windows read as well. */
  const ends = createTurnEnds({ onEvent: api.onEvent, now, dir: dataDirOf('claude') });
  /* The conversations a scheduled task will wake. */
  const wakes = deps.wakes || require('../schedules/wakes').createWakes({});
  /* The latest message typed in each conversation, which a request only the user may make needs to be the user's. */
  const typedLast = createLastTyped({ onEvent: api.onEvent });
  /* The minutes a temporary conversation waits once its turn has ended, as the windows wrote them (enabled.json, read
     through the scheduled tasks' store, which the host carries, as its scheduled runs read it). */
  let schedulesStore = null;
  const graceMs = () => {
    if (typeof deps.tempGraceMs === 'function') return deps.tempGraceMs();
    let got = null;
    try {
      if (!schedulesStore) schedulesStore = require('../schedules/store').createStore({ base: require('./dirs').home() });
      got = schedulesStore.enabled();
    } catch (_) { got = null; }
    return got && Number(got.deleteAfterMinutes) > 0 ? Number(got.deleteAfterMinutes) * 60e3 : GRACE_MS;
  };
  /* The temporary conversations supervisors opened here. */
  const temps = require('./schedule-temps').createScheduleTemps({ api, store: tempStore(path.join(dir, TEMPS_FILE)), now, log: say, graceMs,
    by: 'supervisorHost', reopen: true, label: 'supervisors\' temporary conversations',
    shared: deps.tempShared || path.join(deps.shared || sharedHome(), sessionStore.STORE_DIR), ...(deps.tempPassMs !== undefined ? { passMs: deps.tempPassMs } : {}) });

  const parse = (k) => keys.parse(k);
  /* What conversations registered as their own (src/resources.js), where the worktree of one a supervisor opens is
     recorded. */
  let ownResources = null;
  const resources = () => deps.resources || ownResources || (ownResources = require('../resources').createResources({ say }));
  const hostKey = (k) => { const p = parse(k); return p ? api.hostKeyOf(p.sourceId, p.sessionId) : ''; };
  const ours = (k) => { const p = parse(k); return !!p && engines.includes(api.engineOfSource(p.sourceId)); };
  const rowOf = (k) => (svc ? svc.sessions().find((c) => c.key === k) : null) || null;

  /* Opens a conversation's tab in a window whose first folder is `folder`; none is needed. With `how.open` 'tab' the tab
     opens behind the front tab of that window, and that window tells the user so in whichever window they are in
     (src/views.js afterOpen); with 'show' it opens in front and that window comes to the front. */
  const show = (sourceId, sessionId, folder, how = {}) => api.windowAction('openHere', Object.assign({ sourceId, sessionId, folder, open: how.open === 'show' ? 'show' : 'tab', by: String(how.by || '') },
    typeof how.near === 'number' ? { near: how.near } : {}), {}).catch(() => null);
  /* Opens its tab and, once a window shows it in front, waits up to ATTACH_MS for that chat page to attach, so that what
     is then delivered goes through the page: a page whose folder Claude Code does not trust yet keeps it in its message
     box. A tab opened behind has no page until the user clicks it: what is delivered goes to the host's conversation. */
  const showFirst = async (sourceId, sessionId, folder, hk, how = {}) => {
    const r = await show(sourceId, sessionId, folder, how);
    if (!r || (r.outcome !== 'opened' && r.outcome !== 'shown') || (r.outcome === 'opened' && how.open !== 'show')) return r;
    const until = now() + (deps.attachMs > 0 ? deps.attachMs : ATTACH_MS);
    while (!shownNow(hk) && now() < until) await new Promise((res) => setTimeout(res, ATTACH_STEP_MS));
    return r;
  };
  /* How the tab showFirst() was asked for came up, for the supervisor's answer (src/supervisors/relay.js `shown`): 'front'
     or 'background' as `how.open` asked, once a window opened it or already showed it; else 'none', with why no window
     opened it in `shownWhy`. */
  const shownOf = (r, folder, how = {}) => {
    if (r && (r.outcome === 'opened' || r.outcome === 'shown')) return { shown: how.open === 'show' ? 'front' : 'background' };
    const said = r && r.outcome === 'notHere' && r.reason ? r.reason : '';
    const where = folder || 'its folder';
    /* With `near`, no window holds the folder (-1), or one that does took no request to open the tab. */
    if (typeof how.near === 'number' && how.near < 0) return { shown: 'none', shownWhy: `no VS Code window has ${where} among its workspace folders or under one of them` };
    const none = typeof how.near === 'number' ? `the VS Code window whose workspace holds ${where} did not open its tab` : `no VS Code window has ${where} as its first folder`;
    return { shown: 'none', shownWhy: !r || r.outcome === 'noWindow' || r.outcome === 'notHere'
      ? `${none}${said ? ` (${said})` : ''}` : `the window did not open it${r.reason ? ` (${r.reason})` : ''}` };
  };
  /* How closely the windows of this machine that hold `folder` among their workspace folders hold it (folders.js
     nearness), -1 when none does: the window a supervisor's tab opens in is one that holds it that closely, as the
     window a conversation opened from a notice or a list belongs in (src/views.js homeOf). */
  const nearestOf = (folder) => entries().reduce((best, e) => Math.max(best, require('../folders').nearness(Array.isArray(e.folders) ? e.folders : [], folder)), -1);
  /* What the windows of this machine write beside the table (src/supervisors/window.js): their names, folders and the
     conversations they show. A window of another machine sharing the home folder is left out: this host opens and
     shows conversations only on its own machine. */
  const entries = () => {
    const own = ownDomain();
    try { return windowEntries.others(dir, { self: process.pid, domain: own, now: now() }).filter((e) => e.drawn !== false && windowEntries.checkable(e.domain, own)); } catch (_) { return []; }
  };
  /* The folder as the system names it: on Windows with each folder's long name, which a short one (RUNNER~1) is not. */
  const realPath = (p) => require('../folders').realPath(String(p || ''));
  const foldCase = process.platform === 'win32' || process.platform === 'darwin' ? (s) => s.toLowerCase() : (s) => s;
  const sameFolder = (a, b) => !!a && !!b && foldCase(realPath(a)) === foldCase(realPath(b));
  /* Whether a window shows conversation `hk`: a chat page of it is attached, not only the host's record of it, which
     stays when the user closes its tab. */
  const shownNow = (hk) => { const r = api.record(hk); return !!r && r.attached > 0; };
  const shownIn = (k) => { const e = entries().find((x) => Array.isArray(x.sessions) && x.sessions.includes(k)); return e && e.name ? String(e.name).slice(0, 200) : ''; };

  /* Has the window that has the tab of conversation `p` close it, the windows that show the host's conversation `hk`
     asked first, and answers as that window did: closed, or its refusal or doubt with its reason. With no window that
     answers (none has the tab, or none answered in time), none has a tab of it open. */
  async function closeTab(p, hk) {
    const w = p ? await api.windowAction('close', { sourceId: p.sourceId, sessionId: p.sessionId, confirmed: true }, hk ? { key: hk } : {}).catch(() => null) : null;
    if (w && w.outcome === 'closed') return { outcome: 'closed', reason: '' };
    if (!w || typeof w.outcome !== 'string' || w.outcome === 'noWindow') return { outcome: 'notShown', reason: 'no VS Code window on this machine has a tab of it open' };
    return { outcome: w.outcome, reason: typeof w.reason === 'string' ? w.reason : '' };
  }

  /* Whether a window of this machine has a tab of conversation `k` (`hk` in the host): a chat page of it attached, or a
     window's entry listing it, as a tab opened behind or put back after a reload is before its page is built. */
  const tabbed = (k, hk) => shownNow(hk) || entries().some((e) => Array.isArray(e.sessions) && e.sessions.includes(k));

  async function close(k, confirmed) {
    const hk = hostKey(k), p = parse(k);
    const r = api.record(hk);
    /* A tab VS Code restored with its window and nobody has looked at yet shows a conversation the host has not opened:
       the window that has that tab closes it. Not running here, it has no turn to be busy with. */
    if (!r) return closeTab(p, '');
    /* No tab to close, so nothing to ask the user whether it is busy: a temporary conversation this host keeps is
       closed, counting down to its deletion; another goes on as it is. */
    if (!tabbed(k, hk)) {
      const t = temps.close(hk);
      if (t) {
        const mins = Math.max(1, Math.round(graceMs() / 60e3));
        return { outcome: 'closed', reason: t.inTurn ? `it had no tab open; it is a temporary conversation, so it is deleted ${mins} minutes after its turn ends, unless a window opens it first`
          : `it had no tab open; it is a temporary conversation, so its countdown has started, and it is deleted in ${mins} minutes unless a window opens it first` };
      }
      return { outcome: 'notShown', reason: 'no VS Code window on this machine has a tab of it open, so there is no tab to close; it goes on in the background as before' };
    }
    if (!confirmed && (r.state === 'working' || r.state === 'waiting' || r.state === 'background')) {
      return { outcome: 'busy', reason: r.state === 'waiting' ? 'it is waiting for the user' : r.state === 'background' ? 'its background work still runs' : 'it is at work' };
    }
    return closeTab(p, hk);
  }

  /* A conversation the host has open whose tab the user closed is opened again in a window, as one the host does not
     have open is. */
  async function resume(k, text, how = {}) {
    const hk = hostKey(k), p = parse(k);
    if (shownNow(hk)) {
      const name = shownIn(k);
      return { outcome: 'alreadyOpen', reason: name ? `the VS Code window "${name}" already shows it; a plain send reaches it there while this supervisor leads it` : '', opened: false };
    }
    let key = hk;
    if (!api.record(hk)) {
      try { key = (await api.open(p.sessionId)).key; } catch (e) { return { outcome: 'notOpened', reason: String((e && e.message) || e).slice(0, 200), opened: false }; }
    }
    const row = rowOf(k);
    /* With no tab unless asked for one (src/supervisors/relay.js openOf): the host runs it and is handed the message.
       Where no window opens the tab asked for, it goes on all the same with no tab, and the answer says so and why. */
    let tab = null;
    if (how.open === 'tab' || how.open === 'show') {
      const folder = (row && row.cwd) || (api.record(key) || {}).cwd || '';
      const near = nearestOf(folder);
      const asked = Object.assign({}, how, { near });
      tab = near < 0 ? shownOf(null, folder, asked) : shownOf(await showFirst(p.sourceId, p.sessionId, folder, key, asked), folder, asked);
    }
    /* It is there: ticked for the supervisor before it is given the message (src/supervisors/relay.js). */
    if (typeof how.first === 'function') { try { how.first(k); } catch (_) { /* ticked once it answers */ } }
    const body = String(text || '');
    if (body) {
      const d = await api.deliver(key, body);
      if (d.outcome === 'drafted') return Object.assign({ outcome: 'drafted', reason: d.reason || '', opened: true }, tab);
      if (d.outcome !== 'submitted') return Object.assign({ outcome: 'notOpened', reason: `it opened, but the message was not received: ${d.reason || d.outcome}`, opened: true }, tab);
    }
    return Object.assign({ outcome: 'opened', reason: '', opened: true }, tab);
  }

  /* A supervisor's message, or a notice, to a conversation the host runs: handed to it here, whether or not a window
     shows it. If no window shows it, no tab opens: the user sees the message, drawn as its supervisor's, once they open
     the conversation. */
  async function deliver(k, text) {
    if (!ours(k)) return no('its agent does not run in the conversation host');
    return api.deliver(hostKey(k), text);
  }
  /* A lead supervisor's own message (the relay's send) to a conversation the host let go of, once it had nothing
     pending and no window showed it, opens it here first and then goes to it, as another conversation's message does
     (host-messages.js wakeOf()); a notice, sent through deliver() above, does not open one. */
  const wake = require('./host-messages').wakeOf(api, { inbound: false, log: say });
  async function send(k, text) {
    if (!ours(k)) return no('its agent does not run in the conversation host');
    const p = parse(k);
    return (await wake({ sourceId: p.sourceId, sessionId: p.sessionId })) || api.deliver(hostKey(k), text);
  }

  async function open(asker, folder, text, { temp = false, open: place = 'none', by = '', agent = '', model = '', effort = '', worktree = '', base = '', first = null } = {}) {
    const p = parse(asker);
    /* The agent the supervisor named, else its own. */
    const engine = agent ? String(agent) : p ? api.engineOfSource(p.sourceId) : '';
    const label = agent ? engineRegistry.labelOf(engine) || engine : keys.labelOf(asker) || 'its agent';
    if (!engine || !engines.includes(engine)) return no(`${label} does not run in the conversation host`);
    let isDir = false;
    try { isDir = fs.statSync(folder).isDirectory(); } catch (_) { isDir = false; }
    if (!isDir) return { outcome: 'refused', reason: `${folder} is not a folder on this machine` };
    /* A temporary one only where the agent's program deletes conversations: the program the host runs, as its engine
       reads its version now (src/engines/registry.js deletesFrom, deleteRefusal()). */
    if (temp && (engineRegistry.byId(engine) || {}).deletesFrom) {
      let why = '';
      try { why = typeof api.deleteRefusal === 'function' ? String((await api.deleteRefusal(engine)) || '') : engineRegistry.deleteRefusal(engine, null); } catch (e) { why = String((e && e.message) || e).slice(0, 300); }
      if (why) return { outcome: 'refused', reason: engineRegistry.noTemporary(label, why) };
    }
    /* With a worktree, everything is checked before it is made (open-worktree.js prepare()). */
    const prep = worktree ? await openWorktree.prepare(folder, { name: worktree, base }) : null;
    if (prep && prep.why) return { outcome: 'refused', reason: prep.why };
    /* The window whose first folder is `folder` (for a new worktree, in the same repository), where its tab opens when
       one is asked for. The conversation itself needs none; a tab does, and without one nothing is started. */
    const shownBy = entries().map((e) => (Array.isArray(e.folders) ? e.folders[0] : '')).find((f) => f && (prep ? openWorktree.sameRepo(f, folder) : sameFolder(f, folder))) || '';
    /* Without a worktree, its tab opens in a window whose workspace folders hold `folder` most closely (nearestOf). */
    const near = prep ? -1 : nearestOf(folder);
    if ((prep ? !shownBy : near < 0) && (place === 'tab' || place === 'show')) {
      return { outcome: 'refused', reason: prep ? `no VS Code window has a folder of the git repository of ${folder} as its first folder, so no tab can open there; open it without a tab`
        : `no VS Code window has ${folder} among its workspace folders or under one of them, so no tab can open there; open it without a tab` };
    }
    /* The model and effort it starts with, from what that agent lists here (chat/src/host/open-choice.js). */
    let picked = { model: '', effort: '' };
    if (model || effort) {
      let listed = [];
      try { listed = typeof api.models === 'function' ? await api.models(engine) : []; } catch (_) { listed = []; }
      picked = openChoice.pick(listed, engine, { model, effort });
      if (picked.why) return { outcome: 'refused', reason: picked.why };
    }
    const chose = Object.assign(picked.model ? { model: picked.model } : {}, picked.effort ? { effort: picked.effort } : {});
    const said = Object.assign(agent ? { agent: engine } : {}, chose);
    /* Its agent is not installed: a window that has the folder first keeps the request with its first message and offers
       to install the agent; once installed there the conversation starts with that message and the supervisor is told
       (src/supervisors/window.js keepStart). The program is looked for first, as the windows look for it
       (api.programHere), since an engine such as Claude Code's starts a conversation without its program and only
       its first turn would say; a create that fails because the engine's search found none (notInstalled) goes the
       same way. `null` when no window keeps it. */
    const keepIn = async () => {
      const w = await api.windowAction('keepStart', Object.assign({ sourceId: api.sourceIdOf(engine), folder, text: String(text || ''), open: place,
        supervisor: { sourceId: p.sourceId, sessionId: p.sessionId } }, chose), {}).catch(() => null);
      if (w && w.outcome === 'kept') {
        return { outcome: 'uncertain', reason: `${label} is not installed here: the new conversation starts with this message once the user installs it from the notice in VS Code, and you are told then` };
      }
      if (w && w.outcome === 'refused') return { outcome: 'refused', reason: w.reason || '' };
      if (w && typeof w.sessionId === 'string' && w.sessionId) return Object.assign({ outcome: w.outcome, reason: w.reason || '', sessionId: w.sessionId, sessionKey: keys.keyOf(api.sourceIdOf(engine), w.sessionId) }, said);
      return null;
    };
    let here = null;
    try { here = typeof api.programHere === 'function' ? await api.programHere(engine) : null; } catch (_) { here = null; }
    /* A start kept until the agent is installed would make the worktree's conversation later, with no one to register
       the worktree as its own: with a worktree, the agent has to be here now. */
    const notHere = () => ({ outcome: 'refused', reason: `${label} is not installed here, so no worktree was made and nothing was started; open it without a worktree to have the user install ${label}, or ask the user to install it first` });
    /* With no window that has the folder first, none offers the user to install it. */
    const notKept = () => ({ outcome: 'refused', reason: `${label} is not installed here, and no VS Code window has ${folder} as its first folder to offer the user to install it, so nothing was started; ask the user to install ${label}, or to open that folder in VS Code` });
    if (here === false) {
      if (prep) return notHere();
      const kept = await keepIn();
      if (kept) return kept;
      if (!shownBy) return notKept();
    }
    const tree = prep ? await openWorktree.make(prep) : null;
    if (tree && tree.why) return no(tree.why);
    const takeBack = async (why) => {
      const u = await openWorktree.undo(prep);
      return `${why}; ${u.removed ? `the worktree ${prep.dir} was taken back${u.why ? `, but ${u.why}` : ''}` : u.why}`;
    };
    let made;
    try { made = await api.create(tree ? tree.dir : folder, Object.assign({ engine }, chose)); } catch (e) {
      if (tree) {
        const missing = !!e && e.notInstalled === true;
        const why = missing ? `${label} is not installed here, so nothing was started` : `the new conversation was not started: ${String((e && e.message) || e).slice(0, 200)}`;
        return { outcome: missing ? 'refused' : 'notReceived', reason: await takeBack(why) };
      }
      if (e && e.notInstalled === true) {
        const kept = await keepIn();
        if (kept) return kept;
        if (!shownBy) return notKept();
      }
      return no(`the new conversation was not started: ${String((e && e.message) || e).slice(0, 200)}`);
    }
    const sourceId = api.sourceIdOf(made.engine || engine);
    /* The worktree is the new conversation's before it is given anything to do, so that deleting the conversation
       removes it; one that cannot be registered is taken back. */
    if (tree) {
      const why = await openWorktree.register(resources(), sourceId, made.id, prep, tree);
      if (why) return Object.assign(no(await takeBack(`the worktree could not be registered as the new conversation's (${why}), so the conversation was not given its message`)), { sessionId: made.id, sessionKey: keys.keyOf(sourceId, made.id) });
    }
    const sessionKey = keys.keyOf(sourceId, made.id);
    /* A temporary one is this host's from the start, registered before it is given anything to do. */
    let kept = false, keptWhy = '';
    if (temp) {
      try { kept = temps.add({ id: TEMP_LIST }, null, { key: made.key, id: made.id, engine: made.engine || engine, cwd: tree ? tree.dir : folder }) === true; } catch (e) { keptWhy = String((e && e.message) || e).slice(0, 200); }
      if (!kept && !keptWhy) keptWhy = 'the conversation host could not keep it';
    }
    /* Ticked for the supervisor before its first message, so that the turn it starts finds its lead (relay.js). */
    if (typeof first === 'function') { try { first(sessionKey); } catch (_) { /* ticked once it answers */ } }
    const tabHow = prep ? { open: place, by } : { open: place, by, near };
    const tabFolder = prep ? shownBy : folder;
    const tab = place === 'tab' || place === 'show' ? shownOf(await showFirst(sourceId, made.id, tabFolder, made.key, tabHow), tabFolder, tabHow) : null;
    const d = await api.deliver(made.key, String(text || ''));
    /* Its countdown starts once its turn has ended, sent its message or not: a supervisor may still resume it. */
    if (kept) { try { temps.settled(made.key, { sent: true }); } catch (_) { /* counted at the next look */ } }
    const out = Object.assign({ outcome: d.outcome, reason: d.reason || '', sessionId: made.id, sessionKey }, said,
      tree ? { worktree: { path: tree.dir, branch: prep.branch } } : {}, tab);
    if (temp) {
      out.temporary = kept;
      if (!kept) out.temporaryReason = keptWhy;
    }
    return out;
  }

  /* The draft goes to the Answer view of a window that shows supervisor `asker`, where the user reads what it says; with
     none, to one that shows the conversation, then to any other. A drafted answer says which in `where` ('steward',
     'conversation' or 'other'), for the words the supervisor is given. */
  async function draft(k, row, text, from, asker) {
    const p = parse(k);
    const first = asker ? hostKey(asker) : '';
    const r = await api.windowAction('draft', { sourceId: p.sourceId, sessionId: p.sessionId, row, text, from }, first ? { key: hostKey(k), first } : { key: hostKey(k) });
    if (r.outcome === 'noWindow') return no('no VS Code window is open to show the draft');
    if (!first || !r || typeof r !== 'object') return r;
    const { tier, ...rest } = r;
    return r.outcome === 'drafted' ? Object.assign(rest, { where: tier === 0 ? 'steward' : tier === 1 ? 'conversation' : 'other' }) : rest;
  }

  /* Why conversation `k` cannot be a supervisor, which only a window can judge, as its Supervisor panel does (its
     sources, the token mode, each agent's work plan plugin): asked of the windows, first of those showing it; '' when
     it can, and when no window can say. */
  async function cannotSupervise(k) {
    const p = parse(k);
    if (!p) return '';
    const r = await api.windowAction('canSupervise', { sourceId: p.sourceId, sessionId: p.sessionId }, { key: hostKey(k) }).catch(() => null);
    return r && r.outcome === 'no' ? String(r.reason || '') || WHY.other : '';
  }

  /* A window showing the conversation answers as src/set-model.js does; none does it when no window shows it. */
  async function setModel(k, a = {}) {
    const p = parse(k);
    const args = { sourceId: p.sourceId, sessionId: p.sessionId, model: String(a.model || ''), effort: String(a.effort || ''), by: a.by || {} };
    const r = await api.windowAction('setModel', args, { key: hostKey(k) }).catch(() => null);
    if (r && typeof r.outcome === 'string' && r.outcome !== 'noWindow' && r.outcome !== 'notHere') return r;
    return api.setModel(hostKey(k), a);
  }

  async function archive(asker, list) {
    const bySource = new Map();
    for (const k of list) { const p = parse(k); if (p) (bySource.get(p.sourceId) || bySource.set(p.sourceId, []).get(p.sourceId)).push(p.sessionId); }
    const out = [];
    for (const [sourceId, ids] of bySource) {
      const got = await api.windowAction('archive', { sourceId, sessionIds: ids }, {});
      const rows = Array.isArray(got) ? got : got && Array.isArray(got.results) ? got.results : null;
      if (!rows) { for (const id of ids) out.push({ sessionId: keys.keyOf(sourceId, id) || id, outcome: 'refused', reason: got && got.outcome === 'noWindow' ? 'no VS Code window is open to archive it' : (got && got.reason) || 'it was not archived' }); continue; }
      for (const r of rows) out.push({ sessionId: keys.keyOf(sourceId, r.sessionId) || r.sessionId, outcome: r.outcome, reason: r.reason || '' });
    }
    return out;
  }

  /* Archived in the session list, as the windows' tables give it (src/supervisors/window.js), for an archive request,
     which answers one archived already so (service.js archiveAll). The host has no session list, so it reads every
     project's record. */
  const storeDir = path.join(deps.shared || sharedHome(), sessionStore.STORE_DIR);
  const archivedOn = (rows) => {
    let marked = new Set();
    try { marked = sessionStore.archivedIn(storeDir); } catch (_) { marked = new Set(); }
    if (!marked.size || !Array.isArray(rows)) return rows;
    return rows.map((r) => (r && marked.has(sessionStore.storeKey(r.sourceId, r.sessionId)) ? Object.assign({}, r, { archived: true }) : r));
  };

  /* Open while a window shows it, as that window's own table has it (src/supervisors/window.js `here`), the windows'
     entries beside the table listing what each shows: a tab VS Code put back after a reload is shown before its page is
     built and before the host runs its conversation again, and All takes it in like any other a window shows. */
  const shownOn = (rows) => {
    const shown = new Set(entries().flatMap((e) => (Array.isArray(e.sessions) ? e.sessions : [])));
    if (!shown.size || !Array.isArray(rows)) return rows;
    return rows.map((r) => (r && r.open !== true && shown.has(r.key) ? Object.assign({}, r, { open: true }) : r));
  };
  /* Less a conversation a window's entry lists as made ahead of one the user has not started, such as its chat
     sidebar's for its empty view (src/supervisors/window.js `ahead`), while it has had no message: the session list
     leaves it out, and so does that window's own table, so that All does not take it in. */
  const aheadOff = (rows) => {
    const ahead = new Set(entries().flatMap((e) => (Array.isArray(e.ahead) ? e.ahead : [])));
    if (!ahead.size || !Array.isArray(rows)) return rows;
    return rows.filter((r) => !(r && r.empty === true && ahead.has(r.key)));
  };

  function make() {
    fs.mkdirSync(path.join(dir, 'relay'), { recursive: true });
    return service.create({
      dir, pid: process.pid, now: deps.now, log: say,
      sessions: () => wakes.mark(shownOn(aheadOff(archivedOn(ends.annotate(api.sessions(), (r) => api.hostKeyOf(r.sourceId, r.sessionId)))))),
      actsFor: (k) => running && ours(k),
      lastTyped: (k) => typedLast.of(hostKey(k)),
      latestOf: (k, before) => typedLast.latest(hostKey(k), before),
      typedAt: (k, at) => typedLast.typedAt(hostKey(k), at),
      knows: (k, at) => typedLast.knows(hostKey(k), at),
      arrivedAt: (k) => typedLast.arrivedAt(hostKey(k)), arrivedFrom: (k) => typedLast.arrivedFrom(hostKey(k)),
      limits: () => require('../messages').limitNotices(deps.shared || sharedHome()),
      deliver,
      send,
      rename: (k, title, by) => api.rename(hostKey(k), title, by || {}),
      close, resume, open, draft, archive, setModel, cannotSupervise,
      confirm: (...a) => deps.checks.confirm(...a),
    });
  }

  const oldStop = processStop.autoStop({ dir, log: say,
    can: (c) => typeof api.canStopProcess === 'function' && api.canStopProcess(c.sourceId) === true,
    stop: (c, p) => api.stopProcess(c.sourceId, c.sessionId, p),
    fresh: async () => { if (typeof api.relist === 'function') await api.relist(); return api.sessions(); } });

  const pass = async () => {
    if (!svc || !running) return;
    const s = svc;
    try { await s.pass(); } catch (e) { say(`supervisors: ${(e && e.message) || e}`); }
    try { deps.checks.forget(); } catch (_) { /* next pass */ }
    if (svc === s && running) { try { await oldStop.run(s.sessions(), s); } catch (e) { say(`supervisors: stopping an old process: ${(e && e.message) || e}`); } }
  };

  /* Starts the service while the host runs; resolves to whether it runs. */
  const step = async () => {
    if (disposed) return false;
    if (running && !svc) {
      svc = make();
      try { watcher = fs.watch(path.join(dir, 'relay'), () => { if (svc && running) svc.take().catch(() => {}); }); watcher.on('error', () => { watcher = null; }); } catch (_) { watcher = null; }
      say(`supervisors: the conversation host keeps them, in ${dir}`);
      pass();
    }
    return !!svc;
  };

  const panel = api.handle('supervisors.panel', async (args) => {
    const op = String((args && args.op) || '');
    if (!PANEL_OPS.includes(op)) { const e = new Error(`no panel action ${op.slice(0, 40)}`); e.code = 'unsupported'; throw e; }
    if (!svc || !running) { const e = new Error('the conversation host does not keep the supervisors now'); e.code = 'notKept'; throw e; }
    const r = await svc.panel[op](...(Array.isArray(args.args) ? args.args : []));
    pass();
    return r === undefined ? null : r;
  });

  return {
    dir,
    service: () => svc,
    /* For tests: what a supervisor's close, resume and open requests do here, and the keeper of its temporary ones. */
    requests: { close, resume, open },
    temps,
    /* While the keeper has a temporary conversation to count down or delete. */
    holdsHost: () => temps.holds(),
    onHoldsHost: (fn) => temps.onHolds(fn),
    step,
    pass,
    running: () => running,
    async start() {
      if (running || disposed) return;
      running = true;
      passTimer = setInterval(pass, deps.passMs > 0 ? deps.passMs : PASS_MS);
      if (typeof passTimer.unref === 'function') passTimer.unref();
      await step();
    },
    async stop() {
      if (!running) return;
      running = false;
      clearInterval(passTimer);
      if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } watcher = null; }
      if (!svc) return;
      const s = svc;
      svc = null;
      await Promise.race([s.settled(), new Promise((r) => { const t = setTimeout(r, SETTLE_MS); if (typeof t.unref === 'function') t.unref(); })]).catch(() => {});
      s.dispose();
      say('supervisors: the conversation host handed them back to the windows');
    },
    dispose() {
      disposed = true;
      running = false;
      clearInterval(passTimer);
      if (watcher) { try { watcher.close(); } catch (_) { /* closed */ } }
      if (svc) svc.dispose();
      svc = null;
      ends.dispose();
      typedLast.dispose();
      temps.dispose();
      panel.dispose();
    },
  };
}

module.exports = { createHostSupervisors, PASS_MS, PANEL_OPS };
