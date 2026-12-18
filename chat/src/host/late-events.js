// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The events a conversation gives between its history() and its first page. In the conversation host a turn goes on
 * while the window reloads, so events keep coming while the session manager opens the conversation and before the page
 * is made, and a page subscribes only when it is made: without these, the words of a reply under way would be missing
 * from the page.
 *
 *   keepLate(conv, opts)   keeps every event `conv` gives from now on, and adds to it
 *                            takeLate()  ends the keeping and returns the events kept, for the page to replay after
 *                                        the saved ones; [] once taken
 *                            dropLate()  forgets the events kept so far, as when the host gives the conversation's
 *                                        events anew, and goes on keeping
 *                            seeLate()   the events kept so far, kept on, for what is decided before the page takes
 *                                        them (chat/index.js show: whether it opens on messages)
 *                          Nothing is kept after opts.ms (by default LATE_MS), or once more than opts.max (LATE_MAX)
 *                          have come, as for a conversation no page takes up.
 *
 * A page draws an event that has no time of its own (an engine's text and reasoning as they stream) at the time it
 * reaches the page; a kept one reaches it only when the page is made, which can be long after, as when a message kept
 * by a closed window is answered with no page and the tab is clicked later. So each event kept without a time gets the
 * time it came (opts.now).
 */
const LATE_MS = 120000;
const LATE_MAX = 5000;

const timed = (ev, now) => (ev && typeof ev === 'object' && !(typeof ev.at === 'number' && isFinite(ev.at)) ? { ...ev, at: now() } : ev);

function keepLate(conv, { ms = LATE_MS, max = LATE_MAX, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now } = {}) {
  let late = [];
  let sub = null;
  let timer = null;
  const stop = () => {
    late = null;
    if (timer) { clearTimer(timer); timer = null; }
    const s = sub;
    sub = null;
    try { if (typeof s === 'function') s(); else if (s && typeof s.dispose === 'function') s.dispose(); } catch (_) { /* gone */ }
  };
  sub = conv.on((ev) => {
    if (!late) return;
    if (late.length < max) late.push(timed(ev, now));
    else stop();
  });
  timer = setTimer(stop, ms);
  if (timer && typeof timer.unref === 'function') timer.unref();
  conv.takeLate = () => { const out = late || []; stop(); return out; };
  conv.dropLate = () => { if (late) late = []; };
  conv.seeLate = () => (late ? late.slice() : []);
  return conv;
}

module.exports = { keepLate, LATE_MS, LATE_MAX };
