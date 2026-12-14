// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The line a Codex turn that failed at the account's usage limit ends with (Codex's error usageLimitExceeded), in the
 * words of Codex's own page, which writes its own sentence in place of Codex's message for this one error and no other.
 *
 * The sentence follows the account (usageLimitText()): a workspace's owner is sent to the workspace's usage settings
 * and a member to the owner; on the other plans it says what more the plan can get (an upgrade, credits or both) and,
 * when the limit's window says when it resets, the time to try again, else "later". With no ChatGPT sign-in Codex's
 * page knows neither, and the line is "You've hit your usage limit. Try again later.".
 *
 * The hint it takes is what the engine last read of the account (src/engines/codex/account.js usageLimitHint()):
 * { planType, reachedType, windows: [{ usedPercent, resetsAt (epoch seconds) }] }, or null.
 */

/* Each plan's way out, as Codex's page names it; any other plan has only the wait. */
const PLAN_WAYS = Object.freeze({
  free: 'upgrade', go: 'upgrade',
  plus: 'upgradeOrAddCredits', prolite: 'upgradeOrAddCredits',
  pro: 'addCredits', promax: 'addCredits',
});
const HEAD = "You've hit your usage limit.";
const SAYS = Object.freeze({
  workspaceOwner: () => `${HEAD} Review your workspace's usage settings to continue.`,
  workspaceMember: () => `${HEAD} Contact your workspace owner for more access.`,
  upgrade: (at) => `${HEAD} Upgrade your plan to continue, or try again ${at ? `at ${at}` : 'later'}.`,
  upgradeOrAddCredits: (at) => `${HEAD} Upgrade your plan or add credits to continue, or try again ${at ? `at ${at}` : 'later'}.`,
  addCredits: (at) => `${HEAD} Add credits to continue, or try again ${at ? `at ${at}` : 'later'}.`,
  retry: (at) => `${HEAD} Try again ${at ? `at ${at}` : 'later'}.`,
});
const DEFAULT_TEXT = SAYS.retry('');

/* The account's way out: a workspace's by who reached its limit, otherwise the plan's. */
function wayOf(hint) {
  const h = hint && typeof hint === 'object' ? hint : {};
  const reached = String(h.reachedType || '');
  if (reached.startsWith('workspace_owner_')) return 'workspaceOwner';
  if (reached.startsWith('workspace_member_')) return 'workspaceMember';
  return PLAN_WAYS[String(h.planType || '')] || 'retry';
}

/* When the limit that stops the account resets, epoch seconds, or 0: the window used the most, the later of two used
   alike, as Codex's page picks it. */
function resetOf(hint) {
  const list = (hint && Array.isArray(hint.windows) ? hint.windows : [])
    .filter((w) => w && Number.isFinite(Number(w.usedPercent)) && Number(w.resetsAt) > 0);
  if (!list.length) return 0;
  const top = list.reduce((a, w) => {
    const u = Number(w.usedPercent), au = Number(a.usedPercent);
    if (u !== au) return u > au ? w : a;
    return Number(w.resetsAt) > Number(a.resetsAt) ? w : a;
  });
  return Number(top.resetsAt);
}

/* A reset time as Codex's page writes it: the time alone on the day it is, else the date with the time. */
function resetWords(seconds, now = Date.now(), zone) {
  if (!(seconds > 0)) return '';
  const at = new Date(seconds * 1000);
  const tz = zone ? { timeZone: zone } : {};
  const day = (d) => new Intl.DateTimeFormat('en-US', { ...tz, year: 'numeric', month: 'numeric', day: 'numeric' }).format(d);
  try {
    return day(at) === day(new Date(now))
      ? at.toLocaleTimeString('en-US', { ...tz, timeStyle: 'short' })
      : at.toLocaleString('en-US', { ...tz, dateStyle: 'medium', timeStyle: 'short' });
  } catch (_) { return ''; }
}

/* The line for a turn stopped at the usage limit; with no hint, Codex's page's line without a sign-in. */
function usageLimitText(hint, { now = Date.now(), zone } = {}) {
  if (!hint || typeof hint !== 'object') return DEFAULT_TEXT;
  const way = wayOf(hint);
  return SAYS[way](way.startsWith('workspace') ? '' : resetWords(resetOf(hint), now, zone));
}

module.exports = { usageLimitText, wayOf, resetOf, resetWords, DEFAULT_TEXT };
