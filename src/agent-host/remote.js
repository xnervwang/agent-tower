// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A window's backend with the engines of HOST_ENGINES running in the conversation host (host.js): createBackend()
 * takes the options of src/engines/index.js createBackend and gives its calls, through that same router, with each
 * host engine replaced by a view of the host (engineView()) and the others loaded in the window as before. The chat
 * pages (chat/src/host/backend.js) use it in place of src/engines/index.js while agentTower.chat.runInBackground is on.
 * Codex joins HOST_ENGINES once its engine meets src/engines/contract.js's conditions for the host.
 *
 * connectHost() is the host's side of it. The host starts on the first call that needs it. A conversation's events
 * come numbered; history() attaches with 0 and gets every event so far, and the events after it come as the
 * conversation's own. When the connection drops the window connects again every two seconds, starting the host again
 * if it is gone, and asks for the events after the last one it had. When the host can no longer give those (its ring
 * moved on, it reloaded the conversation or drew its history again, or it is a new host), the conversation is read again
 * whole and
 * onDidReset({ id, events }) hands the events to the pages, which draw it again from them.
 *
 * What a window reads without waiting comes along with the host's answers: a conversation's fields (its snap, host.js),
 * each engine's abilities and OpenCode's running program (meta), and which engine each listed or opened conversation
 * belongs to. isChild() answers false for an id it has not asked about yet, asks the host, and reports a change of the
 * session list when the answer is yes.
 *
 * When the host runs an older build than this window's (handoff.js), the window claims its build and asks the host to
 * hand over. A host whose hello names 'handsOverEach' hands its conversations over one by one: it lets go of its entry
 * at once and tells its windows to go, which then reach the host of the newer build, and that host relays each
 * conversation the older one still runs until its turn is over (relay.js). An older host hands over as soon as that
 * interrupts no conversation's work. The status bar says which while it waits, and again once the window reaches the
 * host of its build. A host whose hello does not name 'queuedHandover' (one of an earlier release) would hand over as
 * soon as a turn ends in a conversation whose engine cannot leave its programs (Codex's), while its program is starting
 * the turn for a message queued behind it, and that message would be lost. Such a host lists that conversation as
 * stopped in that moment too, and once asked it keeps the request and leaves at the next such moment on its own: it is
 * asked only after every such conversation it lists has stayed stopped for a while, and while none of them has a
 * message this window sent that no turn has answered yet (yieldWhenStopped). A request the host turns away because it
 * is stopping is sent again to the next host.
 *
 * A window that starts a host starts the claimed build when that is newer than its own and its copy is there
 * (handoff.js). When the copy is gone it starts its own build, and leaves word for the claimed build's windows
 * (handoff.js behind.json). Each window of a build looks at that file every behindCheckMs (BEHIND_CHECK_MS) while it
 * runs, against the file as it was when the window was made, and once a note written since names this window's build
 * as the claimed one, the window reaches the host, whether or not a page of it is open, so that it asks that host to
 * hand over (considerHandover()) at once rather than at its next request.
 *
 * Extra calls: usesHost (true), onDidReset(fn), conversations() and stop() of the host this window uses, and
 * endHeldHost({ instanceId, pid }), its endHeld.
 *
 * With options.relay the connection is the next host's to an earlier host that hands its conversations over one by one
 * (relay.js): it reaches that host's own entry (options.dirs with its socket), says `successor` in place of configure,
 * never starts a host nor asks one to hand over, and leaves the mark of a user's stop alone. relay: { onNote(method,
 * params), every notification as it comes; onSuccessor(answer), the answer to `successor` on each connection;
 * reconnect(), whether to connect again after a drop }. Its conversations name the calls and fields their snap gives
 * (remoteCalls, remoteFields), as an engine's conversation does, hostRequest(method, params) sends any request,
 * hello() gives that host's answer to the latest connection's hello, and caughtUp() resolves once a connection is up
 * and the conversations that catch up on it after a drop have, which they do one at a time.
 *
 * connectWindow() is the window's other link to the host, for what the host's modules need of a window
 * (src/supervisors/window.js): it takes the window actions it is given (window-actions.js) and asks the modules
 * (`module` requests). It never starts a host, and while one runs it stays connected, connecting again after a drop.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { dirs: dirsOf, home } = require('./dirs');
const handoff = require('./handoff');
const stoppedMark = require('./stopped');
const { createClient, GONE } = require('./client');
/* The codes of a request that no host took: it could not reach one, its connection dropped, or the host was stopping. */
const AWAY = new Set([...GONE, 'disconnected', 'notRunning']);
const { requestOutlivesTurn } = require('./journal');
const windowActions = require('./window-actions');
const { pack, packOpenCode, windowEnv, LABELS } = require('./context');
const engineRegistry = require('../engines/registry');
const { createBackend: createRouter, engineOfModel } = require('../engines/index');

/* When this window loaded the extension, which tells two builds apart when nothing else does (handoff.js). */
const LOADED_AT = Date.now();
let ownBuild = null;
/* This window's build: the hash of the scripts a host would run from its copy (install.js). */
function windowBuild() {
  if (ownBuild === null) { try { ownBuild = require('./install').buildOf(path.join(__dirname, '..', '..')); } catch (_) { ownBuild = ''; } }
  return ownBuild;
}
let ownOrder = null;
/* When VS Code installed this window's build, 0 when it did not (build-order.js). */
function windowInstalled() {
  if (ownOrder === null) ownOrder = require('../build-order').buildOrder(path.join(__dirname, '..', '..'));
  return ownOrder.installed;
}

/* The kinds of PendingItem that are prompts the conversation scheduled (src/engines/contract.js). */
const SCHEDULED_KINDS = new Set(['timer', 'loop', 'wakeUp']);
/* How the end of a Claude Code program settles the pending event `ev` it last gave (src/engines/claude/mapper.js
   processEnded(), background.js ended()): a prompt its session scheduled with CronCreate stays, not to be delivered
   while no program runs the conversation, as the next program that resumes it takes it up again from the transcript
   (background.js sessionJobsIn()); its wake-up, which that program does not deliver, is gone; and a durable prompt is
   to be delivered only while a session holding its project's scheduler lock runs (background.js lockHeld()). The rest
   of the list stays. Null when that changes nothing. */
function endedPending(ev, cwd, held) {
  const items = Array.isArray(ev && ev.items) ? ev.items : [];
  const lockHeld = held || require('../engines/claude/background').lockHeld;
  let lock = null;
  let changed = false;
  const out = [];
  for (const x of items) {
    if (!x || typeof x !== 'object' || !SCHEDULED_KINDS.has(x.kind)) { out.push(x); continue; }
    if (x.kind === 'wakeUp') { changed = true; continue; }
    if (x.durable !== true) {
      if (x.armed !== false) changed = true;
      out.push({ ...x, armed: false });
      continue;
    }
    if (lock === null) { try { lock = lockHeld(cwd) === true; } catch (_) { lock = false; } }
    if (x.armed !== lock) changed = true;
    out.push({ ...x, armed: lock });
  }
  return changed ? { type: 'pending', items: out } : null;
}

/* The status bar lines of a hand-over to this window's version. The status bar cuts a line with no ellipsis where the
   window has no room for it, so each says what happens in a few words, short enough for a window about 800px wide.
   `done` is given whether or not the earlier host had conversations, so it names the process rather than them. */
const HANDOVER_NOTICE = Object.freeze({
  done: 'Agent Tower: background process updated',
  restarting: 'Agent Tower: restarting background conversations',
  whenIdle: 'Agent Tower: moving conversations once idle',
  noneBusy: 'Agent Tower: moving once no conversation is busy',
});

/* A short line in this window's status bar, where there is one. */
function statusLine(text) {
  try { require('vscode').window.setStatusBarMessage(text, 15000); } catch (_) { /* no window here */ }
}

/* The engines that run in the conversation host; the others run in the window. On Windows the programs of Claude Code
   and Codex are often a .cmd, which the runner, starting no shell, could not start: each engine starts the program
   behind it instead (src/engines/claude/shim.js, src/engines/codex/index.js cmdTarget). */
const HOST_ENGINES = Object.freeze(engineRegistry.ENGINE_IDS.filter((id) => engineRegistry.byId(id).inHost));
/* The calls an engine's view of the host leaves out, by engine: the calls that name no conversation, which
   src/engines/index.js gives to the default engine alone (OpenCode's program, its MCP servers, its folders and
   credentials), and which would reach OpenCode in the host under the other engine's name. */
const OPENCODE_ONLY = Object.freeze(['bedrockStatus', 'detect', 'mcpList', 'savedData', 'dataPaths', 'credentials', 'sessionStore', 'info', 'restart']);
const LEFT_OUT = Object.freeze({ antigravity: OPENCODE_ONLY });

const CALLS = ['renameSession', 'deleteSession', 'forkSession', 'forkBefore', 'rewindModes', 'rewindStage', 'rewindCheck', 'rewindCommit', 'rewindClear', 'userMessages',
  'keepSupervisorChoice', 'listModels', 'defaultModel', 'startModels', 'refreshModels', 'modelErrors', 'bedrockStatus', 'detect', 'mcpList', 'savedData', 'dataPaths', 'credentials', 'sessionStore'];
/* What the user does that starts a host again after the user stopped one: opening or starting a conversation,
   renaming, deleting, forking or rewinding one, a supervisor's choice, reloading the model list, restarting OpenCode
   (`call` ones by the call's name), and anything done on a conversation's page (live()). What the window asks by
   itself, such as its session list and the checks of an engine's program, data and records, starts none. */
const ACTIONS = new Set(['open', 'createSession', 'restart', 'call:renameSession', 'call:deleteSession', 'call:forkSession', 'call:forkBefore',
  'call:rewindStage', 'call:rewindCommit', 'call:rewindClear', 'call:keepSupervisorChoice', 'call:refreshModels']);
/* The calls whose first argument is a conversation the engine tells of what the call did (a rewind's notice), which
   reaches a page only through the conversation the page attached to. */
const PAGE_CALLS = new Set(['rewindStage', 'rewindCheck', 'rewindCommit', 'forkBefore']);
/* The answers of the other requests kept for the time the user has the host stopped, at most this many. */
const ANSWERS_KEPT = 100;
/* How often a window looks whether a window of an older build started a host because this window's copy was gone
   (handoff.js behind.json). */
const BEHIND_CHECK_MS = 3000;
/* How long a page's ask for what fills a conversation's context waits for the host's answer: longer than the 30 seconds
   the Claude engine gives its program, shorter than the page's own limit (chat/src/ui/chat-panel.js CONTEXT_ASK_MS). */
const CONTEXT_USAGE_MS = 35000;
/* How long sending a message waits for it to reach its conversation in the host (live(): a host started if none runs,
   which the client allows 20 s, then the conversation opened and attached), and then for the host to confirm it has the
   message (`received`, sent as the host reads the request). Each step is tried once more on a new connection before the
   message goes back to its page as not sent. */
const REACH_MS = 30000;
const RECEIVED_MS = 15000;
/* How long what tells whether an engine's program is there (askProgram()) waits for a host it has reached to say where
   the program is, counted from when the connection is up: as long as such a host has to say it has a message
   (RECEIVED_MS). Each engine finds its program in the host from its files, as a host takes a message from its own
   state, so a host that has not said it by then is one whose work is held up, and the look counts as one whose engine
   could not say (chat/src/host/new-engine.js programHere()). What starts the program (program()) waits for the answer. */
const PROGRAM_MS = RECEIVED_MS;
/* How long a configure waits for the window's settings to be read (options.ready): reading a stored secret takes a few
   milliseconds, and one that hangs keeps the window from the host no longer than this. */
const READY_WAIT_MS = 5000;
/* What a host engine still tells of its rows from the window while the user has the host stopped, when neither a host
   nor the engine runs: where else each Codex conversation is open now, from the machine's lock list
   (src/engines/codex/elsewhere.js stoppedPlaces). Each makes, with the engine's context in this window, a part with
   rows(rows, opts) and dispose(). */
const STOPPED_PLACES = Object.freeze({ codex: () => require('../engines/codex/elsewhere').stoppedPlaces });

function modelValue(m) {
  if (!m) return '';
  if (typeof m === 'string') return m;
  if (typeof m.id === 'string') return m.id;
  return '';
}

/* The plain fields of a model or a value, as it can cross the line. */
const plain = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

/* `method` (conversations, stop, yield) with `params` on the host under `d` if one runs, over a connection that starts
   none; null when none answers. */
async function askHost(method, { d = dirsOf(home()), version = '', log = () => {}, makeClient = createClient, params } = {}) {
  const once = makeClient({ d, version, log, connectMs: 1 });
  try { return await once.request(method, params); } catch (e) { if (e && GONE.has(e.code)) return null; throw e; } finally { once.close(); }
}

/*
 * options: { engines, log } as src/engines/index.js createBackend takes them; only the contexts of `hostEngines` go to
 * the host. `folder()`, optional, gives the window's first folder, which each configure names (`folder`), so that the
 * host keeps the window's settings for that folder (engines-config.js); onDidChangeFolders(fn), optional, has the window
 * configure again when it changes. Test seams: dirs (dirs.js dirs()), start() (in place of install.js and launch.js),
 * makeClient(deps), version, connectMs, reconnectMs, build, installed and loadedAt (this window's, handoff.js), notice(text) (the status bar line),
 * install() (in place of install.js, for the claim), launch({ main, d, log }) (in place of launch.js), behindCheckMs,
 * oldHostCheckMs, oldYieldCheckMs, oldYieldSettleMs, oldYieldDueMs, programMs (PROGRAM_MS), env (in place of process.env),
 * now() (the clock oldYieldSettleMs and oldYieldDueMs are counted by). `ready`, optional, a promise the first configure of each
 * connection waits for, at most readyWaitMs (READY_WAIT_MS): the window's settings it packs are not all read until then
 * (chat/src/host/provider-config.js, the stored Bedrock API key).
 */
function connectHost(options = {}) {
  const log = (line) => { try { if (options.log) options.log(line); } catch (_) { /* not logged */ } };
  const hostIds = options.hostEngines || HOST_ENGINES;
  /* How long a page's ask for what fills the context waits for the host (CONTEXT_USAGE_MS; options.contextUsageMs). */
  const contextUsageMs = Number(options.contextUsageMs) > 0 ? Number(options.contextUsageMs) : CONTEXT_USAGE_MS;
  const contexts = Object.fromEntries(Object.entries(options.engines || {}).filter(([id]) => hostIds.includes(id)));
  const d = options.dirs || dirsOf(home());
  let version = options.version || '';
  if (!version) { try { version = String(require('../../package.json').version || ''); } catch (_) { version = ''; } }
  let meta = { engines: [], caps: {}, info: null, fallback: '' };
  const owner = new Map();
  const childKnown = new Map();
  const childAsking = new Set();
  let childTimer = null;
  const sessionListeners = new Set();
  const resetListeners = new Set();
  /* Listeners of onDidReconnect(): each connection to a host, the first one too. */
  const reachListeners = new Set();
  const proxies = new Map();
  /* Listeners of the engines' remoteEvents, by "<engine>:<name>". */
  const engineEvents = new Map();
  /* Each host engine's part of Account & usage as this window last heard it (accountView). */
  const accountViews = new Map();
  /* The listeners of each host engine's onDidChangeRestart() (engineView), by engine id, with what they last heard:
     { fns, told }. */
  const restartHeard = new Map();
  /* The operation ids of the messages a host said it took, each until its send() is over. */
  const taken = new Set();
  /* The resolvers waiting for a host's `received` for a message, by the message's operation id. */
  const receivedWaits = new Map();
  const hostReceives = () => { const h = client.hello || {}; return Array.isArray(h.capabilities) && h.capabilities.includes('received'); };
  const receivedOf = (op) => new Promise((resolve) => { const list = receivedWaits.get(op) || []; list.push(resolve); receivedWaits.set(op, list); });
  /* `work` settled within `ms`, else a rejection coded 'timeout' that names `what`. The timer is not unref'd: the
     process stays up while a message is on its way. */
  const within = (work, ms, what) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(Object.assign(new Error(`${what} took more than ${Math.round(ms / 1000)} s`), { code: 'timeout' })), ms);
    Promise.resolve(work).then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
  const reachMs = options.reachMs > 0 ? options.reachMs : REACH_MS;
  const receivedMs = options.receivedMs > 0 ? options.receivedMs : RECEIVED_MS;
  const programMs = options.programMs > 0 ? options.programMs : PROGRAM_MS;
  let stoppedByUser = false;
  /* The parts that mark the rows given again while the user has the host stopped (STOPPED_PLACES, whileStopped()), by
     engine: made at the first such listing, null for one that could not be made, and dropped once a host runs again. */
  const stoppedParts = new Map();
  const stoppedMakers = options.stoppedPlaces || STOPPED_PLACES;
  /* The next host's connection to an earlier one (relay.js), or null. */
  const relay = options.relay && typeof options.relay === 'object' ? options.relay : null;
  /* What the user does that needs a host: it may start one again, in this window and, with the mark gone, in others. */
  const userActs = () => { if (relay) return; stoppedByUser = false; stoppedMark.clear(d); };
  /* How many hosts this window started. */
  let starts = 0;
  /* How many times this window connected to a host. */
  let connected = 0;
  let disposed = false;
  const build = options.build !== undefined ? String(options.build || '') : windowBuild();
  const loadedAt = Number(options.loadedAt) || LOADED_AT;
  const installed = options.installed !== undefined ? Number(options.installed) || 0 : windowInstalled();
  /* This window's build as handoff.js compares two. */
  const mine = { build, at: loadedAt, installed, version };
  const notice = options.notice || statusLine;
  const installCopy = options.install || (() => require('./install').install({ hostDir: d.host, version }));
  /* While this window hands an older host over with `stop` (a host without `yield`), its stopping is not the user's. */
  let handingOver = false;
  /* Set once this window asked a host of another build to hand over; cleared at a host of its own build. */
  let askedOver = false;
  let oldTimer = null;
  let yieldTimer = null;
  /* Since when an older host's conversations whose engine cannot leave its programs have all looked stopped; 0 while one
     of them does not (yieldWhenStopped). */
  let stoppedSince = 0;
  /* The pages with messages this window sent and no answer yet, with how many each has. */
  const sendingPages = new Map();
  /* Set once the connected host said it is stopping. */
  let leaving = false;
  /* Set when a listing of the conversations failed, as one does while the host this window started is not up yet;
     cleared once a host answers and the window has said that the conversations changed. */
  let listMissed = false;

  const launchHost = options.launch || ((o) => require('./launch').launch(o));
  const start = options.start || (() => {
    /* The newest claimed build starts when its copy is there, even from a window of an older one. */
    let main = handoff.claimedMain(d, mine);
    let ahead = null;
    if (!main) {
      const copy = installCopy();
      main = copy.main;
      if (build && !handoff.claim(d, { ...mine, main })) {
        const c = handoff.readClaim(d);
        if (c && c.build !== build && handoff.newer(c, mine)) ahead = c;
      }
    }
    const pid = launchHost({ main, d, log });
    log(`started the conversation host (process ${pid || 'unknown'}) from ${main}`);
    /* The claimed build is newer, but its copy is gone: its windows hear of this host at once. */
    if (ahead && handoff.noteBehind(d, { build, claimed: ahead.build, pid })) log(`the claimed build ${ahead.build} is newer than this window's, but its copy is gone; its windows are told to have this host hand over`);
  });

  /* The window's first folder, '' for none. */
  const firstFolder = () => { try { const f = typeof options.folder === 'function' ? options.folder() : ''; return typeof f === 'string' ? f : ''; } catch (_) { return ''; } };
  const configuration = () => { const folder = firstFolder(); return { engines: pack(contexts), env: windowEnv(options.env || process.env), ...(folder ? { folder } : {}) }; };
  /* Settles once options.ready has, or readyWaitMs later. */
  const settingsRead = () => {
    if (!options.ready || typeof options.ready.then !== 'function') return Promise.resolve();
    let timer = null;
    const late = new Promise((r) => { timer = setTimeout(r, options.readyWaitMs || READY_WAIT_MS); });
    return Promise.race([Promise.resolve(options.ready).catch(() => {}), late]).finally(() => clearTimeout(timer));
  };
  const make = options.makeClient || createClient;
  const client = make(relay ? {
    d, version, log,
    client: { build, loadedAt, installed, extensionDir: '', successor: true },
    mayStart: () => false,
    connectMs: options.connectMs, reconnectMs: options.reconnectMs,
    shouldReconnect: () => !disposed && (typeof relay.reconnect !== 'function' || relay.reconnect() === true),
    init: async (hello, direct) => {
      if (hello && hello.meta) meta = hello.meta;
      tellRestart();
      const answer = await direct('successor', { build, installed, version });
      if (typeof relay.onSuccessor === 'function') relay.onSuccessor(answer);
    },
  } : {
    d, version, log,
    /* The extension folder this window runs from, by which the host sees the extension uninstalled (uninstalled.js). */
    client: { build, loadedAt, installed, extensionDir: typeof options.extensionDir === 'string' ? options.extensionDir : path.join(__dirname, '..', '..') },
    start: () => { starts += 1; return start(); },
    /* After the user stopped the host another starts only for what the user does next (request() and live()), in this
       window or in any other of the machine, which removes the mark (stopped.js). */
    mayStart: () => !stoppedByUser && !stoppedMark.marked(d),
    connectMs: options.connectMs, reconnectMs: options.reconnectMs,
    shouldReconnect: () => !disposed && !stoppedByUser && !stoppedMark.marked(d) && [...proxies.values()].some((p) => !p.disposed),
    init: async (hello, direct) => {
      /* A host runs again, started for what the user did in some window: its engines mark the rows from now on. */
      stoppedByUser = false;
      dropStoppedPlaces();
      if (hello && hello.meta) meta = hello.meta;
      tellRestart();
      if (hello && hello.hostVersion && hello.hostVersion !== version) log(`the conversation host runs version ${hello.hostVersion}; this window is ${version}`);
      await settingsRead();
      await direct('configure', configuration());
      considerHandover(hello, direct);
      /* A listing that failed before this connection stands as an empty one until the session list reads its sources
         again; a later connection says the conversations changed in any case (onReconnect), the first one does here. */
      if (listMissed) {
        listMissed = false;
        if (connected === 0) setTimeout(() => fireSessions({}), 0);
      }
      connected += 1;
      /* The first connection is told as the later ones are (onReconnect below), once it is ready for requests: what
         could not reach a host before it may try again now. */
      if (connected === 1) setTimeout(fireReached, 0);
    },
  });
  /* With no connection the engines' waits to start again are not known: what the meta said of them no longer holds. */
  if (typeof client.onDisconnect === 'function') client.onDisconnect(() => tellRestart());

  /* Asks a host of an older build to hand over to this window's (handoff.js). A host that cannot `yield` is from
     before builds were compared, so older than any window that runs this. */
  function considerHandover(hello, direct) {
    const h = hello || {};
    leaving = false;
    stoppedSince = 0;
    if (!build) return;
    if (h.build === build) {
      if (askedOver) { askedOver = false; notice(HANDOVER_NOTICE.done); }
      return;
    }
    const canYield = Array.isArray(h.capabilities) && h.capabilities.includes('yield');
    if (canYield && !handoff.newer(mine, { build: h.build, at: h.buildAt, installed: h.installed, version: h.hostVersion })) return;
    let copy;
    try { copy = installCopy(); } catch (e) { log(`copying this window's host for the handover: ${(e && e.message) || e}`); return; }
    if (!handoff.claim(d, { ...mine, main: copy.main })) return;
    askedOver = true;
    if (!canYield) { stopOldWhenIdle(); return; }
    if (h.capabilities.includes('handsOverEach')) { askYield(direct, true); return; }
    if (!h.capabilities.includes('queuedHandover')) { yieldWhenStopped(); return; }
    askYield(direct);
  }

  /* `each`: the host hands its conversations over one by one (host.js retire()). */
  function askYield(request, each = false) {
    request('yield', { build, loadedAt, installed, version, ...(each ? { each: true } : {}) }).then((r) => {
      if (r && r.yielding && r.each) {
        log('the conversation host hands its conversations over to this window\'s version: the newer host has it stop them, and each starts again there');
        notice(HANDOVER_NOTICE.restarting);
      } else if (r && r.yielding) log('the conversation host hands over to this window\'s version now');
      else if (r && r.refused) log(`the conversation host did not hand over: ${r.refused}`);
      else { log('the conversation host hands over to this window\'s version once that stops nothing a conversation does'); notice(HANDOVER_NOTICE.whenIdle); }
    }, (e) => log(`asking the conversation host to hand over: ${(e && e.message) || e}`));
  }

  /* A host that can `yield` but does not wait for the turn a queued message starts: asked once every conversation it
     lists whose engine cannot leave its programs (`keeps` false) has looked stopped for oldYieldSettleMs, and for
     oldYieldDueMs while one of them still has an unanswered message from this window; looked at again every
     oldYieldCheckMs until then. Such a host lists the conversation as stopped between the end of a turn and the start
     of the one its program begins for a message queued behind it, and leaves in that moment once asked, whether the
     request comes then or came earlier while a turn ran. The message is this window's own as often as not, and then its
     send() is still waiting for its turn; a queue the user's stop paused starts nothing, and after oldYieldDueMs (as
     long as a host of this release waits for such a turn, host.js TURN_DUE_MS) the host is asked all the same. */
  const yieldClock = typeof options.now === 'function' ? options.now : Date.now;
  function yieldWhenStopped() {
    if (yieldTimer || disposed) return;
    const again = () => {
      yieldTimer = setTimeout(() => { yieldTimer = null; yieldWhenStopped(); }, options.oldYieldCheckMs > 0 ? options.oldYieldCheckMs : 2000);
      if (typeof yieldTimer.unref === 'function') yieldTimer.unref();
    };
    if (!client.connected || !askedOver) return;
    const hello = client.hello || {};
    if (hello.build === build || !Array.isArray(hello.capabilities) || hello.capabilities.includes('queuedHandover')) return;
    client.request('conversations').then((list) => {
      if (!askedOver || disposed) return;
      const wait = () => { notice(HANDOVER_NOTICE.whenIdle); again(); };
      if (!Array.isArray(list) || list.some((c) => c && c.keeps !== true && c.state !== 'stopped')) { stoppedSince = 0; wait(); return; }
      const cut = new Set(list.filter((c) => c && c.keeps !== true).map((c) => String(c.key || '')));
      /* Read again when the request is sent, so that a message sent after the list arrived is counted. */
      const sending = () => [...sendingPages.keys()].some((p) => cut.has(p.key));
      if (!stoppedSince) stoppedSince = yieldClock();
      const settle = options.oldYieldSettleMs >= 0 ? options.oldYieldSettleMs : 2000;
      const due = options.oldYieldDueMs >= 0 ? options.oldYieldDueMs : 10000;
      if (yieldClock() - stoppedSince < (sending() ? due : settle)) { wait(); return; }
      log('asking the older conversation host to hand over while no conversation whose program it cannot leave to the next host is busy');
      askYield((m, p) => client.request(m, p));
    }, () => again());
  }

  /* A host without `yield`: stopped once every conversation it lists is stopped; looked at again every
     oldHostCheckMs until then. */
  function stopOldWhenIdle() {
    if (oldTimer || disposed) return;
    const again = () => {
      oldTimer = setTimeout(() => { oldTimer = null; stopOldWhenIdle(); }, options.oldHostCheckMs > 0 ? options.oldHostCheckMs : 60000);
      if (typeof oldTimer.unref === 'function') oldTimer.unref();
    };
    if (!client.connected || !askedOver) return;
    const hello = client.hello || {};
    if (hello.build === build || (Array.isArray(hello.capabilities) && hello.capabilities.includes('yield'))) return;
    client.request('conversations').then(async (list) => {
      if (!Array.isArray(list) || list.some((c) => c && c.state !== 'stopped')) { notice(HANDOVER_NOTICE.noneBusy); again(); return; }
      handingOver = true;
      log('stopping the older conversation host, which cannot hand over, while no conversation is busy');
      try { await client.request('stop', { by: 'update' }); } catch (e) { log(`stopping the older conversation host: ${(e && e.message) || e}`); }
      await gone(20000);
      handingOver = false;
      stoppedByUser = false;
      if (!disposed) client.ensure().catch((e) => log(`starting the next conversation host: ${e.message}`));
    }, () => again());
  }

  /* Resolves once the connection to the current host has dropped, or after `ms`. */
  function gone(ms) {
    return new Promise((resolve) => {
      const end = Date.now() + ms;
      const look = () => { if (!client.connected || Date.now() > end) resolve(); else setTimeout(look, 50); };
      look();
    });
  }
  client.onNotification((method, params) => onNote(client, method, params));
  /* The conversations catching up on the connection that came back last (onReconnect), and how many have come back.
     The next host's connection to an earlier one (relay) catches them up one at a time: that host ends a connection
     whose unsent answers grow past its limit (wire.js write()), and an answer that came behind a long one would find it
     still unsent. */
  let catching = Promise.resolve();
  let comebacks = 0;
  /* A window's conversations let go of as closed (closedByHost()) catch up too: a send that waited too long for the
     host marks its conversation so and attaches again, and when that attach fails as well its page would show the turn
     that ran until the user did something there. The next host's connection to an earlier one leaves those alone: the
     earlier host closed them as it handed them over. */
  client.onReconnect(() => {
    const behind = [...proxies.values()].filter((p) => !p.disposed && (p.attached || (!relay && p.gone)));
    if (relay) {
      const n = ++comebacks;
      catching = (async () => {
        for (const p of behind) {
          if (n !== comebacks || !client.connected) return;
          await p.resync();
        }
      })();
    } else for (const p of behind) p.resync();
    fireSessions({});
    fireReached();
  });
  /* Resolves once a connection is up and the conversations that catch up on it have, so that what is asked next has
     nothing ahead of it on the line; a connection that drops meanwhile is waited for again. */
  async function caughtUp() {
    for (;;) {
      await client.ensure();
      const n = comebacks;
      await catching;
      await Promise.all([...proxies.values()].map((p) => p.resyncing).filter(Boolean));
      if (client.connected && n === comebacks) return;
    }
  }

  /* A window of an older build started a host of its build, as this window's copy was gone (handoff.js behind.json):
     this window reaches that host, and asks it to hand over as it connects (considerHandover()). */
  const behindFile = handoff.behindOf(d);
  const onBehind = () => {
    if (disposed || handoff.readBehind(d) !== build) return;
    if (client.connected || stoppedByUser || stoppedMark.marked(d)) return;
    log('a window of an older build started the conversation host, as this window\'s copy was gone; reaching that host to have it hand over');
    client.ensure().catch((e) => log(`reaching the conversation host to have it hand over: ${(e && e.message) || e}`));
  };
  const watchesBehind = !relay && !!build;
  /* behind.json as this window last saw it: its file and when it was written, '' while there is none. The first is
     read as the window is made, so that a note written at any time after that is seen at the next look. fs.watchFile
     would take its first look later, on another thread, and take a note written before that look for the file as it
     was, never to tell of it. Each note is a new file (files.js writeAtomic), so a note written again is seen too. */
  const behindStamp = (s) => (s ? `${s.dev}:${s.ino}:${s.size}:${s.mtimeMs}` : '');
  let behindSeen = '';
  if (watchesBehind) { try { behindSeen = behindStamp(fs.statSync(behindFile)); } catch (_) { behindSeen = ''; } }
  let behindLooking = false;
  const lookBehind = () => {
    if (behindLooking || disposed) return;
    behindLooking = true;
    fs.stat(behindFile, (err, s) => {
      behindLooking = false;
      const now = err ? '' : behindStamp(s);
      if (now === behindSeen) return;
      behindSeen = now;
      if (now) onBehind();
    });
  };
  const behindTimer = watchesBehind ? setInterval(lookBehind, options.behindCheckMs > 0 ? options.behindCheckMs : BEHIND_CHECK_MS) : null;
  if (behindTimer && typeof behindTimer.unref === 'function') behindTimer.unref();

  /* Sends the channels again when the user changes them, and an engine's own settings (Codex's codexSettings) when
     they change: the host keeps those of the latest configure, so without it a conversation started after a change
     would get the values the window had when it connected. */
  const subs = [];
  const reconfigure = () => { if (client.connected) client.request('configure', configuration()).catch(() => {}); };
  for (const ctx of Object.values(contexts)) {
    for (const on of ['onDidChangeChannels', 'onDidChangeSettings']) {
      if (!ctx || typeof ctx[on] !== 'function') continue;
      try { subs.push(ctx[on](reconfigure)); } catch (_) { /* no settings */ }
    }
  }
  if (typeof options.onDidChangeFolders === 'function') { try { subs.push(options.onDidChangeFolders(reconfigure)); } catch (_) { /* no folder events */ } }

  function fireSessions(e) { for (const fn of [...sessionListeners]) { try { fn(e); } catch (_) { /* the others still run */ } } }
  /* Whether the host's engine `eid` waits for the turns running to end before it starts its program again with new
     settings, as the meta says while this window is connected; not while it is not, as no host may run then. */
  const restartPendingOf = (eid) => !!client.connected && !!(meta.caps && meta.caps[eid] && meta.caps[eid].restartPending === true);
  /* Tells each listener of onDidChangeRestart() what changed for its engine since it last heard. */
  function tellRestart() {
    for (const [eid, h] of restartHeard) {
      const pending = restartPendingOf(eid);
      if (pending === h.told) continue;
      h.told = pending;
      for (const fn of [...h.fns]) { try { fn({ pending }); } catch (_) { /* the others still run */ } }
    }
  }
  function fireReached() { if (disposed) return; for (const fn of [...reachListeners]) { try { fn(); } catch (_) { /* the others still run */ } } }

  function onNote(c, method, params) {
    if (relay && typeof relay.onNote === 'function') { try { relay.onNote(method, params || {}); } catch (e) { log(`a notification of the earlier host: ${(e && e.message) || e}`); } }
    if (relay && method === 'stopping') { leaving = true; return; }
    if (method === 'meta') { meta = params; for (const v of accountViews.values()) v.changed(); tellRestart(); return; }
    if (method === 'sessionsChanged') { fireSessions(params && params.sessionId ? { sessionId: params.sessionId, ...(params.released === true ? { released: true } : {}) } : {}); return; }
    if (method === 'engineEvent') {
      const set = engineEvents.get(`${String((params && params.engine) || '')}:${String((params && params.name) || '')}`);
      for (const fn of set ? [...set] : []) { try { fn(...(Array.isArray(params.args) ? params.args : [])); } catch (_) { /* the others still run */ } }
      return;
    }
    if (method === 'stopping') {
      leaving = true;
      if (params && params.byUser && !handingOver) {
        stoppedByUser = true;
        keepLists();
        gone(20000).then(watchWhileStopped);
      }
      /* The host this window asked to hand over leaves: the window starts the next one at once, whether or not it shows
         a conversation, so that a window of an older build does not start its own. */
      if (askedOver && !(params && params.byUser)) gone(20000).then(() => { if (!disposed) client.ensure().catch((e) => log(`starting the next conversation host: ${e.message}`)); });
      return;
    }
    if (method === 'accountChanged') { const v = accountViews.get(String((params && params.engine) || '')); if (v) v.changed(); return; }
    if (method === 'taken') { if (params && typeof params.op === 'string' && params.op) taken.add(params.op); return; }
    if (method === 'received') {
      const op = params && typeof params.op === 'string' ? params.op : '';
      const list = receivedWaits.get(op);
      if (list) { receivedWaits.delete(op); for (const fn of list) fn(); }
      return;
    }
    const p = params && proxies.get(params.key);
    if (!p || p.client !== c) return;
    if (method === 'event') p.take(params);
    /* A snap that comes while the conversation attaches may be of the next host, whose epoch the attach answer has not
       given yet: it waits with the events and is taken after that answer, by the epoch the answer gave. */
    else if (method === 'snap') {
      if (p.attaching) p.take({ ...params, snapOnly: true });
      else if (params.epoch === p.epoch) p.snap = params.snap || p.snap;
    }
    else if (method === 'reset') p.resync(true);
    else if (method === 'closed') {
      if (params.epoch !== p.epoch) return;
      p.closedByHost();
      /* Closed as the host stops, the conversation's program ends with it. */
      if (leaving) p.programEnded();
    }
  }

  /* ---------- conversations ---------- */

  function makeProxy(c, rec) {
    const listeners = new Set();
    const buffered = [];
    /* The requests that wait for an answer from here, by request id: whether each outlives its turn. */
    const open = new Map();
    /* The answers given here that no host has taken yet, by request id: { method, params, sending }. One that could not
       reach a host (AWAY) stays, its request still open, and goes again once the conversation attaches to a host that
       still has that request open; it leaves once a host has taken it, or once the request is no longer open there. */
    const answers = new Map();
    const p = {
      client: c,
      key: rec.key,
      id: rec.id,
      engine: rec.engine,
      epoch: rec.epoch,
      seq: 0,
      snap: rec.snap || {},
      attached: false,
      disposed: false,
      gone: false,
      resyncing: null,
      attaching: 0,
      held: [],
      /* The messages sent from this window that no host has confirmed (`received`) yet, by operation id: { op, text,
         extra, at }. They are this window's to keep (unsent()), as its tab closes or the window reloads. */
      outbox: new Map(),
    };
    const emit = (ev) => {
      if (!listeners.size) { buffered.push(ev); return; }
      for (const fn of [...listeners]) { try { fn(ev); } catch (e) { log(`a listener of ${p.id} failed: ${(e && e.stack) || e}`); } }
    };
    /* A turn's end ends the requests that wait for an answer from here, except those that outlive their turn
       (journal.js requestOutlivesTurn): those wait until their own settled event. */
    const keep = (ev) => open.set(ev.requestId, requestOutlivesTurn(p.engine, ev));
    const note = (ev) => {
      if (!ev) return;
      if (ev.type === 'pending') p.lastPending = ev;
      if (ev.type === 'permission') keep(ev);
      else if (ev.type === 'question' && !ev.settled) keep(ev);
      else if (ev.type === 'permissionSettled' || ev.type === 'questionSettled') open.delete(ev.requestId);
      else if (ev.type === 'turnEnd') for (const [id, outlives] of [...open]) if (!outlives) open.delete(id);
    };
    const replay = (events) => { open.clear(); for (const ev of events) note(ev); };

    /* Attaches with `since`; a full answer replaces everything, and is handed to the pages when `redraw`. Events that
       come while it waits (they follow its answer on the line) are kept and taken after it. A whole reading (since 0)
       asked while one goes on that needs no more than it (no redraw where it has none) gets that one's events: a
       conversation's whole history can be long, and a host ends a connection whose unsent answers grow past
       wire.js BUFFER_MAX, so it is not asked for twice at once (a send's live() and a history() of the same one). */
    function attach(since, redraw) {
      if (!since && p.whole && (!redraw || p.whole.redraw)) return p.whole.run;
      const run = attachNow(since, redraw);
      if (!since) {
        const whole = { run, redraw: !!redraw };
        p.whole = whole;
        run.then(() => {}, () => {}).then(() => { if (p.whole === whole) p.whole = null; });
      }
      return run;
    }
    async function attachNow(since, redraw) {
      p.attaching += 1;
      let attached = false;
      try {
        const events = await attachOnce(since, redraw);
        attached = true;
        return events;
      } finally {
        p.attaching -= 1;
        if (!p.attaching) for (const q of p.held.splice(0)) p.take(q);
        if (attached && !p.attaching) answerAgain();
      }
    }
    /* Answers request `requestId` with `method` and `params`. The request stays open here until a host has
       taken the answer: one that no host took (AWAY) waits in `answers` for the next attach. */
    function giveAnswer(requestId, method, params) {
      answers.set(requestId, { method, params, sending: true });
      p.ask(method, params).then(() => {
        answers.delete(requestId);
        open.delete(requestId);
      }, (e) => {
        const away = AWAY.has(e && e.code) && !p.disposed && answers.has(requestId);
        log(`answering ${requestId} of ${p.id}: ${(e && e.message) || e}${away ? '; the answer goes again once a host has the conversation' : ''}`);
        if (away) { answers.get(requestId).sending = false; return; }
        answers.delete(requestId);
        open.delete(requestId);
      });
    }
    /* The kept answers, after the conversation attached: each request the host still has open gets its answer once. */
    function answerAgain() {
      for (const [requestId, a] of [...answers]) {
        if (a.sending) continue;
        if (!open.has(requestId)) {
          answers.delete(requestId);
          log(`answering ${requestId} of ${p.id}: the host no longer has the request open; the kept answer is not sent`);
          continue;
        }
        log(`answering ${requestId} of ${p.id} again, on the host it attached to`);
        giveAnswer(requestId, a.method, a.params);
      }
    }
    async function attachOnce(since, redraw) {
      let r;
      try {
        r = await onward(() => c.request('attach', { key: p.key, since, epoch: p.epoch }));
      } catch (e) {
        if (!e || e.code !== 'notOpen') throw e;
        /* The host closed it, or is another host now: open it again. */
        const again = await onward(() => c.request('open', { id: p.id, cwd: p.snap.cwd || '' }));
        p.key = again.key;
        p.epoch = again.epoch;
        p.snap = again.snap || p.snap;
        proxies.delete(rec.key);
        proxies.set(p.key, p);
        r = await onward(() => c.request('attach', { key: p.key, since: 0, epoch: p.epoch }));
      }
      p.attached = true;
      p.gone = false;
      p.epoch = r.epoch;
      p.snap = r.snap || p.snap;
      /* The requests the host still has open, whatever this window saw of them, and the work the conversation left
         running, or ended as the host keeps it (workLeft()). */
      for (const ev of Array.isArray(r.pending) ? r.pending : []) if (ev && ev.requestId) keep(ev);
      if (Array.isArray(r.work)) p.work = r.work.filter((ev) => ev && typeof ev === 'object');
      const left = (p.work || []).filter((ev) => ev.type === 'pending').pop();
      if (left) p.lastPending = left;
      if (r.full) {
        p.seq = r.seq;
        const events = Array.isArray(r.events) ? r.events : [];
        replay(events);
        if (redraw) for (const fn of [...resetListeners]) { try { fn({ id: p.id, events: events.slice() }); } catch (e) { log(`redrawing ${p.id}: ${(e && e.message) || e}`); } }
        return events;
      }
      for (const x of Array.isArray(r.events) ? r.events : []) if (x.seq > p.seq) { p.seq = x.seq; note(x.ev); emit(x.ev); }
      p.seq = Math.max(p.seq, r.seq);
      return null;
    }

    Object.assign(p, {
      take(params) {
        if (p.attaching) { p.held.push(params); return; }
        if (params.snapOnly) { if (params.epoch === p.epoch && params.snap) p.snap = params.snap; return; }
        if (params.epoch !== p.epoch || !p.attached) return;
        if (params.snap) p.snap = params.snap;
        if (params.seq <= p.seq) return;
        if (params.seq !== p.seq + 1) { p.resync(); return; }
        p.seq = params.seq;
        note(params.ev);
        emit(params.ev);
      },
      /* Asks for what came after the last event seen; `whole` reads everything again. A whole reading asked while one
         goes on follows it: the host started the conversation's events again (`reset`) after the one going on asked. */
      resync(whole = false) {
        if (p.disposed) return p.resyncing;
        if (p.resyncing) { if (whole) p.wholeNext = true; return p.resyncing; }
        p.resyncing = attach(whole ? 0 : p.seq, true).catch((e) => { log(`catching up ${p.id}: ${(e && e.message) || e}`); }).finally(() => {
          p.resyncing = null;
          if (p.wholeNext && !p.disposed) { p.wholeNext = false; p.resync(true); }
        });
        return p.resyncing;
      },
      closedByHost() { p.gone = true; p.attached = false; },
      /* The host closed the conversation as it stopped, which ended its program, but it had stopped listening to the
         conversation by then: the host no longer passes on the pending list that end gives (endedPending()), so it is
         given here in its place, from the last one heard, so that its page shows which prompts are not delivered now
         and drops the wake-up that went with the process. A Claude Code conversation's: the others' engines keep their
         scheduled prompts outside the program. */
      programEnded() {
        if (p.disposed || p.engine !== 'claude' || !p.lastPending) return;
        const ev = endedPending(p.lastPending, String(p.snap.cwd || ''));
        if (!ev) return;
        p.lastPending = ev;
        emit(ev);
      },
      /* Before a request: a conversation the host closed opens again. It counts as the user's, which starts a host
         after the user stopped one, unless `read` (what the page asks by itself). */
      async live(read = false) {
        if (p.disposed) throw new Error('the conversation was closed in this window');
        if (!read) userActs();
        if (p.resyncing) await p.resyncing;
        if (p.gone || !p.attached) await attach(p.attached ? p.seq : 0, p.seq > 0);
      },
      /* After a host answered notOpen for this conversation: unless the window opened it again meanwhile, it opens it in
         the host that answered. That host closed it, or is the next host, reached before the window opened it there. */
      async reopen(epoch) {
        if (p.disposed) throw new Error('the conversation was closed in this window');
        if (p.epoch === epoch) p.closedByHost();
        await p.live(true);
      },
      /* Request `method` for the conversation, with its key and `more`; answered notOpen, it goes once more once the
         conversation is open again (reopen()). The host that answered so never had it, so nothing is done twice. */
      async ask(method, more = {}) {
        const epoch = p.epoch;
        try { return await c.request(method, { key: p.key, ...more }); } catch (e) {
          if (!e || e.code !== 'notOpen' || p.disposed) throw e;
          await p.reopen(epoch);
          return c.request(method, { key: p.key, ...more });
        }
      },
    });

    const conv = {
      get id() { return p.id; },
      get engine() { return p.engine; },
      get cwd() { return String(p.snap.cwd || ''); },
      get title() { return String(p.snap.title || ''); },
      get status() { return p.snap.status || 'idle'; },
      get waitingTool() { return String(p.snap.waitingTool || ''); },
      get waitingKind() { return String(p.snap.waitingKind || ''); },
      get waitingInput() { return String(p.snap.waitingInput || ''); },
      /* As the engine's conversation has it; undefined where it has none. */
      get turnRunning() { return typeof p.snap.turnRunning === 'boolean' ? p.snap.turnRunning : undefined; },
      get takenSignal() { return p.snap.takenSignal === true; },
      get steerSignal() { return p.snap.steerSignal === true; },
      get lastUserAt() { return Number(p.snap.lastUserAt) || 0; },
      get lastReplyAt() { return Number(p.snap.lastReplyAt) || 0; },
      get lastActiveAt() { return Number(p.snap.lastActiveAt) || 0; },
      /* What its page says about the model and effort it started or opened with, as the host's snapshot has it. */
      get startNotes() { return Array.isArray(p.snap.startNotes) ? p.snap.startNotes.slice() : undefined; },
      get openNotes() { return Array.isArray(p.snap.openNotes) ? p.snap.openNotes.slice() : undefined; },
      /* send() takes { op, before } and keeps the message until a host confirms it has it (`received`; unsent()). */
      get keepsSends() { return true; },
      on(fn) {
        if (typeof fn !== 'function') return () => {};
        listeners.add(fn);
        if (buffered.length) {
          const held = buffered.splice(0);
          Promise.resolve().then(() => { for (const ev of held) emit(ev); });
        }
        const off = () => { listeners.delete(fn); };
        off.dispose = off;
        return off;
      },
      /* Every event so far; from then on the new ones come to on(). With { before }, the turns before an earlierHistory
         event's place, which the host reads from its engine without attaching again. */
      async history(opts) {
        if (opts && Number.isInteger(opts.before)) {
          await p.live();
          const r = await p.ask('history', { before: opts.before });
          return Array.isArray(r && r.events) ? r.events : [];
        }
        const events = await attach(0, false);
        return events || [];
      },
      /* A message the connection lost on its way is sent again once, with the same operation id. One the host said it
         took (`taken`) is sent again with `again` set: the next host answers it with the end of its turn when it took
         the conversation on (its journal keeps the id), and as over when it opened the conversation anew, which stopped
         the turn; it never sends it again. When no host answers that, it settles as sent with no end, as its turn goes
         on in its program. A message the host answered with notOpen is sent again once the conversation is open there
         (reopen()). */
      async send(text, extra, how) {
        /* The operation id the page gave the message, else a new one. `kept`: a closing tab or window kept the
           message and now sends it again. */
        const given = how && typeof how.op === 'string' && /^[0-9a-f]{8,64}$/.test(how.op) ? how.op : '';
        const kept = !!how && how.kept === true;
        const op = given || crypto.randomBytes(8).toString('hex');
        const words = String(text || '');
        const ex = Array.isArray(extra) ? { images: extra } : (extra || {});
        if (!p.outbox.has(op)) p.outbox.set(op, { op, text: words, extra: plain(ex), at: Date.now() });
        /* The page's first step (saving the edited files), run once the message is kept here. */
        if (how && typeof how.before === 'function') { try { await how.before(); } catch (e) { log(`before sending ${op} to ${p.id}: ${(e && e.message) || e}`); } }
        const params = () => ({ key: p.key, text: words, extra: ex, op, ...(taken.has(op) || (how && how.again === true) ? { again: true } : {}) });
        let counted = true;
        sendingPages.set(p, (sendingPages.get(p) || 0) + 1);
        /* No longer waiting for its turn (yieldWhenStopped). */
        const uncount = () => {
          if (!counted) return;
          counted = false;
          const n = (sendingPages.get(p) || 0) - 1;
          if (n > 0) sendingPages.set(p, n); else sendingPages.delete(p);
        };
        const done = (end) => { uncount(); taken.delete(op); p.outbox.delete(op); return end; };
        let lost = false;
        let reopened = false;
        let late = false;
        for (;;) {
          let epoch = p.epoch;
          try {
            const at = Date.now();
            log(`sending ${op} to ${p.id}${kept ? ' (kept by an earlier tab or window)' : ''}: reaching its conversation in the host`);
            /* A message whose tab has closed is still sent, to the conversation the host keeps. */
            await within(p.disposed ? (c.connected ? null : c.ensure()) : p.live(), reachMs, 'reaching the conversation in the host');
            epoch = p.epoch;
            /* Listened for before the request goes, as the host may say `received` at once. */
            const heard = hostReceives() ? receivedOf(op) : null;
            const asked = c.request('send', params());
            asked.catch(() => {});
            if (heard) {
              try { await within(Promise.race([heard, asked.then(() => {}, () => {})]), receivedMs, 'the host saying it has the message'); } finally { receivedWaits.delete(op); }
            }
            p.outbox.delete(op);
            log(`sending ${op} to ${p.id}: the host has it, ${Date.now() - at} ms on`);
            const r = await asked;
            /* The host took it but its turn gave no end: nothing, which a receipt counts as sent (src/delivery-receipt.js);
               null when it did not take it. */
            if (r && r.end) return done(r.end);
            return done(r && r.taken === true ? undefined : null);
          } catch (e) {
            const code = e && e.code;
            /* A step that timed out is retried (REACH_MS); after a second timeout the message goes back to its page. */
            if (code === 'timeout' && !late) {
              late = true;
              log(`sending ${op} to ${p.id}: ${e.message}; connecting again and sending it once more`);
              if (!p.disposed) p.closedByHost();
              continue;
            }
            if (code === 'timeout') {
              if (taken.has(op)) { log(`sending ${op} to ${p.id}: ${e.message} again; its conversation had taken it`); return done(undefined); }
              log(`sending ${op} to ${p.id}: ${e.message} again; it goes back to its page as not sent`);
              done(null);
              throw Object.assign(new Error(`This message did not reach the conversation: ${e.message}, twice. Its words are back in the message box; send it again once the conversation answers.`), { code: 'unsent' });
            }
            if (!lost && code === 'stopping') { lost = true; await gone(20000); continue; }
            if (!lost && code === 'disconnected') { lost = true; continue; }
            const why = !reopened && code === 'notOpen' && !p.disposed ? await p.reopen(epoch).then(() => null, (err) => err) : e;
            if (!why) { reopened = true; continue; }
            log(`sending to ${p.id}: ${(why && why.message) || why}${taken.has(op) ? '; its conversation had taken it' : ''}`);
            return done(taken.has(op) ? undefined : null);
          }
        }
      },
      abort() { p.live().then(() => p.ask('abort')).catch((e) => log(`stopping ${p.id}: ${(e && e.message) || e}`)); },
      /* `how`, when given, goes to the engine's conversation as it is (a Codex conversation's { forNew }). */
      async setModel(model, how) {
        const v = modelValue(model);
        if (v) p.snap = { ...p.snap, model: v };
        await p.live();
        await p.ask('setModel', { model: plain(model), ...(how && typeof how === 'object' ? { how: plain(how) } : {}) });
      },
      getModel() { return String(p.snap.model || ''); },
      preferEffort(value) { p.live().then(() => p.ask('preferEffort', { value: String(value || '') })).catch(() => {}); },
      options() { return Array.isArray(p.snap.options) ? p.snap.options : []; },
      /* `o.confirmed` goes on: a window confirmed Bypass permissions' warning (src/engines/claude/conversation.js). */
      async setOption(id, value, o) {
        await p.live();
        await p.ask('setOption', { id, value, ...(o && o.confirmed === true ? { confirmed: true } : {}), ...(o && o.forNew === false ? { forNew: false } : {}) });
      },
      commands() { return Array.isArray(p.snap.commands) ? p.snap.commands : []; },
      /* As the engine's conversation answers it; undefined for an engine whose conversations do not say. */
      runsUnasked() { return Object.prototype.hasOwnProperty.call(p.snap, 'unasked') ? p.snap.unasked : undefined; },
      /* The rows of its information box from the engine's conversation; none from an engine without them. */
      async info() {
        await p.live();
        const rows = await p.ask('info');
        return Array.isArray(rows) ? rows : [];
      },
      attachments() { return p.snap.attachments && typeof p.snap.attachments === 'object' ? p.snap.attachments : { images: false, files: true, selection: true }; },
      /* `message`: what the user wrote with a Deny, for the agent to read instead of the tool's result; a string, or
         { message, input } as the page hands it over, `input` being the call's input as an allow changes it (a part of
         an edit accepted). */
      respondPermission(requestId, decision, message) {
        if (!open.has(requestId) || answers.has(requestId)) return false;
        const said = message && typeof message === 'object' ? message.message : message;
        const words = typeof said === 'string' && said.trim() ? { message: said } : {};
        const given = message && typeof message === 'object' ? message.input : null;
        const input = given && typeof given === 'object' && !Array.isArray(given) ? { input: plain(given) } : {};
        /* Where allowSession keeps the grant, when the page chose a place (src/engines/contract.js respondPermission). */
        const place = message && typeof message === 'object' && typeof message.destination === 'string' && message.destination ? { destination: message.destination.slice(0, 40) } : {};
        /* Whether the user read the request to its end, which a claude.ai tool's approval asks for (src/engines/claude/cloud.js). */
        const read = message && typeof message === 'object' && message.readToEnd === true ? { readToEnd: true } : {};
        /* Whether a deny was given with Esc, which Claude Code's card tells the program (src/engines/claude/conversation.js). */
        const esc = message && typeof message === 'object' && message.byEscape === true ? { byEscape: true } : {};
        giveAnswer(requestId, 'respondPermission', { requestId, decision, ...words, ...input, ...place, ...read, ...esc });
        return true;
      },
      /* Moves a call running in the foreground to the background: 'moved', 'notFound', 'disabled' or 'failed'. */
      async runInBackground(toolId) {
        await p.live();
        const r = await p.ask('runInBackground', { toolId: String(toolId || '') }).catch(() => 'failed');
        return typeof r === 'string' ? r : 'failed';
      },
      /* What a command running in the foreground has printed so far, or null; the page asks it by itself, so that it
         does not count as the user's doing (live()). */
      async commandOutput(toolId) {
        try { await p.live(true); } catch (_) { return null; }
        return p.ask('commandOutput', { toolId: String(toolId || '') }).catch(() => null);
      },
      /* The context window's use by category from the engine's conversation, or null. The host's answer is waited for
         contextUsageMs: one it does not give (a host that handed the conversation over before it answered) fails
         then, rather than holding the page's ask until the window closes. */
      async contextUsage(o) {
        try { await p.live(true); } catch (e) { if (e && e.code === 'notRunning') return null; throw e; }
        let timer = null;
        const late = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error(`the conversation host did not answer in ${Math.round(contextUsageMs / 1000)} seconds`)), contextUsageMs);
          if (typeof timer.unref === 'function') timer.unref();
        });
        try { return await Promise.race([p.ask('contextUsage', { estimate: !!(o && o.estimate) }).catch(() => null), late]); } finally { clearTimeout(timer); }
      },
      /* The models of its own, where the engine's conversation lists them (a Codex one, its channel's): its pages list
         them by themselves, which is not the user's doing (live()). */
      ...(Array.isArray(p.snap.calls) && p.snap.calls.includes('listModels') ? { async listModels() {
        await p.live(true);
        return p.ask('convCall', { name: 'listModels', args: [] });
      } } : {}),
      /* A side question, where its engine's conversation answers them (the snap's `asksAside`): `o.signal` aborted
         withdraws it in the host. Resolves, never rejects, as the conversation's does. */
      ...(p.snap.asksAside ? { async sideQuestion(question, o = {}) {
        try { await p.live(); } catch (e) { return { error: (e && e.message) || 'The conversation host is not running.', code: 'notStarted' }; }
        const sig = o && o.signal && typeof o.signal.addEventListener === 'function' ? o.signal : null;
        const cancel = () => { p.ask('cancelSideQuestion').catch(() => {}); };
        if (sig) { if (sig.aborted) return { error: 'Side question cancelled', code: 'cancelled' }; sig.addEventListener('abort', cancel, { once: true }); }
        try {
          const history = o && Array.isArray(o.history) ? plain(o.history) : [];
          const r = await p.ask('sideQuestion', { question: String(question || ''), history });
          return r && typeof r === 'object' ? r : { error: 'No answer came.', code: 'failed' };
        } catch (e) {
          return { error: (e && e.message) || 'No answer came.', code: 'failed' };
        } finally { if (sig) sig.removeEventListener('abort', cancel); }
      } } : {}),
      /* Pauses or resumes its prompt suggestions, where its engine's conversation makes them (the snap's `suggests`). */
      ...(p.snap.suggests ? { pauseSuggestions(paused) {
        p.ask('pauseSuggestions', { paused: paused === true }).catch(() => {});
      } } : {}),
      /* Starts the conversation's program before its first message, where its engine's conversation can (the snap's
         `starts`). */
      ...(p.snap.starts ? { async start() { await p.live(); await p.ask('start'); } } : {}),
      /* Stops one item of what the conversation left running, where its engine's conversation can (the snap's `stops`):
         { ok, said }. */
      ...(p.snap.stops ? { async stopBackground(id) {
        await p.live();
        const r = await p.ask('stopBackground', { id: String(id || '') }).catch((e) => ({ ok: false, said: (e && e.message) || 'It could not be stopped.' }));
        return { ok: !!(r && r.ok === true), said: String((r && r.said) || '') };
      } } : {}),
      /* The messages its program keeps queued, which it can take back or send at once, where its engine's conversation
         can (the snap's `takesBack`); queueActions() says what the program lets it do as the latest snap has it. */
      ...(p.snap.takesBack ? {
        async queued() {
          try { await p.live(true); } catch (e) { if (e && e.code === 'notRunning') return []; throw e; }
          const r = await p.ask('queued').catch(() => []);
          return Array.isArray(r) ? r : [];
        },
        queueActions() {
          const a = p.snap.queueActions && typeof p.snap.queueActions === 'object' ? p.snap.queueActions : {};
          /* sendOne only where the engine says so (OpenCode's): the page offers Send now on each queued message then. */
          return { takeBack: a.takeBack === true, sendNow: a.sendNow === true, ...(a.sendOne === true ? { sendOne: true } : {}) };
        },
        async takeBack(messageId) {
          await p.live();
          return (await p.ask('takeBack', { messageId: String(messageId || '') }).catch(() => false)) === true;
        },
        async sendNow(messageId) {
          await p.live();
          return (await p.ask('sendNow', { messageId: String(messageId || '') }).catch(() => false)) === true;
        },
        async sendOne(messageId) {
          await p.live();
          return (await p.ask('sendOne', { messageId: String(messageId || '') }).catch(() => false)) === true;
        },
      } : {}),
      respondQuestion(requestId, given) {
        if (!open.has(requestId) || answers.has(requestId)) return false;
        giveAnswer(requestId, 'respondQuestion', { requestId, answer: plain(given) });
        return true;
      },
      async reload() {
        await p.live();
        const r = await p.ask('reload');
        p.epoch = r.epoch;
        p.seq = r.seq;
        const events = Array.isArray(r.events) ? r.events : [];
        replay(events);
        return events;
      },
      checkBackground() { if (p.attached && !p.gone) c.notify('checkBackground', { key: p.key }); },
      /* Messages the host has are its engine's to send; a window keeps those no host has confirmed (`received`), with
         their operation ids, so that the host sends each once however often a window sends it again. */
      unsent() { return [...p.outbox.values()].map((m) => ({ text: m.text, extra: m.extra, op: m.op })); },
      /* The latest event of each piece of work the conversation left running, the ends of its latest claude --bg
         sessions and of its subagents that it keeps (host.js track()), and its latest pending event, as the host had them when
         this window last attached; null before it attached to a host that keeps them. */
      workLeft() { return Array.isArray(p.work) ? p.work.slice() : null; },
      /* Lets go of the conversation in this window; the host keeps it, and a turn that runs goes on. */
      dispose() {
        if (p.disposed) return;
        p.disposed = true;
        /* Its tab closed while messages were on their way: they are kept (options.keepUnsent) for the page that opens
           the conversation next, which sends them again under the same ids. */
        if (p.outbox.size && typeof options.keepUnsent === 'function') {
          const left = conv.unsent();
          log(`${p.id} let go of with ${left.length} message(s) the host has not said it has; kept for its next page`);
          try { options.keepUnsent(p.id, left); } catch (e) { log(`keeping the messages of ${p.id}: ${(e && e.message) || e}`); }
        }
        listeners.clear();
        buffered.length = 0;
        if (proxies.get(p.key) === p) proxies.delete(p.key);
        if (p.attached && c.connected) c.request('detach', { key: p.key }).catch(() => {});
        p.attached = false;
      },
    };
    /* What the engine's conversation gives besides the calls above, as its snap names them: each call goes to the
       host, and each field is read from the latest snap. */
    for (const name of Array.isArray(p.snap.calls) ? p.snap.calls : []) {
      if (typeof name !== 'string' || name in conv) continue;
      conv[name] = async (...args) => { await p.live(); return p.ask('convCall', { name, args: plain(args) }); };
    }
    for (const name of Object.keys(p.snap.fields && typeof p.snap.fields === 'object' ? p.snap.fields : {})) {
      if (name in conv) continue;
      conv[name] = () => { const f = p.snap.fields || {}; return f[name] === undefined ? null : f[name]; };
    }
    /* The next host's record of the conversation (relay.js) gives these on, as an engine's conversation gives them. */
    if (relay) {
      Object.defineProperty(conv, 'remoteCalls', { get: () => (Array.isArray(p.snap.calls) ? p.snap.calls.slice() : []), enumerable: true });
      Object.defineProperty(conv, 'remoteFields', { get: () => Object.keys(p.snap.fields && typeof p.snap.fields === 'object' ? p.snap.fields : {}), enumerable: true });
    }
    p.conv = conv;
    proxies.set(p.key, p);
    owner.set(p.id, p.engine);
    return conv;
  }

  function proxyOf(c, rec) {
    const had = proxies.get(rec.key);
    if (had && !had.disposed && had.client === c) return had.conv;
    return makeProxy(c, rec);
  }

  /* `method` on the host if one runs, through this window's connection or one of its own that starts nothing. */
  const whenRunning = (method, params) => (client.connected ? client.request(method, params) : askHost(method, { d, version, log, makeClient: make, params }));

  /*
   * `run()` once more on the next host when this one did not take it: it turned it away because it is stopping, or the
   * connection went after it said it was stopping (a host that leaves answers what it has taken first, so a request
   * cut off then never reached it).
   */
  async function onward(run) {
    try { return await run(); } catch (e) {
      if (!e || !(e.code === 'stopping' || (e.code === 'disconnected' && leaving))) throw e;
      await gone(20000);
      return run();
    }
  }
  /* The last answer of each request that is not one of ACTIONS, by the request; used while the user has the host
     stopped. */
  const lastAnswers = new Map();
  /* The session lists among them go with the mark that the user stopped the host (stopped.js keep()), for the windows
     opened or reloaded before the user needs a host again. */
  function keepLists() {
    const lists = {};
    for (const [k, v] of lastAnswers) if (k.startsWith('listSessions\0')) lists[k] = v;
    if (!Object.keys(lists).length) return;
    try { stoppedMark.keep(d, lists); } catch (e) { log(`keeping the session lists with the stop: ${(e && e.message) || e}`); }
  }
  const keptList = (k) => { const a = stoppedMark.answers(d); return Object.prototype.hasOwnProperty.call(a, k) ? a[k] : undefined; };
  /* `limit`, when given ({ ms, what }): the answer is waited for `ms` from when the connection is up, on each connection
     the request goes on (onward()), and else the request is rejected with code 'timeout', naming `what`. */
  const request = (method, params, limit = null) => {
    if (disposed) return Promise.reject(new Error('the agent backend was disposed'));
    const kind = method === 'call' ? `call:${(params && params.name) || ''}` : method;
    if (ACTIONS.has(kind)) { userActs(); return onward(() => client.request(method, params)); }
    const k = `${method}\0${JSON.stringify(params === undefined ? null : params)}`;
    const ask = limit && limit.ms > 0
      ? () => client.ensure().then(() => within(client.request(method, params), limit.ms, limit.what))
      : () => client.request(method, params);
    return onward(ask).then((r) => {
      lastAnswers.delete(k);
      lastAnswers.set(k, r);
      if (lastAnswers.size > ANSWERS_KEPT) lastAnswers.delete(lastAnswers.keys().next().value);
      return r;
    }, (e) => {
      if (method === 'listSessions') listMissed = true;
      /* No host runs since the user stopped it: what this window last heard stays the answer, with the conversations
         the session list had as running stopped, as they are, and none live, as no program of the host runs. A window
         opened or reloaded since lists what the windows that saw the stop last listed (keepLists()). */
      if (!(e && e.code === 'notRunning')) throw e;
      const was = lastAnswers.has(k) ? lastAnswers.get(k) : method === 'listSessions' ? keptList(k) : undefined;
      if (was === undefined) throw e;
      return method === 'listSessions' && Array.isArray(was) ? whileStopped(was.map(stoppedRow), params && params.opts) : was;
    });
  };
  /* A row of a listing this window heard, as it is with no host running: stopped if it was running, and not live. */
  const stoppedRow = (r) => {
    if (!r || typeof r !== 'object' || (!(r.status && r.status !== 'idle') && !('live' in r))) return r;
    const out = { ...r };
    delete out.live;
    if (out.status && out.status !== 'idle') out.status = 'idle';
    return out;
  };
  /* Once the host the user stopped has gone: the parts are made now with the rows of every listing this window heard,
     so that what changes from then on is told, and the lists read again, which the parts mark. */
  function watchWhileStopped() {
    if (disposed || !stoppedByUser) return;
    for (const [k, was] of lastAnswers) {
      if (!k.startsWith('listSessions\0') || !Array.isArray(was)) continue;
      let params = null;
      try { params = JSON.parse(k.slice('listSessions\0'.length)); } catch (_) { params = null; }
      whileStopped(was.map(stoppedRow), params && params.opts);
    }
    if (stoppedParts.size) fireSessions({});
  }
  function whileStopped(rows, opts) {
    let out = rows;
    for (const eid of Object.keys(contexts)) {
      if (typeof stoppedMakers[eid] !== 'function') continue;
      let part = stoppedParts.get(eid);
      if (part === undefined) {
        try { part = stoppedMakers[eid]()({ ctx: contexts[eid], log: (line) => log(`${LABELS[eid] || eid}: ${line}`), fire: fireSessions }); } catch (e) { log(`marking the rows of ${eid} while the host is stopped: ${(e && e.message) || e}`); part = null; }
        stoppedParts.set(eid, part);
      }
      if (!part) continue;
      const at = [];
      out.forEach((r, i) => { if (r && (r.engine || meta.fallback) === eid) at.push(i); });
      if (!at.length) continue;
      try {
        const got = part.rows(at.map((i) => out[i]), opts || {});
        if (!Array.isArray(got) || got.length !== at.length) continue;
        out = out.slice();
        at.forEach((i, k) => { out[i] = got[k]; });
      } catch (e) { log(`marking the rows of ${eid} while the host is stopped: ${(e && e.message) || e}`); }
    }
    return out;
  }
  function dropStoppedPlaces() {
    for (const part of stoppedParts.values()) { try { if (part) part.dispose(); } catch (_) { /* gone */ } }
    stoppedParts.clear();
  }

  async function session(id, opts = {}) {
    const sid = String(id || '');
    for (const p of proxies.values()) if (p.id === sid && !p.disposed) return p.conv;
    const folders = Array.isArray(opts.folders) ? { folders: opts.folders.map(String).filter(Boolean) } : {};
    return proxyOf(client, await request('open', { id: sid, cwd: opts.cwd || '', ...folders }));
  }

  function askChildren() {
    childTimer = null;
    const ids = [...childAsking].slice(0, 500);
    for (const id of ids) childAsking.delete(id);
    if (!ids.length || !client.connected) return;
    client.request('isChild', { ids }).then((r) => {
      let any = false;
      for (const id of ids) { const yes = !!(r && r[id]); childKnown.set(id, yes); if (yes) any = true; }
      if (any) fireSessions({});
    }, () => {});
  }

  const capOf = (id, name) => {
    const eid = (id && owner.get(id)) || meta.fallback;
    const c = meta.caps && meta.caps[eid];
    return !!(c && c[name]);
  };

  const backend = {
    usesHost: true,
    listSessions: async (opts) => {
      const rows = await request('listSessions', { opts: plain(opts) || {} });
      for (const r of Array.isArray(rows) ? rows : []) if (r && r.id && r.engine) owner.set(String(r.id), r.engine);
      return Array.isArray(rows) ? rows : [];
    },
    onDidChangeSessions(fn) {
      sessionListeners.add(fn);
      return { dispose: () => sessionListeners.delete(fn) };
    },
    /* fn() each time this window connects to a host, the first time too: another host runs now, or the same one answers
       again after the connection dropped. Unlike a change of the sessions with no id, which a listing that failed also
       brings, it says the host is there. */
    onDidReconnect(fn) {
      reachListeners.add(fn);
      return { dispose: () => reachListeners.delete(fn) };
    },
    createSession: async (cwd, opts = {}) => proxyOf(client, await request('createSession', { cwd, opts: plain(opts) || {} })),
    session,
    canRename: (id) => capOf(id, 'canRename'),
    canFork: (id) => capOf(id, 'canFork'),
    canForkBefore: (id) => capOf(id, 'canForkBefore'),
    canRewind: (id) => capOf(id, 'canRewind'),
    isChild(id) {
      const sid = String(id || '');
      if (childKnown.has(sid)) return childKnown.get(sid);
      if (sid && client.connected) {
        childAsking.add(sid);
        if (!childTimer) { childTimer = setTimeout(askChildren, 50); if (typeof childTimer.unref === 'function') childTimer.unref(); }
      }
      return false;
    },
    engineOf: (id) => owner.get(id) || '',
    engine: () => null,
    engines: () => (meta.engines || []).map((e) => ({
      id: e.id, label: e.label, loginArgs: Array.isArray(e.loginArgs) ? e.loginArgs.slice() : [],
      channels: () => (contexts[e.id] && typeof contexts[e.id].channels === 'function' ? contexts[e.id].channels() : []),
      program: () => request('program', { engine: e.id }).catch(() => ''),
    })),
    info: () => meta.info || null,
    restart: (next) => request('restart', { opencode: packOpenCode(next) }),
    onDidReset(fn) { resetListeners.add(fn); return { dispose: () => resetListeners.delete(fn) }; },
    /* The conversations the host has open: [{ key, id, engine, title, state, waitingFor, attached }], or null when no
       host runs. Neither this nor stop() starts one. */
    conversations: () => whenRunning('conversations'),
    /* Closes every conversation of the host and stops it, as the user's stop; null when no host runs. */
    stop: () => whenRunning('stop', { by: 'user' }),
    /* Ends the earlier host a leaseHeld error named ({ instanceId, pid }), once the user confirmed it (host.js endHeld):
       { ended, pid, reason? }, or null when no host runs. */
    endHeldHost: (p) => whenRunning('endHeld', { instanceId: String((p && p.instanceId) || ''), pid: Number(p && p.pid) || 0 }),
    /* How many conversation hosts this window started. */
    hostStarts: () => starts,
    /* Any request, and the host's answer to the hello of the latest connection (null before one), for the next host's
       relay (options.relay). */
    ...(relay ? { hostRequest: (method, params) => client.request(method, params), onDisconnect: (fn) => client.onDisconnect(fn), connect: () => client.ensure(),
      caughtUp, hello: () => client.hello || null } : {}),
    dispose: async () => {
      disposed = true;
      if (oldTimer) { clearTimeout(oldTimer); oldTimer = null; }
      if (yieldTimer) { clearTimeout(yieldTimer); yieldTimer = null; }
      if (behindTimer) clearInterval(behindTimer);
      dropStoppedPlaces();
      for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } }
      for (const p of [...proxies.values()]) p.conv.dispose();
      await new Promise((r) => setTimeout(r, 20));
      client.close();
    },
  };
  /* A conversation a page of this window shows, which the host closed (it stopped, or another host runs now), opens
     again before one of PAGE_CALLS on it, so that what its engine says of the call (a rewind's notice) reaches the
     page. A failure to open it is logged and the call goes on, which then answers as it would have. */
  async function reopenFor(name, id) {
    for (const p of proxies.values()) {
      if (p.id !== id || p.disposed) continue;
      try { await p.live(!ACTIONS.has(`call:${name}`)); } catch (e) { log(`opening ${id} again before ${name}: ${(e && e.message) || e}`); }
      return;
    }
  }
  for (const name of CALLS) {
    backend[name] = async (...args) => {
      if (PAGE_CALLS.has(name)) await reopenFor(name, String(args[0] || ''));
      const r = await request('call', { name, args: plain(args) });
      if (name === 'sessionStore') {
        if (!r || !Array.isArray(r.store)) return null;
        return Object.fromEntries(r.store.map((k) => [k, (...a) => request('store', { name: k, args: plain(a) })]));
      }
      if (name === 'forkSession' || name === 'forkBefore' || name === 'rewindCommit') { if (r && r.id) { const src = owner.get(String(args[0])); if (src) owner.set(r.id, src); } }
      return r;
    };
  }

  /*
   * An engine's part of Account & usage, which the chat pages read at once (accountInfo is synchronous): the answer
   * the host last gave for each conversation, asked again when the host says it changed or for one not asked yet.
   * Listeners hear of an answer that differs from the one kept.
   */
  function accountView(eid) {
    if (accountViews.has(eid)) return accountViews.get(eid);
    const kept = new Map();
    const asking = new Set();
    const heard = new Set();
    const fire = () => { for (const fn of [...heard]) { try { fn(); } catch (_) { /* the others still run */ } } };
    const ask = (sid) => {
      if (asking.has(sid) || !client.connected) return;
      asking.add(sid);
      client.request('accountInfo', { engine: eid, sessionId: sid }).then((r) => {
        const j = JSON.stringify(r === undefined ? null : r);
        const had = kept.get(sid);
        kept.set(sid, { j, value: r === undefined ? null : r, fresh: true });
        if (!had || had.j !== j) fire();
      }, () => {}).finally(() => asking.delete(sid));
    };
    const v = {
      get(sessionId) {
        const sid = String(sessionId || '');
        const k = kept.get(sid);
        if (!k || !k.fresh) ask(sid);
        return k ? k.value : null;
      },
      onChange(fn) { heard.add(fn); return { dispose: () => heard.delete(fn) }; },
      changed() { for (const k of kept.values()) k.fresh = false; for (const sid of kept.keys()) ask(sid); },
    };
    accountViews.set(eid, v);
    return v;
  }

  /* The host's engine `eid` as an Engine of src/engines/contract.js, for the window's router, without the calls
     LEFT_OUT names for it. */
  backend.engineView = (eid) => {
    const caps = () => (meta.caps && meta.caps[eid]) || {};
    const own = (rows) => (Array.isArray(rows) ? rows : []).filter((r) => (r.engine || meta.fallback) === eid);
    const view = {
      id: eid,
      label: LABELS[eid] || eid,
      get loginArgs() { const e = (meta.engines || []).find((x) => x.id === eid); return e && Array.isArray(e.loginArgs) ? e.loginArgs.slice() : []; },
      /* Rejected when no host answered, as when none could start or the connection dropped: nothing is known of the
         program then. The router gives that as '' to what starts the program (src/engines/index.js engines()). */
      program: () => request('program', { engine: eid }).then((p) => String(p || '')),
      /* The same for what tells whether the program is there, which the router passes the rejection on to; rejected
         with code 'timeout' too when a host that was reached has not answered within programMs (PROGRAM_MS). */
      askProgram: () => request('program', { engine: eid }, { ms: programMs, what: `the background process saying where ${LABELS[eid] || eid}'s program is` })
        .then((p) => String(p || '')),
      async owns(id) {
        if (owner.has(id)) return owner.get(id) === eid;
        const e = await request('ownerOf', { id }).catch(() => '');
        if (e) owner.set(id, e);
        return e === eid;
      },
      /* `opts.engines`, when given, names the engines whose rows the caller wants: the others' views do not ask the
         host, which passes it on to its engines (an engine named in none may answer without starting its program). */
      listSessions: async (opts) => (opts && Array.isArray(opts.engines) && !opts.engines.includes(eid) ? [] : own(await backend.listSessions(opts))),
      onDidChangeSessions: backend.onDidChangeSessions,
      createSession: (cwd, opts = {}) => backend.createSession(cwd, { ...opts, engine: eid }),
      session: backend.session,
      canRename: () => caps().canRename === true,
      canFork: () => caps().canFork === true,
      canForkBefore: () => caps().canForkBefore === true,
      canRewind: () => caps().canRewind === true,
      /* The host's answer when its engine has rewindModes (meta's caps say so; a host of an earlier build lists no such
         call), else what canRewind() implies. */
      rewindModes: (id) => (caps().rewindModes === true ? backend.rewindModes(id) : caps().canRewind === true ? ['conversation'] : []),
      isChild: backend.isChild,
      info: backend.info,
      accountInfo: (sessionId) => accountView(eid).get(sessionId),
      onDidChangeAccountInfo: (fn) => accountView(eid).onChange(fn),
      restart: backend.restart,
      /* Whether the host's engine waits for the turns running to end before it starts its program again with new
         settings ({ pending }, its restartState() in the meta), fn({ pending }) on each change, the connection's coming
         and going included, and the engine's restartNow() (chat/src/opencode). */
      restartState: () => ({ pending: restartPendingOf(eid) }),
      onDidChangeRestart: (fn) => {
        if (!restartHeard.has(eid)) restartHeard.set(eid, { fns: new Set(), told: restartPendingOf(eid) });
        const h = restartHeard.get(eid);
        h.fns.add(fn);
        return { dispose: () => { h.fns.delete(fn); } };
      },
      restartNow: () => request('engineCall', { engine: eid, name: 'restartNow', args: [] }).then((r) => r === true),
      listModels: async () => (await backend.listModels()).filter((m) => engineOfModel(m) === eid),
      refreshModels: async () => (await backend.refreshModels()).filter((m) => engineOfModel(m) === eid),
      /* Connects to the host as the user's actions do (createSession, open), starting one, also after the user stopped
         it: true once connected, the hello having brought the engine's further calls (remote below), false when none
         answers within the connection's time limit. */
      connect: () => { userActs(); return client.ensure().then(() => true, () => false); },
      dispose: async () => {},
    };
    for (const name of CALLS) if (!(name in view)) view[name] = backend[name];
    for (const name of LEFT_OUT[eid] || []) delete view[name];
    view.canTemporary = () => caps().canTemporary === true;
    /* The engine's own further calls and events (its remoteCalls and remoteEvents, which the host's meta lists): a call
       goes to the host, and a listener hears the host's engineEvent. */
    const remote = (k) => {
      if (typeof k !== 'string') return undefined;
      const cp = caps();
      if (Array.isArray(cp.remoteCalls) && cp.remoteCalls.includes(k)) return (...args) => request('engineCall', { engine: eid, name: k, args: plain(args) });
      if (Array.isArray(cp.remoteEvents) && cp.remoteEvents.includes(k)) {
        return (fn) => {
          const key = `${eid}:${k}`;
          if (!engineEvents.has(key)) engineEvents.set(key, new Set());
          engineEvents.get(key).add(fn);
          return { dispose: () => { const set = engineEvents.get(key); if (set) set.delete(fn); } };
        };
      }
      return undefined;
    };
    return new Proxy(view, {
      get: (t, k) => (k in t ? t[k] : remote(k)),
      has: (t, k) => k in t || remote(k) !== undefined,
    });
  };
  return backend;
}

/*
 * options: actions ({ name: (args) => result }, window-actions.js NAMES), shouldReconnect() (whether to connect again
 * after a drop; by default always), log; test seams as connectHost's (dirs, makeClient, version, connectMs,
 * reconnectMs). Returns { running(), request(method, params), module(name, args),
 * onConnect(fn), onModuleEvent(fn), dispose() }: running() connects when it can and resolves whether a host answers;
 * module() rejects with a code of client.js GONE when none does; onModuleEvent's fn(name, params) hears each event a host
 * module sends (host.js moduleEvent) while this link is connected, and returns { dispose }.
 */
function connectWindow(options = {}) {
  const log = (line) => { try { if (options.log) options.log(line); } catch (_) { /* not logged */ } };
  const d = options.dirs || dirsOf(home());
  let version = options.version || '';
  if (!version) { try { version = String(require('../../package.json').version || ''); } catch (_) { version = ''; } }
  let disposed = false;
  let served = null;
  const connects = new Set();
  const client = (options.makeClient || createClient)({
    d, version, log,
    client: { extensionDir: typeof options.extensionDir === 'string' ? options.extensionDir : path.join(__dirname, '..', '..') },
    connectMs: options.connectMs > 0 ? options.connectMs : 1,
    reconnectMs: options.reconnectMs,
    shouldReconnect: () => { if (disposed) return false; try { return typeof options.shouldReconnect !== 'function' || options.shouldReconnect() !== false; } catch (_) { return false; } },
    init: async (hello, direct) => {
      if (served) await served.announce(direct);
      for (const fn of [...connects]) { try { fn(hello); } catch (e) { log(`after connecting to the conversation host: ${(e && e.message) || e}`); } }
    },
  });
  served = windowActions.serve(client, options.actions || {}, { log });
  const request = (method, params) => (disposed ? Promise.reject(Object.assign(new Error('closed'), { code: 'closed' })) : client.request(method, params));
  return {
    get connected() { return client.connected; },
    running: () => request('conversations').then(() => true, (e) => { if (e && GONE.has(e.code)) return false; throw e; }),
    request,
    module: (name, args) => request('module', { name, args: plain(args === undefined ? null : args) }),
    onConnect(fn) { connects.add(fn); return { dispose: () => connects.delete(fn) }; },
    onModuleEvent: (fn) => client.onNotification((method, params) => {
      if (method !== 'moduleEvent' || !params || typeof params.name !== 'string') return;
      fn(params.name, params.params === undefined ? null : params.params);
    }),
    onDisconnect: (fn) => client.onDisconnect(fn),
    /* Connects again now if a drop left it apart and shouldReconnect() says so. */
    nudge: () => client.nudge(),
    dispose() { disposed = true; if (served) served.dispose(); client.close(); },
  };
}

/*
 * The chat pages' backend with the host: src/engines/index.js's router over the host's engines (connectHost) and the
 * window's own. options as connectHost takes them, plus onListError, kept (the router's, src/engines/start-choice.js)
 * and loadEngine (a test seam for the window's engines).
 */
function createBackend(options = {}) {
  const hostIds = options.hostEngines || HOST_ENGINES;
  const conn = connectHost(options);
  const load = options.loadEngine || ((id) => require(`../engines/${id}`));
  const router = createRouter({
    engines: options.engines || {},
    log: options.log,
    onListError: options.onListError,
    kept: options.kept || null,
    loadEngine: (id) => (hostIds.includes(id) ? { createEngine: () => conn.engineView(id) } : load(id)),
  });
  return Object.assign({}, router, {
    usesHost: true,
    onDidReset: conn.onDidReset,
    onDidReconnect: conn.onDidReconnect,
    conversations: conn.conversations,
    stop: conn.stop,
    endHeldHost: conn.endHeldHost,
    hostStarts: conn.hostStarts,
    dispose: async () => { await router.dispose(); await conn.dispose(); },
  });
}

/* Marks that the user stopped the host of this machine, and takes the mark away (stopped.js), for Stop Background
   Conversations. */
const markStopped = (d = dirsOf(home())) => stoppedMark.mark(d);
const unmarkStopped = (d = dirsOf(home())) => stoppedMark.clear(d);

module.exports = { endedPending, createBackend, connectHost, connectWindow, askHost, markStopped, unmarkStopped, windowBuild, HOST_ENGINES, LOADED_AT };
