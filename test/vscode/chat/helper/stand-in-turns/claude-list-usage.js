// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-list-usage] <what>`, used by the
 * window test of the usage meter in the session list (lib/claude-list-usage.js). Each `what` emits the
 * rate_limit_event that Claude Code 2.1.352 sends in that situation, with WARNING as its windows' warning share, and
 * ends the turn with a result and no reply:
 *   calm   the 5-hour window at 30% and the weekly window at 12% (allowed), and no Fable window
 *   near   the 5-hour window at 86%, past the warning share (allowed_warning)
 *   full   the 5-hour window reached (rejected)
 * The module remembers the windows its events have reported, as the program does, for the get_usage answer of the
 * profile stand-in-profiles/claude-list-usage.js (usageAnswer()): those windows in get_usage's shape, plus the plan's
 * usage credits CREDITS, $12.34 spent of a $50.00 monthly limit.
 */
const WARNING = 80;
const CREDITS = Object.freeze({ is_enabled: true, monthly_limit: 5000, used_credits: 1234, currency: 'USD', utilization: null });

/* The windows reported so far: { <window>: { utilization, resetsAt }, meter }. */
const held = {};

/* The rate_limit_info of `what`. */
function infoOf(what) {
  const now = Math.floor(Date.now() / 1000);
  const five = now + 2 * 3600 + 600, week = now + 3 * 86400;
  const meter = { warning: WARNING };
  if (what === 'calm') {
    return { status: 'allowed', rateLimitType: 'five_hour', resetsAt: five, utilization: 0.3,
      unifiedWindows: { five_hour: { utilization: 0.3, resetsAt: five }, seven_day: { utilization: 0.12, resetsAt: week }, seven_day_overage_included: null, meter } };
  }
  if (what === 'near') {
    return { status: 'allowed_warning', rateLimitType: 'five_hour', resetsAt: five, utilization: 0.86, overageEnabled: false,
      unifiedWindows: { five_hour: { utilization: 0.86, resetsAt: five }, meter } };
  }
  if (what === 'full') {
    return { status: 'rejected', rateLimitType: 'five_hour', resetsAt: five, utilization: 1, overageStatus: 'rejected', overageDisabledReason: 'overage_not_provisioned',
      isUsingOverage: false, unifiedWindows: { five_hour: { utilization: 1, resetsAt: five }, meter } };
  }
  return null;
}

/* Merges an event's windows into those held: a window the event sets to null is dropped, and one it omits is kept. */
function keep(windows) {
  for (const [k, w] of Object.entries(windows || {})) {
    if (w === null) delete held[k];
    else held[k] = { ...w };
  }
}

/* The program's get_usage answer for plan `plan`: no cost yet, the windows held in get_usage's shape (utilization in
   percent, resets_at an ISO time), and CREDITS. */
function usageAnswer(plan) {
  const rateLimits = {};
  for (const [k, w] of Object.entries(held)) {
    if (k === 'meter') rateLimits.meter = { ...w };
    else rateLimits[k] = { utilization: Math.round(w.utilization * 1e4) / 100, resets_at: Number.isFinite(w.resetsAt) ? new Date(w.resetsAt * 1000).toISOString() : null };
  }
  return { session: { total_cost_usd: 0, total_api_duration_ms: 0, total_duration_ms: 1000, total_lines_added: 0, total_lines_removed: 0, model_usage: {} },
    subscription_type: plan, rate_limits_available: true, rate_limits: { ...rateLimits, extra_usage: { ...CREDITS } } };
}

async function play(ctx, words) {
  const info = infoOf(String(words || '').trim().split(/\s+/)[0]);
  if (info) {
    keep(info.unifiedWindows);
    ctx.out({ type: 'rate_limit_event', rate_limit_info: info, ...ctx.base() });
  }
  ctx.end('');
}

module.exports = { play, infoOf, usageAnswer, WARNING, CREDITS };
