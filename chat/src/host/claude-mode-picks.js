// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The permission mode picks a Claude Code page sends its chat tab (src/ui/chat-panel.js setOption), so that Shift+Tab
 * pressed again before the conversation took the last pick goes on from the mode the page shows, as in Claude Code's
 * panel, where a mode shows from the moment it is picked. createModePicks() gives, for one tab:
 *
 *   pick(value, n)    a pick of mode `value`, the page's pick number `n` when it numbers it, and returns its token; the
 *                     latest pick is the one shown until it is answered
 *   answered(token)   the conversation took or refused that pick: once the latest one is answered the options say the
 *                     conversation's own mode again
 *   shown(options)    the options to send the page: the latest pick not yet answered in place of the mode option's
 *                     value, so that options the conversation reports meanwhile (an earlier pick's answer among them)
 *                     do not bring an earlier mode back
 *   heard()           the number of the page's latest pick the tab has had, 0 for none, which goes with the options: the
 *                     page keeps the mode it picked last over that of options sent before the tab had that pick
 *                     (media/claude-mode-picks.js keptPick)
 */
function createModePicks() {
  let heard = 0;
  let latest = null;
  return {
    pick(value, n) {
      if (typeof n === 'number' && Number.isFinite(n) && n > heard) heard = n;
      latest = { value: String(value || '') };
      return latest;
    },
    answered(token) { if (token && latest === token) latest = null; },
    shown(options) {
      if (!latest || !Array.isArray(options)) return options;
      const want = latest.value;
      return options.map((o) => {
        if (!o || o.id !== 'mode' || !Array.isArray(o.values) || !o.values.some((v) => v && v.value === want)) return o;
        const shown = { ...o, value: want };
        delete shown.pending;
        return shown;
      });
    },
    heard: () => heard,
  };
}

module.exports = { createModePicks };
