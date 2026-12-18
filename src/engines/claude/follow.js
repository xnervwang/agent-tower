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
 *     leave a detached command or a worker behind, which the conversation finds only when asked (background.js);
 *   - with `home` (the Claude Code folder the conversation's transcript is in), its `claude --bg` sessions for each
 *     listener that comes to it (recall()).
 *
 * recall(). The program finds the `claude --bg` sessions a conversation started in an earlier process in its transcript
 * as it starts (background.js), and a conversation opened again, as after a reload, starts its program only with its
 * next message. Until then its sessions are found here, in the transcript and their records (background.js createJobs
 * fromTranscript), and read again every CHECK_MS while one has not ended or its cost may still come; once the program
 * runs, its own events carry them. A listener that comes to the conversation after it was handed out (a chat tab that
 * takes it up, the conversation host) is given the latest `background` event of each session, the conversation's own
 * or found here, a moment after it subscribes; the listeners there already hear what is found here as it is found.
 * The listeners the engine attached before (index.js attach()) are not among them.
 */
const { createNotices } = require('./notices');
const { createJobs } = require('./background');

const NUDGE_MS = 2000;
const CHECK_MS = 5000;

/* Of each conversation object: { subs, latest, say(ev) }, its listeners since recall() began and the latest event of
   each of its `claude --bg` sessions. */
const recalled = new WeakMap();

function recall(c, { home, log = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, onProcess = null, jobsOf = (dir) => createJobs({ dir, onProcess }), checkMs = CHECK_MS } = {}) {
  if (!c || typeof c.on !== 'function') return null;
  if (recalled.has(c)) { recalled.get(c).again(); return recalled.get(c); }
  const subs = new Set();
  const latest = new Map();
  const keep = (ev) => { if (ev && ev.type === 'background' && ev.kind === 'session' && typeof ev.id === 'string' && ev.id) latest.set(ev.id, ev); };
  const say = (ev) => { keep(ev); for (const fn of [...subs]) { try { fn(ev); } catch (_) { /* the listener's own */ } } };
  const on = c.on;
  /* The conversation's dispose() drops every listener: those here go with them, and the conversation's own events are
     kept again once a tab takes it up (again()). */
  let keeping = false;
  const again = () => { if (!keeping) { keeping = true; on.call(c, keep); } };
  const r = { subs, latest, say, again };
  recalled.set(c, r);
  again();
  const dispose = c.dispose;
  if (typeof dispose === 'function') c.dispose = (...a) => { subs.clear(); keeping = false; return dispose.apply(c, a); };
  /* A listener that comes later gets the latest event of each session, once it has finished subscribing. */
  c.on = (fn) => {
    const off = on.call(c, fn);
    subs.add(fn);
    if (latest.size) {
      const t = setTimer(() => { if (!subs.has(fn)) return; for (const ev of [...latest.values()]) { try { fn(ev); } catch (_) { /* its own */ } } }, 0);
      if (t && typeof t.unref === 'function') t.unref();
    }
    return () => { subs.delete(fn); return typeof off === 'function' ? off() : off && typeof off.dispose === 'function' ? off.dispose() : undefined; };
  };
  let jobs = null;
  let timer = null;
  const runs = () => { try { return typeof c.running === 'function' && c.running(); } catch (_) { return false; } };
  const tick = () => {
    timer = null;
    if (!jobs || runs()) return;
    try { for (const ev of jobs.check()) say(ev); } catch (e) { log(`the claude --bg sessions of ${c.id} could not be read again: ${(e && e.message) || e}`); }
    if (jobs.watching()) { timer = setTimer(tick, checkMs); if (timer && typeof timer.unref === 'function') timer.unref(); }
  };
  const first = setTimer(() => {
    if (runs()) return;
    let dir = '';
    try { dir = typeof home === 'function' ? home() : home; } catch (_) { dir = ''; }
    if (!dir) return;
    try {
      jobs = jobsOf(dir);
      const found = jobs.fromTranscript(c.id);
      if (found.length) log(`${found.length} claude --bg session(s) ${c.id} started earlier are shown again`);
      for (const ev of found) say(ev);
    } catch (e) { log(`the claude --bg sessions of ${c.id} could not be found again: ${(e && e.message) || e}`); return; }
    if (jobs.watching()) { timer = setTimer(tick, checkMs); if (timer && typeof timer.unref === 'function') timer.unref(); }
  }, 0);
  if (first && typeof first.unref === 'function') first.unref();
  r.dispose = () => { if (timer) clearTimer(timer); timer = null; };
  return r;
}

function follow(c, { followers, ctx = {}, log = () => {}, onRows = () => {}, home = null, setTimer = setTimeout, clearTimer = clearTimeout, onJobProcess = null } = {}) {
  if (!c || !c.id || !followers) return null;
  /* Before the notices listen, so that they learn the sessions found again too. */
  if (home) recall(c, { home, log, setTimer, clearTimer, onProcess: onJobProcess });
  let f = followers.get(c.id);
  if (!f) {
    const enabled = () => {
      if (typeof ctx.claudeSettings !== 'function') return true;
      const s = ctx.claudeSettings();
      return !s || s.detachedEndNotices !== false;
    };
    /* The work that stopped with another window's process of the conversation is kept in the storage folder
       (index.js onWorkStopped); what was told is claimed in the engine's folder, so that every window tells it once. */
    f = createNotices({ enabled, log, onRows, stoppedDir: ctx.storageDir || '', toldDir: ctx.dataDir || ctx.storageDir || '' });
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

module.exports = { follow, recall, NUDGE_MS, CHECK_MS };
