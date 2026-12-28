// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The notices a Claude Code page shows over its message box when the program reports something outside the
 * conversation, drawn as the Claude Code panel's new look shows them, from the Claude Code engine's events
 * (src/engines/claude/program-notes.js) as the host passes them on (chat/src/host/claude-extras.js):
 *
 *   - the sign-in command the program runs (awsAuthRefresh), claudeAuth { status }: a box over the message box with a
 *     spinner, "Authenticating…", the command's output as it comes and its error with Troubleshooting, from 300 ms
 *     after the program reports the command started until it reports it stopped; one that stopped with an error leaves
 *     a box that says "Sign-in command failed: <error>" until the model streams again;
 *   - a usage window near or at its limit, claudeLimit { info, windows, signIn, plan, busy, closed }: a banner on top
 *     of the message box (createLimit(), limitView()), "You've used 82% of your 5-hour limit · resets at 3:00 PM · View
 *     usage" in a warning tint. On a claude.ai plan that its usage credits do not cover, the banner has Get more usage,
 *     after the label of a credit offer the program makes; a window reached where the organization's admin can give
 *     more has the program's offer to ask them (Request more, its confirmation step and the request's status); a grace
 *     period the program grants at the limit says so ("Usage limit reached · wrapping up") with Learn more. × (Dismiss
 *     warning) keeps that warning away until the window, its state or its reset time changes, and a warning of the
 *     plan's windows closed here stays away in the account's other conversations too (`closed`, the host's record); it
 *     goes once the program says the window is allowed again, or the windows say it was reset well after that time. A
 *     window reached that resets while the conversation is quiet turns into "Your 5-hour limit has reset" in the quiet
 *     tint; a Fable limit warning that came while Fable was picked is held back while another model is picked;
 *   - the model refused and the program answers on a fallback model, claudeRefusal { id, headline, why }: a band on top
 *     of the message box, "Switched to <model>" with Why?, which opens the band's explanation, and ×; the next message
 *     sent, a model picked and × take it away, and it waits, unseen, while the usage banner shows;
 *   - the sign-in expires within 3 days, claudeSignInExpiry { at, signIn, promptOff }: a warning on top of the message
 *     box, above the others, "Your sign-in expires within 2 days · Sign in again" (the days rounded up, so the last day
 *     says 1 day), for a claude.ai sign-in while the prompt to sign in is not turned off; Sign in again shows the
 *     sign-in page (deps.signInAgain), and × (Dismiss warning) keeps it away for the rest of the day (the page's storage
 *     under EXPIRY_KEY, as the panel keeps it);
 *   - a variable turns prompt caching off, claudeCachingOff { tag, text, closed }: a warning on top of the message box,
 *     under the sign-in's, with its words (the engine's, or the program's where it said so) and × (Don't show again),
 *     which keeps the warning of that tag away for good (the page's storage under CACHING_KEY and the tag, as the panel
 *     keeps it, and `closed`, the host's record);
 *     a message with no tag, as when the next program starts, takes it away.
 *
 * Messages in: claudeAuth, claudeLimit, claudeRefusal, claudeCachingOff, claudeSignInExpiry. Out, through deps: signInAgain
 * (Sign in again), openLink (Troubleshooting,
 * Get more usage, Learn more), openUsage (View usage, the Account and usage dialog), closeWarning (a warning to keep
 * closed for the account), askAdmin (the user accepted the offer to ask the admin) and closeNotice (a warning closed
 * for good, by its tag). The page loads it as window.ClaudeBanners,
 * after claude-extras.js, whose resetText says when a window resets; chat.js creates it for a Claude Code page only.
 */
(function (root, factory) {
  const node = typeof module === 'object' && module.exports;
  const api = factory(node ? require('./claude-extras.js') : root.ClaudeExtras);
  if (node) module.exports = api;
  else root.ClaudeBanners = api;
}(typeof self !== 'undefined' ? self : this, (Extras) => {
  const TYPES = Object.freeze(['claudeAuth', 'claudeLimit', 'claudeRefusal', 'claudeCachingOff', 'claudeSignInExpiry']);
  const WORDS = Object.freeze({
    authenticating: 'Authenticating\u2026',
    signInFailed: 'Sign-in command failed: ',
    troubleshooting: 'Troubleshooting',
    viewUsage: 'View usage',
    moreUsage: 'Get more usage',
    learnMore: 'Learn more',
    dismissWarning: 'Dismiss warning',
    dismiss: 'Dismiss',
    why: 'Why?',
    hide: 'Hide',
    paused: 'Usage is paused for your organization. For help, please contact support.',
    spendLimit: "You've hit your spend limit",
    sendRequest: 'Send request',
    cancel: 'Cancel',
    sending: 'Sending request\u2026',
    sendFailed: "Couldn't send your request",
    tryAgain: 'Try again',
    graceRunning: 'Usage limit reached \u00b7 wrapping up',
    graceCovered: 'Usage limit reached \u00b7 brief included wrap-up, then usage credits',
    graceStopped: 'Usage limit reached',
    dontShowAgain: 'Don\u2019t show again',
    signInAgain: 'Sign in again',
  });
  /* Where the page keeps the day the warning that the sign-in expires was closed on, as the panel keeps it. */
  const EXPIRY_KEY = 'claude-vscode-sign-in-expiry-dismissed-on';
  const DAY_MS = 86400000;
  /* The days left before `at` (epoch ms), rounded up, at `now`. */
  const daysLeft = (at, now) => Math.ceil((at - now) / DAY_MS);
  /* The warning that the sign-in expires, from `e` (claudeSignInExpiry: { at, signIn, promptOff }) at `now` (epoch ms),
     with `closedOn` the day it was closed on (Date#toDateString(), '' for none): { days, words, tooltip }, or null where
     the panel shows none: not 1 to 3 days left, not a claude.ai sign-in, the prompt to sign in turned off, or closed
     today. */
  function expiryView(e, now, closedOn = '') {
    const at = e && typeof e.at === 'string' ? Date.parse(e.at) : NaN;
    if (!Number.isFinite(at) || e.signIn !== 'claudeAi' || e.promptOff === true) return null;
    const days = daysLeft(at, now);
    if (days < 1 || days > 3 || closedOn === new Date(now).toDateString()) return null;
    return { days, words: `Your sign-in expires within ${days} ${days === 1 ? 'day' : 'days'}`, tooltip: WORDS.dismissWarning };
  }
  /* When expiryView() may next say something else for `e` at `now`: the next whole day of the time left, or the next
     midnight, which ends a closed day; undefined once the sign-in has expired. */
  function expiryNextAt(e, now) {
    const at = e && typeof e.at === 'string' ? Date.parse(e.at) : NaN;
    if (!Number.isFinite(at) || at <= now) return undefined;
    const days = daysLeft(at, now);
    const midnight = new Date(now);
    midnight.setHours(24, 0, 0, 0);
    return Math.min(at - (Math.min(days, 4) - 1) * DAY_MS, midnight.getTime());
  }
  /* Where the page keeps a closed warning that prompt caching is off, followed by its tag, as the panel keeps it. */
  const CACHING_KEY = 'claude-vscode-prompt-caching-off-dismissed:';
  const CACHING_TAGS = Object.freeze(['prompt_caching_off', 'prompt_caching_partly_off']);
  /* The warning that prompt caching is off, from what the program said (`off`, { tag, text }) and the tags closed for
     good (`closed`, a Set): { tag, words, tooltip }, or null for none. */
  function cachingView(off, closed) {
    if (!off || !CACHING_TAGS.includes(off.tag) || typeof off.text !== 'string' || !off.text.trim()) return null;
    if (closed && closed.has(off.tag)) return null;
    return { tag: off.tag, words: off.text.trim(), tooltip: WORDS.dontShowAgain };
  }
  const TROUBLESHOOTING = 'https://code.claude.com/docs/en/vs-code#troubleshooting';
  /* Where Get more usage goes: a free plan's upgrade, else the plan's usage settings, as the panel's banner links them. */
  const UPGRADE = 'https://claude.ai/upgrade?utm_source=claude_code&utm_medium=vscode&utm_campaign=limit_banner';
  const USAGE_SETTINGS = 'https://claude.ai/settings/usage?from=cc_vscode_limit_banner';
  /* Where a grace period's Learn more goes. */
  const WRAP_UP = 'https://clau.de/wrap-up';
  /* How long after the program says it started its sign-in command the box shows, so that a quick one shows nothing. */
  const AUTH_SHOW_MS = 300;
  /* When the windows give a window a reset time this much later than the warning's, the window has been reset since the
     warning. */
  const RESET_SINCE_S = 1800;
  /* The line saying a window was reset appears this long after its reset time, once the conversation is quiet (the page
     checks every RESET_LINE_EVERY_MS), but not while a window of the plan is still nearly all used (FULL). */
  const RESET_LINE_AFTER_MS = 60000;
  const RESET_LINE_EVERY_MS = 5000;
  const FULL = 0.99;
  /* How long the offer may show a request to the admin as sending before it says the request could not be sent. */
  const ASK_SEND_MS = 20000;
  /* The key under which a closed warning about the plan's windows stays closed in the other conversations: its window,
     its reset time, and whether it came before or after LATE of the window was used. */
  const WARNING_KEY = /^(?:five_hour|seven_day):(\d{1,12}):(?:early|late)$/;
  const LATE = 0.9;

  /* Each window's name in the banner, as the panel names it; the weekly Sonnet window of a Pro or Enterprise plan is
     its weekly one once reached. */
  const LIMIT_NAMES = Object.freeze({ five_hour: '5-hour limit', seven_day: 'weekly limit', seven_day_opus: 'weekly Opus limit', seven_day_sonnet: 'weekly Sonnet limit',
    seven_day_overage_included: 'Fable limit', overage: 'usage credit limit' });
  const namesFor = (rejected, plan) => (rejected && (plan === 'pro' || plan === 'enterprise') ? { ...LIMIT_NAMES, seven_day_sonnet: LIMIT_NAMES.seven_day } : LIMIT_NAMES);
  /* The panel's first line for a window reached where the organization's admin could give more, keyed by why usage
     credits do not cover it. */
  const ADMIN_WORDS = Object.freeze({
    seat_tier_level_disabled: "Your seat type doesn't include usage credits",
    seat_tier_zero_credit_limit: "Your seat type doesn't include usage credits",
    member_level_disabled: 'Your usage allocation has been disabled by your admin',
    member_zero_credit_limit: 'Your usage allocation has been disabled by your admin',
    group_zero_credit_limit: "Your group's usage limit is set to $0",
  });
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const share = (x) => Math.round(Number(x) * 1000) / 10;
  const creditsCover = (i) => !!i && (i.overageStatus === 'allowed' || i.overageStatus === 'allowed_warning');
  const plain = (plan) => String(plan || '').toLowerCase();

  /* Moment `at` (epoch seconds) in the panel's words: soon, at 3:00 PM, or with its day (`withDay`). */
  const whenOf = (at, withDay, now) => (Number(at) > 0 && Extras && typeof Extras.resetText === 'function' ? Extras.resetText(Number(at) * 1000, withDay, now) : '');
  /* When a window resets, in whenOf's words, with the day for a window longer than five hours; '' when the program
     gives no time. */
  const resetWhen = (info, now) => whenOf(info.resetsAt, info.rateLimitType !== 'five_hour', now);

  /*
   * The banner's words for the window the program warns of, `info` (program-notes.js rateLimitOf()), at `now` (epoch
   * ms), on plan `plan` ('pro', 'max'...): '' while the window is allowed. `creditsFollow` says usage credits take over
   * once a window of the plan runs out (creditsFollowOf()), which a warning then says too.
   */
  function limitWords(info, now, plan = '', { creditsFollow = false } = {}) {
    const i = info && typeof info === 'object' ? info : null;
    if (!i || i.status === 'allowed' || (i.status !== 'allowed_warning' && i.status !== 'rejected')) return '';
    const rejected = i.status === 'rejected';
    const names = namesFor(rejected, plain(plan));
    const name = i.rateLimitType ? names[i.rateLimitType] || 'usage limit' : 'usage limit';
    const when = resetWhen(i, now);
    const reset = when ? ` \u00b7 resets ${when}` : '';
    if (rejected) {
      if (i.dailyCapPaused === true) return WORDS.paused;
      if (!i.rateLimitType) return '';
      if (i.adminRequestOffer) {
        const why = i.overageDisabledReason === undefined ? undefined : ADMIN_WORDS[i.overageDisabledReason];
        const at = i.overageResetsAt !== undefined ? i.overageResetsAt : i.resetsAt;
        const tail = i.rateLimitType !== 'overage' && when ? ` \u00b7 your ${name} resets ${when}` : why === undefined && Number(at) > 0 ? ` \u00b7 resets ${whenOf(at, true, now)}` : '';
        return `${why || WORDS.spendLimit}${tail}`;
      }
      if (i.isUsingOverage === true && i.overageInUse === true && i.rateLimitGraceActive !== true && i.rateLimitType !== 'overage' && i.rateLimitType !== 'seven_day_overage_included') {
        return `You're now using usage credits${when ? ` \u00b7 Your ${name} resets ${when}` : ''}`;
      }
      const credits = i.rateLimitType === 'seven_day_overage_included' && creditsCover(i) ? ' \u00b7 continue with usage credits' : '';
      return `You've hit your ${name}${reset}${credits}`;
    }
    const follows = i.rateLimitType === 'seven_day_overage_included' ? i.overageStatus !== 'rejected'
      : creditsFollow === true && !!i.rateLimitType && i.rateLimitType !== 'overage' && own(LIMIT_NAMES, i.rateLimitType);
    const credits = follows ? ' \u00b7 continue with usage credits' : '';
    const used = Number(i.utilization) > 0 ? Math.floor(i.rateLimitType === 'overage' ? share(i.utilization) : Math.min(share(i.utilization), 100)) : 0;
    if (used) return `You've used ${used}% of your ${name}${reset}${credits}`;
    const p = Number(i.surpassedThreshold);
    if (p > 0 && p < 1) return `Over ${Math.floor(share(p))}% of your ${name} used${reset}${credits}`;
    return `Approaching ${name}${reset}${credits}`;
  }

  /* The warning's key: × keeps that one away, and a new state, window or reset time is another. One without a reset
     time is never kept away, nor kept apart for anything else. */
  const limitKey = (info) => (info ? `${info.status}:${info.rateLimitType || ''}:${info.resetsAt || ''}` : '');
  const timed = (key) => !!key && !key.endsWith(':');

  /* Whether `windows` (the windows merged from the events so far) show that the warned window was reset well after the
     reset time the warning names, so that the warning no longer holds and the panel drops it. */
  function resetSince(info, windows) {
    if (!info || !windows || !(Number(info.resetsAt) > 0)) return false;
    const w = ['five_hour', 'seven_day', 'seven_day_overage_included'].includes(info.rateLimitType) ? windows[info.rateLimitType] : null;
    return !!w && Number(w.resetsAt) > 0 && Number(w.resetsAt) - Number(info.resetsAt) >= RESET_SINCE_S;
  }

  /* The windows of event `next` merged over `held`, as the panel keeps them: a window gone leaves, one left out
     stays. */
  function mergedWindows(held, next) {
    if (!next || typeof next !== 'object') return held || null;
    const out = { ...(held || {}) };
    for (const k of ['five_hour', 'seven_day', 'seven_day_overage_included']) {
      if (!(k in next)) continue;
      if (next[k] === null) delete out[k];
      else if (next[k] && !(next[k].resetsAt === undefined && out[k] && out[k].resetsAt !== undefined)) out[k] = next[k];
    }
    if (next.meter) out.meter = next.meter;
    return out;
  }

  /* Where Get more usage goes for a claude.ai sign-in on a free, Pro or Max plan its credits do not cover; '' otherwise. */
  function moreUsageUrl(info, signIn, plan) {
    const p = plain(plan);
    if (!info || signIn !== 'claudeAi' || !['free', 'pro', 'max'].includes(p) || creditsCover(info)) return '';
    return p === 'free' ? UPGRADE : USAGE_SETTINGS;
  }

  /* Whether the program says usage credits take over once a window runs out: false when it says why they cannot or
     grants a grace period, otherwise what its overage status says, and undefined when it gives neither. */
  function creditsFollowOf(i) {
    if (i.overageDisabledReason !== undefined || i.errorCode !== undefined) return false;
    if (i.overageStatus !== undefined) return i.overageStatus === 'allowed';
    return i.rateLimitGraceActive ? false : undefined;
  }
  /* The key (WARNING_KEY) that keeps a closed warning about the plan's 5-hour or weekly window closed in the account's
     other conversations; '' for a warning that is not kept closed there: one at or past its limit, where usage credits
     may be used, or of a grace period. */
  function warningKeyOf(i) {
    const used = Number(i.utilization !== undefined ? i.utilization : i.surpassedThreshold !== undefined ? i.surpassedThreshold : 0) || 0;
    const key = `${i.rateLimitType}:${i.resetsAt}:${used >= LATE ? 'late' : 'early'}`;
    return i.status === 'allowed_warning' && used < 1 && i.overageEnabled === false && !i.overageInUse && !i.rateLimitGraceActive && WARNING_KEY.test(key) ? key : '';
  }
  /* Whether warning `key` was closed in another conversation (`closed`, the host's record): it, or the later warning of
     the same window and reset, which closes the earlier one too. */
  const closedIn = (key, closed) => !!key && Array.isArray(closed) && (closed.includes(key) || closed.includes(key.replace(/early$/, 'late')));

  /* The window a grace period at the limit holds the conversation to, { rateLimitType, resetsAt }: the 5-hour or weekly
     window that the event's windows show as nearly all used (rateLimitType null for both, with the later reset), else
     the window it warns of; null for none. */
  function graceClaimOf(i, windows) {
    let claim = null;
    for (const k of ['five_hour', 'seven_day']) {
      const w = windows && windows[k];
      if (!w || !(Number(w.utilization) >= FULL)) continue;
      const at = Number(w.resetsAt) || 0;
      claim = claim === null ? { rateLimitType: k, resetsAt: at } : { rateLimitType: null, resetsAt: Math.max(claim.resetsAt, at) };
    }
    if (claim) return claim;
    return i.rateLimitType !== undefined && i.rateLimitType !== 'overage' && i.resetsAt !== undefined ? { rateLimitType: i.rateLimitType, resetsAt: i.resetsAt } : null;
  }
  /*
   * The grace period after event `i` (with windows `windows`), from `grace` (null, 'finishing', 'covered', 'stopped' or
   * 'dismissed') and `claim`, as the panel follows it: none once the program says no grace is active; 'covered' while
   * usage credits cover it; 'finishing' while the turn it arrived in is still running, then 'stopped'; one × closed
   * stays closed while it lasts. Reaching a window ends a grace period that credits cover, and also a stopped grace
   * period of a plan window.
   */
  function graceAfter(grace, claim, i, windows, busy) {
    if (i.rateLimitGraceActive !== true) return { grace: null, claim: null };
    if (grace === 'dismissed') return { grace, claim };
    if (creditsCover(i)) return { grace: 'covered', claim };
    if (i.status === 'rejected') {
      if (grace === 'covered' || (grace === 'stopped' && i.rateLimitType !== undefined && i.rateLimitType !== 'overage')) return { grace: null, claim: null };
      return { grace, claim };
    }
    const next = graceClaimOf(i, windows);
    return { grace: grace === null || grace === 'covered' ? (busy ? 'finishing' : 'stopped') : grace, claim: next !== null ? next : claim };
  }
  /* The banner's text for a grace period; '' for a stopped one whose window has reset. */
  function graceWords(grace, claim, now, plan) {
    if (grace === 'finishing') return WORDS.graceRunning;
    if (grace === 'covered') return WORDS.graceCovered;
    if (grace !== 'stopped' || !claim || !(Number(claim.resetsAt) * 1000 > now)) return '';
    if (claim.rateLimitType === null) return WORDS.graceStopped;
    const name = namesFor(true, plain(plan))[claim.rateLimitType] || 'limit';
    return `${WORDS.graceStopped} \u00b7 ${name} resets ${whenOf(claim.resetsAt, claim.rateLimitType !== 'five_hour', now)}`;
  }

  /* When the warning `shown` reported at `reportedAt` gives way to the line that its window was reset: a minute after
     the reset time of a plan window, for a warning reported before it; undefined for a warning that never gives way,
     such as one that offers to ask the admin, pauses the organization, or has reached a window that credits cover. */
  function resetLineAt(shown, reportedAt, plan) {
    const names = namesFor(true, plain(plan));
    if (!shown || typeof shown.rateLimitType !== 'string' || shown.rateLimitType === 'overage' || !own(names, shown.rateLimitType) || typeof shown.resetsAt !== 'number'
      || !(reportedAt < shown.resetsAt * 1000) || shown.adminRequestOffer || shown.dailyCapPaused || (shown.status === 'rejected' && creditsCover(shown))) return undefined;
    return shown.resetsAt * 1000 + RESET_LINE_AFTER_MS;
  }
  /* Whether a 5-hour or weekly window is still nearly all used and resets later than `now`. */
  const stillFull = (windows, now) => ['five_hour', 'seven_day'].some((k) => !!windows && !!windows[k] && Number(windows[k].utilization) >= FULL && (Number(windows[k].resetsAt) || 0) * 1000 > now);

  /* A limit state for createLimit(): the warning held and the event it came from, the warnings closed, the grace
     period, and what the events said about the plan and its windows. */
  const newLimit = () => ({ frame: '', shown: null, reportedAt: 0, dismissed: new Set(), seen: new Map(), creditsPaidKey: '', creditsFollow: false,
    grace: null, claim: null, fableKey: '', windows: null, plan: '', signIn: '', closed: undefined, passedKey: '' });

  /*
   * Takes the claudeLimit message `m` into limit state `st` (newLimit()), as the panel takes a rate_limit_event: `now`
   * (epoch ms), whether a turn runs (`busy`) and the family of the model picked (`family`: 'fable', 'opus'...).
   */
  function limitTake(st, m, { now, busy = false, family = '' }) {
    st.windows = mergedWindows(st.windows, m.windows);
    if (typeof m.plan === 'string') st.plan = plain(m.plan);
    if (typeof m.signIn === 'string') st.signIn = m.signIn;
    st.closed = Array.isArray(m.closed) ? m.closed.filter((x) => typeof x === 'string') : undefined;
    const r = m.info && typeof m.info === 'object' ? m.info : null;
    if (!r) return;
    ({ grace: st.grace, claim: st.claim } = graceAfter(st.grace, st.claim, r, m.windows, busy));
    const follows = creditsFollowOf(r);
    if (follows !== undefined) st.creditsFollow = follows;
    const warningKey = st.creditsFollow || creditsCover(r) ? '' : warningKeyOf(r);
    const key = limitKey(r);
    const kept = st.dismissed.has(key);
    if (r.status === 'allowed' || (!kept && closedIn(warningKey, st.closed) && !(st.shown && limitKey(st.shown) === key))) { st.frame = ''; st.shown = null; return; }
    if (kept) return;
    if (r.overageStatus !== undefined || r.errorCode !== undefined) st.creditsPaidKey = r.isUsingOverage === true && r.overageInUse === true && timed(key) ? key : '';
    let overage = r.overageStatus;
    if (timed(key)) { if (overage !== undefined) st.seen.set(key, overage); else overage = st.seen.get(key); }
    const words = limitWords(st.creditsPaidKey === key ? { ...r, isUsingOverage: true, overageInUse: true } : r, now, st.plan, { creditsFollow: st.creditsFollow && overage === 'allowed' });
    const before = st.shown;
    st.frame = words;
    st.reportedAt = now;
    if (r.rateLimitType === 'seven_day_overage_included' && timed(key) && family === 'fable' && (!before || limitKey(before) !== key)) st.fableKey = key;
    const rejected = r.status === 'rejected';
    st.shown = !words ? null : { status: r.status, rateLimitType: r.rateLimitType, resetsAt: r.resetsAt, overageStatus: overage,
      usageCreditOffer: rejected ? r.usageCreditOffer : undefined, adminRequestOffer: rejected ? r.adminRequestOffer : undefined, dailyCapPaused: r.dailyCapPaused, warningKey };
  }
  /* The warning state `st` holds: its words, or '' once resetSince() says its window has been reset. */
  const heldOf = (st) => (st.frame && !(st.shown && resetSince(st.shown, st.windows)) ? st.frame : '');
  /* The warning to show while a model of family `family` is picked: none for a Fable limit warning that came while
     Fable was picked, as long as another model is picked. */
  function warningOf(st, family) {
    const held = heldOf(st);
    const s = st.shown;
    if (held && s && s.rateLimitType === 'seven_day_overage_included' && s.dailyCapPaused !== true && st.fableKey === limitKey(s) && !creditsCover(s) && family && family !== 'fable') return '';
    return held;
  }

  /*
   * What the banner of limit state `st` shows at `now` (`family` as for warningOf()), or null for none: { words, over,
   * tooltip, moreUsage, offerPill, adminAsk, learnMore, grace }. `over` is the line that the window was reset (the
   * quiet tint, a done sign); `moreUsage` where Get more usage goes ('' for none), after `offerPill`, the label of the
   * program's credit offer; `adminAsk` the program's offer to ask the admin for more usage, where there is no Get more
   * usage; `learnMore` where a grace period's Learn more goes.
   */
  function limitView(st, { now, family = '' }) {
    const grace = st.grace && st.grace !== 'dismissed' ? graceWords(st.grace, st.claim, now, st.plan) : '';
    const warning = warningOf(st, family);
    const shown = warning ? st.shown : null;
    const at = resetLineAt(shown, st.reportedAt, st.plan);
    let line;
    if (at !== undefined && st.passedKey === limitKey(shown)) {
      const c = shown.rateLimitType;
      const stopped = st.grace === 'stopped' && ((st.claim && st.claim.rateLimitType !== null && st.claim.rateLimitType !== undefined ? st.claim.rateLimitType : c) === c);
      line = shown.status === 'rejected' || stopped ? `Your ${namesFor(true, st.plan)[c]} has reset` : '';
    }
    const words = grace || (line === undefined ? warning : line);
    if (!words) return null;
    const over = !grace && !!line;
    let facts = null;
    if (!over) {
      if (grace) facts = { creditsCover: st.grace === 'covered', creditOffer: null, adminAsk: null };
      else if (shown) facts = { creditsCover: creditsCover(shown), creditOffer: shown.status === 'rejected' && shown.usageCreditOffer ? shown.usageCreditOffer : null,
        adminAsk: shown.status === 'rejected' && shown.adminRequestOffer ? shown.adminRequestOffer : null };
    }
    const offered = !!facts && st.signIn === 'claudeAi' && ['free', 'pro', 'max'].includes(st.plan) && !facts.creditsCover;
    return {
      words, over, grace: !!grace,
      tooltip: over || (grace && st.grace === 'covered') ? WORDS.dismiss : WORDS.dismissWarning,
      moreUsage: offered ? (st.plan === 'free' ? UPGRADE : USAGE_SETTINGS) : '',
      offerPill: offered && facts.creditOffer && facts.creditOffer.label ? facts.creditOffer.label : '',
      adminAsk: !offered && facts && facts.adminAsk ? facts.adminAsk : null,
      learnMore: grace ? WRAP_UP : '',
    };
  }
  /* × on the banner of limit state `st`: a grace period's stays closed while it lasts; a warning stays away until its
     window, state or reset time changes. Returns the key that keeps it closed in the account's other conversations, or
     '' when there is none (a warning that is not kept closed there, or no account). */
  function limitClose(st, { now }) {
    const grace = st.grace && st.grace !== 'dismissed' && !!graceWords(st.grace, st.claim, now, st.plan);
    const held = heldOf(st);
    const key = !grace && held && st.shown ? st.shown.warningKey || '' : '';
    if (grace) st.grace = 'dismissed';
    if (held) {
      const k = st.shown ? limitKey(st.shown) : '';
      if (timed(k)) st.dismissed.add(k);
      st.frame = '';
    }
    return key && Array.isArray(st.closed) ? key : '';
  }
  /* A turn ended, so a grace period that was finishing has now stopped. Returns whether it was finishing. */
  function limitIdle(st) {
    if (st.grace !== 'finishing') return false;
    st.grace = 'stopped';
    return true;
  }
  /* Whether the warning shown has given way to the line that its window was reset, looked at `now` with the
     conversation `quiet` (no turn running or queued, nothing asked of the user, no menu open, the focus not on a banner):
     from resetLineAt() on, unless a window of the plan is still nearly all used. True when that changed the state. */
  function limitPass(st, { now, family = '', quiet = true }) {
    const warning = warningOf(st, family);
    const shown = warning ? st.shown : null;
    const at = resetLineAt(shown, st.reportedAt, st.plan);
    const key = limitKey(shown);
    if (at === undefined || st.passedKey === key || now < at || stillFull(st.windows, now) || !quiet) return false;
    st.passedKey = key;
    return true;
  }
  /* When limitPass() is next worth looking at for state `st`: the moment of resetLineAt(), undefined while there is none to wait for. */
  function limitPassAt(st, { family = '' }) {
    const warning = warningOf(st, family);
    const shown = warning ? st.shown : null;
    const at = resetLineAt(shown, st.reportedAt, st.plan);
    return at !== undefined && st.passedKey !== limitKey(shown) ? at : undefined;
  }

  /* The box of the sign-in command `status` (program-notes.js authStatusOf()), as the panel's new look draws it: null
     for none; { kind: 'running', output, error } or { kind: 'failed', words }. */
  function authView(status) {
    const s = status && typeof status === 'object' ? status : null;
    if (!s) return null;
    if (s.state === 'running') return { kind: 'running', output: Array.isArray(s.output) ? s.output.filter((l) => typeof l === 'string') : [], error: typeof s.error === 'string' ? s.error : '' };
    if (s.state === 'failed' && typeof s.error === 'string' && s.error) return { kind: 'failed', words: `${s.source === 'apiKeyHelper' ? '' : WORDS.signInFailed}${s.error}` };
    return null;
  }

  /*
   * deps: el(tag, cls, text), icon(name), dock and form (the boxes go in the dock before the form, the banner and the
   * band on top of the form, inside it), render(target, markdown) for the command's output, openLink(href),
   * openUsage(), closeWarning(key), askAdmin(), now() (epoch ms), busy() (a turn runs), family() (the family of the
   * model picked: 'fable', 'opus'...), quiet() (whether the conversation is quiet, as limitPass() takes it).
   */
  function create(deps) {
    const { el, icon } = deps;
    const now = () => (typeof deps.now === 'function' ? deps.now() : Date.now());
    const ask = (name, fallback) => { try { return typeof deps[name] === 'function' ? deps[name]() : fallback; } catch (_) { return fallback; } };
    const family = () => String(ask('family', '') || '');
    const placeBefore = (node) => {
      if (deps.dock && deps.form && deps.form.parentNode === deps.dock) deps.dock.insertBefore(node, deps.form);
      else if (deps.dock) deps.dock.append(node);
    };
    /* On top of the form, under the warnings that go above all (aboveAll()). */
    const ranked = (k) => !!(k && k.dataset && Number(k.dataset.rank) > 0);
    const onTop = (node) => {
      if (!deps.form) return;
      const next = Array.from(deps.form.children || []).find((k) => k !== node && !ranked(k));
      if (next) deps.form.insertBefore(node, next); else deps.form.append(node);
    };
    /* The warnings above the other banners, in the panel's order: each before the first of the form's children that is
       not one of them of an earlier rank. */
    const aboveAll = (node, rank) => {
      if (!deps.form) return;
      node.dataset.rank = String(rank);
      const kids = Array.from(deps.form.children || []);
      const next = kids.find((k) => k !== node && !(k.dataset && Number(k.dataset.rank) > 0 && Number(k.dataset.rank) <= rank));
      if (next) deps.form.insertBefore(node, next); else deps.form.append(node);
    };
    const link = (cls, words, href) => {
      const a = el('a', cls, words);
      a.href = '#';
      a.addEventListener('click', (e) => { e.preventDefault(); if (typeof deps.openLink === 'function') deps.openLink(href); });
      return a;
    };
    const closeButton = (label, onClick) => {
      const x = el('button', 'cl-banner-close');
      x.type = 'button';
      x.title = label;
      x.setAttribute('aria-label', label);
      x.append(icon('close'));
      x.addEventListener('click', onClick);
      return x;
    };
    const textButton = (words, onClick, cls = 'cl-usage-link') => {
      const b = el('button', cls, words);
      b.type = 'button';
      b.addEventListener('click', onClick);
      return b;
    };
    const text = (s) => document.createTextNode(s);

    /* ---------- the sign-in command ---------- */
    let auth = null;
    let authBox = null;
    let authTimer = 0;
    let authShown = false;
    function paintAuth() {
      const v = authView(auth);
      const show = !!v && (v.kind === 'failed' || authShown);
      if (!show) { if (authBox) { authBox.remove(); authBox = null; } return; }
      if (!authBox) {
        authBox = el('div', 'cl-auth-box');
        authBox.setAttribute('role', 'status');
        authBox.setAttribute('aria-live', 'polite');
        placeBefore(authBox);
      }
      authBox.classList.toggle('cl-auth-failed', v.kind === 'failed');
      if (v.kind === 'failed') {
        const words = el('div', 'cl-auth-error cl-auth-alone');
        words.append(icon('error'), el('span', 'cl-auth-error-words', v.words));
        authBox.replaceChildren(words);
        return;
      }
      const head = el('div', 'cl-auth-head');
      head.append(el('span', 'cl-auth-spin'), el('span', 'cl-auth-title', WORDS.authenticating));
      const parts = [head];
      if (v.output.length) {
        const out = el('div', 'cl-auth-output');
        if (typeof deps.render === 'function') deps.render(out, v.output.join('\n\n'));
        else out.textContent = v.output.join('\n\n');
        parts.push(out);
      }
      if (v.error) {
        const err = el('div', 'cl-auth-error');
        const words = el('span', 'cl-auth-error-words', v.error);
        err.append(icon('error'), words, el('br'), link('cl-auth-help', WORDS.troubleshooting, TROUBLESHOOTING));
        parts.push(err);
      }
      authBox.replaceChildren(...parts);
      /* The output keeps its newest lines in sight as they come, unless an error says why it stopped. */
      const out = authBox.querySelector('.cl-auth-output');
      if (out && !v.error) out.scrollTop = out.scrollHeight;
    }
    function takeAuth(status) {
      const was = auth;
      auth = status && typeof status === 'object' && status.state ? status : null;
      const running = !!auth && auth.state === 'running';
      if (!running) { clearTimeout(authTimer); authTimer = 0; authShown = false; }
      else if (!(was && was.state === 'running') && !authShown && !authTimer) {
        authTimer = setTimeout(() => { authTimer = 0; authShown = true; paintAuth(); }, AUTH_SHOW_MS);
      }
      paintAuth();
    }

    /* ---------- the usage window the program warns of ---------- */
    const st = newLimit();
    let banner = null;
    /* The offer to ask the admin, as the user took it here: confirming, sending (until the program says how it stands,
       or ASK_SEND_MS), or failed to send; all of it begun again once the program's offer changes. And which control to
       focus when the banner is redrawn after the user pressed one of its buttons. */
    let asked = { key: '', confirming: false, sending: false, failed: false, timer: 0 };
    let focusNext = '';
    /* The timers that draw the banner again: when a stopped grace period's window resets, and while the reset line
       waits for its time (resetLineAt()) or for the conversation to go quiet. */
    let graceTimer = 0;
    let passTimer = 0;
    const askKey = (o) => JSON.stringify([o.state || '', o.lastFileFailed === true, o.revision === undefined ? null : o.revision]);
    function sendAsk() {
      clearTimeout(asked.timer);
      asked.sending = true;
      asked.confirming = false;
      asked.timer = setTimeout(() => { asked.sending = false; asked.failed = true; asked.confirming = false; paintLimit(); }, ASK_SEND_MS);
      focusNext = 'status';
      if (typeof deps.askAdmin === 'function') deps.askAdmin();
      paintLimit();
    }
    /* The banner's text and buttons for admin offer `o`, worded as the panel's offer: how a request stands, the
       confirmation with Send request and Cancel, or the offer's button (Try again once a request could not be sent). */
    function askParts(o) {
      const key = askKey(o);
      if (key !== asked.key) { clearTimeout(asked.timer); asked = { key, confirming: false, sending: false, failed: false, timer: 0 }; }
      const failed = o.lastFileFailed === true || asked.failed;
      const done = o.state === 'sent' || o.state === 'pending';
      const sending = asked.sending || o.state === 'sending';
      const words = done ? String(o.doneLabel || '') : sending ? WORDS.sending : failed && !asked.confirming ? WORDS.sendFailed : '';
      let status = null;
      if (words) {
        status = el('span', done ? 'cl-offer-pill' : sending ? 'cl-ask-status' : 'cl-ask-failed', words);
        status.setAttribute('role', 'status');
        status.tabIndex = -1;
      }
      if (done || sending) return status ? [status] : [];
      if (asked.confirming) {
        const cancel = textButton(WORDS.cancel, () => { asked.confirming = false; focusNext = 'offer'; paintLimit(); });
        return [el('span', 'cl-ask-prompt', String(o.confirmPrompt || '')), text(' '), textButton(WORDS.sendRequest, sendAsk, 'cl-usage-link cl-ask-send'), text(' \u00b7 '), cancel];
      }
      const offer = textButton(failed ? WORDS.tryAgain : String(o.label || ''), () => {
        if (o.confirm === true) { asked.confirming = true; focusNext = 'send'; paintLimit(); return; }
        sendAsk();
      }, 'cl-usage-link cl-ask-offer');
      return status ? [status, text(' '), offer] : [offer];
    }
    function paintLimit() {
      const at = now();
      const v = limitView(st, { now: at, family: family() });
      if (!v) { if (banner) { banner.remove(); banner = null; } }
      else {
        if (!banner) {
          banner = el('div', 'cl-limit-banner');
          banner.setAttribute('role', 'status');
          onTop(banner);
        }
        banner.classList.toggle('cl-limit-over', v.over);
        banner.dataset.color = v.over ? 'normal' : 'warning';
        const words = el('span', 'cl-limit-words');
        words.append(text(`${v.words} \u00b7 `));
        if (v.moreUsage) {
          if (v.offerPill) words.append(el('span', 'cl-offer-pill', v.offerPill), text(' \u00b7 '));
          const url = v.moreUsage;
          words.append(textButton(WORDS.moreUsage, () => { if (typeof deps.openLink === 'function') deps.openLink(url); }), text(' \u00b7 '));
        } else if (v.adminAsk) {
          words.append(...askParts(v.adminAsk), text(' \u00b7 '));
        }
        words.append(textButton(WORDS.viewUsage, () => { if (typeof deps.openUsage === 'function') deps.openUsage(); }));
        if (v.learnMore) {
          const url = v.learnMore;
          words.append(text(' \u00b7 '), textButton(WORDS.learnMore, () => { if (typeof deps.openLink === 'function') deps.openLink(url); }));
        }
        const close = closeButton(v.tooltip, () => {
          const key = limitClose(st, { now: now() });
          if (key && typeof deps.closeWarning === 'function') deps.closeWarning(key);
          paintLimit();
        });
        banner.replaceChildren(icon(v.over ? 'pass' : 'warning'), words, close);
        const focus = focusNext === 'send' ? banner.querySelector('.cl-ask-send') : focusNext === 'status' ? banner.querySelector('[role="status"][tabindex]')
          : focusNext === 'offer' ? banner.querySelector('.cl-ask-offer') : null;
        focusNext = '';
        if (focus) focus.focus();
      }
      paintBand();
      follow(at);
    }
    /* Restarts those timers. */
    function follow(at) {
      clearTimeout(graceTimer);
      graceTimer = 0;
      if (st.grace === 'stopped' && st.claim && Number(st.claim.resetsAt) * 1000 > at) {
        graceTimer = setTimeout(() => { graceTimer = 0; paintLimit(); }, Math.max(0, Number(st.claim.resetsAt) * 1000 - at) + 1000);
      }
      if (limitPassAt(st, { family: family() }) === undefined) { clearTimeout(passTimer); passTimer = 0; return; }
      if (!passTimer) passTimer = setTimeout(look, 0);
    }
    /* Checks whether it is time for the line saying the window was reset, and checks again every RESET_LINE_EVERY_MS
       until it is, as the panel does: only while the conversation is quiet and the focus is not on a banner. */
    function look() {
      passTimer = 0;
      const active = typeof document !== 'undefined' ? document.activeElement : null;
      const onBanner = !!active && typeof active.closest === 'function' && !!active.closest('.cl-limit-banner, .cl-refusal-band');
      if (limitPass(st, { now: now(), family: family(), quiet: ask('quiet', true) !== false && !onBanner })) { paintLimit(); return; }
      if (limitPassAt(st, { family: family() }) !== undefined) passTimer = setTimeout(look, RESET_LINE_EVERY_MS);
    }
    /* Whether a turn is running when the event arrives: the engine's `busy` flag if it sent one, else the page's
       status, which can lag behind the event. */
    function takeLimit(m) {
      limitTake(st, m, { now: now(), busy: typeof m.busy === 'boolean' ? m.busy : ask('busy', false) === true, family: family() });
      paintLimit();
    }

    /* ---------- the model that answers after a refusal ---------- */
    let refusal = null;
    let whyOpen = false;
    let band = null;
    let bandSeq = 0;
    function paintBand() {
      if (!refusal) { if (band) { band.remove(); band = null; } return; }
      if (!band) {
        band = el('div', 'cl-refusal-band');
        band.dataset.testid = 'refusal-fallback-band';
        onTop(band);
      }
      /* It stays hidden under the usage banner: the panel shows it only when no other banner is showing. */
      band.hidden = !!banner;
      const row = el('div', 'cl-refusal-row');
      const lead = el('span', 'cl-refusal-lead');
      const bodyId = `cl-refusal-why-${bandSeq}`;
      const toggle = el('button', 'cl-refusal-why', whyOpen ? WORDS.hide : WORDS.why);
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', whyOpen ? 'true' : 'false');
      toggle.setAttribute('aria-controls', bodyId);
      toggle.addEventListener('click', () => { whyOpen = !whyOpen; paintBand(); const t = band && band.querySelector('.cl-refusal-why'); if (t) t.focus(); });
      lead.append(el('span', 'cl-refusal-headline', refusal.headline), toggle);
      row.append(icon('info'), lead, closeButton(WORDS.dismiss, () => { refusal = null; paintBand(); }));
      const parts = [row];
      if (whyOpen && refusal.why) {
        const body = el('p', 'cl-refusal-body', refusal.why);
        body.id = bodyId;
        parts.push(body);
      }
      band.replaceChildren(...parts);
    }
    function takeRefusal(m) {
      if (typeof m.headline !== 'string' || !m.headline) return;
      refusal = { id: String(m.id || ''), headline: m.headline, why: typeof m.why === 'string' ? m.why : '' };
      whyOpen = false;
      bandSeq += 1;
      paintBand();
    }

    /* ---------- the sign-in expires ---------- */
    let expiry = null;
    let expiryBar = null;
    let expiryTimer = 0;
    let expiryClosedOn = '';
    const storedDay = () => { try { return (typeof localStorage !== 'undefined' && localStorage.getItem(EXPIRY_KEY)) || ''; } catch (_) { return ''; } };
    function paintExpiry() {
      clearTimeout(expiryTimer);
      expiryTimer = 0;
      const at = now();
      const closedOn = expiryClosedOn || storedDay();
      const v = expiryView(expiry, at, closedOn);
      const next = expiryNextAt(expiry, at);
      if (next !== undefined) expiryTimer = setTimeout(paintExpiry, Math.min(Math.max(1000, next - at + 500), 0x7fffffff));
      if (!v) { if (expiryBar) { expiryBar.remove(); expiryBar = null; } return; }
      if (!expiryBar) {
        expiryBar = el('div', 'cl-notice-banner cl-expiry-banner');
        expiryBar.setAttribute('role', 'status');
        expiryBar.dataset.testid = 'sign-in-expiry-banner';
        aboveAll(expiryBar, 1);
      }
      const words = el('span', 'cl-limit-words');
      words.append(text(`${v.words} \u00b7 `), textButton(WORDS.signInAgain, () => { if (typeof deps.signInAgain === 'function') deps.signInAgain(); }));
      const close = closeButton(v.tooltip, () => {
        expiryClosedOn = new Date(now()).toDateString();
        try { if (typeof localStorage !== 'undefined') localStorage.setItem(EXPIRY_KEY, expiryClosedOn); } catch (_) { /* this page keeps it */ }
        paintExpiry();
      });
      expiryBar.replaceChildren(icon('warning'), words, close);
    }
    function takeExpiry(m) {
      expiry = typeof m.at === 'string' && m.at ? { at: m.at, signIn: typeof m.signIn === 'string' ? m.signIn : '', promptOff: m.promptOff === true } : null;
      paintExpiry();
    }

    /* ---------- prompt caching turned off ---------- */
    let cachingOff = null;
    let cachingBar = null;
    const cachingClosed = new Set();
    const storedClosed = (tag) => { try { return typeof localStorage !== 'undefined' && localStorage.getItem(CACHING_KEY + tag) === 'true'; } catch (_) { return false; } };
    function paintCaching() {
      const v = cachingView(cachingOff, cachingClosed);
      if (!v) { if (cachingBar) { cachingBar.remove(); cachingBar = null; } return; }
      if (!cachingBar) {
        cachingBar = el('div', 'cl-notice-banner cl-caching-banner');
        cachingBar.setAttribute('role', 'status');
        cachingBar.dataset.testid = 'prompt-caching-off-banner';
        aboveAll(cachingBar, 2);
      }
      cachingBar.dataset.tag = v.tag;
      const close = closeButton(v.tooltip, () => {
        cachingClosed.add(v.tag);
        try { if (typeof localStorage !== 'undefined') localStorage.setItem(CACHING_KEY + v.tag, 'true'); } catch (_) { /* the host keeps it */ }
        if (typeof deps.closeNotice === 'function') deps.closeNotice(v.tag);
        paintCaching();
      });
      cachingBar.replaceChildren(icon('warning'), el('span', 'cl-limit-words', v.words), close);
    }
    function takeCaching(m) {
      for (const t of Array.isArray(m.closed) ? m.closed : []) if (CACHING_TAGS.includes(t)) cachingClosed.add(t);
      for (const t of CACHING_TAGS) if (storedClosed(t)) cachingClosed.add(t);
      cachingOff = CACHING_TAGS.includes(m.tag) && typeof m.text === 'string' ? { tag: m.tag, text: m.text } : null;
      paintCaching();
    }

    return {
      handles: (type) => TYPES.includes(type),
      onMessage(m) {
        if (!m || typeof m.type !== 'string') return;
        if (m.type === 'claudeAuth') takeAuth(m.status);
        else if (m.type === 'claudeLimit') takeLimit(m);
        else if (m.type === 'claudeRefusal') takeRefusal(m);
        else if (m.type === 'claudeCachingOff') takeCaching(m);
        else if (m.type === 'claudeSignInExpiry') takeExpiry(m);
      },
      /* A message was sent: the band goes away, as the panel's does. */
      sent() { if (refusal) { refusal = null; paintBand(); } },
      /* A model was picked: the band goes too, and the Fable limit's warning is shown or held back for the new
         model. */
      modelPicked() { if (refusal) refusal = null; paintLimit(); },
      /* The model picked may have changed (the page's list came again): the Fable limit's warning is drawn again for
         it. */
      modelChanged() { paintLimit(); },
      /* The conversation's status changed: once no turn is running, a finishing grace period has stopped, and the line
         saying a window was reset may now appear. */
      statusChanged() { if (ask('busy', false) !== true && limitIdle(st)) paintLimit(); else follow(now()); },
      /* A reset time shown as "at 3:00 PM" may need to read "soon" later on: the banner is drawn again. */
      repaint() { paintLimit(); paintExpiry(); },
    };
  }

  return { create, cachingView, CACHING_KEY, CACHING_TAGS, expiryView, expiryNextAt, EXPIRY_KEY, limitWords, limitKey, resetSince, mergedWindows, moreUsageUrl, authView, creditsFollowOf, warningKeyOf, closedIn, graceClaimOf, graceAfter, graceWords,
    resetLineAt, newLimit, limitTake, limitView, limitClose, limitIdle, limitPass, limitPassAt,
    WORDS, TYPES, TROUBLESHOOTING, UPGRADE, USAGE_SETTINGS, WRAP_UP, AUTH_SHOW_MS, RESET_LINE_AFTER_MS, RESET_LINE_EVERY_MS, ASK_SEND_MS, LIMIT_NAMES, ADMIN_WORDS };
}));
