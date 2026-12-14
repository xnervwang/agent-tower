// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the engine does for each Conversation it hands out (index.js attach()) about the work the conversation leaves
 * running outside its program:
 *
 *   - its end notices and its Detached sessions row (notices.js), one follower per conversation kept in `followers`
 *     across the chat tabs that take it up, the notices on unless ctx.claudeSettings() says detachedEndNotices: false;
 *   - a look at that work NUDGE_MS after each tool result and each turn's end (checkBackground()): a Bash call can
 *     leave a detached command or a worker behind, which the conversation finds only when asked (background.js).
 */
const { createNotices } = require('./notices');

const NUDGE_MS = 2000;

function follow(c, { followers, ctx = {}, log = () => {}, onRows = () => {}, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  if (!c || !c.id || !followers) return null;
  let f = followers.get(c.id);
  if (!f) {
    const enabled = () => {
      if (typeof ctx.claudeSettings !== 'function') return true;
      const s = ctx.claudeSettings();
      return !s || s.detachedEndNotices !== false;
    };
    f = createNotices({ enabled, log, onRows });
    followers.set(c.id, f);
  }
  f.follow(c);
  if (typeof c.checkBackground === 'function') {
    let timer = null;
    c.on((ev) => {
      if (!ev || (ev.type !== 'toolResult' && ev.type !== 'turnEnd')) return;
      if (timer) clearTimer(timer);
      timer = setTimer(() => { timer = null; try { c.checkBackground(); } catch (_) { /* asked again later */ } }, NUDGE_MS);
      if (timer && typeof timer.unref === 'function') timer.unref();
    });
  }
  return f;
}

module.exports = { follow, NUDGE_MS };
