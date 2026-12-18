// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Claude Code page's permission mode picks as the host answers them, for Shift+Tab pressed several times in a row:
 *
 *   CYCLE_MS          how far apart two Shift+Tab presses can be and still go round the modes in one run, as Claude
 *                     Code's panel counts them
 *   cycleOf(cycle, now)
 *                     the run a press at `now` (ms) belongs to, { startedAt, lastAt }: `cycle` itself, moved on to `now`,
 *                     when its last press was less than CYCLE_MS before, else a new run starting at `now`. The host
 *                     keeps a mode passed through during a run as the one used last only while the run stays on a mode
 *                     that is kept (chat/src/host/claude-settings.js noteChoice)
 *   KEEP_MS           how long after its latest mode pick the page keeps it over options sent before the host had it
 *   keptPick(options, { heard, sent, picked, age })
 *                     the options of an 'options' message, with mode `picked`, the one the page shows, in place of the
 *                     message's while the host sent it before it had the page's latest mode pick: `heard` is the number
 *                     of the latest pick the host had then (chat/src/host/claude-mode-picks.js), `sent` the number of
 *                     the page's latest pick, `age` how many ms ago the page sent it, up to KEEP_MS, so that a pick the
 *                     host never heard of does not keep the page's mode for good. Otherwise, and for a message that does
 *                     not number the picks, `options` as they are
 *
 * No DOM of its own, so the tests can require it. The page loads it as window.ClaudeModePicks.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ClaudeModePicks = api;
}(typeof self !== 'undefined' ? self : this, () => {
  const CYCLE_MS = 5000;
  const KEEP_MS = 10000;

  function cycleOf(cycle, now) {
    const t = Number(now) || 0;
    if (cycle && typeof cycle.lastAt === 'number' && t - cycle.lastAt < CYCLE_MS) return { startedAt: cycle.startedAt, lastAt: t };
    return { startedAt: t, lastAt: t };
  }

  function keptPick(options, { heard, sent, picked, age } = {}) {
    if (!Array.isArray(options) || typeof heard !== 'number' || !(heard < sent) || !(age < KEEP_MS) || typeof picked !== 'string' || !picked) return options;
    return options.map((o) => {
      if (!o || o.id !== 'mode' || !Array.isArray(o.values) || !o.values.some((v) => v && v.value === picked)) return o;
      const shown = { ...o, value: picked };
      delete shown.pending;
      return shown;
    });
  }

  return { CYCLE_MS, KEEP_MS, cycleOf, keptPick };
}));
