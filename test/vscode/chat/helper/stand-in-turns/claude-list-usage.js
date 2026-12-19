// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A turn of the stand-in claude program (../claude-stand-in.js) for `[turn:claude-list-usage] <what>`, used by the
 * window test of the usage meter in the session list (lib/claude-list-usage.js). Each `what` sends the
 * rate_limit_event Claude Code 2.1.352 sends then, its windows with the warning share WARNING, and ends the turn with a
 * result and no reply:
 *   calm   the 5-hour window at 30% and the weekly window at 12% (allowed), and no Fable window
 *   near   the 5-hour window at 86%, past the warning share (allowed_warning)
 *   full   the 5-hour window reached (rejected)
 */
const WARNING = 80;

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

async function play(ctx, words) {
  const info = infoOf(String(words || '').trim().split(/\s+/)[0]);
  if (info) ctx.out({ type: 'rate_limit_event', rate_limit_info: info, ...ctx.base() });
  ctx.end('');
}

module.exports = { play, infoOf, WARNING };
