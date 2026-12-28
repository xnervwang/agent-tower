// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages Claude Code sends its client outside the conversation itself, read the way Claude Code's own panel reads
 * them. Used by mapper.js, conversation.js and account.js (Account & usage).
 *
 *   auth_status        The program is running the awsAuthRefresh command from its settings to sign in to AWS.
 *                      authStatusOf() keeps the command's output as it arrives, and its error. The panel shows both
 *                      over the message box while the command runs; after a failure it keeps showing the error until
 *                      the model streams again. While the command runs, the time limit for the program's initialize
 *                      response is paused (createStartClock()).
 *   rate_limit_event   The plan's usage windows changed. rateLimitOf() reads the window the program warns about. The
 *                      panel shows a warning over the message box when that window nears or reaches its limit, along
 *                      with the offers it makes at that point (more usage credits, or asking the admin through
 *                      adminAskRequest()). The event also carries the windows themselves (`unifiedWindows`, missing
 *                      from the Agent SDK's types). The panel's usage view follows them, and the editor keeps them,
 *                      together with the windows from get_usage (windowsOfUsage()), for the usage meter in its
 *                      session list (heldWindows()).
 *   system notification   An entry from the program's notification queue. The panel acts on three keys (noticeOf()):
 *                      the program undid a model pick, fast mode was refused because no usage credits are available,
 *                      or the hybrid connection changed. It ignores all other keys.
 *   system model_refusal_fallback   The model refused and the program reran the turn on a fallback model. refusalOf()
 *                      reads which messages it retracted (`retracted_message_uuids`), and refusalWords() builds the
 *                      text of the panel's band.
 *   system informational, tag prompt_caching_off or prompt_caching_partly_off   The program says that a variable such
 *                      as DISABLE_PROMPT_CACHING, or one for a model family such as DISABLE_PROMPT_CACHING_OPUS, turns
 *                      prompt caching off, for every model or for some (the second tag). The program decides it and
 *                      words it; cachingOffOf() reads the tag and the words. The panel shows them in a warning over
 *                      the message box, not as a line in the conversation, until the program ends. The program sends
 *                      it only to a process with the panel's entry point, which the engine's programs do not have, so
 *                      the engine words the same warning itself from the variables the program reads
 *                      (cachingOffFrom()), and the program's own words take its place when it sends them.
 *   result credential_expires_at   When the sign-in the program uses expires. expiresAtOf() reads it; the panel warns
 *                      over the message box in the last 3 days before a claude.ai sign-in expires, at the later of this
 *                      time and the loginExpiresAt of `claude auth status --json` (signInStatusOf()).
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { modelWords, servedWords, FLAGGED_WORDS } = require('./program-dialogs');

const NO_AUTH = Object.freeze({ state: '' });
/* How much auth_status output is kept: the last AUTH_LINES lines, each cut to LINE_MAX characters. */
const AUTH_LINES = 200;
const LINE_MAX = 4000;
/* The prefix of the line that reports a failed sign-in command, worded as in the panel's new design. A failed
   apiKeyHelper gets no prefix, because its error message already says what failed. */
const SIGN_IN_FAILED = 'Sign-in command failed: ';
const TROUBLESHOOTING = 'https://code.claude.com/docs/en/vs-code#troubleshooting';

const str = (v, max = LINE_MAX) => (typeof v === 'string' ? v.slice(0, max) : '');
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/*
 * The sign-in command's state after message `msg`, given the state before it in `prev` (NO_AUTH before the first).
 * While the program reports that it is signing in, the state is { state: 'running', output, error }, with the
 * command's lines in `output`. When the program reports that the command stopped with an error, the state is
 * { state: 'failed', error, source }, where `source` is the program's error_source ('apiKeyHelper' when that helper
 * failed). The state goes back to NO_AUTH when the command stops without an error. After a failure it also goes back
 * when the model streams again (a stream_event), which is when Claude Code's panel clears the failure. Any other
 * message leaves `prev` unchanged.
 */
function authStatusOf(prev, msg) {
  const was = obj(prev) ? prev : NO_AUTH;
  if (!msg || typeof msg !== 'object') return was;
  if (msg.type === 'auth_status') {
    const error = str(msg.error).trim();
    if (msg.isAuthenticating === true) {
      const lines = Array.isArray(msg.output) ? msg.output.filter((l) => typeof l === 'string').map((l) => l.slice(0, LINE_MAX)) : [];
      return { state: 'running', output: lines.slice(-AUTH_LINES), error };
    }
    return error ? { state: 'failed', error, source: str(msg.error_source, 60) } : NO_AUTH;
  }
  if (msg.type === 'stream_event' && was.state === 'failed') return NO_AUTH;
  return was;
}
/* Whether two states are equal. The page is told only when the state changes. */
const sameAuth = (a, b) => JSON.stringify(a || NO_AUTH) === JSON.stringify(b || NO_AUTH);

/*
 * Limits how long the program may take to answer initialize, the way Claude Code's extension does. The clock counts
 * down `limitMs`, but it pauses while the program reports that it is signing in (signingIn(true)). The pauses add up
 * to at most `graceMs`; after that the clock runs no matter what the program reports. onExpire() is called when the
 * counted time runs out. Call stop() once the answer arrives or the program exits.
 */
function createStartClock({ limitMs, graceMs, onExpire, timers = { setTimeout, clearTimeout }, now = Date.now }) {
  let left = limitMs, free = graceMs, counting = true, done = false, since = now(), timer = null;
  const clear = () => { if (timer !== null) timers.clearTimeout(timer); timer = null; };
  const expire = () => { if (done) return; done = true; timer = null; try { onExpire(); } catch (_) { /* the caller's own */ } };
  const countAgain = () => {
    if (done || counting) return;
    free = Math.max(0, free - (now() - since));
    counting = true;
    arm();
  };
  function arm() {
    clear();
    since = now();
    timer = counting ? timers.setTimeout(expire, Math.max(0, left)) : timers.setTimeout(() => { timer = null; countAgain(); }, Math.max(0, free));
  }
  arm();
  return {
    signingIn(on) {
      if (done) return;
      if (on && counting && free > 0) { left = Math.max(0, left - (now() - since)); counting = false; arm(); }
      else if (!on) countAgain();
    },
    stop() { done = true; clear(); },
    /* How long has not been counted so far, for checks. */
    get uncounted() { return graceMs - free + (counting || done ? 0 : now() - since); },
  };
}

const LIMIT_STATUSES = Object.freeze(['allowed', 'allowed_warning', 'rejected']);
const LIMIT_TYPES = Object.freeze(['five_hour', 'seven_day', 'seven_day_opus', 'seven_day_sonnet', 'seven_day_overage_included', 'overage']);
/* The windows the panel's usage view follows (unifiedWindows), in its order. */
const WINDOWS = Object.freeze(['five_hour', 'seven_day', 'seven_day_overage_included']);

/* Reads the usage windows of a rate_limit_event ({ five_hour, seven_day, seven_day_overage_included, meter }). Each
   window is { utilization, resetsAt? } as the program sends it: utilization is a fraction and resetsAt is in epoch
   seconds. A window the program reports as gone is null, and the result is null when the event has no windows.
   `meter.warning` is the percentage at which the panel shows a window as close to its limit. */
function windowsOf(w) {
  if (!obj(w)) return null;
  const out = {};
  for (const k of WINDOWS) {
    const v = w[k];
    if (v === null) out[k] = null;
    else if (obj(v) && finite(v.utilization)) out[k] = { utilization: v.utilization, ...(finite(v.resetsAt) ? { resetsAt: v.resetsAt } : {}) };
  }
  if (obj(w.meter) && finite(w.meter.warning)) out.meter = { warning: w.meter.warning };
  return Object.keys(out).length ? out : null;
}

/* The program's text with its bidirectional control characters written out as \uXXXX escapes, as Claude Code's
   panel shows them. Left in, they could reorder the banner text around them. */
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const plainWords = (v, max) => str(v, max).replace(BIDI, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

/* Reads the usage credit offer (usageCreditOffer) of a window that reached its limit as { kind, label }. `label` is
   the text the banner shows before Get more usage. Returns null when there is no offer. */
function creditOfferOf(o) {
  if (!obj(o)) return null;
  const label = plainWords(o.label, 200).trim();
  const kind = typeof o.kind === 'string' ? o.kind.slice(0, 60) : '';
  return label || kind ? { kind, label } : null;
}

/* Reads the offer to ask the organization's admin for more usage (adminRequestOffer) of a window that reached its
   limit, as { state, label, doneLabel, confirm, confirmPrompt, lastFileFailed, revision }.
   `state` is 'can_ask', 'sending', 'sent' or 'pending'. Returns null when there is no offer. */
function adminOfferOf(o) {
  if (!obj(o)) return null;
  const out = { state: typeof o.state === 'string' ? o.state.slice(0, 40) : '' };
  for (const k of ['label', 'doneLabel', 'confirmPrompt']) if (typeof o[k] === 'string') out[k] = plainWords(o[k], 300);
  for (const k of ['confirm', 'lastFileFailed']) if (typeof o[k] === 'boolean') out[k] = o[k];
  if (finite(o.revision)) out.revision = o.revision;
  else if (typeof o.revision === 'string') out.revision = o.revision.slice(0, 80);
  return out;
}

/*
 * Reads a rate_limit_event as { info, windows }, or returns null for any other message. `info` holds the fields of
 * rate_limit_info that the panel's banner uses: status, rateLimitType, resetsAt and utilization, the overage and grace
 * fields, and, when a window has reached its limit, the usage credit offer and the offer to ask the admin. `windows`
 * is the result of windowsOf() for its unifiedWindows.
 */
function rateLimitOf(msg) {
  if (!msg || msg.type !== 'rate_limit_event' || !obj(msg.rate_limit_info)) return null;
  const r = msg.rate_limit_info;
  if (!LIMIT_STATUSES.includes(r.status)) return null;
  const info = { status: r.status };
  if (LIMIT_TYPES.includes(r.rateLimitType)) info.rateLimitType = r.rateLimitType;
  for (const k of ['resetsAt', 'utilization', 'surpassedThreshold', 'overageResetsAt']) if (finite(r[k])) info[k] = r[k];
  if (LIMIT_STATUSES.includes(r.overageStatus)) info.overageStatus = r.overageStatus;
  for (const k of ['overageEnabled', 'isUsingOverage', 'overageInUse', 'rateLimitGraceActive', 'dailyCapPaused']) if (typeof r[k] === 'boolean') info[k] = r[k];
  for (const k of ['overageDisabledReason', 'errorCode']) if (typeof r[k] === 'string' && r[k]) info[k] = r[k].slice(0, 80);
  if (r.status === 'rejected') {
    const credit = creditOfferOf(r.usageCreditOffer);
    if (credit) info.usageCreditOffer = credit;
    const admin = adminOfferOf(r.adminRequestOffer);
    if (admin) info.adminRequestOffer = admin;
  }
  return { info, windows: windowsOf(r.unifiedWindows) };
}

/* Asks the organization's admin for more usage, in the form Claude Code's panel uses: an admin_limit_request
   notification from the editor's MCP server (ide-tools.js). The program receives it the way the
   Agent SDK passes on a message an MCP server sends unprompted: as an mcp_message control request that gets no reply.
   The program's next rate_limit_event reports where the request stands. */
const ADMIN_ASK = Object.freeze({ server: require('./ide-tools').SERVER, method: 'admin_limit_request' });
const adminAskRequest = (id) => ({ type: 'control_request', request_id: String(id),
  request: { subtype: 'mcp_message', server_name: ADMIN_ASK.server, message: { jsonrpc: '2.0', method: ADMIN_ASK.method, params: {} } } });

/* The warning Claude Code's panel shows once per session when the program reports that usage credits are in use
   while the session runs on a Fable model. */
const FABLE_CREDITS = 'Now using usage credits for Fable';
const onFable = (model) => /fable/i.test(String(model || ''));

/*
 * Merges `windows` (from windowsOf()) into get_usage's `rate_limits` ({ five_hour: { utilization, resets_at }, ... },
 * with utilization in percent and resets_at an ISO time). Claude Code's panel merges each event into the windows it
 * holds by the same rules. A window the event reports as gone is removed, and a window the event omits is kept. A
 * window without a reset time does not replace one that has a reset time. The event's warning percentage replaces
 * `meter`, because the panel's Account and usage dialog grades the windows by it. Returns the same object when
 * nothing changes.
 */
function withWindows(limits, windows) {
  if (!obj(windows)) return limits;
  const out = obj(limits) ? { ...limits } : {};
  let changed = false;
  for (const k of WINDOWS) {
    if (!(k in windows)) continue;
    const w = windows[k];
    if (w === null) { if (k in out) { delete out[k]; changed = true; } continue; }
    if (!finite(w.resetsAt) && obj(out[k]) && typeof out[k].resets_at === 'string' && out[k].resets_at) continue;
    out[k] = { ...(obj(out[k]) ? out[k] : {}), utilization: Math.round(w.utilization * 1e4) / 100, ...(finite(w.resetsAt) ? { resets_at: new Date(w.resetsAt * 1000).toISOString() } : {}) };
    changed = true;
  }
  if (obj(windows.meter) && finite(windows.meter.warning) && !(obj(out.meter) && out.meter.warning === windows.meter.warning)) {
    out.meter = { ...(obj(out.meter) ? out.meter : {}), warning: windows.meter.warning };
    changed = true;
  }
  return changed ? out : limits;
}

/*
 * The usage windows kept for the whole editor. Claude Code's extension keeps the same windows for the usage meter in
 * its session list. Merges `windows` (from windowsOf() or windowsOfUsage()) into `held` (null when nothing is kept
 * yet) by the same window rules as withWindows(), and the `meter` in `windows` replaces the stored meter. Returns null
 * once no window is left, and the same object when nothing changes.
 */
function heldWindows(held, windows) {
  if (!obj(windows)) return held;
  const out = obj(held) ? { ...held } : {};
  let changed = false;
  for (const k of WINDOWS) {
    if (!(k in windows)) continue;
    const w = windows[k];
    if (w === null) { if (k in out) { delete out[k]; changed = true; } continue; }
    if (!obj(w) || !finite(w.utilization) || (!finite(w.resetsAt) && obj(out[k]) && finite(out[k].resetsAt))) continue;
    out[k] = { utilization: w.utilization, ...(finite(w.resetsAt) ? { resetsAt: w.resetsAt } : {}) };
    changed = true;
  }
  if (obj(windows.meter) && finite(windows.meter.warning) && !(obj(out.meter) && out.meter.warning === windows.meter.warning)) {
    out.meter = { warning: windows.meter.warning };
    changed = true;
  }
  if (!changed) return held;
  return Object.keys(out).some((k) => k !== 'meter') ? out : null;
}

/* Converts one window of get_usage's `rate_limits` ({ utilization, resets_at }, utilization in percent, resets_at an
   ISO time or null) to the form a rate_limit_event uses ({ utilization, resetsAt? }). Returns undefined when there is
   no window or it has already reset. */
function usageWindowOf(w, now) {
  if (!obj(w) || !finite(w.utilization)) return undefined;
  if (w.resets_at === null) return { utilization: w.utilization / 100 };
  const at = Date.parse(typeof w.resets_at === 'string' ? w.resets_at : '');
  if (!Number.isFinite(at) || at <= now) return undefined;
  return { utilization: w.utilization / 100, resetsAt: Math.round(at / 1000) };
}

/* Converts get_usage's `rate_limits` to the shape windowsOf() returns, as Claude Code's extension does before passing
   each get_usage answer to its usage meter. The result has the 5-hour and weekly windows, plus the model's own window
   (the Fable limit) when the plan has exactly one. Returns null when there are no windows. */
function windowsOfUsage(limits, now = Date.now()) {
  if (!obj(limits)) return null;
  const week = usageWindowOf(limits.seven_day, now);
  const five = limits.five_hour === null && week ? null : usageWindowOf(limits.five_hour, now);
  let model;
  if (Array.isArray(limits.model_scoped)) {
    if (!limits.model_scoped.length) model = null;
    else if (limits.model_scoped.length === 1) model = usageWindowOf(limits.model_scoped[0], now);
  }
  if (five === undefined && !week && model === undefined) return null;
  return { ...(five !== undefined ? { five_hour: five } : {}), ...(week ? { seven_day: week } : {}), ...(model !== undefined ? { seven_day_overage_included: model } : {}),
    ...(obj(limits.meter) && finite(limits.meter.warning) ? { meter: { warning: limits.meter.warning } } : {}) };
}

/* The notification keys that Claude Code's panel acts on. */
const NOTICE_KEYS = Object.freeze({ pickUndone: 'model-pick-undone', fastOff: 'fast-mode-overage-rejected', hybrid: 'hybrid-connection-changed' });
const KEYS = new Set(Object.values(NOTICE_KEYS));

/* Reads a system notification with one of NOTICE_KEYS as { key, text, id }. Returns null for any other message. */
function noticeOf(msg) {
  if (!msg || msg.type !== 'system' || msg.subtype !== 'notification' || !KEYS.has(msg.key)) return null;
  return { key: msg.key, text: str(msg.text, 2000).trim(), id: str(msg.uuid, 200) };
}

/* The tags of the informational messages that say prompt caching is off: for every model, and for some. */
const CACHING_OFF_TAGS = Object.freeze(['prompt_caching_off', 'prompt_caching_partly_off']);
/* Reads such a message as { tag, text }, its words with their bidirectional controls written out, as the panel's
   warning shows them; null for any other message and for one without words. */
function cachingOffOf(msg) {
  if (!msg || msg.type !== 'system' || msg.subtype !== 'informational' || !CACHING_OFF_TAGS.includes(msg.tag)) return null;
  const text = plainWords(msg.content, 2000).trim();
  return text ? { tag: msg.tag, text } : null;
}

/* The variables that turn prompt caching off, as the program reads them: for every model, then for each model family. */
const CACHING_VARS = Object.freeze(['DISABLE_PROMPT_CACHING', 'DISABLE_PROMPT_CACHING_OPUS', 'DISABLE_PROMPT_CACHING_SONNET', 'DISABLE_PROMPT_CACHING_HAIKU',
  'DISABLE_PROMPT_CACHING_FABLE', 'DISABLE_PROMPT_CACHING_MYTHOS']);
/* Whether a variable's value turns its switch on, as this engine takes it: 1, true, yes or on. */
const switchOn = (v) => typeof v === 'string' && ['1', 'true', 'yes', 'on'].includes(v.trim().toLowerCase());
/* Names in a sentence: "A", "A and B", "A, B and C". */
const namesWords = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '');
/*
 * The warning that prompt caching is off, from `valueOf(name)`, the value the program gets for a variable (undefined
 * for none): { tag, text, names } with the names of the variables that are on, the tag prompt_caching_off when
 * DISABLE_PROMPT_CACHING is one of them and prompt_caching_partly_off when only a model family's are; null when none
 * is. For every model the words are the program's: "Prompt caching is off, so requests can be slower and cost more.
 * If that isn't intended, remove <names> from your settings or environment, then restart your editor." For a model
 * family's, the program's words have " for some models" in them, and here it follows "off", as this engine words it.
 */
function cachingOffFrom(valueOf) {
  const names = CACHING_VARS.filter((n) => { try { return switchOn(valueOf(n)); } catch (_) { return false; } });
  if (!names.length) return null;
  const all = names.includes(CACHING_VARS[0]);
  const text = `Prompt caching is off${all ? '' : ' for some models'}, so requests can be slower and cost more. If that isn't intended, remove ${namesWords(names)} from your settings or environment, then restart your editor.`;
  return { tag: all ? 'prompt_caching_off' : 'prompt_caching_partly_off', text, names };
}

/* What `claude auth status --json` printed (`stdout`), as the panel reads it: { loggedIn, authMethod, apiProvider,
   loginExpiresAt }, loginExpiresAt '' when it gives no time; null for output that is not such an object. */
function signInStatusOf(stdout) {
  let d;
  try { d = JSON.parse(String(stdout || '')); } catch (_) { return null; }
  if (!obj(d)) return null;
  const at = typeof d.loginExpiresAt === 'string' ? d.loginExpiresAt.trim().slice(0, 64) : '';
  return { loggedIn: d.loggedIn === true, authMethod: str(d.authMethod, 60), apiProvider: str(d.apiProvider, 60), loginExpiresAt: Number.isFinite(Date.parse(at)) ? at : '' };
}

/* The time a result says the program's sign-in expires (credential_expires_at), as the program gives it; '' for a
   message of another kind, and for one whose time does not read as one. */
function expiresAtOf(msg) {
  if (!msg || msg.type !== 'result' || typeof msg.credential_expires_at !== 'string') return '';
  const at = msg.credential_expires_at.trim().slice(0, 64);
  return Number.isFinite(Date.parse(at)) ? at : '';
}

/* What Claude Code's panel says when the program refused fast mode because no usage credits are available. If fast
   mode was turned off, it shows the program's text followed by FAST_OFF_AFTER, or FAST_OFF when there is no text. If
   fast mode could not be turned off, it shows FAST_STILL_ON. */
const FAST_OFF_AFTER = 'Type /fast on in the message box to turn it back on once usage credits are available again.';
const FAST_OFF = 'Fast mode was turned off because usage credits are unavailable. Type /fast on in the message box to turn it back on once they are available again.';
const FAST_STILL_ON = 'Usage credits are unavailable, and fast mode may still be on. Type /fast off in the message box to turn it off.';
/* Builds the fast-mode-off message from the program's `text`. */
function fastOffWords(text) {
  const t = String(text || '').trim().replace(/\.$/, '');
  return t ? `${t}. ${FAST_OFF_AFTER}` : FAST_OFF;
}
/* The text of a hybrid connection change as the panel shows it. A space goes inside each Markdown link's "](" so that
   the notification shows the address as plain text. */
const hybridWords = (text) => String(text || '').replace(/\]\(/g, '] (');

/* Writes `fastMode: false` into the user settings in the Claude Code folder `config`. Claude Code's panel saves the
   same setting when the program refuses fast mode because credits are unavailable. Returns false when the settings
   file cannot be read or does not hold a JSON object. */
function writeFastModeOff(config) {
  const file = path.join(config, 'settings.json');
  let d = {};
  try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (!e || e.code !== 'ENOENT') return false; d = {}; }
  if (!obj(d)) return false;
  if (d.fastMode === false) return true;
  fs.mkdirSync(config, { recursive: true });
  writeAtomic(file, JSON.stringify({ ...d, fastMode: false }, null, 2) + '\n');
  return true;
}

/*
 * Reads a model_refusal_fallback message the way Claude Code's panel does, as { id, originalModel, fallbackModel,
 * content, category, explanation, servedNotice, retracted, scope }. `retracted` comes from retracted_message_uuids
 * and lists the messages to remove from the page. `scope` is 'local' when only the answer of a subagent or a side
 * question came from the fallback model, so the session keeps its model. Returns null for any other message, and for
 * one that lacks either model or its content.
 */
function refusalOf(msg) {
  if (!msg || msg.type !== 'system' || msg.subtype !== 'model_refusal_fallback') return null;
  if (typeof msg.original_model !== 'string' || typeof msg.fallback_model !== 'string' || !msg.original_model || !msg.fallback_model || typeof msg.content !== 'string') return null;
  const served = obj(msg.served_notice) && typeof msg.served_notice.text === 'string' ? {
    text: msg.served_notice.text.slice(0, 1000),
    ...(typeof msg.served_notice.learn_more_url === 'string' && /^https:\/\//.test(msg.served_notice.learn_more_url) ? { learnMoreUrl: msg.served_notice.learn_more_url.slice(0, 500) } : {}),
  } : null;
  const ids = Array.isArray(msg.retracted_message_uuids) ? msg.retracted_message_uuids : Array.isArray(msg.retractedMessageUuids) ? msg.retractedMessageUuids : [];
  return {
    id: str(msg.uuid, 200), originalModel: msg.original_model.slice(0, 200), fallbackModel: msg.fallback_model.slice(0, 200), content: msg.content.slice(0, 4000),
    category: typeof msg.api_refusal_category === 'string' ? msg.api_refusal_category.slice(0, 60) : '',
    explanation: typeof msg.api_refusal_explanation === 'string' ? msg.api_refusal_explanation.slice(0, 2000) : '',
    servedNotice: served, retracted: [...new Set(ids.filter((x) => typeof x === 'string' && x).map((x) => x.slice(0, 200)))].slice(0, 2000),
    scope: msg.scope === 'local' ? 'local' : 'session',
  };
}

/* What the panel's band calls a model whose name it does not know. */
const PREVIOUS = 'The previous model';
const bareId = (id) => String(id || '').toLowerCase().replace(/\[1m\]$/, '');
const familyOf = (id) => { const m = /(?:^|[^a-z])claude-([a-z]+)-\d/.exec(bareId(id)); return m ? m[1] : /^(opus|sonnet|haiku|fable)$/.exec(bareId(id)) ? bareId(id) : ''; };
const isFable = (id) => { const t = bareId(id); return t === 'fable' || t.includes('claude-fable-') || t.includes('fable-v'); };
const isOpus55 = (id) => /(?:^|[^a-z])claude-opus-5[-.]5(?![\d])/.test(bareId(id));
/* The message the panel shows the first time a model family's safeguards flag a session. */
const FIRST_TIME = Object.freeze({
  cyber: (m, on) => `You may be seeing this for the first time${on}: ${m} is more capable and has stronger safeguards as a result, which can sometimes flag non-cybersecurity work. We're improving these safeguards to reduce the amount of incorrectly flagged messages.`,
  bio: (m, on) => `You may be seeing this for the first time${on}: ${m} is more capable and has stronger safeguards as a result, which can sometimes flag biology-research-adjacent work. We're improving these safeguards to reduce the amount of incorrectly flagged messages.`,
  frontier_llm: (m, on) => `You may be seeing this for the first time${on}: ${m} is more capable and has stronger safeguards as a result. We're improving these safeguards to reduce the amount of incorrectly flagged messages.`,
});
const SONNET = Object.freeze({ categories: ['cyber'], recovery: ['frontier_llm'], on: ' on a Sonnet model' });
const familyRule = (id) => (familyOf(id) === 'sonnet' ? SONNET : null);
/* The first-time message for model `name` (`id`) and refusal `category`, or null. */
function firstTime(name, id, category) {
  const rule = familyRule(id);
  if (name === PREVIOUS || !category || isFable(id) || !(isOpus55(id) || rule) || (rule && !rule.categories.includes(category)) || !FIRST_TIME[category]) return null;
  return FIRST_TIME[category](name, rule ? rule.on : '');
}

/*
 * Builds the text of the band over the message box for refusal `r` (from refusalOf()), worded as in Claude Code's
 * panel. Model names come from `models`, the model list in the program's initialize response. Returns
 * { headline, why }: `headline` is "Switched to <fallback>", and `why` is the text the band's Why? opens.
 */
function refusalWords(r, models = []) {
  const name = modelWords(r.originalModel, models) || PREVIOUS;
  const fallback = modelWords(r.fallbackModel, models) || PREVIOUS;
  const served = servedWords(r.servedNotice, name);
  const first = firstTime(name, r.originalModel, r.category);
  const lead = served || (first ? `${name}'s safeguards flagged this session. ${first}`
    : `${name}'s safeguards flagged this message. ${FLAGGED_WORDS[r.category] || 'This sometimes happens with safe, normal conversations.'}`);
  const rule = familyRule(r.originalModel);
  const switched = fallback !== PREVIOUS && fallback !== name
    && (first !== null || (name !== PREVIOUS && !!r.category && !isFable(r.originalModel) && !!rule && rule.recovery.includes(r.category)));
  const tail = switched ? `${fallback} is answering instead, or you can edit and retry with ${name}.` : 'You can continue with a different model.';
  return { headline: `Switched to ${fallback}`, why: `${lead} ${tail}` };
}

module.exports = { NO_AUTH, SIGN_IN_FAILED, TROUBLESHOOTING, authStatusOf, sameAuth, createStartClock, rateLimitOf, windowsOf, withWindows, heldWindows, windowsOfUsage, WINDOWS, LIMIT_TYPES,
  creditOfferOf, adminOfferOf, ADMIN_ASK, adminAskRequest, FABLE_CREDITS, onFable, NOTICE_KEYS, noticeOf, CACHING_OFF_TAGS, cachingOffOf, CACHING_VARS, cachingOffFrom, signInStatusOf, expiresAtOf, FAST_OFF_AFTER, FAST_OFF, FAST_STILL_ON, fastOffWords, hybridWords, writeFastModeOff, refusalOf, refusalWords };
