// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Wake-ups of the OpenCode conversations this window shows: a conversation's message to itself every few minutes, so
 * that unfinished work goes on without the user.
 *
 * The model sets one with the work plan plugin's set_wakeup tool (opencode-plugin/agent-work-plan/index.js), which
 * writes <plans>/<session id>.wakeup: { session, everyMinutes, prompt, setAt, expiresAt }, the times in epoch seconds
 * and expiresAt seven days after setAt, as Codex's plugin writes its own; clear_wakeup deletes it. <session id>.woke
 * beside it is written here: { firedAt }, in epoch milliseconds, when it was last sent, and `pausedAt` while it is
 * paused. The plugin offers the two tools only while config.json says wake-ups are on (src/host/work-plan.js).
 *
 * A wake-up is due everyMinutes after it was set or last sent. A due one goes out through the conversation's gate
 * (idle-turns.js) as one message that opens a turn, whose first line (tower-turns.js WAKEUP_PREFIX, the chat page's
 * WAKEUP_LINE) says the timer sent it: only while a chat page of this window shows the conversation, once it is idle
 * and has settled after its last turn. One that falls due during a turn goes once that turn is over; due times that
 * passed while no page showed the conversation are one message when a page shows it again, not one each.
 *
 * Nothing is read or timed while no page shows an OpenCode conversation. The file is read when a page opens the
 * conversation, when each of its turns ends (the turn may have set, changed or cleared it), when its agent map asks, and
 * when it is due; between those, one timer per conversation waits for its due time, only while it has one set.
 *
 * Each send is claimed first, as Codex's is (src/engines/codex/wakeup.js): <session id>.waking, a folder made with
 * mkdir, holding owner.json { pid, host, at }; the window that makes it reads <session id>.woke again, sends only if the
 * wake-up is still due, writes firedAt before the message goes and removes the claim. A conversation's lock
 * (locks.js) keeps it to one window, but a reloaded window whose old extension host still runs, or two machines sharing
 * the home folder, can have it open together for a moment: firedAt is what keeps a reload, a page opened again or the
 * conversation host taking the conversation over from sending a due time twice. A claim older than CLAIM_STALE_MS was
 * left by a window that went away mid-send, and is taken over.
 *
 * When the user stops a turn (its turnEnd reason 'aborted'), the wake-up pauses until a turn starts again; a window
 * closing stops its gates (idle-turns.js dispose()) before it stops their turns, so closing it pauses none. One past its
 * expiry is deleted, as is a deleted conversation's (src/workplan removePlan). While enabled() is false (the token mode,
 * agentTower.chat.opencode.wakeUps in Custom, or a workspace not trusted) none is sent, paused or deleted.
 *
 * list(id) gives the conversation's wake-up for its agent map (src/host/agent-map.js wakeupsOf): [{ sessionId, prompt,
 * everyMinutes, setAt, expiresAt, firedAt, nextAt, paused, open, armed }], times in epoch milliseconds, nextAt 0 while
 * paused, `open` whether a page of this window shows it and `armed` whether it will be sent. remove(id) deletes its
 * files (the map's Remove). onDidChange(fn) calls fn({ sessionId }) when one is set, sent, paused, resumed, removed or
 * expires, as far as this window sees.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WAKEUP_PREFIX } = require('../opencode/tower-turns');

const SUFFIX = '.wakeup';
const STATE = '.woke';
const CLAIM = '.waking';
const CLAIM_STALE_MS = 60e3;
const SESSION = /^ses_[0-9A-Za-z]{8,64}$/;
/* The longest wait one setTimeout takes; a later due time is looked at again then. */
const MAX_WAIT_MS = 2 ** 31 - 1;

function readJson(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
}

function writeJson(file, value) {
  const tmp = `${file}.${os.hostname()}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify(value)); fs.renameSync(tmp, file); } catch (_) { try { fs.unlinkSync(tmp); } catch (e) { /* gone */ } }
}

/* Conversation `id`'s wake-up in folder `dir`: { everyMinutes, prompt, setMs, expiresMs }, or null for none or one that
   is not whole. */
function readWakeup(dir, id) {
  if (!SESSION.test(String(id || ''))) return null;
  const w = readJson(path.join(dir, `${id}${SUFFIX}`));
  if (!w) return null;
  const every = Math.floor(+w.everyMinutes);
  const setMs = +w.setAt * 1000, expiresMs = +w.expiresAt * 1000;
  if (!(every >= 1) || typeof w.prompt !== 'string' || !w.prompt.trim() || !Number.isFinite(setMs) || !Number.isFinite(expiresMs)) return null;
  if (typeof w.session === 'string' && w.session && w.session !== id) return null;
  return { everyMinutes: every, prompt: w.prompt, setMs, expiresMs };
}

/* When it was last sent and since when it is paused, 0 for either it has not been. clear_wakeup leaves the .woke file
   behind, so a time from before the wake-up was set belongs to an earlier one. */
function stateOf(dir, id, w) {
  const st = readJson(path.join(dir, `${id}${STATE}`)) || {};
  const firedMs = +st.firedAt || 0, pausedMs = +st.pausedAt || 0;
  return { firedMs: firedMs >= w.setMs ? firedMs : 0, pausedMs: pausedMs >= w.setMs ? pausedMs : 0 };
}

const nextOf = (w, st) => (st.pausedMs ? 0 : Math.max(w.setMs, st.firedMs) + w.everyMinutes * 60e3);

/* Claims the send of `id`'s wake-up in folder `dir`: a function that gives the claim up, or null while another window
   holds it. */
function claim(dir, id, now = Date.now) {
  const at = path.join(dir, `${id}${CLAIM}`);
  for (let tries = 0; tries < 2; tries++) {
    try {
      fs.mkdirSync(at);
      try { fs.writeFileSync(path.join(at, 'owner.json'), JSON.stringify({ pid: process.pid, host: os.hostname(), at: now() })); } catch (_) { /* held by age alone */ }
      return () => { try { fs.rmSync(at, { recursive: true, force: true }); } catch (_) { /* taken over */ } };
    } catch (e) {
      if (!e || e.code !== 'EEXIST') return null;
    }
    let stale = false;
    try { stale = now() - fs.statSync(at).mtimeMs > CLAIM_STALE_MS; } catch (_) { continue; }
    if (!stale) return null;
    /* Moved aside first, so that of two windows taking it over only one does. */
    const aside = `${at}.stale-${crypto.randomBytes(4).toString('hex')}`;
    try { fs.renameSync(at, aside); } catch (_) { return null; }
    fs.rmSync(aside, { recursive: true, force: true });
  }
  return null;
}

/* Deletes conversation `id`'s wake-up files in `dir`; whether there was a wake-up. */
function removeFiles(dir, id) {
  if (!SESSION.test(String(id || ''))) return false;
  let had = false;
  try { fs.unlinkSync(path.join(dir, `${id}${SUFFIX}`)); had = true; } catch (_) { /* none */ }
  try { fs.unlinkSync(path.join(dir, `${id}${STATE}`)); } catch (_) { /* none */ }
  try { fs.rmSync(path.join(dir, `${id}${CLAIM}`), { recursive: true, force: true }); } catch (_) { /* none */ }
  return had;
}

/*
 * `turns` is the window's idle-turns.js; `dir()` the plans folder; `enabled()` whether wake-ups are sent now. `now`,
 * `timers` ({ setTimeout, clearTimeout }) and `claimRetryMs` are for the checks.
 */
function createWakeups({ turns, dir, enabled = () => true, now = Date.now, timers = {}, log = () => {}, claimRetryMs = CLAIM_STALE_MS } = {}) {
  const setTimer = timers.setTimeout || setTimeout;
  const clearTimer = timers.clearTimeout || clearTimeout;
  const folder = () => { try { return String((typeof dir === 'function' ? dir() : dir) || ''); } catch (_) { return ''; } };
  const on = () => { try { return enabled() !== false; } catch (_) { return false; } };
  const listeners = new Set();
  /* Each open conversation's follower, by session id. */
  const followed = new Map();
  let disposed = false;
  const changed = (sessionId) => { for (const fn of [...listeners]) { try { fn({ sessionId }); } catch (e) { log(`a wake-up listener: ${e.message}`); } } };

  function stopTimer(f) { if (f.timer) { clearTimer(f.timer); f.timer = null; } }
  function stopWait(f) { if (f.cancel) { f.cancel(); f.cancel = null; } }

  /* Reads the conversation's wake-up and waits for its due time, or for the gate once it is due. */
  function look(f) {
    if (disposed || f.gate.closed) return;
    stopTimer(f);
    const d = folder();
    const w = d ? readWakeup(d, f.id) : null;
    const sig = w ? JSON.stringify([w.prompt, w.everyMinutes, w.setMs, w.expiresMs, stateOf(d, f.id, w)]) : '';
    if (sig !== f.sig) { f.sig = sig; changed(f.id); }
    if (!w) { stopWait(f); return; }
    if (now() >= w.expiresMs) {
      if (on()) { removeFiles(d, f.id); f.sig = ''; changed(f.id); }
      stopWait(f);
      return;
    }
    if (!on()) { stopWait(f); return; }
    const next = nextOf(w, stateOf(d, f.id, w));
    if (!next) { stopWait(f); return; }
    const left = next - now();
    if (left > 0) {
      stopWait(f);
      f.timer = setTimer(() => { f.timer = null; look(f); }, Math.min(left, MAX_WAIT_MS));
      if (f.timer && typeof f.timer.unref === 'function') f.timer.unref();
      return;
    }
    if (!f.cancel) f.cancel = f.gate.whenReady(() => { f.cancel = null; send(f); });
  }

  /* The gate is ready: sends the wake-up if it is still due. */
  function send(f) {
    if (disposed || f.gate.closed || !on()) return;
    const d = folder();
    const w = d ? readWakeup(d, f.id) : null;
    if (!w || now() >= w.expiresMs) { look(f); return; }
    const st = stateOf(d, f.id, w);
    if (st.pausedMs || now() < nextOf(w, st)) { look(f); return; }
    const release = claim(d, f.id, now);
    if (!release) {
      /* Another window sends it, or went away mid-send: looked at again once its claim would be stale. */
      stopTimer(f);
      f.timer = setTimer(() => { f.timer = null; look(f); }, claimRetryMs);
      if (f.timer && typeof f.timer.unref === 'function') f.timer.unref();
      return;
    }
    try {
      const again = stateOf(d, f.id, w);
      if (again.pausedMs || now() < nextOf(w, again)) { look(f); return; }
      writeJson(path.join(d, `${f.id}${STATE}`), { firedAt: now() });
    } finally { release(); }
    look(f);
    f.gate.send(WAKEUP_PREFIX + w.prompt).then((end) => {
      if (end && end.reason === 'error') log(`the wake-up of ${f.id} was not answered: ${(end.error && end.error.message) || 'it was not sent'}`);
    });
  }

  function follow(gate) {
    if (disposed || !SESSION.test(gate.id) || followed.has(gate.id)) return;
    const f = { id: gate.id, gate, timer: null, cancel: null, sig: null };
    followed.set(gate.id, f);
    const off = gate.conv.on((ev) => {
      if (disposed || gate.closed || !ev || typeof ev !== 'object') return;
      if (ev.type === 'turnEnd') {
        const d = folder();
        if (ev.reason === 'aborted' && on() && d && readWakeup(d, f.id)) {
          const file = path.join(d, `${f.id}${STATE}`);
          writeJson(file, { ...(readJson(file) || {}), pausedAt: now() });
        }
        look(f);
      } else if (ev.type === 'turnStart') {
        const d = folder();
        const w = d ? readWakeup(d, f.id) : null;
        if (w && stateOf(d, f.id, w).pausedMs && on()) {
          const st = readJson(path.join(d, `${f.id}${STATE}`)) || {};
          writeJson(path.join(d, `${f.id}${STATE}`), { firedAt: +st.firedAt || 0 });
          look(f);
        }
      }
    });
    gate.onClose(() => {
      stopTimer(f);
      stopWait(f);
      if (typeof off === 'function') off();
      if (followed.get(f.id) === f) followed.delete(f.id);
      if (!disposed) changed(f.id);
    });
    look(f);
  }

  const sub = turns && typeof turns.onOpen === 'function' ? turns.onOpen(follow) : null;

  function info(id) {
    const d = folder();
    const w = d ? readWakeup(d, id) : null;
    if (!w || now() >= w.expiresMs) return null;
    const st = stateOf(d, id, w);
    const open = followed.has(id);
    return { sessionId: id, prompt: w.prompt, everyMinutes: w.everyMinutes, setAt: w.setMs, expiresAt: w.expiresMs, firedAt: st.firedMs,
      nextAt: nextOf(w, st), paused: !!st.pausedMs, open, armed: open && !st.pausedMs && on() };
  }

  return {
    list(id) { const w = info(String(id || '')); return w ? [w] : []; },
    async remove(id) {
      const sid = String(id || '');
      const d = folder();
      const had = d ? removeFiles(d, sid) : false;
      const f = followed.get(sid);
      if (f) look(f); else if (had) changed(sid);
      return had;
    },
    /* Reads again what each open conversation has set, as after the setting turned wake-ups on or off. */
    refresh() { for (const f of followed.values()) look(f); },
    onDidChange(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
    dispose() {
      disposed = true;
      if (sub) sub.dispose();
      for (const f of followed.values()) { stopTimer(f); stopWait(f); }
      followed.clear();
      listeners.clear();
    },
  };
}

module.exports = { createWakeups, readWakeup, stateOf, nextOf, claim, removeFiles, SUFFIX, STATE, CLAIM, CLAIM_STALE_MS };
