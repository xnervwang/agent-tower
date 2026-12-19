// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-limit-words] <what> [ms]`, used by
 * the window test of the usage banner's text (lib/claude-limit-words.js) and its unit check
 * (test/parts/96og-claude-limit-words.js). Each `what` emits the rate_limit_event that Claude Code 2.1.352 sends in
 * that situation, with made-up words, and ends the turn with a result and no reply:
 *   offer        the 5-hour window reached, usage credits not on, with a credit offer labelled OFFER_LABEL
 *   warn         the 5-hour window at 85% (allowed_warning, usage credits off), resetting at the time
 *                CLAUDE_LIMIT_WORDS_RESET gives (epoch seconds), so that two conversations warn of the same window
 *   warn-late    the same window at 95%
 *   grace        a grace period at the limit: the 5-hour window fully used and the grace active, sent when the turn
 *                begins; the turn ends `ms` (default 2500) later
 *   grace-end    the grace period over: the window allowed again
 *   reset-soon   the 5-hour window reached, resetting `ms` (default 5000) after now
 *   fable        the Fable limit's window at 80% (allowed_warning)
 *   credits      usage credits in use (overageInUse) for the window warned of
 *   admin        the 5-hour window reached where the organization's admin sets the usage: the program offers to ask
 *                the admin for more, after a confirmation
 *   admin-sent   the same after the program reports the request as sent (DONE_LABEL)
 */
const OFFER_LABEL = '20% off';
const ASK = Object.freeze({ label: 'Request more', confirmPrompt: 'Ask your admin for more usage?', doneLabel: 'Request sent' });

/* The reset time of the window `warn` warns of: CLAUDE_LIMIT_WORDS_RESET, else three hours on, to the minute. */
const warnReset = () => Number(process.env.CLAUDE_LIMIT_WORDS_RESET) > 0 ? Number(process.env.CLAUDE_LIMIT_WORDS_RESET) : Math.floor(Date.now() / 60000) * 60 + 3 * 3600;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* The rate_limit_info for `what`; only reset-soon uses `ms`, as the time until its window resets. */
function infoOf(what, ms) {
  const now = Math.floor(Date.now() / 1000);
  const hours = (h) => now + h * 3600;
  const reached = (resetsAt, more = {}) => ({ status: 'rejected', rateLimitType: 'five_hour', resetsAt, utilization: 1, overageStatus: 'rejected', overageDisabledReason: 'overage_not_provisioned',
    isUsingOverage: false, unifiedWindows: { five_hour: { utilization: 1, resetsAt } }, ...more });
  const warned = (utilization) => ({ status: 'allowed_warning', rateLimitType: 'five_hour', utilization, resetsAt: warnReset(), overageEnabled: false,
    unifiedWindows: { five_hour: { utilization, resetsAt: warnReset() } } });
  if (what === 'offer') return reached(hours(2), { usageCreditOffer: { kind: 'discount', label: OFFER_LABEL, headlinePct: 20, daysLeft: 3 } });
  if (what === 'warn') return warned(0.85);
  if (what === 'warn-late') return warned(0.95);
  if (what === 'grace') return { status: 'allowed', rateLimitType: 'five_hour', resetsAt: hours(2), rateLimitGraceActive: true, unifiedWindows: { five_hour: { utilization: 1, resetsAt: hours(2) } } };
  if (what === 'grace-end') return { status: 'allowed', rateLimitType: 'five_hour', resetsAt: hours(5), rateLimitGraceActive: false, unifiedWindows: { five_hour: { utilization: 0.02, resetsAt: hours(5) } } };
  if (what === 'reset-soon') { const at = now + Math.ceil(ms / 1000); return reached(at); }
  if (what === 'fable') return { status: 'allowed_warning', rateLimitType: 'seven_day_overage_included', utilization: 0.8, resetsAt: hours(50), overageStatus: 'rejected',
    unifiedWindows: { seven_day_overage_included: { utilization: 0.8, resetsAt: hours(50) } } };
  if (what === 'credits') return { status: 'allowed', rateLimitType: 'five_hour', resetsAt: hours(2), isUsingOverage: true, overageInUse: true, overageStatus: 'allowed' };
  if (what === 'admin' || what === 'admin-sent') {
    return { ...reached(hours(2)), overageDisabledReason: undefined, adminRequestOffer: { state: what === 'admin' ? 'can_ask' : 'sent', confirm: true, revision: what === 'admin' ? 1 : 2, ...ASK } };
  }
  return null;
}

async function play(ctx, words) {
  const [what, msArg] = String(words || '').trim().split(/\s+/);
  const ms = Number(msArg) > 0 ? Number(msArg) : what === 'reset-soon' ? 5000 : 2500;
  const info = infoOf(what, ms);
  if (info) ctx.out({ type: 'rate_limit_event', rate_limit_info: info, ...ctx.base() });
  if (what === 'grace') await sleep(ms);
  ctx.end('');
}

module.exports = { play, infoOf, warnReset, OFFER_LABEL, ASK };
