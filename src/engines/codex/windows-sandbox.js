// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's Windows sandbox, as Codex's own page sets it up before it lets a conversation on this computer create files,
 * edit code or take actions. Only on Windows: on any other system nothing here asks Codex anything, shows anything or
 * keeps anything back.
 *
 * Codex says whether its sandbox is ready with windowsSandbox/readiness: ready, notConfigured (it was never set up:
 * Codex's page asks for setup) or updateRequired (it was set up by an older build: an update). The answer is read once
 * for each channel and kept, as Codex's page keeps it, and read again when a page opens while it is not ready, after
 * Try again, and after a setup. A Codex that has no such request (an older build) has no sandbox to set up here, and
 * nothing is shown or kept back for it; nor while the channel has no app-server that starts, when no message can go
 * either. Any other failure to answer is "Couldn't check Windows setup".
 *
 * Which kinds of sandbox may be set up is the administrator's (configRequirements/read's
 * allowedWindowsSandboxImplementations: none named allows both): elevated (it asks Windows for an administrator's
 * approval) and unelevated. Setup, as Codex's page runs it (its Continue): unelevated when only it is allowed, or after
 * the elevated one failed; else elevated. windowsSandbox/setupStart { mode, cwd } starts it, and Codex says how it ended
 * with windowsSandbox/setupCompleted { mode, success, error }, given SETUP_MS at most; the same kind is not tried again
 * for RETRY_MS after it timed out. A setup that worked writes the kind into config.toml (windows.sandbox) and has the
 * app-server read config.toml again; an update writes nothing. Then the sandbox is ready, and the banner says so for
 * SUCCESS_MS before it goes, or until its × puts it away. A setup that failed says why from Codex's error, as Codex's page
 * names it (codeOf()); an elevated one that may fall back offers the unelevated one next.
 *
 * While the sandbox is to be set up or updated, Codex's page runs each conversation on this computer in Read only
 * (Codex's Read only mode: a read-only sandbox, approvals on request, no network), whatever mode it is in, and its
 * messages go: each open conversation of the channel is told so (its _sandboxReadOnly, src/engines/codex/conversation.js),
 * and runs so unless the requirements leave Read only out or make its model run with automatic review. Once the
 * sandbox is ready, or nothing is known of it, it is told that this is over.
 *
 * What is kept back, as Codex's page keeps its submit back: while a setup runs, every message; while the sandbox is not
 * ready or its readiness could not be read, every message of a conversation that does not run read only. Whether it
 * runs read only is known once the conversation's permission choices have been read (its requirements may leave Read
 * only out): until then nothing is said to be kept back, and what starts a turn waits for them. The
 * conversation's own send(), sendNotice(), editMessage(), resumeTurn(), resumeInterrupted() and retrySafetyBuffered()
 * wait for the readings and then refuse: send() resolves with a turnEnd of error { kind: 'unavailable', message,
 * windowsSandbox: true } (src/host/send-blocked.js says it in the page's dialog), the notice and the resumes with null,
 * the others reject with the message.
 *
 * The engine gets (`o` is { sessionId?, channel? }: an open conversation, whose channel and mode are the ones meant, or a
 * channel, the default one when not named):
 *   windowsSandbox(o)            Promise of the banner and what is kept back, viewOf()'s; o.fresh reads the readiness
 *                                again when it is not ready
 *   windowsSandboxSetup(o)       Continue, Retry setup or Continue without administrator access: Promise of the view
 *                                once the setup ended
 *   windowsSandboxRetry(o)       Try again of a check that failed: Promise of the view once it is read again
 *   windowsSandboxDismiss(o)     the banner's ×: the view
 *   onDidChangeWindowsSandbox(fn)  fn({ channel }) each time what a page of that channel shows may have changed
 *
 * `api` (src/engines/codex/features.js) is read for ctx (its platform for the tests, in place of process.platform, and
 * windowsSandboxSuccessMs), log, server, open and pick.
 */
const permissionPicks = require('./permission-picks');

/* How long Codex's page waits for a setup to end, and how long after one timed out it will not try that kind again. */
const SETUP_MS = 20 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
/* How long the banner says the setup is complete before it goes. */
const SUCCESS_MS = 5000;
/* How long a reading of the requirements is used, as Codex's page keeps it. */
const REQUIREMENTS_MS = 5 * 60 * 1000;
const READINESS = new Set(['ready', 'notConfigured', 'updateRequired']);
const PENDING = new Set(['startingElevated', 'waitingElevated', 'startingUnelevated', 'waitingUnelevated']);
const UNKNOWN = /unknown (?:method|variant)|method not found|-32601/i;
/* What a setup that did not end in time fails with, which Codex's page names setup_timeout. */
const TIMED_OUT = 'Windows sandbox setup timed out';
const TOO_SOON = 'Cannot retry the same Windows sandbox setup mode immediately after a timeout';
/* Why a message is kept back, in the words of Codex's page. */
const WORDS = Object.freeze({
  required: 'Set up Agent sandbox to continue',
  update: 'Update Agent sandbox to continue',
  readinessError: 'Couldn\'t check Agent sandbox status',
});
/* The errors of Codex's setup helper that Codex's page says it could not start, before it ran. */
const LAUNCH = new Set(['orchestrator_sandbox_dir_create_failed', 'orchestrator_elevation_check_failed', 'orchestrator_elevation_required',
  'orchestrator_payload_serialize_failed', 'orchestrator_helper_launch_failed']);
const HELPER = [/^orchestrator_helper_(?:report_read_failed|incomplete):/, /^orchestrator_helper_exit_nonzero:/];
/* The calls of a conversation that start a turn, and how each says it was kept back. */
const GATED = Object.freeze({ send: 'refusal', sendNotice: 'none', resumeTurn: 'none', resumeInterrupted: 'none', editMessage: 'throw', retrySafetyBuffered: 'throw' });

const textOf = (e) => (typeof e === 'string' ? e : e && typeof e.message === 'string' ? e.message : '');
const messageOf = (e) => String(textOf(e) || e || 'unknown error');

/*
 * What a failed setup's error `e` is called, as Codex's page names it for the words it shows: uac_canceled (the
 * administrator's approval was canceled), helper_launch (the helper could not start), helper_failed (it failed),
 * setup_timeout, config_write (the kind could not be written); `fallback` otherwise, whose first part names where it
 * failed (setup_failed:start, setup_failed:not_started, setup_failed:native_completion).
 */
function codeOf(e, fallback = 'setup_failed') {
  if (fallback === 'config_write') return fallback;
  const msg = textOf(e).trim();
  if (!msg) return fallback;
  const colon = msg.indexOf(':');
  const head = colon < 0 ? null : msg.slice(0, colon);
  if (head === 'orchestrator_helper_launch_canceled') return 'uac_canceled';
  if (head && LAUNCH.has(head)) return 'helper_launch';
  if ((head && head.startsWith('helper_')) || HELPER.some((re) => re.test(msg))) return 'helper_failed';
  if (msg === TIMED_OUT) return 'setup_timeout';
  if (msg.startsWith('failed to persist windows sandbox mode:')) return 'config_write';
  return fallback;
}

/* Whether the administrator's list `allowed` lets kind `mode` be set up: undefined while it is not known, which lets
   none; null (no list) lets both. */
const allows = (allowed, mode) => (allowed === null ? true : Array.isArray(allowed) && allowed.includes(mode));

/* Whether conversation settings `p` (a conversation's policy()) are Codex's Read only mode. */
function readOnly(p) {
  if (!p || typeof p !== 'object') return false;
  const sandbox = p.sandbox && typeof p.sandbox === 'object' ? p.sandbox : p.profile === ':read-only' ? { type: 'readOnly', networkAccess: false } : null;
  return permissionPicks.agentModeOf({ approvalPolicy: p.approvalPolicy, approvalsReviewer: p.approvalsReviewer || 'user', sandbox }) === 'read-only';
}

function create(api) {
  const ctx = api.ctx || {};
  const log = (line) => { try { api.log(`windows sandbox: ${line}`); } catch (_) { /* not logged */ } };
  const applies = () => (ctx.platform || process.platform) === 'win32';
  const successMs = () => (Number.isFinite(ctx.windowsSandboxSuccessMs) ? ctx.windowsSandboxSuccessMs : SUCCESS_MS);
  const states = new Map();
  const listeners = new Set();
  let disposed = false;

  const stateOf = (name) => {
    if (!states.has(name)) {
      states.set(name, { readiness: null, readError: '', unsupported: false, reading: null, allowed: undefined, reqError: false, reqAt: 0, reqReading: null,
        reqTell: false, phase: 'idle', errorCode: null, shown: false, success: false, active: null, timedOut: {}, successTimer: null });
    }
    return states.get(name);
  };
  /* What the pages of a channel are drawn from, but for the readings under way. A reading that leaves it as it was
     tells no page: a page told reads again, and where the app-server cannot start, or an answer cannot be read, that
     reading would tell again in turn, round and round; with an app-server whose start fails at once that round never
     leaves the microtask queue, and nothing else in the extension host runs. */
  const seenOf = (st) => JSON.stringify([st.readiness, st.readError, st.unsupported, st.allowed === undefined ? '?' : st.allowed, st.reqError,
    st.phase, st.errorCode, st.shown, st.success]);
  const tell = (channel) => {
    if (disposed) return;
    tellConversations();
    for (const fn of [...listeners]) { try { fn({ channel }); } catch (e) { log(`listener: ${e.message}`); } }
  };
  const convOf = (o) => (o && typeof o.sessionId === 'string' && o.sessionId && api.open ? api.open.get(o.sessionId) || null : null);
  /* The channel `o` names: an open conversation's, the one named, or the default one. */
  const nameOf = (o) => {
    const c = convOf(o);
    return c && c._channel ? c._channel : api.pick(o && typeof o.channel === 'string' && o.channel ? o.channel : undefined).name;
  };
  const policyOf = (c) => { try { return c && typeof c.policy === 'function' ? c.policy() : null; } catch (_) { return null; } };

  /* Reads channel `name`'s readiness, once at a time. */
  function readReadiness(name) {
    const st = stateOf(name);
    if (st.reading) return st.reading;
    const was = seenOf(st);
    st.reading = (async () => {
      /* No app-server (Codex is not installed, or did not start): nothing is known, and nothing is kept, since a
         message cannot go either; it is read once one runs. */
      let s;
      try { s = await api.server(name); } catch (e) {
        log(`channel ${name}: no app-server to ask: ${messageOf(e)}`);
        return;
      }
      try {
        const r = await s.request('windowsSandbox/readiness', undefined);
        const status = r && typeof r.status === 'string' ? r.status : '';
        if (!READINESS.has(status)) throw new Error(`unexpected readiness ${JSON.stringify(status).slice(0, 80)}`);
        Object.assign(st, { readiness: status, readError: '', unsupported: false });
      } catch (e) {
        if (UNKNOWN.test(messageOf(e)) || (e && e.code === -32601)) Object.assign(st, { readiness: null, readError: '', unsupported: true });
        else {
          Object.assign(st, { readiness: null, readError: messageOf(e).slice(0, 300), unsupported: false });
          log(`channel ${name}: windowsSandbox/readiness: ${st.readError}`);
        }
      }
    })().finally(() => { st.reading = null; if (seenOf(st) !== was) tell(name); });
    return st.reading;
  }
  const known = (st) => st.readiness !== null || !!st.readError || st.unsupported;
  const ensureReadiness = (name) => { const st = stateOf(name); return known(st) && !st.reading ? Promise.resolve() : readReadiness(name); };

  /* Reads channel `name`'s requirements when the last reading is REQUIREMENTS_MS old or failed. */
  function readRequirements(name, { force = false } = {}) {
    const st = stateOf(name);
    if (st.reqReading) return st.reqReading;
    if (!force && st.allowed !== undefined && !st.reqError && Date.now() - st.reqAt < REQUIREMENTS_MS) return Promise.resolve();
    const was = seenOf(st);
    st.reqTell = false;
    st.reqReading = (async () => {
      try {
        const s = await api.server(name);
        const r = await s.request('configRequirements/read', undefined);
        const req = r && r.requirements && typeof r.requirements === 'object' ? r.requirements : null;
        const list = req && Array.isArray(req.allowedWindowsSandboxImplementations) ? req.allowedWindowsSandboxImplementations.map(String) : null;
        st.allowed = list;
        st.reqError = !!list && !list.some((m) => m === 'elevated' || m === 'unelevated');
        st.reqAt = Date.now();
      } catch (e) {
        st.allowed = undefined;
        st.reqError = true;
        log(`channel ${name}: configRequirements/read: ${messageOf(e)}`);
      }
    })().finally(() => {
      st.reqReading = null;
      const told = st.reqTell;
      st.reqTell = false;
      if (told || seenOf(st) !== was) tell(name);
    });
    return st.reqReading;
  }

  const requirementOf = (st) => (st.readiness === 'notConfigured' ? 'setup' : st.readiness === 'updateRequired' ? 'update' : null);

  /* The channel conversation `c` runs on. */
  const channelOf = (c) => (c && c._channel) || api.pick().name;
  /* Whether channel `name`'s sandbox is to be set up or updated, as known now: its conversations then run read only. */
  const wantsReadOnly = (name) => {
    if (!applies()) return false;
    const st = stateOf(name);
    return !st.unsupported && requirementOf(st) !== null;
  };
  /* Tells conversation `c`, and each open one, whether its channel's sandbox is to be set up or updated now. */
  const tellConversation = (c) => {
    if (!c || typeof c._sandboxReadOnly !== 'function') return;
    try { c._sandboxReadOnly(wantsReadOnly(channelOf(c))); } catch (e) { log(`conversation ${c.id}: ${e.message}`); }
  };
  function tellConversations() {
    if (!api.open || typeof api.open.values !== 'function') return;
    for (const c of [...api.open.values()]) tellConversation(c);
  }

  /* Why conversation `c` of channel `name` takes no message now, '' when it does: from what is known, without reading. */
  function blockNow(name, c) {
    if (!applies()) return '';
    const st = stateOf(name);
    if (st.unsupported) return '';
    if (PENDING.has(st.phase)) return WORDS.required;
    if (c && typeof c._picksPending === 'function' && c._picksPending()) return '';
    if (readOnly(policyOf(c))) return '';
    if (st.readError) return WORDS.readinessError;
    const req = requirementOf(st);
    return req === 'setup' ? WORDS.required : req === 'update' ? WORDS.update : '';
  }

  /*
   * What a page of channel `name` shows, for conversation `c` (or none):
   *   { channel, show, requirement, readinessError, requirementsError, updateUnavailable, pending, phase, errorCode,
   *     retry, backup, success, block }
   * show: whether the banner is up; requirement 'setup', 'update' or null (ready, or not known); readinessError: the
   * readiness could not be read (its banner then says so); requirementsError: the administrator's requirements could not
   * be read or allow no kind; updateUnavailable: an update is needed and the elevated kind is not allowed; pending: a
   * setup runs, or the requirements are being read; phase and errorCode Codex's page's own (idle, startingElevated,
   * waitingElevated, startingUnelevated, waitingUnelevated, retryUnelevated, failed); retry: the last setup failed;
   * backup: it was the elevated one and the unelevated one is offered; success: the banner says it is set up; block: why
   * a message is kept back, ''.
   */
  function viewOf(name, c = null) {
    const st = stateOf(name);
    const base = { channel: name, show: false, requirement: null, readinessError: false, requirementsError: false, updateUnavailable: false, pending: false,
      phase: 'idle', errorCode: null, retry: false, backup: false, success: false, block: '' };
    if (!applies() || st.unsupported) return base;
    const requirement = requirementOf(st);
    const running = PENDING.has(st.phase);
    const reqPending = !!st.reqReading || st.allowed === undefined && !st.reqError;
    const show = !!st.readError || st.shown || requirement !== null || running;
    return {
      ...base,
      show,
      requirement,
      readinessError: !!st.readError,
      requirementsError: !st.readError && !reqPending && st.reqError,
      updateUnavailable: requirement === 'update' && !reqPending && !st.reqError && !allows(st.allowed, 'elevated'),
      pending: !st.success && (running || reqPending),
      phase: st.phase,
      errorCode: st.errorCode,
      retry: st.phase === 'retryUnelevated' || st.phase === 'failed',
      backup: allows(st.allowed, 'unelevated') && (requirement || 'setup') === 'setup' && st.phase === 'retryUnelevated',
      success: st.success && !running,
      block: blockNow(name, c),
    };
  }

  /* Runs one setup of kind `mode` on channel `name`: Promise of the mode once Codex says it worked, else of null with the
     phase and error code of the failure. `fallback`: an elevated one that fails offers the unelevated one. */
  async function run(name, mode, fallback, cwd) {
    const st = stateOf(name);
    const fail = (e, code) => {
      st.active = null;
      st.phase = mode === 'elevated' && fallback ? 'retryUnelevated' : 'failed';
      st.errorCode = codeOf(e, code);
      log(`channel ${name}: ${mode} setup failed (${st.errorCode})${textOf(e) ? `: ${textOf(e).slice(0, 300)}` : ''}`);
      tell(name);
      return null;
    };
    const until = st.timedOut[mode];
    if (until && Date.now() < until) return fail(new Error(TOO_SOON), 'setup_failed:start');
    if (until) delete st.timedOut[mode];
    st.phase = mode === 'unelevated' ? 'startingUnelevated' : 'startingElevated';
    st.errorCode = null;
    tell(name);
    const active = { mode, done: null };
    const ended = new Promise((resolve) => { active.done = resolve; });
    st.active = active;
    let s;
    let r;
    try {
      s = await api.server(name);
      r = await s.request('windowsSandbox/setupStart', { mode, cwd: cwd || null });
    } catch (e) { return fail(e, 'setup_failed:start'); }
    if (!r || r.started !== true) return fail(null, 'setup_failed:not_started');
    if (st.active !== active) return null;
    st.phase = mode === 'unelevated' ? 'waitingUnelevated' : 'waitingElevated';
    tell(name);
    const timer = setTimeout(() => {
      st.timedOut[mode] = Date.now() + RETRY_MS;
      active.done({ success: false, error: TIMED_OUT });
    }, Number.isFinite(ctx.windowsSandboxSetupMs) ? ctx.windowsSandboxSetupMs : SETUP_MS);
    const end = await ended;
    clearTimeout(timer);
    if (disposed) return null;
    if (end.success) { st.active = null; return mode; }
    return fail(end.error, 'setup_failed:native_completion');
  }

  /* The sandbox of channel `name` is ready now: the banner says so, then goes. Other channels are read again when they
     are next needed, since they may share its config.toml. */
  function ready(name) {
    const st = stateOf(name);
    Object.assign(st, { readiness: 'ready', readError: '', phase: 'idle', errorCode: null, success: true, shown: true });
    for (const [n, other] of states) if (n !== name && !other.reading && !PENDING.has(other.phase)) Object.assign(other, { readiness: null, readError: '' });
    if (st.successTimer) clearTimeout(st.successTimer);
    st.successTimer = setTimeout(() => {
      st.successTimer = null;
      if (!st.success) return;
      st.success = false;
      st.shown = false;
      tell(name);
    }, successMs());
    log(`channel ${name}: the sandbox is set up`);
    tell(name);
  }

  async function setup(o = {}) {
    const name = nameOf(o);
    const c = convOf(o);
    const st = stateOf(name);
    if (!applies() || st.unsupported || PENDING.has(st.phase) || st.active) return viewOf(name, c);
    if (st.successTimer) { clearTimeout(st.successTimer); st.successTimer = null; }
    st.shown = true;
    st.success = false;
    tell(name);
    await readRequirements(name);
    const cwd = c && typeof c.cwd === 'string' && c.cwd && c.cwd !== '/' ? c.cwd : null;
    if (requirementOf(st) === 'update') {
      if (!allows(st.allowed, 'elevated')) return viewOf(name, c);
      if (await run(name, 'elevated', false, cwd)) ready(name);
      return viewOf(name, c);
    }
    const up = allows(st.allowed, 'unelevated');
    const el = allows(st.allowed, 'elevated');
    const mode = up && (!el || st.phase === 'retryUnelevated' || st.phase === 'failed') ? 'unelevated' : el ? 'elevated' : null;
    if (!mode) return viewOf(name, c);
    const done = await run(name, mode, up, cwd);
    if (!done) return viewOf(name, c);
    try {
      const s = await api.server(name);
      await s.request('config/batchWrite', { edits: [{ keyPath: 'windows.sandbox', value: done, mergeStrategy: 'upsert' }], filePath: null, expectedVersion: null, reloadUserConfig: true });
    } catch (e) {
      st.phase = 'failed';
      st.errorCode = codeOf(e, 'config_write');
      log(`channel ${name}: writing windows.sandbox = ${done}: ${messageOf(e)}`);
      tell(name);
      return viewOf(name, c);
    }
    ready(name);
    return viewOf(name, c);
  }

  /* Wraps conversation `c`'s calls that start a turn, so that each waits for the readiness and for the conversation's
     permission choices, and is kept back while they say so (GATED). */
  function gate(c) {
    if (!c || c._windowsSandboxGated) return;
    c._windowsSandboxGated = true;
    for (const [method, how] of Object.entries(GATED)) {
      if (typeof c[method] !== 'function') continue;
      const call = c[method];
      c[method] = async (...args) => {
        let why = '';
        if (applies()) {
          const name = channelOf(c);
          try { await ensureReadiness(name); } catch (_) { /* said by the reading */ }
          if (typeof c._picksRead === 'function') await c._picksRead();
          tellConversation(c);
          why = blockNow(name, c);
        }
        if (!why) return call.apply(c, args);
        log(`conversation ${c.id}: ${method} kept back: ${why}`);
        if (how === 'refusal') return { type: 'turnEnd', turnId: '', reason: 'error', at: Date.now(), error: { kind: 'unavailable', message: why, windowsSandbox: true } };
        if (how === 'none') return null;
        throw new Error(why);
      };
    }
  }

  return {
    engine: {
      async windowsSandbox(o = {}) {
        const name = nameOf(o);
        const c = convOf(o);
        if (!applies()) return viewOf(name, c);
        const st = stateOf(name);
        if (o && o.fresh === true && st.readiness !== 'ready' && !PENDING.has(st.phase)) await readReadiness(name);
        else await ensureReadiness(name);
        tellConversation(c);
        if (viewOf(name, c).show) await readRequirements(name);
        return viewOf(name, c);
      },
      windowsSandboxSetup: setup,
      async windowsSandboxRetry(o = {}) {
        const name = nameOf(o);
        const st = stateOf(name);
        if (!applies()) return viewOf(name, convOf(o));
        if (st.readError || !known(st)) await readReadiness(name);
        else await readRequirements(name, { force: true });
        return viewOf(name, convOf(o));
      },
      windowsSandboxDismiss(o = {}) {
        const name = nameOf(o);
        const st = stateOf(name);
        if (st.successTimer) { clearTimeout(st.successTimer); st.successTimer = null; }
        st.success = false;
        st.shown = false;
        if (!PENDING.has(st.phase)) { st.phase = 'idle'; st.errorCode = null; }
        /* The view handed back while the requirements are being read says so; the page hears once that reading
           ends, even where it ends as the last one did. */
        if (st.reqReading) st.reqTell = true;
        tell(name);
        return viewOf(name, convOf(o));
      },
      onDidChangeWindowsSandbox(fn) {
        if (typeof fn !== 'function') return { dispose() {} };
        listeners.add(fn);
        return { dispose: () => { listeners.delete(fn); } };
      },
    },
    conversation(c) { gate(c); if (applies()) tellConversation(c); return {}; },
    onNotification(method, p, channel) {
      if (method !== 'windowsSandbox/setupCompleted' || !p || typeof p !== 'object') return;
      const name = typeof channel === 'string' && channel ? channel : api.pick().name;
      const st = stateOf(name);
      const mode = p.mode === 'unelevated' ? 'unelevated' : p.mode === 'elevated' ? 'elevated' : '';
      if (!st.active || st.active.mode !== mode) {
        if (mode) delete st.timedOut[mode];
        log(`channel ${name}: setupCompleted for ${mode || 'no'} setup under way`);
        return;
      }
      st.active.done({ success: p.success === true, error: typeof p.error === 'string' ? p.error : null });
    },
    dispose() {
      disposed = true;
      listeners.clear();
      for (const st of states.values()) {
        if (st.successTimer) clearTimeout(st.successTimer);
        if (st.active) st.active.done({ success: false, error: null });
      }
    },
  };
}

module.exports = { create, codeOf, readOnly, WORDS, SETUP_MS, RETRY_MS, SUCCESS_MS, TIMED_OUT };
