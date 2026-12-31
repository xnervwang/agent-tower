// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Conversations with an agent that speaks the Agent Client Protocol over its standard streams: one process per window,
 * started on first use with the first channel's program, arguments and variables, and stopped when no conversation has
 * been open for runner.idleStopMs. Each conversation speaks src/engines/contract.js AgentEvents. Only the protocol is
 * here; what an agent adds to it, or leaves open, comes in through the five arguments of createAcpHandle:
 *
 *   transport  JSON-RPC over the process's standard streams: createConnection(child, opts), METHOD_NOT_FOUND,
 *              TIMED_OUT and NO_ANSWER
 *   mapper     createMapper({ now }), which turns the agent's session/update into AgentEvents, and
 *              imageAttachment(name, mediaType, data), what the page shows for an image sent with a message
 *   dialect    the agent's names and readings, data and pure functions only:
 *                id              the engine's id, which its checkpoint carries; adopt() takes only a checkpoint of it
 *                label, program  the agent's name and its program's, in the errors and log lines
 *                isAuthError(e)  whether an error answer to a session request asks for a sign-in; authMessage, what
 *                                is said then
 *                sessionId       the RegExp every conversation id matches
 *                modelOption     the config id of the agent's model option
 *                shownOptions    [the conversation's option id, the agent's config id] of each option shown, in order
 *                modelId(value)  the engine's id of a model the agent names `value`; modelValue(m) the agent's value of
 *                                such an id, a value or a ModelInfo
 *                models(option)  contracts.js ModelInfo[] of the agent's model option, each with its value as invokeId
 *                modelCache      the file in runner.root that keeps the models the agent offered last
 *   runner     the process: root, the engine's own folder, which it starts in; find(channel, env), the { path,
 *              version } of the program to run or an EngineError; args(channel), what it starts with; start(launch),
 *              { child, stderrTail() } of { command, args, env, cwd, spawn } (startAcp when not given), and spawn,
 *              which launch carries (the conversation host's runners); and the waits idleStopMs, initializeTimeoutMs,
 *              newSessionTimeoutMs, restartFirstMs, restartMostMs, stableMs and stopWaitMs
 *   hooks      what the engine's user gives: channels(), the engine's channels ({ name, program, args, env }, the
 *              default first), read at each start; baseEnv(), the environment the program starts from, the
 *              channel's variables over it; inConversation(id, fn), which runs fn() with the channels and base
 *              environment of the window conversation `id` is in, and windowOfConversation(id), that window's name,
 *              '' when none is known for it (both the conversation host's, src/engines/contract.js; without them a
 *              start reads those of where it is made, and the log does not say whose they are); now() and log(line);
 *              typedByUser(text), whether a message counts as the user's for lastUserAt (each does when not given);
 *              ownsSaved(id), whether the agent keeps a conversation of that id where owns() can see it without
 *              asking the agent (none when not given); and turnOver(id), told when a turn of conversation `id` is over
 *
 * In the conversation host each window has its own channels and environment, and one process runs the conversations of
 * every window. A start made for a conversation reads those of its window (hooks.inConversation): for its message, for
 * loading it for the model list, and again after the process exited, for the conversation the process that went was
 * started for while it is open here, else for the one opened first of those open. Any other start, for a listing, a new
 * conversation, opening or forking one, reads those of where it was asked: in the host, the asking window's, which is
 * the window a conversation opened or made there is in afterwards. A conversation whose window's channel would start
 * the process otherwise runs on the one running, and the log says so once for each such channel while it runs; the
 * next start made for that conversation reads its window's. A change of the channels starts the process again
 * (restart()) as everywhere else.
 *
 * Conversations are listed with session/list a page at a time, started with session/new in their folder with the
 * window's other folders as additionalDirectories where the agent takes them, opened with session/load, whose replay
 * is their history, and loaded into a process started after the page showed them with session/resume, which replays
 * nothing, where the agent offers it. They fork with session/fork and close with session/close where it offers those.
 *
 * A session request the agent refuses for want of a sign-in (dialect.isAuthError) rejects with an EngineError 'auth',
 * and a turn so refused ends with an error of kind 'auth'; needsSignIn() says so until a session request succeeds.
 *
 * The model is the agent's dialect.modelOption, and the conversation's options are dialect.shownOptions, all set with
 * session/set_config_option. A choice made while a turn runs goes to the agent before the next prompt.
 *
 * A message sent while a turn runs goes to the agent at once, as a session/prompt of its own, and the agent takes it
 * into the turn that runs. It is shown at once with a `clientId` and has a userMessageTaken of that id once the agent
 * answers its prompt (steerSignal); the turn lasts until every prompt it took has its answer, and each of their send()s
 * resolves with its turnEnd. A message that begins a turn has its userMessageTaken once the agent begins on it
 * (takenSignal). A message sent after the running turn was stopped waits for that turn to end and begins the next.
 *
 * In the conversation host the program runs in a runner (src/agent-host/runners.js), which outlives the host, and this
 * module keeps a checkpoint with it: where the connection is in the program's output, the next request id, and for each
 * open conversation its state at the start of the turn it runs, that turn, and the requests asked in it with their
 * answers. adopt() takes the program on from a later host's runners and suspend() lets go of it without stopping it.
 *
 * When OpenCode moves onto this handle, these hooks are still to add, each found in chat/src/opencode/index.js:
 *   clientCapabilities  what initialize declares besides the protocol's own: session.compaction, child-session updates
 *   launch              the command, environment and inline configuration it starts with, beyond the arguments
 *   startFailed         the error of a start that failed, such as one naming a version too old to run
 *   onExtension         a notification outside the protocol: opencode/session/child_update, naming child sessions
 *   childSessions       which listed ids are subagents' sessions (opencode-sessions.json, opencode api session.list)
 *   answerPermission    a permission answered without asking the page: a write in the conversation's own folder
 *   midTurn             a message sent while a turn runs held behind it, with its queue event, not sent into it
 *   ownTurns            a turn the agent starts itself after a subagent or a background shell ends, and its end
 *   wentAway            a process that went away under a prompt before it began on it: the message goes to the next
 *   pending             the background shells and subagents a conversation leaves running, for pending and restarts
 *   stopWork            stopping the commands a conversation's shell left running, with the conversation
 *   historyTimes        the times a replay lacks, from session export run beside session/load
 *   userTimes           the times of the user's messages in a listing, from its database
 *   rename, remove      renaming through opencode api session.update, deleting through session/delete or the CLI
 *   rewind              the experimental revert, staged and then committed or cleared
 *   titleAfterTurn      the title read again with session/list once a turn ends
 *   choices             a model or effort the program does not keep itself, given back when the conversation loads
 *   envChanged          a window's other credential or Region variables starting the program again once idle
 *   compaction          the context window and compaction point of the model a turn runs on
 *   implementPlan       an engine method of its own: leave plan mode and carry out the plan
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { pathToFileURL } = require('url');
const { notAsked } = require('../../../src/list-wanted');
const brand = require('../brand');
const turnPages = require('../host/turn-pages');
const { EngineError } = require('../../../src/engines/contract');
const { writeAtomic } = require('../../../src/files');
/* What a turn's error keeps of the EngineError its program's start failed with: notInstalled and the engine, where the
   dialect's search found no program. */
const notInstalledOf = (e) => (e && e.notInstalled === true && typeof e.engine === 'string' && e.engine ? { notInstalled: true, engine: e.engine } : {});

const PROTOCOL_VERSION = 1;
/* The checkpoint's format (adopt()), and how far past the last request id it saw a host that takes the program on
   numbers its own, past the requests sent after that checkpoint. */
const CHECKPOINT_FORMAT = 1;
const ID_GAP = 1000000;
const IDLE_STOP_MS = 10 * 60 * 1000;
const NEW_SESSION_TIMEOUT_MS = 60000;
const LOAD_TIMEOUT_MS = 120000;
/* An allowance for a program under heavy load. */
const INITIALIZE_TIMEOUT_MS = 180000;
/* A program that exits while conversations are open here starts again after RESTART_FIRST_MS, and after twice the last
   wait each time one started so has not lasted STABLE_MS, up to RESTART_MOST_MS. */
const RESTART_FIRST_MS = 1000;
const RESTART_MOST_MS = 5 * 60 * 1000;
const STABLE_MS = 60000;
/* How long a stopped turn may run on before it is ended here and the program restarted once no other turn runs. */
const STOP_WAIT_MS = 10000;
/* How many folders' listings are kept for the listings that start no program, and how many ids for owns(). */
const LISTED_KEPT = 20;
const KNOWN_KEPT = 5000;
/* Command lists kept for conversations not open yet: an agent may send one right after answering session/new. */
const COMMANDS_KEPT = 50;
const MIME = Object.freeze({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', pdf: 'application/pdf' });

function clientVersion() {
  try { return require('../../../package.json').version || '0.0.0'; } catch (_) { return '0.0.0'; }
}

function emitter() {
  const listeners = new Set();
  return {
    event(fn) { listeners.add(fn); return { dispose: () => { listeners.delete(fn); } }; },
    fire(v) { for (const fn of [...listeners]) { try { fn(v); } catch (_) { /* the others still run */ } } },
    clear() { listeners.clear(); },
  };
}

/* A config option's values, groups flattened. */
function valuesOf(o) {
  const out = [];
  for (const x of o && Array.isArray(o.options) ? o.options : []) {
    if (x && Array.isArray(x.options)) out.push(...x.options.filter((y) => y && typeof y.value === 'string'));
    else if (x && typeof x.value === 'string') out.push(x);
  }
  return out;
}
const optionOf = (configOptions, id) => (Array.isArray(configOptions) ? configOptions.find((o) => o && (o.id === id || o.category === id)) : null) || null;

function commandList(list) {
  return (Array.isArray(list) ? list : []).filter((c) => c && typeof c.name === 'string' && c.name)
    .map((c) => ({ name: c.name, description: typeof c.description === 'string' ? c.description : '' }));
}

/*
 * The ACP blocks of a message and what the page shows for what went with it. `extra` is { images, documents, files }
 * (src/engines/contract.js): images as image blocks; a PDF or a text document as an embedded resource of its bytes, and
 * a file selection as an embedded resource of its text, where the agent takes embedded context; a selection as its
 * text otherwise, and a file as a link the agent reads itself. `attach` is the mapper's imageAttachment.
 */
function promptOf(text, extra, caps, attach) {
  const x = Array.isArray(extra) ? { images: extra } : (extra && typeof extra === 'object' ? extra : {});
  const embedded = caps.embeddedContext === true;
  const prompt = String(text || '').trim() ? [{ type: 'text', text: String(text) }] : [];
  const shown = [];
  for (const img of Array.isArray(x.images) ? x.images : []) {
    if (!img || typeof img.data !== 'string' || !img.data) continue;
    const mediaType = img.mediaType || img.mimeType || 'image/png';
    prompt.push({ type: 'image', mimeType: mediaType, data: img.data });
    shown.push(attach(typeof img.name === 'string' && img.name ? img.name : 'image', mediaType, img.data));
  }
  for (const d of embedded && Array.isArray(x.documents) ? x.documents : []) {
    if (!d || (d.kind !== 'pdf' && d.kind !== 'text') || typeof d.data !== 'string' || !d.data) continue;
    const name = String(d.name || '').split(/[\\/]/).pop() || 'Document';
    const mimeType = d.kind === 'pdf' ? 'application/pdf' : 'text/plain';
    prompt.push({ type: 'resource', resource: { uri: name, mimeType, blob: d.data } });
    shown.push({ kind: 'document', name, mediaType: mimeType, size: Buffer.byteLength(d.data, 'base64') });
  }
  for (const f of Array.isArray(x.files) ? x.files : []) {
    if (!f || typeof f.path !== 'string' || !path.isAbsolute(f.path)) continue;
    const name = typeof f.name === 'string' && f.name ? f.name : path.basename(f.path);
    let uri;
    try { uri = pathToFileURL(f.path).href; } catch (_) { continue; }
    if (typeof f.text === 'string') {
      const from = Number(f.startLine) > 0 ? Math.floor(Number(f.startLine)) : 0;
      const to = Number(f.endLine) > from ? Math.floor(Number(f.endLine)) : from;
      const label = from ? `${name}:${from}${to > from ? `-${to}` : ''}` : name;
      if (embedded) prompt.push({ type: 'resource', resource: { uri: from ? `${uri}#L${from}${to > from ? `-L${to}` : ''}` : uri, mimeType: f.mimeType || 'text/plain', text: f.text } });
      else prompt.push({ type: 'text', text: `${f.path}${from ? `:${from}` : ''}\n${f.text}` });
      shown.push({ kind: 'selection', name: label, path: f.path, text: f.text });
    } else {
      const mime = f.mimeType || MIME[path.extname(f.path).slice(1).toLowerCase()];
      prompt.push({ type: 'resource_link', uri, name, ...(mime ? { mimeType: mime } : {}) });
      shown.push({ kind: 'file', name, path: f.path });
    }
  }
  return { prompt, shown, extra: x };
}

/* Starts `command args` with its standard streams piped, keeping a short tail of what it writes to stderr. */
function startAcp({ command, args, env, cwd, spawn }) {
  const child = (spawn || childProcess.spawn)(command, args, { cwd: cwd || os.homedir(), env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let tail = '';
  if (child.stderr) {
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (d) => { tail = (tail + d).slice(-4000); });
  }
  return { child, stderrTail: () => tail };
}

/* Ends stdin and sends SIGTERM, then SIGKILL if the child has not exited after `graceMs`. */
function stopAcp(child, graceMs = 3000) {
  if (!child || child.exitCode !== null || child.signalCode) return Promise.resolve();
  return new Promise((resolve) => {
    const t = setTimeout(() => { try { child.kill('SIGKILL'); } catch (_) { /* gone */ } resolve(); }, graceMs);
    child.once('exit', () => { clearTimeout(t); resolve(); });
    try { child.stdin.end(); } catch (_) { /* closed */ }
    try { child.kill('SIGTERM'); } catch (_) { /* gone */ }
  });
}

/* The engine object the header describes, of the five arguments it names. */
function createAcpHandle({ transport, mapper, dialect, runner = {}, hooks = {} }) {
  const { createConnection, METHOD_NOT_FOUND, TIMED_OUT, NO_ANSWER } = transport;
  const NAME = dialect.label;
  const PROGRAM = dialect.program;
  const SESSION_ID = dialect.sessionId;
  const MODEL_OPTION = dialect.modelOption;
  const SHOWN_OPTIONS = dialect.shownOptions;
  const AUTH_MESSAGE = dialect.authMessage;
  const isAuthError = (e) => dialect.isAuthError(e);
  const publicModel = (v) => (v ? dialect.modelId(v) : '');
  const now = hooks.now || Date.now;
  const log = (line) => { try { if (hooks.log) hooks.log(line); } catch (_) { /* not logged */ } };
  const typedByUser = typeof hooks.typedByUser === 'function' ? hooks.typedByUser : () => true;
  const ownsSaved = typeof hooks.ownsSaved === 'function' ? hooks.ownsSaved : () => false;
  const root = runner.root;
  const cacheFile = path.join(root, dialect.modelCache);
  const idleStopMs = typeof runner.idleStopMs === 'number' ? runner.idleStopMs : IDLE_STOP_MS;
  const newSessionTimeoutMs = runner.newSessionTimeoutMs > 0 ? runner.newSessionTimeoutMs : NEW_SESSION_TIMEOUT_MS;
  const initializeTimeoutMs = runner.initializeTimeoutMs > 0 ? runner.initializeTimeoutMs : INITIALIZE_TIMEOUT_MS;
  const restartFirstMs = runner.restartFirstMs > 0 ? runner.restartFirstMs : RESTART_FIRST_MS;
  const restartMostMs = runner.restartMostMs > 0 ? runner.restartMostMs : RESTART_MOST_MS;
  const stableMs = runner.stableMs > 0 ? runner.stableMs : STABLE_MS;
  const stopWaitMs = runner.stopWaitMs > 0 ? runner.stopWaitMs : STOP_WAIT_MS;
  const start = runner.start || startAcp;
  const baseEnv = () => (typeof hooks.baseEnv === 'function' && hooks.baseEnv()) || process.env;
  const channelsOf = () => {
    const list = typeof hooks.channels === 'function' ? hooks.channels() : [];
    return Array.isArray(list) && list.length ? list : [{ name: NAME, program: '', args: [], env: {} }];
  };
  const channelOf = (c) => ({ name: String(c.name || NAME), program: String(c.program || ''), args: Array.isArray(c.args) ? c.args.slice() : [], env: c.env && typeof c.env === 'object' ? { ...c.env } : {} });
  const channelNow = () => channelOf(channelsOf()[0]);
  /* The channel named `name`, null when none is. */
  const channelNamed = (name) => {
    const c = channelsOf().find((x) => x && String(x.name || NAME) === name);
    return c ? channelOf(c) : null;
  };
  /* Runs fn() with the channels and base environment of the window conversation `id` is in; as it is without
     hooks.inConversation. */
  const inConversation = (id, fn) => (typeof hooks.inConversation === 'function' ? hooks.inConversation(id, fn) : fn());
  /* Whether starts read each window's channels, so that the log says whose a start read. */
  const byWindow = typeof hooks.inConversation === 'function';
  /* The name of the window of conversation `id`, '' when none is known for it, null when it cannot be told. */
  const windowOf = (id) => {
    try { return typeof hooks.windowOfConversation === 'function' ? hooks.windowOfConversation(id) : null; } catch (_) { return null; }
  };
  const settingsName = (w) => (typeof w === 'string' && w ? `window ${w}` : w === '' ? "the machine's settings" : 'its window');
  /* What of channel `c` the program starts with: its program, arguments and variables. */
  const launchKey = (c) => JSON.stringify([c.program, c.args, Object.keys(c.env).sort().map((k) => [k, c.env[k]])]);

  let proc = null;
  let gen = 0;
  let idleTimer = null;
  let disposed = false;
  let suspended = false;
  let permSeq = 0;
  let turnSeq = 0;
  let signIn = false;
  /* The session capabilities the agent last said it has, kept when its process stops. */
  let knownSessionCaps = null;
  let promptCaps = {};
  const handles = new Map();
  /* Conversation id -> the program it was open in here when it closed, for releaseSaved(); at most KNOWN_KEPT. */
  const closedIn = new Map();
  const commandsOf = new Map();
  const changed = emitter();
  const fireChanged = (sessionId) => changed.fire(sessionId ? { sessionId } : {});
  /* Ids the agent listed or made here, newest last, for owns(). */
  const known = new Set();
  const noteKnown = (id) => {
    if (typeof id !== 'string' || !id) return;
    known.delete(id);
    known.add(id);
    while (known.size > KNOWN_KEPT) known.delete(known.values().next().value);
  };

  /* The model option the agent gave last, and the model a new conversation gets: kept across restarts and windows. */
  let cache = { current: '', option: null };
  try {
    const v = JSON.parse(fs.readFileSync(cacheFile, 'utf8'));
    if (v && typeof v === 'object') cache = { ...cache, ...v };
  } catch (_) { /* no cache yet */ }
  function noteModels(configOptions, isNewSessionDefault) {
    const opt = optionOf(configOptions, MODEL_OPTION);
    if (!opt) return '';
    const current = typeof opt.currentValue === 'string' ? opt.currentValue : '';
    let dirty = JSON.stringify(opt.options) !== JSON.stringify(cache.option ? cache.option.options : null);
    if (dirty) cache.option = { id: opt.id, name: opt.name, options: opt.options };
    if (isNewSessionDefault && current && current !== cache.current) { cache.current = current; dirty = true; }
    if (!dirty) return current;
    try {
      fs.mkdirSync(root, { recursive: true, mode: 0o700 });
      writeAtomic(cacheFile, JSON.stringify(cache), 0o600);
    } catch (e) { log(`saving the model list failed: ${e.message}`); }
    return current;
  }

  function noteAuth(e) {
    if (!isAuthError(e)) return e;
    if (!signIn) { signIn = true; log(`${PROGRAM} asks for a sign-in`); fireChanged(''); }
    return new EngineError('auth', AUTH_MESSAGE);
  }
  function noteSignedIn() {
    if (!signIn) return;
    signIn = false;
    fireChanged('');
  }
  /* The error a session request failed with, as the engine's callers get it. */
  function sessionError(e, what) {
    if (isAuthError(e)) return noteAuth(e);
    if (e && e.code === TIMED_OUT) return new EngineError('unavailable', `${PROGRAM} did not ${what} within ${Math.round(newSessionTimeoutMs / 1000)} seconds. Try again.`);
    return e;
  }

  /* ---------- the checkpoint a later host takes the program on from ---------- */

  const durable = (p) => !!(p && p.child && typeof p.child.checkpoint === 'function');
  function save() {
    const p = proc;
    if (!durable(p) || suspended || disposed || !p.info) return;
    const sessions = {};
    for (const h of handles.values()) if (!h.disposed && h.loadedGen === p.gen) sessions[h.id] = h.durable();
    p.child.checkpoint({ engine: dialect.id, format: CHECKPOINT_FORMAT, offset: p.conn.offset, nextId: p.conn.nextId, permSeq, turnSeq,
      found: p.found, info: p.info, channel: p.channel, sessions });
  }
  let saveTimer = null;
  function saveSoon() {
    if (saveTimer || !durable(proc)) return;
    saveTimer = setTimeout(() => { saveTimer = null; save(); }, 500);
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
  }
  /* After an answer: the answer reaches the agent first, so that a later host asks again rather than never. */
  const saveAfter = () => { if (durable(proc)) setImmediate(save); };

  /* ---------- the process ---------- */

  /* Whether the process was stopped for having no conversation open, until something other than a listing starts it
     again: a listing then answers from what the last listing of its folder returned rather than starting it, so that
     the windows, which list the conversations about once a minute, do not keep it running. */
  let idleStopped = false;
  function armIdle() {
    if (idleTimer) clearTimeout(idleTimer);
    idleTimer = null;
    if (handles.size || !proc || !(idleStopMs > 0)) return;
    idleTimer = setTimeout(() => { idleTimer = null; if (!handles.size) { idleStopped = true; stopProcess(); } }, idleStopMs);
    if (typeof idleTimer.unref === 'function') idleTimer.unref();
  }

  function onExit(g, info) {
    if (!proc || proc.gen !== g) return;
    const p = proc;
    const tail = p.stderrTail ? p.stderrTail().trim().split('\n').slice(-3).join(' ') : '';
    if (p.stuck) p.stuck.resolve();
    proc = null;
    settleRestart(Promise.resolve());
    if (!disposed) log(`${PROGRAM} stopped: ${info.message}${tail ? ` — ${tail}` : ''}`);
    for (const h of handles.values()) h.processGone();
    noteEnded(p);
    restartSoon(p.forId);
  }

  function noteEnded(p) {
    if (p.ended) return;
    p.ended = true;
    if (p.readyAt && now() - p.readyAt >= stableMs) quickRestarts = 0;
    else if (p.restarted) quickRestarts += 1;
  }

  /* Starts the program again after it exited or failed to start while conversations are open here, so that their next
     message does not wait for it (RESTART_FIRST_MS). A stop the engine made itself does not come here. The start is
     made for conversation `from`, the one the process that went was started for, while it is open here, else for the
     one opened first of those open. */
  let restartTimer = null;
  let quickRestarts = 0;
  const openHere = () => [...handles.values()].some((x) => !x.disposed);
  function restartSoon(from = '') {
    if (restartTimer || disposed || suspended || !openHere()) return;
    const wait = Math.min(restartMostMs, restartFirstMs * 2 ** Math.min(quickRestarts, 30));
    log(`${PROGRAM} is not running while conversations are open here: starting it again in ${wait} ms`);
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (disposed || suspended || (proc && !proc.conn.closed) || !openHere()) return;
      const kept = handles.get(from);
      const id = kept && !kept.disposed ? from : [...handles.values()].find((x) => !x.disposed).id;
      ensureFor(id, { restarted: true }).then(() => log(`started ${PROGRAM} again for the conversations open here`), () => {});
    }, wait);
    if (typeof restartTimer.unref === 'function') restartTimer.unref();
  }

  /* A restart() that came while a turn ran: { done, resolve, forced }, settled once the process it waits to stop has
     stopped. The next process reads the channels as they are when it starts. `forced` marks one asked for while the
     channel the process runs on starts it as it was started, as after a sign-in, which the windows are not told of
     (restartState()). */
  let restartPending = null;
  const restartChanged = emitter();
  /* Tells restartState() when it changed. */
  let toldPending = false;
  const fireRestart = () => {
    const st = api.restartState();
    if (st.pending === toldPending) return;
    toldPending = st.pending;
    restartChanged.fire(st);
  };
  function settleRestart(stopped) {
    const r = restartPending;
    restartPending = null;
    if (r) { stopped.then(r.resolve, r.resolve); fireRestart(); }
  }
  /* Whether process `p` runs on the channel as a start now would read it; not known of one taken on from an earlier
     host. */
  const startsAsNow = (p) => !!(p && p.launch) && p.launch === launchKey(channelNow());
  /* Waits for the turns running to end before the program starts again; a channel back to the way the running process
     was started with drops the wait. */
  function deferRestart() {
    const same = startsAsNow(proc);
    if (restartPending) {
      if (!restartPending.forced && same) {
        const r = restartPending;
        restartPending = null;
        log(`${PROGRAM} does not start again after the running turn: the channel is back to the one it runs with`);
        r.resolve();
        fireRestart();
        return Promise.resolve();
      }
      return restartPending.done;
    }
    let resolve;
    restartPending = { done: new Promise((r) => { resolve = r; }), resolve, forced: same };
    log(`the ${NAME} settings changed while a turn runs: ${PROGRAM} starts again with them once no conversation has a turn running`);
    fireRestart();
    return restartPending.done;
  }

  function stopProcess() {
    const p = proc;
    proc = null;
    if (!p) { settleRestart(Promise.resolve()); return Promise.resolve(); }
    for (const h of handles.values()) h.processGone();
    const stopped = stopAcp(p.child);
    settleRestart(stopped);
    return stopped;
  }

  /* Restarts a process that did not end a stopped turn once no other conversation has a turn running on it; until then
     that conversation's messages wait (p.stuck.done). */
  function restartWhenIdle(p, id) {
    if (!p.stuck) {
      let resolve;
      p.stuck = { ids: new Set(), done: new Promise((r) => { resolve = r; }), resolve };
    }
    p.stuck.ids.add(id);
    restartIfIdle();
  }
  const busyHandle = (x) => !!x.running;
  const othersBusy = (p) => [...handles.values()].some((x) => !p.stuck.ids.has(x.id) && busyHandle(x));
  const anyBusy = () => [...handles.values()].some(busyHandle);
  function restartIfIdle() {
    const p = proc;
    if (!p || p.restarting) return;
    if (restartPending && !anyBusy()) {
      p.restarting = true;
      log(`restarting ${PROGRAM} for the settings that changed while a turn ran`);
      const stuck = p.stuck;
      stopProcess().then(() => { if (stuck) stuck.resolve(); }, () => { if (stuck) stuck.resolve(); });
      return;
    }
    if (!p.stuck || othersBusy(p)) return;
    p.restarting = true;
    log(`restarting ${PROGRAM} to end a turn it did not stop`);
    stopProcess().then(p.stuck.resolve, p.stuck.resolve);
  }

  async function onRequest(method, params, rpcId) {
    if (method === 'session/request_permission') {
      const h = handles.get(params.sessionId);
      if (!h) return { outcome: { outcome: 'cancelled' } };
      /* A request from before the turn this host took on was answered by the host before it. */
      if (proc && h.before(proc.conn.lineStart)) return NO_ANSWER;
      const k = h.knownAsk(rpcId);
      if (k) return h.askAgain(k, params, rpcId);
      return h.askPermission(params, rpcId);
    }
    if (method === 'elicitation/create') {
      const h = handles.get(params.sessionId);
      const schema = params.requestedSchema;
      if (!h || params.mode !== 'form' || !schema || typeof schema !== 'object') return { action: 'decline' };
      if (proc && h.before(proc.conn.lineStart)) return NO_ANSWER;
      const k = h.knownAsk(rpcId);
      if (k) return h.askAgain(k, params, rpcId);
      return h.askQuestion(params, rpcId);
    }
    throw { code: METHOD_NOT_FOUND, message: `Method not found: ${method}` };
  }

  function onNotification(method, params) {
    if (method !== 'session/update' || !params) return;
    const u = params.update || {};
    if (u.sessionUpdate === 'config_option_update') noteModels(u.configOptions, false);
    if (u.sessionUpdate === 'available_commands_update' && typeof params.sessionId === 'string') {
      commandsOf.delete(params.sessionId);
      commandsOf.set(params.sessionId, commandList(u.availableCommands));
      while (commandsOf.size > COMMANDS_KEPT) commandsOf.delete(commandsOf.keys().next().value);
    }
    const h = handles.get(params.sessionId);
    if (h && !(proc && h.before(proc.conn.lineStart))) h.onUpdate(u);
  }

  /* Says once for each other channel that conversation `id` runs on process `p`, which was started with another
     window's channel than its own window's (byWindow). A process taken on from an earlier host is not told. */
  function noteWindow(p, id) {
    if (!p.launch) return;
    const ch = channelNow();
    const key = launchKey(ch);
    if (key === p.launch) return;
    const whose = settingsName(windowOf(id));
    if (p.noted.has(`${whose}\n${key}`)) return;
    p.noted.add(`${whose}\n${key}`);
    log(`${id} runs on the ${PROGRAM} started with the channel "${p.channel}" of ${p.whose}, not with the channel "${ch.name}" of ${whose}, which a start of ${PROGRAM} for it would read`);
  }

  /* `restarted`: started by restartSoon(), not for something asked of it. `forId`: started for that conversation,
     in the scope of its window (ensureFor()). */
  function ensure({ restarted = false, forId = '', listing = false } = {}) {
    if (disposed) return Promise.reject(new EngineError('unsupported', `The ${NAME} engine has been closed`));
    if (!listing) idleStopped = false;
    if (proc && !proc.conn.closed) {
      if (forId && byWindow) noteWindow(proc, forId);
      return proc.ready;
    }
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    const channel = channelNow();
    const env = { ...baseEnv(), ...channel.env };
    let found;
    try {
      found = runner.find(channel, env);
    } catch (e) {
      return Promise.reject(e);
    }
    const g = ++gen;
    const w = forId ? windowOf(forId) : null;
    const whose = forId ? settingsName(w) : 'the window that asked for it';
    if (byWindow) log(`starting ${PROGRAM}${forId ? ` for ${forId}` : ''} with the channel "${channel.name}" of ${whose}${forId && w === '' ? ', as no window is known for it' : ''}`);
    try { fs.mkdirSync(root, { recursive: true, mode: 0o700 }); } catch (_) { /* cwd falls back below */ }
    const started = start({ command: found.path, args: runner.args(channel), env, cwd: fs.existsSync(root) ? root : undefined, spawn: runner.spawn });
    let exited;
    const gone = new Promise((r) => { exited = r; });
    const conn = createConnection(started.child, { label: NAME, log, onRequest, onNotification, onExit: (info) => { exited(); onExit(g, info); } });
    const p = { gen: g, conn, child: started.child, stderrTail: started.stderrTail, found, channel: channel.name, info: null, ready: null, gone, restarted, readyAt: 0,
      forId, whose, launch: launchKey(channel), noted: new Set() };
    p.ready = conn.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false, elicitation: { form: {} } },
      clientInfo: { name: brand.packageName, version: clientVersion() },
    }, { timeoutMs: initializeTimeoutMs }).then((r) => {
      if (!r || r.protocolVersion !== PROTOCOL_VERSION) {
        throw new EngineError('protocol', `${PROGRAM} at ${found.path} speaks ACP version ${r && r.protocolVersion}, not ${PROTOCOL_VERSION}.`);
      }
      p.info = {
        version: found.version,
        agent: r.agentInfo || null,
        capabilities: r.agentCapabilities || {},
        authMethods: Array.isArray(r.authMethods) ? r.authMethods : [],
      };
      knownSessionCaps = p.info.capabilities.sessionCapabilities || {};
      const pc = p.info.capabilities.promptCapabilities;
      promptCaps = pc && typeof pc === 'object' ? pc : {};
      p.readyAt = now();
      return p;
    }).catch((e) => {
      if (proc === p) proc = null;
      stopAcp(started.child);
      noteEnded(p);
      restartSoon(forId);
      if (e instanceof EngineError) throw e;
      const tail = started.stderrTail().trim().split('\n').slice(-3).join(' ');
      throw new EngineError('startFailed', `${PROGRAM} did not start: ${e.message}${tail ? ` (${tail})` : ''}`);
    });
    proc = p;
    armIdle();
    return p.ready;
  }
  /* ensure() for conversation `id`, reading the channels and base environment of its window. */
  const ensureFor = (id, o = {}) => inConversation(id, () => ensure({ ...o, forId: id }));

  const caps = (p) => (p && p.info && p.info.capabilities) || {};
  const sessionCaps = (p) => caps(p).sessionCapabilities || {};
  /* The window's folders other than `cwd`, for additionalDirectories. */
  const othersOf = (cwd, folders) => [...new Set((Array.isArray(folders) ? folders : []).filter((f) => typeof f === 'string' && path.isAbsolute(f) && f !== cwd))];

  /* ---------- one conversation ---------- */

  function makeHandle(id, cwd, title, dirs) {
    const m = mapper.createMapper({ now });
    const subs = new Set();
    const asks = new Map();
    const questions = new Map();
    /* Messages sent after the running turn was stopped, which begin the next turn once it has ended. */
    const after = [];
    let steerSeq = 0;
    const h = {
      id,
      cwd,
      dirs: Array.isArray(dirs) ? dirs.slice() : [],
      title: title || '',
      status: 'idle',
      waitingTool: '',
      waitingKind: '',
      commandList: commandsOf.get(id) || [],
      lastUserAt: 0,
      lastReplyAt: 0,
      /* The agent's own value of the model. */
      model: '',
      modelGen: 0,
      loadedGen: 0,
      events: [],
      replay: null,
      running: null,
      /* The agent's config options as it last gave them, and values chosen here not yet sent, by its config id. */
      raw: [],
      config: [],
      pendingOptions: new Map(),
      disposed: false,
      /* For the checkpoint (save()): the state the turn that runs started from, the byte of the program's output it
         began at, and the requests asked in it by their JSON-RPC id. */
      base: null,
      turnFrom: 0,
      turnAsks: new Map(),
      /* Taken on from an earlier host (takeOver()): the lines before `skipBefore` were its, the requests of the turn
         it ran by id, and that turn, started again by resumeTurn(). */
      skipBefore: 0,
      replayAsks: null,
      taken: null,
    };
    Object.defineProperty(h, 'takenSignal', { value: true, enumerable: true });
    Object.defineProperty(h, 'steerSignal', { value: true, enumerable: true });
    let optionsKey = '[]';

    function emit(evs) {
      for (const ev of evs) {
        /* A title in a session update is the one the program gave the conversation here (summary's namedHere). */
        if (ev.type === 'title') { h.title = ev.title; h.namedHere = true; }
        for (const fn of [...subs]) { try { fn(ev); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); } }
      }
      if (evs.length && !h.running) saveSoon();
    }
    function snapshotState() {
      return { title: h.title, namedHere: h.namedHere === true, raw: h.raw, commandList: h.commandList, lastUserAt: h.lastUserAt, lastReplyAt: h.lastReplyAt, optionsKey, mapper: m.snapshot() };
    }
    function restoreState(b) {
      if (!b || typeof b !== 'object') return;
      if (typeof b.title === 'string') { h.title = b.title; h.namedHere = b.namedHere === true; }
      if (Array.isArray(b.raw)) noteConfig(b.raw);
      if (Array.isArray(b.commandList)) h.commandList = b.commandList;
      h.lastUserAt = Number(b.lastUserAt) || 0;
      h.lastReplyAt = Number(b.lastReplyAt) || 0;
      if (typeof b.optionsKey === 'string') optionsKey = b.optionsKey;
      m.restore(b.mapper);
    }
    /* The end of a turn: nothing to start again from, nothing asked in it any more, and nothing left running, which the
       conversation host reads (src/engines/contract.js reportsPending). */
    function turnOver() {
      h.base = null;
      h.turnAsks = new Map();
      save();
      const ev = { type: 'pending', items: [] };
      for (const fn of [...subs]) { try { fn(ev); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); } }
      if (typeof hooks.turnOver === 'function') { try { hooks.turnOver(id); } catch (e) { log(`turnOver(${id}) failed: ${(e && e.message) || e}`); } }
    }
    function setStatus(status, tool, kind) {
      const waitingTool = status === 'waiting' ? (tool || h.waitingTool) : '';
      const waitingKind = status === 'waiting' ? (kind || h.waitingKind || 'permission') : '';
      if (h.status === status && h.waitingTool === waitingTool && h.waitingKind === waitingKind) return;
      h.status = status;
      h.waitingTool = waitingTool;
      h.waitingKind = waitingKind;
      fireChanged(id);
    }
    /* The status once an answer has come: waiting on the newest request still open, otherwise working or idle. */
    function settleStatus() {
      const open = [...asks.values(), ...questions.values()].sort((a, b) => a.seq - b.seq).pop();
      if (open) setStatus('waiting', open.tool, open.kind);
      else setStatus(h.running ? 'working' : 'idle');
      restartIfIdle();
    }
    /* Gives up on a stopped turn still running after stopWaitMs. */
    function watchStop(item) {
      if (item.stopTimer) return;
      item.stopTimer = setTimeout(() => {
        const p = proc;
        if (h.running !== item || !p) return;
        const busy = [...handles.values()].some((x) => x !== h && x.running);
        log(`${PROGRAM} did not stop the turn of ${id} within ${stopWaitMs / 1000}s; ${busy ? 'it restarts once the other conversations\' turns end' : 'restarting it'}`);
        item.giveUp(Object.assign(new EngineError('stuck', `${PROGRAM} did not stop the turn within ${Math.round(stopWaitMs / 1000)} seconds, so it was ended here. ${busy
          ? `${PROGRAM} restarts once no other conversation using this ${PROGRAM} is running a turn, and a message you send here waits until then.`
          : `${PROGRAM} restarts, and the conversation carries on with the next message.`}`), { code: 'stuck' }));
        restartWhenIdle(p, id);
      }, stopWaitMs);
      if (typeof item.stopTimer.unref === 'function') item.stopTimer.unref();
    }
    function cancelAsks() {
      for (const a of asks.values()) { a.resolve({ outcome: { outcome: 'cancelled' } }); const k = h.turnAsks.get(a.rpcId); if (k) k.cancelled = true; }
      asks.clear();
      for (const q of questions.values()) { q.resolve({ action: 'cancel' }); const k = h.turnAsks.get(q.rpcId); if (k) k.cancelled = true; }
      questions.clear();
    }

    /* contracts.js ConfigOption[] of the shown options. */
    function publicOptions() {
      return h.config.map((o) => ({
        id: o.shownAs,
        name: String(o.name || o.shownAs),
        value: typeof o.currentValue === 'string' ? o.currentValue : '',
        values: valuesOf(o).map((x) => {
          const v = { value: x.value, name: String(x.name || x.value) };
          if (typeof x.description === 'string' && x.description) v.description = x.description;
          return v;
        }),
      }));
    }
    /* The agent's configOptions, from any answer or config_option_update. `asked` keeps the values just requested. */
    function noteConfig(configOptions, asked) {
      if (!Array.isArray(configOptions)) return;
      h.raw = configOptions;
      h.config = SHOWN_OPTIONS.map(([shownAs, configId]) => {
        const o = optionOf(configOptions, configId);
        return o && Array.isArray(o.options) ? { ...o, shownAs, configId: o.id } : null;
      }).filter(Boolean);
      for (const [k, v] of [...(asked || []), ...h.pendingOptions]) {
        const o = h.config.find((x) => x.configId === k);
        if (o && valuesOf(o).some((x) => x.value === v)) o.currentValue = v;
      }
      const model = optionOf(configOptions, MODEL_OPTION);
      if (model && typeof model.currentValue === 'string' && model.currentValue && h.modelGen === (proc ? proc.gen : -1)) h.model = model.currentValue;
      const shown = publicOptions();
      const key = JSON.stringify(shown);
      if (key === optionsKey) return;
      optionsKey = key;
      emit([{ type: 'options', options: shown }]);
    }
    /* The value of shown option `shownAs` a turn runs with, a value chosen and not yet sent counted. */
    function optionNow(shownAs) {
      const o = h.config.find((x) => x.shownAs === shownAs);
      if (!o) return '';
      return h.pendingOptions.has(o.configId) ? h.pendingOptions.get(o.configId) : (typeof o.currentValue === 'string' ? o.currentValue : '');
    }
    /* One loop at a time sends the values chosen, in the order chosen, and takes in values chosen while it runs. */
    let applying = null;
    function applyOptions(p) {
      if (applying) return applying;
      applying = (async () => {
        while (h.pendingOptions.size && !p.conn.closed) {
          const [k, v] = h.pendingOptions.entries().next().value;
          let r;
          try {
            r = await p.conn.request('session/set_config_option', { sessionId: id, configId: k, value: v });
          } finally {
            if (h.pendingOptions.get(k) === v) h.pendingOptions.delete(k);
          }
          noteConfig(r && r.configOptions, [[k, v]]);
        }
      })().finally(() => { applying = null; });
      return applying;
    }
    async function applyModel(p) {
      if (!h.model) return;
      let r;
      try {
        r = await p.conn.request('session/set_config_option', { sessionId: id, configId: MODEL_OPTION, value: h.model });
      } catch (e) {
        if (e.code !== METHOD_NOT_FOUND) throw e;
        await p.conn.request('session/set_model', { sessionId: id, modelId: h.model });
      }
      h.modelGen = p.gen;
      noteConfig(r && r.configOptions);
    }

    const loadParams = (p) => ({ sessionId: id, cwd: h.cwd, mcpServers: [], ...(h.dirs.length && sessionCaps(p).additionalDirectories ? { additionalDirectories: h.dirs } : {}) });

    /* A process started after this conversation was opened has not seen it: session/resume, which replays nothing,
       where the agent offers it, else session/load with its replay left out. */
    async function ensureLoaded(p) {
      if (h.loadedGen === p.gen) return;
      let r;
      if (sessionCaps(p).resume) {
        r = await p.conn.request('session/resume', loadParams(p), { timeoutMs: LOAD_TIMEOUT_MS });
      } else {
        h.replay = { mapper: null };
        try { r = await p.conn.request('session/load', loadParams(p), { timeoutMs: LOAD_TIMEOUT_MS }); } finally { h.replay = null; }
      }
      noteSignedIn();
      const current = noteModels(r && r.configOptions, false);
      noteConfig(r && r.configOptions);
      h.loadedGen = p.gen;
      h.modelGen = current && current === h.model ? p.gen : 0;
    }

    /* The message that began the running turn: its userMessageTaken, once. */
    function taken(item) {
      if (item.began) return;
      item.began = true;
      if (item.shownId) emit([{ type: 'userMessageTaken', messageId: item.shownId }]);
    }

    /* Sends message `s` into the running turn of `item` on the process that runs it. */
    function writeSteer(item, s) {
      s.sent = true;
      const pr = item.proc.conn.request('session/prompt', { sessionId: id, prompt: s.prompt }, { timeoutMs: 0 }).then((r) => {
        item.last = r;
        if (!h.disposed) emit([{ type: 'userMessageTaken', clientId: s.clientId }]);
      }, (e) => { log(`${PROGRAM} did not take the message sent into the turn of ${id}: ${(e && e.message) || e}`); }).finally(() => item.open.delete(pr));
      item.open.add(pr);
    }

    async function runOne(item) {
      h.base = snapshotState();
      h.turnAsks = new Map();
      h.running = item;
      item.steers = item.steers || [];
      item.open = new Set();
      const turnId = `t${now().toString(36)}-${++turnSeq}`;
      const sentAt = now();
      Object.assign(item, { turnId, sentAt, model: publicModel(h.model) || undefined, effort: optionNow('effort') || undefined, mode: optionNow('mode') || undefined });
      if (typedByUser(item.text)) h.lastUserAt = sentAt;
      setStatus('working');
      const began = m.begin(turnId, item.text, sentAt, item.model, item.effort, item.attachments, item.mode);
      /* An id of the engine's own, which withdraws the message if no process takes it (finish). */
      item.shownId = `sent:${id}:${turnId}`;
      for (const e of began) if (e.type === 'userMessage') Object.assign(e, { messageId: item.shownId, ownId: true });
      emit(began);
      let p = null;
      let result;
      let error;
      const up = () => ensureFor(id).catch((e) => { item.notStarted = true; throw e; });
      try {
        item.waiting = true;
        p = await Promise.race([up(), item.givenUp]);
        if (p.stuck && p.stuck.ids.has(id)) {
          /* This process did not stop the conversation's last turn: the message goes to the one that replaces it. */
          await Promise.race([p.stuck.done, item.givenUp]);
          p = await Promise.race([up(), item.givenUp]);
        }
        item.waiting = false;
        await ensureLoaded(p);
        if (h.model && h.modelGen !== p.gen) await applyModel(p);
        if (h.pendingOptions.size) await applyOptions(p);
        if (item.aborted) {
          result = { stopReason: 'cancelled' };
        } else {
          item.sent = true;
          item.began = false;
          item.proc = p;
          const conn = p.conn;
          const prompting = conn.request('session/prompt', { sessionId: id, prompt: item.prompt }, { timeoutMs: 0, onId: (rid) => { item.promptId = rid; h.turnFrom = conn.offset; } });
          for (const s of item.steers) if (!s.sent) writeSteer(item, s);
          save();
          result = await Promise.race([prompting, item.givenUp]);
          if (!item.aborted && result && result.stopReason !== 'cancelled') taken(item);
          /* The turn goes on while a prompt it took later has no answer yet; the last answer ends it. */
          while (item.open.size) await Promise.race([Promise.allSettled([...item.open]), item.givenUp]);
          if (item.last) result = item.last;
          noteSignedIn();
        }
      } catch (e) {
        error = e;
      }
      item.waiting = false;
      finish(item, p, result, error);
    }

    /* The end of the turn of `item`, once its prompts have their answers (`result`) or one failed (`error`). */
    function finish(item, p, result, error) {
      if (item.stopTimer) clearTimeout(item.stopTimer);
      cancelAsks();
      if (item.aborted && error && error.code !== 'stuck') error = { message: 'aborted', code: 0 };
      else if (item.notStarted && error) error = { message: error.message, code: 'notStarted', ...notInstalledOf(error) };
      else if (error && isAuthError(error)) { noteAuth(error); error = { message: AUTH_MESSAGE }; }
      /* No process took the message: none started or it went away under it, or the turn stopped first. */
      const unsent = !item.sent && (!!error || item.aborted) && !!item.shownId;
      const evs = m.end(result, error);
      emit(evs);
      const endEv = evs.find((e) => e.type === 'turnEnd') || null;
      if (endEv && endEv.reason !== 'aborted') h.lastReplyAt = endEv.at;
      h.running = null;
      settleStatus();
      turnOver();
      item.done(endEv);
      const withdrawn = unsent ? [item.shownId] : [];
      for (const s of item.steers) {
        if (s.sent) s.done(endEv);
        else { s.done(null); withdrawn.push(s.clientId); }
      }
      if (withdrawn.length) setImmediate(() => { if (!h.disposed) emit(withdrawn.map((messageId) => ({ type: 'userMessageWithdrawn', messageId, reason: 'unsent' }))); });
      const next = after.splice(0);
      if (next.length && !h.disposed) {
        runOne(next[0]);
        for (const x of next.slice(1)) steer(x);
      }
    }

    /* Message `x` into the running turn: shown at once, and sent as soon as the turn's own prompt has gone. */
    function steer(x) {
      const r = h.running;
      x.clientId = `steer:${id}:${now().toString(36)}-${++steerSeq}`;
      const shown = { type: 'userMessage', text: x.text, at: now(), messageId: x.clientId, ownId: true, clientId: x.clientId };
      if (x.attachments.length) shown.attachments = x.attachments;
      if (typedByUser(x.text)) h.lastUserAt = shown.at;
      emit([shown]);
      x.sent = false;
      r.steers.push(x);
      if (r.sent && r.proc && !r.proc.conn.closed) writeSteer(r, x);
    }

    function stopRunning() {
      cancelAsks();
      const r = h.running;
      if (!r) return;
      r.aborted = true;
      if (r.waiting) r.giveUp(new Error('aborted'));
      else watchStop(r);
      if (proc && !proc.conn.closed) proc.conn.notify('session/cancel', { sessionId: id });
      save();
    }

    Object.assign(h, {
      on(listener) {
        if (typeof listener !== 'function') return () => {};
        subs.add(listener);
        /* What it waits for, for a listener that comes while no turn runs, such as the conversation host's. */
        setImmediate(() => {
          if (!subs.has(listener) || h.disposed || h.running) return;
          try { listener({ type: 'pending', items: [] }); } catch (e) { log(`a listener of ${id} failed: ${(e && e.stack) || e}`); }
        });
        return () => { subs.delete(listener); };
      },
      /* Resolves with the turnEnd event once the turn that took the message is over, or null when it was not sent; never
         rejects. `extra` is { images, documents, files }, or an array taken as the images. */
      send(text, extra) {
        if (h.disposed) return Promise.resolve(null);
        const built = promptOf(text, extra, promptCaps, mapper.imageAttachment);
        return new Promise((resolve) => {
          let giveUp;
          const givenUp = new Promise((_, reject) => { giveUp = reject; });
          givenUp.catch(() => {});
          const item = { text: String(text || ''), extra: built.extra, prompt: built.prompt, attachments: built.shown, done: resolve, aborted: false, sent: false, givenUp, giveUp };
          if (h.running && h.running.aborted) after.push(item);
          else if (h.running) steer(item);
          else runOne(item);
        });
      },
      /* The messages the agent has not been given yet, in order: the running turn's own while its prompt has not gone
         (marked running: true), those waiting to join it, and those waiting for the next turn. */
      unsent() {
        const r = h.running;
        const first = r && !r.sent && !r.aborted ? [{ text: r.text, extra: r.extra, running: true }] : [];
        const joining = r ? r.steers.filter((s) => !s.sent).map((s) => ({ text: s.text, extra: s.extra })) : [];
        return [...first, ...joining, ...after.map((x) => ({ text: x.text, extra: x.extra }))];
      },
      /* Stops the running turn; the messages sent after the stop are dropped. */
      abort() {
        for (const x of after.splice(0)) x.done(null);
        stopRunning();
      },
      /* Stops the running turn as abort() does, keeping the messages sent after the stop, which go once it has
         stopped (restartNow()). */
      stopTurn() {
        stopRunning();
      },
      async setModel(model) {
        const v = dialect.modelValue(model);
        if (!v) return;
        /* A model chosen during a turn is set before the next one: modelGen 0 marks it as not yet set. */
        if (v !== h.model) h.modelGen = 0;
        h.model = v;
        const p = proc;
        if (p && !p.conn.closed && h.loadedGen === p.gen && !h.running) await applyModel(p);
      },
      getModel() { return publicModel(h.model); },
      /* The thinking level to use, where the conversation offers it. */
      preferEffort(value) {
        const o = h.config.find((x) => x.shownAs === 'effort');
        const v = String(value || '');
        if (!o || !valuesOf(o).some((x) => x.value === v)) return;
        h.pendingOptions.delete(o.configId);
        h.pendingOptions.set(o.configId, v);
        noteConfig(h.raw);
      },
      /* The shown options the agent offers (contracts.js ConfigOption[]); [] when it offers none. */
      options() { return publicOptions(); },
      /* Takes effect from the next turn: sent now when nothing runs, otherwise before the next message goes. */
      async setOption(optionId, value) {
        const o = h.config.find((x) => x.shownAs === optionId);
        if (!o) throw new EngineError('unsupported', `${PROGRAM} offers no ${optionId} setting for this conversation.`);
        const v = String(value);
        if (!valuesOf(o).some((x) => x.value === v)) throw new EngineError('badRequest', `${v} is not one of the ${optionId} values ${PROGRAM} offers.`);
        h.pendingOptions.delete(o.configId);
        h.pendingOptions.set(o.configId, v);
        noteConfig(h.raw);
        const p = proc;
        if (p && !p.conn.closed && h.loadedGen === p.gen && !h.running) await applyOptions(p);
      },
      respondPermission(requestId, decision) {
        const a = asks.get(requestId);
        if (!a) return false;
        asks.delete(requestId);
        const kinds = decision === 'allowSession' ? ['allow_always', 'allow_once']
          : decision === 'allowOnce' ? ['allow_once'] : ['reject_once', 'reject_always'];
        const opt = kinds.map((k) => a.options.find((o) => o && o.kind === k)).find(Boolean);
        a.resolve(opt ? { outcome: { outcome: 'selected', optionId: opt.optionId } } : { outcome: { outcome: 'cancelled' } });
        const k = h.turnAsks.get(a.rpcId);
        if (k) k.decision = decision;
        emit(m.settled(requestId, decision));
        settleStatus();
        saveAfter();
        return true;
      },
      /* Answers a form the agent asked: { action: 'accept', content }, { action: 'decline' } or { action: 'cancel' }.
         False when the request is not open. */
      respondQuestion(requestId, answer) {
        const q = questions.get(requestId);
        if (!q) return false;
        questions.delete(requestId);
        const action = answer && (answer.action === 'accept' || answer.action === 'decline') ? answer.action : 'cancel';
        const content = answer && answer.content && typeof answer.content === 'object' && !Array.isArray(answer.content) ? answer.content : {};
        q.resolve(action === 'accept' ? { action, content } : { action });
        const k = h.turnAsks.get(q.rpcId);
        if (k) { k.action = action; if (action === 'accept') k.content = content; }
        emit([{ type: 'questionSettled', requestId, action, ...(action === 'accept' ? { answer: { ...content } } : {}) }]);
        settleStatus();
        saveAfter();
        return true;
      },
      /* The slash commands the agent offers this conversation, as it last listed them: [{ name, description }]. */
      commands() { return h.commandList.slice(); },
      /* The version of the program running, as runner.find() read it; '' while none runs or it read none. */
      programVersion() {
        const v = proc && proc.info && proc.info.version;
        return v && typeof v.text === 'string' ? v.text : '';
      },
      /* What a message may carry besides text, as the agent's promptCapabilities allow (promptOf()). */
      attachments() {
        const embedded = promptCaps.embeddedContext === true;
        return { images: promptCaps.image === true, files: true, selection: true, pdf: embedded, text: embedded };
      },
      /* The conversation as the agent replayed it when it was opened (empty for one started here), of a long one its
         latest turns, and with `opts.before` the turns before them (host/turn-pages.js). */
      history(o) { return Promise.resolve(turnPages.historyPage(h.events.slice(), o)); },
      remoteFields: ['programVersion', 'runsNow'],
      /* Whether the conversation's program runs now (src/engines/contract.js runsNow): it is loaded on the program that
         runs, as the listing gives `live`. */
      runsNow() { const p = proc; return !h.disposed && !!p && !p.conn.closed && h.loadedGen === p.gen; },
      askPermission(params, rpcId, again = '') {
        return new Promise((resolve) => {
          if (h.running && h.running.sent) taken(h.running);
          const seq = again ? permSeq : ++permSeq;
          const requestId = again || `p${seq}`;
          const r = m.permission(requestId, params.toolCall);
          asks.set(requestId, { resolve, rpcId, options: Array.isArray(params.options) ? params.options : [], tool: r.tool, kind: 'permission', seq });
          if (rpcId !== undefined) h.turnAsks.set(rpcId, { rpcId, requestId, kind: 'permission' });
          setStatus('waiting', r.tool, 'permission');
          emit(r.events);
          save();
        });
      },
      askQuestion(params, rpcId, again = '') {
        return new Promise((resolve) => {
          if (h.running && h.running.sent) taken(h.running);
          const seq = again ? permSeq : ++permSeq;
          const requestId = again || `q${seq}`;
          questions.set(requestId, { resolve, rpcId, tool: 'question', kind: 'question', seq });
          if (rpcId !== undefined) h.turnAsks.set(rpcId, { rpcId, requestId, kind: 'question' });
          setStatus('waiting', 'question', 'question');
          const ev = { type: 'question', requestId, message: String(params.message || ''), schema: params.requestedSchema };
          if (typeof params.toolCallId === 'string' && params.toolCallId) ev.toolId = params.toolCallId;
          emit([ev]);
          save();
        });
      },
      /* Whether a line of the program's output from byte `at` came before the turn this host took on. */
      before(at) { return h.skipBefore > at; },
      /* The request with JSON-RPC id `rpcId` as the earlier host saw it, once. */
      knownAsk(rpcId) {
        if (!h.replayAsks || !h.replayAsks.has(rpcId)) return null;
        const k = h.replayAsks.get(rpcId);
        h.replayAsks.delete(rpcId);
        return k;
      },
      /* A request asked in the turn taken on, read again: asked again if it was open, shown as it was answered
         otherwise, without answering the agent a second time. */
      askAgain(k, params, rpcId) {
        const answered = k.decision || k.action || k.cancelled;
        if (!answered) return k.kind === 'question' ? h.askQuestion(params, rpcId, k.requestId) : h.askPermission(params, rpcId, k.requestId);
        h.turnAsks.set(rpcId, k);
        if (k.kind === 'question') {
          const ev = { type: 'question', requestId: k.requestId, message: String(params.message || ''), schema: params.requestedSchema };
          const given = k.action === 'accept' && k.content && typeof k.content === 'object' && !Array.isArray(k.content) ? { answer: { ...k.content } } : {};
          emit(k.action ? [ev, { type: 'questionSettled', requestId: k.requestId, action: k.action, ...given }] : [ev]);
        } else {
          const r = m.permission(k.requestId, params.toolCall);
          emit(k.decision ? [...r.events, ...m.settled(k.requestId, k.decision)] : r.events);
        }
        return NO_ANSWER;
      },
      /* What the checkpoint keeps of this conversation (save()). Between turns its state is taken as it is now. */
      durable() {
        if (!h.running || !h.base) { h.base = snapshotState(); h.turnFrom = proc ? proc.conn.offset : 0; }
        const out = { id, cwd: h.cwd, dirs: h.dirs, model: h.model, pendingOptions: [...h.pendingOptions], base: h.base, turnFrom: h.turnFrom, turn: null,
          asks: [...h.turnAsks.values()] };
        const r = h.running;
        if (r && r.promptId !== undefined) out.turn = { turnId: r.turnId, promptId: r.promptId, text: r.text, sentAt: r.sentAt, attachments: r.attachments || [], model: r.model, effort: r.effort, mode: r.mode, aborted: r.aborted === true };
        return out;
      },
      /* Takes the conversation on from the checkpoint `s` of an earlier host, in the program `p` now reads. */
      takeOver(s, p) {
        restoreState(s.base);
        h.model = String(s.model || '');
        h.pendingOptions = new Map(Array.isArray(s.pendingOptions) ? s.pendingOptions : []);
        h.loadedGen = p.gen;
        h.modelGen = p.gen;
        h.skipBefore = Number(s.turnFrom) || 0;
        h.turnFrom = h.skipBefore;
        h.taken = s.turn && typeof s.turn === 'object' && s.turn.turnId ? s.turn : null;
        h.base = h.taken ? s.base : null;
        h.replayAsks = new Map((Array.isArray(s.asks) ? s.asks : []).filter((k) => k && k.rpcId !== undefined).map((k) => [k.rpcId, k]));
      },
      /* Tells the turn taken on again from its first event; its prompt's answer ends it. */
      resumeTurn(p) {
        const t = h.taken;
        h.taken = null;
        if (!t || h.disposed || t.promptId === undefined) return;
        h.turnAsks = new Map();
        let giveUp;
        const givenUp = new Promise((_, reject) => { giveUp = reject; });
        givenUp.catch(() => {});
        const item = { text: String(t.text || ''), extra: {}, prompt: [], attachments: Array.isArray(t.attachments) ? t.attachments : [], done: () => {}, aborted: t.aborted === true,
          sent: true, began: true, givenUp, giveUp, promptId: t.promptId, turnId: t.turnId, sentAt: Number(t.sentAt) || now(), model: t.model, effort: t.effort, mode: t.mode,
          steers: [], open: new Set(), proc: p, shownId: '' };
        h.running = item;
        setStatus('working');
        emit(m.begin(item.turnId, item.text, item.sentAt, item.model, item.effort, item.attachments, item.mode));
        Promise.race([p.conn.expect(t.promptId, 'session/prompt'), givenUp]).then((result) => finish(item, p, result, undefined), (e) => finish(item, p, undefined, e));
        if (item.aborted) watchStop(item);
      },
      onUpdate(u) {
        if (u && u.sessionUpdate === 'config_option_update') noteConfig(u.configOptions);
        if (u && u.sessionUpdate === 'available_commands_update') {
          h.commandList = commandList(u.availableCommands);
          emit([{ type: 'commands', commands: h.commandList.slice() }]);
          return;
        }
        if (h.replay) {
          if (h.replay.mapper) h.replay.events.push(...h.replay.mapper.update(u));
          return;
        }
        /* The agent has begun on the prompt sent. */
        if (u && h.running && h.running.sent && u.sessionUpdate !== 'config_option_update') taken(h.running);
        emit(m.update(u));
      },
      takeConfig(configOptions) { noteConfig(configOptions); },
      /* Loads the conversation into the running program if it is not loaded yet; loading it records the models the
         agent offers. */
      async refreshConfig() {
        if (h.running || h.disposed) return;
        await ensureLoaded(await ensureFor(h.id));
      },
      processGone() {
        cancelAsks();
        h.loadedGen = 0;
        h.modelGen = 0;
        /* The byte and the request ids taken on from an earlier host are those of the program that went. */
        h.skipBefore = 0;
        h.replayAsks = null;
      },
      dispose() {
        if (h.disposed) return;
        h.abort();
        h.disposed = true;
        subs.clear();
        handles.delete(id);
        save();
        const p = proc;
        if (p) {
          closedIn.delete(id);
          closedIn.set(id, p);
          while (closedIn.size > KNOWN_KEPT) closedIn.delete(closedIn.keys().next().value);
        }
        if (p && !p.conn.closed && sessionCaps(p).close) p.conn.request('session/close', { sessionId: id }).catch(() => {});
        fireChanged(id);
        armIdle();
        restartIfIdle();
      },
    });
    return h;
  }

  /* A row of the session list from session/list's `s` and the conversation open here, `h`. */
  function summary(s, h) {
    const out = {
      id: h ? h.id : s.sessionId,
      title: (h && h.title) || (s && typeof s.title === 'string' ? s.title.trim() : '') || '',
      cwd: (h && h.cwd) || (s && s.cwd) || '',
      lastActiveAt: Math.max(Date.parse((s && s.updatedAt) || '') || 0, h ? Math.max(h.lastUserAt, h.lastReplyAt) : 0),
      status: h ? h.status : 'idle',
      lastUserAt: h ? h.lastUserAt : 0,
      lastReplyAt: h ? h.lastReplyAt : 0,
      open: !!h,
      channel: channelNow().name,
    };
    if (h && h.title && h.namedHere === true) out.namedHere = true;
    if (h && h.status === 'waiting') out.waitingFor = h.waitingKind === 'question' ? { kind: 'question' } : { kind: 'permission', tool: h.waitingTool };
    const p = proc;
    if (h && !h.disposed && p && !p.conn.closed && h.loadedGen === p.gen) out.live = true;
    return out;
  }
  /* What session/list returned at the last listing, by the folder asked for ('' for all). */
  const listed = new Map();
  function rowsOf(sessions, cwd, limit) {
    const seen = new Set();
    const rows = [];
    for (const s of sessions) {
      if (seen.has(s.sessionId)) continue;
      seen.add(s.sessionId);
      rows.push(summary(s, handles.get(s.sessionId)));
    }
    for (const h of handles.values()) if (!seen.has(h.id) && (!cwd || h.cwd === cwd)) rows.push(summary(null, h));
    rows.sort((a, b) => b.lastActiveAt - a.lastActiveAt);
    return rows.slice(0, limit);
  }
  const listedRow = (id) => {
    for (const list of listed.values()) { const s = list.find((x) => x.sessionId === id); if (s) return s; }
    return null;
  };

  async function findSession(p, id) {
    if (!sessionCaps(p).list) return null;
    let cursor;
    for (let i = 0; i < 20; i++) {
      const r = await p.conn.request('session/list', cursor ? { cursor } : {});
      const s = r && Array.isArray(r.sessions) ? r.sessions.find((x) => x && x.sessionId === id) : null;
      if (s) return s;
      cursor = r && r.nextCursor;
      if (!cursor) return null;
    }
    return null;
  }

  /* Replays conversation `h.id` into `h.events` with session/load; resolves with session/load's answer. The replay has
     no times of its own, so the conversation's lastUserAt and lastReplyAt are left as they are. */
  async function replayInto(p, h) {
    const rm = mapper.createMapper({ now });
    rm.replayStart();
    h.replay = { mapper: rm, events: [] };
    let r;
    try {
      r = await p.conn.request('session/load', { sessionId: h.id, cwd: h.cwd, mcpServers: [], ...(h.dirs.length && sessionCaps(p).additionalDirectories ? { additionalDirectories: h.dirs } : {}) },
        { timeoutMs: LOAD_TIMEOUT_MS });
      h.events = [...h.replay.events, ...rm.replayEnd()];
      if (h.title) h.events.push({ type: 'title', title: h.title });
    } finally {
      h.replay = null;
    }
    return r;
  }

  const opening = new Map();
  async function openOne(id, cwd, folders) {
    const p = await ensure();
    let dir = cwd;
    let s = listedRow(id);
    if (!dir) {
      if (!s) {
        try { s = await findSession(p, id); } catch (e) { throw sessionError(e, 'list its conversations'); }
      }
      if (!s) throw new EngineError('noConversation', `${PROGRAM} has no conversation ${id}`);
      dir = s.cwd;
    }
    if (handles.has(id)) return handles.get(id);
    const h = makeHandle(id, dir, s && typeof s.title === 'string' ? s.title.trim() : '', othersOf(dir, folders));
    handles.set(id, h);
    armIdle();
    try {
      const r = await replayInto(p, h);
      noteSignedIn();
      const current = noteModels(r && r.configOptions, false);
      h.model = current;
      h.modelGen = p.gen;
      h.loadedGen = p.gen;
      h.takeConfig(r && r.configOptions);
      noteKnown(id);
    } catch (e) {
      handles.delete(id);
      armIdle();
      throw sessionError(e, 'open the conversation');
    }
    fireChanged(id);
    save();
    return h;
  }

  const api = {
    /* Which program would run, without starting it: { path, version }. Throws runner.find()'s error when there is none. */
    detect() {
      const c = channelNow();
      return runner.find(c, { ...baseEnv(), ...c.env });
    },
    /* What a start of the program for conversation `id` would run with, as ensure() reads it in the scope of the
       conversation's window (without `id`, of where it is asked): { found, channel, env }, `found` being runner.find()'s
       { path, version }, `channel` the channel and `env` its variables over the base environment. With `channelName`,
       the channel of that name in place of the first, and null when none has it. Starts nothing; throws
       runner.find()'s error when there is no program. */
    launchFor(id, channelName) {
      const read = () => {
        const channel = typeof channelName === 'string' && channelName ? channelNamed(channelName) : channelNow();
        if (!channel) return null;
        const env = { ...baseEnv(), ...channel.env };
        return { found: runner.find(channel, env), channel, env };
      };
      return typeof id === 'string' && id ? inConversation(id, read) : read();
    },
    /* The program found when a channel names none. */
    programFound() {
      return runner.find({ name: '', program: '', args: [], env: {} }, baseEnv());
    },

    /* Starts the program now instead of on first use; resolves { path, version, agent, capabilities }. */
    async start() {
      const p = await ensure();
      return { path: p.found.path, version: p.found.version, agent: p.info.agent, capabilities: p.info.capabilities };
    },

    /* Whether the agent last answered a session request asking for a sign-in. */
    needsSignIn() { return signIn; },

    /*
     * The conversations of folder `cwd` (all when ''), newest first, read from session/list a page at a time. A listing
     * the conversation host makes for its own parts (`background`) starts no program, and neither does one after the
     * program was stopped for having no conversation open, of a folder listed before: with none running each answers
     * with what the last listing of that folder returned and the conversations open here. A listing does not put off
     * that stop.
     */
    async listSessions({ cwd, limit = 200, background = false } = {}) {
      const running = !!(proc && !proc.conn.closed);
      /* Kept rows, not the program's answer: marked so, so that a failure of its listing is not taken as gone. */
      if (!running && (background === true || (idleStopped && listed.has(cwd || '')))) return notAsked(rowsOf(listed.get(cwd || '') || [], cwd, limit));
      const p = await ensure({ listing: true });
      if (background !== true && !idleTimer) armIdle();
      const sessions = [];
      const seen = new Set();
      if (sessionCaps(p).list) {
        let cursor;
        for (let page = 0; page < 20 && sessions.length < limit; page++) {
          const params = {};
          if (cwd) params.cwd = cwd;
          if (cursor) params.cursor = cursor;
          let r;
          try { r = await p.conn.request('session/list', params); } catch (e) { throw sessionError(e, 'list its conversations'); }
          let added = 0;
          for (const s of (r && Array.isArray(r.sessions) ? r.sessions : [])) {
            if (!s || typeof s.sessionId !== 'string' || seen.has(s.sessionId)) continue;
            seen.add(s.sessionId);
            sessions.push(s);
            noteKnown(s.sessionId);
            added += 1;
          }
          cursor = r && r.nextCursor;
          if (!cursor || !added) break;
        }
        noteSignedIn();
      }
      if (!listed.has(cwd || '') && listed.size >= LISTED_KEPT) listed.delete(listed.keys().next().value);
      listed.set(cwd || '', sessions);
      return rowsOf(sessions, cwd, limit);
    },

    onDidChangeSessions: changed.event,

    /* opts: { model, effort, folders }, `folders` the window's, whose others than `cwd` go as additionalDirectories. */
    async createSession(cwd, { model, effort, folders } = {}) {
      const p = await ensure();
      const dirs = othersOf(cwd, folders);
      const params = { cwd, mcpServers: [] };
      if (dirs.length && sessionCaps(p).additionalDirectories) params.additionalDirectories = dirs;
      let r;
      try {
        r = await p.conn.request('session/new', params, { timeoutMs: newSessionTimeoutMs });
      } catch (e) {
        throw sessionError(e, 'start the conversation');
      }
      if (!r || typeof r.sessionId !== 'string' || !r.sessionId) throw new EngineError('unavailable', `${PROGRAM} did not return the new conversation.`);
      noteSignedIn();
      const current = noteModels(r.configOptions, true);
      noteKnown(r.sessionId);
      const h = makeHandle(r.sessionId, cwd, '', dirs);
      h.loadedGen = p.gen;
      h.model = current;
      h.modelGen = p.gen;
      h.takeConfig(r.configOptions);
      handles.set(h.id, h);
      armIdle();
      if (model) await h.setModel(model);
      if (effort) { try { await h.setOption('effort', effort); } catch (e) { log(`the thinking level ${effort} for ${h.id}: ${e.message}`); } }
      fireChanged(h.id);
      save();
      return h;
    },

    /* The conversation object for a saved conversation, with its history loaded. `cwd` saves a lookup when known. */
    openSession(id, { cwd, folders } = {}) {
      if (handles.has(id) && !opening.has(id)) return Promise.resolve(handles.get(id));
      if (!opening.has(id)) opening.set(id, openOne(id, cwd, folders).finally(() => opening.delete(id)));
      return opening.get(id);
    },

    /* Whether id `id` is one of the agent's conversations: listed or made here, or one hooks.ownsSaved() finds. An id
       that does not match dialect.sessionId is none. */
    async owns(id) {
      const s = String(id || '');
      if (!SESSION_ID.test(s)) return false;
      if (handles.has(s) || known.has(s)) return true;
      return !!(await ownsSaved(s));
    },

    /* Before conversation `id` is deleted outside ACP: rejects with an EngineError 'elsewhere' while it is open here, and
       otherwise has the running program close it (session/close, where it offers that), so that the program no longer
       holds it as open. Resolves once the program answered, or at once with none running, to { closedHere }: whether
       it was open in the program running now and closed here, which may still count it as open for a while. */
    async releaseSaved(id) {
      const s = String(id || '');
      if (handles.has(s)) throw new EngineError('elsewhere', `It is open in ${NAME} here.`);
      const p = proc;
      if (p && !p.conn.closed && p.info && sessionCaps(p).close) await p.conn.request('session/close', { sessionId: s }).catch(() => {});
      return { closedHere: !!p && !p.conn.closed && closedIn.get(s) === p };
    },
    /* Forgets conversation `id`, which the agent no longer keeps, as one its dialect deleted outside ACP: owns() and the
       listings kept for when no program runs no longer have it, and the session list is told. */
    forgetSaved(id) {
      const s = String(id || '');
      known.delete(s);
      for (const [k, list] of listed) listed.set(k, list.filter((x) => x.sessionId !== s));
      fireChanged(s);
    },

    canRename() { return false; },
    async renameSession() { throw new EngineError('unsupported', `${NAME} cannot rename a conversation.`); },
    async deleteSession() { throw new EngineError('unsupported', `${NAME} cannot delete a conversation.`); },
    canRewind() { return false; },
    canForkBefore() { return false; },

    /* Whether the agent can fork a conversation (session/fork), as it last said; false before it has started here. */
    canFork() {
      const c = proc && proc.info ? sessionCaps(proc) : knownSessionCaps;
      return !!(c && c.fork);
    },

    /* Copies the whole conversation into a new one with session/fork; resolves { id, cwd }. */
    async forkSession(id) {
      if (!SESSION_ID.test(String(id || ''))) throw new EngineError('badRequest', `Not a conversation id: ${String(id).slice(0, 80)}`);
      const p = await ensure();
      if (!sessionCaps(p).fork) throw new EngineError('unsupported', `This ${PROGRAM} cannot fork conversations.`);
      const h = handles.get(id);
      let cwd = h ? h.cwd : '';
      if (!cwd) {
        let s = listedRow(id);
        if (!s) { try { s = await findSession(p, id); } catch (e) { throw sessionError(e, 'list its conversations'); } }
        if (!s) throw new EngineError('noConversation', `${PROGRAM} has no conversation ${id}`);
        cwd = s.cwd;
      }
      const dirs = h ? h.dirs : [];
      let r;
      try {
        r = await p.conn.request('session/fork', { sessionId: id, cwd, mcpServers: [], ...(dirs.length && sessionCaps(p).additionalDirectories ? { additionalDirectories: dirs } : {}) },
          { timeoutMs: newSessionTimeoutMs });
      } catch (e) {
        throw sessionError(e, 'fork the conversation');
      }
      if (!r || typeof r.sessionId !== 'string' || !r.sessionId) throw new EngineError('forkFailed', `${PROGRAM} did not return the forked conversation.`);
      noteModels(r.configOptions, false);
      noteKnown(r.sessionId);
      fireChanged(r.sessionId);
      return { id: r.sessionId, cwd };
    },

    /* The models the agent offered in the last conversation it gave its options for (kept across restarts and
       windows). */
    listModels() {
      return dialect.models(cache.option);
    },
    /* The model the agent gives a new conversation, or null before it has started one. */
    defaultModel() {
      if (!cache.current) return null;
      return api.listModels().find((x) => x.invokeId === cache.current) || null;
    },
    /* The models the agent offers once a conversation open here has been loaded into the program running. */
    async refreshModels() {
      const open = [...handles.values()].find((x) => !x.disposed && !x.running);
      if (open) {
        try { await open.refreshConfig(); } catch (e) { log(`loading ${open.id} for the model list failed: ${e.message}`); }
      }
      return api.listModels();
    },

    /* New settings (a channel's program, arguments or variables) take effect by starting the program again; while a
       turn runs, the process stops once no conversation has one, and this resolves once it has stopped. */
    async restart() {
      signIn = false;
      if (!proc || !anyBusy()) { await stopProcess(); return; }
      await deferRestart();
    },

    /* Whether the program waits for the turns running to end before it starts again on a channel that now starts it
       otherwise: { pending }. A restart asked while the channel is as it was is not counted. */
    restartState() {
      return { pending: !!restartPending && !restartPending.forced };
    },
    /* fn(restartState()) whenever that changes; returns { dispose }. */
    onDidChangeRestart: (fn) => restartChanged.event(fn),
    /* Starts the program again at once for the channel it waits to start on (restartState()): the turns running are
       stopped, the messages sent after them staying, and the program starts again with the channels as they are now
       for the conversations open here. Resolves true once it has, false when it was not waiting. */
    async restartNow() {
      if (!restartPending || restartPending.forced || disposed) return false;
      const p = proc;
      log(`restarting ${PROGRAM} now for the settings that changed, as asked: the turns running are stopped`);
      for (const h of handles.values()) {
        if (h.disposed || !busyHandle(h)) continue;
        try { h.stopTurn(); } catch (e) { log(`stopping the turn of ${h.id}: ${(e && e.message) || e}`); }
      }
      const stuck = p && p.stuck;
      if (p) p.restarting = true;
      await stopProcess().catch(() => {});
      if (stuck) stuck.resolve();
      const first = [...handles.values()].find((x) => !x.disposed);
      if (first && !suspended) await ensureFor(first.id).catch((e) => log(`starting ${PROGRAM} again failed: ${(e && e.message) || e}`));
      return true;
    },

    /*
     * Takes on a program an earlier conversation host left running: of `children`, the runners it left
     * (src/agent-host/runners.js inventory()), the one whose checkpoint this engine wrote (dialect.id) is taken and the
     * others are stopped. Resolves { conversations: [{ conv, replaysTurn }], start() }, start() telling each turn that
     * ran again from its first event before the program's output is read on.
     */
    async adopt(children = []) {
      const list = Array.isArray(children) ? children : [];
      const mine = list.find((c) => c && c.kept && c.kept.engine === dialect.id && c.kept.format === CHECKPOINT_FORMAT && typeof c.follow === 'function'
        && c.kept.info && c.kept.found);
      for (const c of list) if (c !== mine) { try { c.stop(3000); } catch (_) { /* gone */ } }
      if (!mine) return { conversations: [] };
      if (proc || disposed) { try { mine.stop(3000); } catch (_) { /* gone */ } return { conversations: [] }; }
      const st = mine.kept;
      const saved = (st.sessions && typeof st.sessions === 'object' ? Object.values(st.sessions) : []).filter((s) => s && SESSION_ID.test(String(s.id || '')));
      const from = Math.min(Number(st.offset) || 0, ...saved.map((s) => Number(s.turnFrom) || 0));
      const g = ++gen;
      let exited;
      const gone = new Promise((r) => { exited = r; });
      const conn = createConnection(mine, { label: NAME, log, onRequest, onNotification, onExit: (info) => { exited(); onExit(g, info); }, offset: from, nextId: (Number(st.nextId) || 1) + ID_GAP });
      const p = { gen: g, conn, child: mine, stderrTail: () => '', found: st.found, channel: String(st.channel || ''), info: st.info, ready: null, adopted: true, gone, readyAt: now() };
      p.ready = Promise.resolve(p);
      proc = p;
      knownSessionCaps = (st.info.capabilities && st.info.capabilities.sessionCapabilities) || {};
      const pc = st.info.capabilities && st.info.capabilities.promptCapabilities;
      promptCaps = pc && typeof pc === 'object' ? pc : {};
      permSeq = Math.max(permSeq, Number(st.permSeq) || 0);
      turnSeq = Math.max(turnSeq, Number(st.turnSeq) || 0);
      const out = [];
      for (const s of saved) {
        if (handles.has(s.id)) continue;
        const h = makeHandle(s.id, String(s.cwd || ''), '', Array.isArray(s.dirs) ? s.dirs : []);
        h.takeOver(s, p);
        handles.set(h.id, h);
        noteKnown(h.id);
        out.push({ conv: h, replaysTurn: h.taken ? String(h.taken.turnId) : '' });
      }
      log(`took on the ${PROGRAM} an earlier host left (process ${mine.pid}), with ${out.length} conversation(s), reading its output again from byte ${from}`);
      armIdle();
      return {
        conversations: out,
        start: () => {
          for (const x of out) x.conv.resumeTurn(p);
          mine.follow(from);
          save();
        },
      };
    },

    /* Keeps a last checkpoint and lets go of the program without stopping it, for the conversation host that comes
       next. */
    async suspend() {
      if (disposed) return;
      save();
      suspended = true;
      disposed = true;
      if (idleTimer) clearTimeout(idleTimer);
      if (saveTimer) clearTimeout(saveTimer);
      if (restartTimer) clearTimeout(restartTimer);
      changed.clear();
      restartChanged.clear();
      const p = proc;
      proc = null;
      settleRestart(Promise.resolve());
      if (p && typeof p.child.detach === 'function') p.child.detach();
    },

    info() {
      const p = proc;
      return p && p.info ? { path: p.found.path, version: p.found.version, agent: p.info.agent, pid: p.child.pid, channel: p.channel, capabilities: p.info.capabilities, authMethods: p.info.authMethods } : null;
    },

    async dispose() {
      if (disposed) return;
      for (const h of [...handles.values()]) h.dispose();
      disposed = true;
      if (idleTimer) clearTimeout(idleTimer);
      if (restartTimer) clearTimeout(restartTimer);
      if (saveTimer) clearTimeout(saveTimer);
      changed.clear();
      const p = proc;
      proc = null;
      settleRestart(Promise.resolve());
      restartChanged.clear();
      if (p) await stopAcp(p.child);
    },
  };
  return api;
}

module.exports = { createAcpHandle, promptOf, startAcp, stopAcp, valuesOf };
