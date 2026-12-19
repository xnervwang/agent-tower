// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code tells its client beside the conversation, read as Claude Code's own panel reads it, for the mapper
 * (mapper.js), the conversation (conversation.js) and Account & usage (account.js):
 *
 *   auth_status        the program runs the awsAuthRefresh command of its settings to sign in to AWS: the command's
 *                      output as it comes and its error (authStatusOf()); the panel shows them over the message box
 *                      while the command runs and, once it failed, the error until the model next streams. While it
 *                      runs, the time the program has to answer initialize does not count (createStartClock()).
 *   rate_limit_event   the plan's usage windows changed: the window the program warns of (rateLimitOf()), which the
 *                      panel words over the message box as one nears or reaches its limit, with the offers it makes
 *                      then (more usage credits, asking the admin, adminAskRequest()), and the windows themselves
 *                      (`unifiedWindows`, not in the Agent SDK's types), which the panel's usage view follows and the
 *                      editor holds for its session list's usage meter (heldWindows()), with those of get_usage
 *                      (windowsOfUsage()).
 *   system notification   a notice of the program's notification queue, of which the panel acts on three keys
 *                      (noticeOf()): a model pick the program undid, fast mode refused for want of usage credits, and a
 *                      change of the hybrid connection; it leaves the others alone.
 *   system model_refusal_fallback   the model refused, and the program ran the turn again on a fallback model: what it
 *                      took back (`retracted_message_uuids`) and the words the panel's band says it with
 *                      (refusalOf(), refusalWords()).
 */
const fs = require('fs');
const path = require('path');
const { writeAtomic } = require('../../files');
const { modelWords, servedWords, FLAGGED_WORDS } = require('./program-dialogs');

const NO_AUTH = Object.freeze({ state: '' });
/* The most of an auth_status's output kept: its last lines, each cut. */
const AUTH_LINES = 200;
const LINE_MAX = 4000;
/* The first words of the line that says the sign-in command failed, as the panel's new look words it; none for an
   apiKeyHelper's failure, whose error says it all. */
const SIGN_IN_FAILED = 'Sign-in command failed: ';
const TROUBLESHOOTING = 'https://code.claude.com/docs/en/vs-code#troubleshooting';

const str = (v, max = LINE_MAX) => (typeof v === 'string' ? v.slice(0, max) : '');
const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

/*
 * The state of the sign-in command after message `msg`, from `prev` (NO_AUTH before any): { state: 'running', output,
 * error } while the program says it signs in, `output` its lines; { state: 'failed', error, source } once it said it
 * stopped with an error (`source` the program's error_source: 'apiKeyHelper' for that helper's); NO_AUTH once it stopped
 * without one, and after a failure once the model streams again (a stream_event), as Claude Code's panel takes the
 * failure away. Any other message leaves `prev` as it is.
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
/* Whether two states say the same (the page is told only of a change). */
const sameAuth = (a, b) => JSON.stringify(a || NO_AUTH) === JSON.stringify(b || NO_AUTH);

/*
 * The clock of the program's answer to initialize, as Claude Code's extension keeps it: `limitMs` counted, which is
 * not counted while the program says it signs in (signingIn(true)), up to `graceMs` in all; past that it counts again
 * whatever the program says. onExpire() once the counted time has run out; stop() once the answer came or the program
 * went.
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

/* The usage windows a rate_limit_event carries ({ five_hour, seven_day, seven_day_overage_included, meter }), each
   { utilization, resetsAt? } as the program gives them (utilization a fraction, resetsAt epoch seconds), null for one
   the program says is gone; null when it carries none. `meter.warning` is the share, in percent, from which the panel
   calls a window near its limit. */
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

/* The program's words with their bidirectional controls written out as escapes, as Claude Code's panel shows them, so
   that none can reorder what the banner says around it. */
const BIDI = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const plainWords = (v, max) => str(v, max).replace(BIDI, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`);

/* The usage credit offer of a window that reached its limit (usageCreditOffer): { kind, label }, `label` what the
   banner shows before Get more usage; null for none. */
function creditOfferOf(o) {
  if (!obj(o)) return null;
  const label = plainWords(o.label, 200).trim();
  const kind = typeof o.kind === 'string' ? o.kind.slice(0, 60) : '';
  return label || kind ? { kind, label } : null;
}

/* The offer to ask the organization's admin for more usage of a window that reached its limit (adminRequestOffer):
   { state, label, doneLabel, confirm, confirmPrompt, lastFileFailed, revision }, as the program gives them, `state`
   'can_ask', 'sending', 'sent' or 'pending'; null for none. */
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
 * What a rate_limit_event says, { info, windows }, or null for any other message: `info` the fields of its
 * rate_limit_info the panel's banner reads (status, rateLimitType, resetsAt and utilization, the overage and grace
 * fields, and for a window that reached its limit the usage credit offer and the offer to ask the admin), and
 * `windows` windowsOf() its unifiedWindows.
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

/* What asks the organization's admin for more usage, as Claude Code's panel asks it: a notification of method
   admin_limit_request from the editor's MCP server (ide-tools.js), which reaches the program as the Agent SDK sends a
   server's own message, a control request mcp_message that it does not wait on. The program's next rate_limit_event
   says how the request stands. */
const ADMIN_ASK = Object.freeze({ server: require('./ide-tools').SERVER, method: 'admin_limit_request' });
const adminAskRequest = (id) => ({ type: 'control_request', request_id: String(id),
  request: { subtype: 'mcp_message', server_name: ADMIN_ASK.server, message: { jsonrpc: '2.0', method: ADMIN_ASK.method, params: {} } } });

/* What Claude Code's panel says in a warning notification, once for a session, when usage credits start paying for
   Fable: the program says credits are in use while the session runs on a Fable model. */
const FABLE_CREDITS = 'Now using usage credits for Fable';
const onFable = (model) => /fable/i.test(String(model || ''));

/*
 * get_usage's `rate_limits` ({ five_hour: { utilization, resets_at }, ... }, utilization in percent, resets_at an ISO
 * time) with the windows `windows` (windowsOf()) put in, as Claude Code's panel merges each event's into those it
 * holds: a window the event says is gone leaves, one it leaves out stays, and one it gives without a reset time does
 * not replace one that has one. The event's warning share replaces the `meter` they have, as the panel's Account and
 * usage dialog grades the windows it holds by it. The same object when nothing changes.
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
 * The usage windows held for the whole editor, as Claude Code's extension holds them for its session list's usage
 * meter: `held` (null for none) with the windows `windows` (windowsOf() or windowsOfUsage()) put in. A window they say
 * is gone leaves, one they leave out stays, and one given without a reset time does not replace one that has one; their
 * `meter` replaces the one held. null once no window is left; the same object when nothing changes.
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

/* One window of get_usage's `rate_limits` ({ utilization, resets_at }, utilization in percent, resets_at an ISO time or
   null) as a rate_limit_event gives it ({ utilization, resetsAt? }); undefined for none, or for one already reset. */
function usageWindowOf(w, now) {
  if (!obj(w) || !finite(w.utilization)) return undefined;
  if (w.resets_at === null) return { utilization: w.utilization / 100 };
  const at = Date.parse(typeof w.resets_at === 'string' ? w.resets_at : '');
  if (!Number.isFinite(at) || at <= now) return undefined;
  return { utilization: w.utilization / 100, resetsAt: Math.round(at / 1000) };
}

/* The usage windows of get_usage's `rate_limits` in the shape of windowsOf(), as Claude Code's extension passes each
   get_usage answer's on to its usage meter: the 5-hour and weekly windows, and a model's own window (the Fable limit)
   when the plan has exactly one; null when it gives none. */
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

/* The keys of the program's notifications that Claude Code's panel acts on. */
const NOTICE_KEYS = Object.freeze({ pickUndone: 'model-pick-undone', fastOff: 'fast-mode-overage-rejected', hybrid: 'hybrid-connection-changed' });
const KEYS = new Set(Object.values(NOTICE_KEYS));

/* A system notification of one of NOTICE_KEYS: { key, text, id }; null for any other message, and for a key the panel
   leaves alone. */
function noticeOf(msg) {
  if (!msg || msg.type !== 'system' || msg.subtype !== 'notification' || !KEYS.has(msg.key)) return null;
  return { key: msg.key, text: str(msg.text, 2000).trim(), id: str(msg.uuid, 200) };
}

/* What Claude Code's panel says when the program refused fast mode for want of usage credits: once fast mode is off,
   the program's words then FAST_OFF_AFTER (FAST_OFF without words); when it could not be turned off, FAST_STILL_ON. */
const FAST_OFF_AFTER = 'Type /fast on in the message box to turn it back on once usage credits are available again.';
const FAST_OFF = 'Fast mode was turned off because usage credits are unavailable. Type /fast on in the message box to turn it back on once they are available again.';
const FAST_STILL_ON = 'Usage credits are unavailable, and fast mode may still be on. Type /fast off in the message box to turn it off.';
/* The words of a fast mode turned off for want of credits, from the program's `text`. */
function fastOffWords(text) {
  const t = String(text || '').trim().replace(/\.$/, '');
  return t ? `${t}. ${FAST_OFF_AFTER}` : FAST_OFF;
}
/* The words of a hybrid connection's change, a Markdown link's "](" spaced so that the notification reads its address
   as plain words, as the panel shows them. */
const hybridWords = (text) => String(text || '').replace(/\]\(/g, '] (');

/* Writes `fastMode: false` into the user settings of the Claude Code folder `config`, as Claude Code's panel saves it
   when the program refused fast mode for want of credits; false when the file is not one to write. */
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
 * A model_refusal_fallback message, as Claude Code's panel takes one: { id, originalModel, fallbackModel, content,
 * category, explanation, servedNotice, retracted, scope }, `retracted` its retracted_message_uuids (the messages to take
 * off the page), `scope` 'local' when only a subagent's or a side question's answer came from the fallback model and
 * the session's model stays; null for any other message, or one without its two models and words.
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

/* The model names the panel's band says "the model" by when it knows no other. */
const PREVIOUS = 'The previous model';
const bareId = (id) => String(id || '').toLowerCase().replace(/\[1m\]$/, '');
const familyOf = (id) => { const m = /(?:^|[^a-z])claude-([a-z]+)-\d/.exec(bareId(id)); return m ? m[1] : /^(opus|sonnet|haiku|fable)$/.exec(bareId(id)) ? bareId(id) : ''; };
const isFable = (id) => { const t = bareId(id); return t === 'fable' || t.includes('claude-fable-') || t.includes('fable-v'); };
const isOpus55 = (id) => /(?:^|[^a-z])claude-opus-5[-.]5(?![\d])/.test(bareId(id));
/* What the panel says of a model family's safeguards the first time they flag a session there. */
const FIRST_TIME = Object.freeze({
  cyber: (m, on) => `You may be seeing this for the first time${on}: ${m} is more capable and has stronger safeguards as a result, which can sometimes flag non-cybersecurity work. We're improving these safeguards to reduce the amount of incorrectly flagged messages.`,
  bio: (m, on) => `You may be seeing this for the first time${on}: ${m} is more capable and has stronger safeguards as a result, which can sometimes flag biology-research-adjacent work. We're improving these safeguards to reduce the amount of incorrectly flagged messages.`,
  frontier_llm: (m, on) => `You may be seeing this for the first time${on}: ${m} is more capable and has stronger safeguards as a result. We're improving these safeguards to reduce the amount of incorrectly flagged messages.`,
});
const SONNET = Object.freeze({ categories: ['cyber'], recovery: ['frontier_llm'], on: ' on a Sonnet model' });
const familyRule = (id) => (familyOf(id) === 'sonnet' ? SONNET : null);
/* The first-time words for model `name` (`id`) in `category`, or null. */
function firstTime(name, id, category) {
  const rule = familyRule(id);
  if (name === PREVIOUS || !category || isFable(id) || !(isOpus55(id) || rule) || (rule && !rule.categories.includes(category)) || !FIRST_TIME[category]) return null;
  return FIRST_TIME[category](name, rule ? rule.on : '');
}

/*
 * The words of the band over the message box for refusal `r` (refusalOf()), the models named by `models` (the
 * program's answer to initialize): { headline, why }, `headline` "Switched to <fallback>" and `why` what its Why? opens
 * to, as Claude Code's panel words them.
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
  creditOfferOf, adminOfferOf, ADMIN_ASK, adminAskRequest, FABLE_CREDITS, onFable, NOTICE_KEYS, noticeOf, FAST_OFF_AFTER, FAST_OFF, FAST_STILL_ON, fastOffWords, hybridWords, writeFastModeOff, refusalOf, refusalWords };
