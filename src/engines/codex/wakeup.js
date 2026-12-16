// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Wake-ups (a part of the Codex engine, src/engines/codex/features.js): a conversation a window shows is sent a message
 * every few minutes while it is idle, so unfinished work goes on without the user.
 *
 * The model sets one with the work plan plugin's MCP tool set_wakeup, which writes <thread>.wakeup into the plugin's
 * data folder, $CODEX_HOME/plugins/data/agent-work-plan-agent-tower/: { thread, everyMinutes, prompt, setAt, expiresAt },
 * the times in epoch seconds and expiresAt seven days after setAt; clear_wakeup deletes it. <thread>.woke beside it is
 * written here: { firedAt }, in epoch milliseconds, when it was last sent, and `pausedAt` while it is paused.
 *
 * A wake-up is due everyMinutes after it was set or last sent. A timer looks every TICK_MS, and a due one goes out
 * through the conversation's own send(), as one message that opens a turn and whose first line, PREFIX, says the timer
 * sent it. It goes only once the conversation is idle and SETTLE_MS have passed since its last turn ended, so it never
 * lands in a turn or right on the heels of one; one that falls due during a turn is sent when the settling time after
 * that turn is over. Only conversations a window shows are woken: in a window's engine those open in it, and in the
 * conversation host (src/agent-host/host.js) those it keeps open while a window is attached to them, which the host
 * tells each one with setShown(shown). A conversation no window shows, its tabs and windows closed, is not woken, and
 * its wake-up is no work that keeps the host from closing it (pending.js); it is sent again once a window shows it.
 * Codex's writer lock lets one process at a time load a conversation, so no other window sends the same wake-up, and
 * one nobody has open is not started for it.
 *
 * The suggestion of Approve for me does not hold a wake-up back, though it holds the notices (conversation.js
 * holdsAutomaticTurns): it comes on the third approval given by hand, often in the very turn that sets the wake-up,
 * and stays until the user answers it or sends a message, while a wake-up is there to go on at its time whether or not
 * the user is there. Its message is no answer to the suggestion either, which still stands after it.
 *
 * Machines that share a home folder share the data folder. Codex's writer lock is a flock(), which Linux's NFS client
 * passes to the server unless the mount keeps locks local (`nolock`, `local_lock=flock` or `all`); with such a mount two
 * machines can have the same conversation open. So a send is claimed first: <thread>.waking, a folder made with mkdir (atomic on NFS too), holding
 * owner.json { pid, host, at }; the one that makes it reads <thread>.woke again, sends only if the wake-up is still due,
 * writes firedAt and removes the claim. A machine that finds the claim there leaves the send to its holder; a claim older
 * than CLAIM_STALE_MS, left by a machine that went away mid-send, is moved aside and taken.
 *
 * When the user stops a turn (turn/completed with the status interrupted), the conversation's wake-up pauses until a
 * turn starts again, and the send waiting for that turn's end is dropped. One past its expiry is deleted, and so is a
 * deleted conversation's (thread/deleted). While ctx.codexSettings() gives wakeUps: false (the token mode, its switch
 * in Custom, or a workspace not trusted) none is sent, paused or deleted; Show Status says so, and why, from its
 * wakeUpsOff: 'restricted', 'switch' or 'mode:<the token mode's label>'.
 *
 * The engine gets:
 *   wakeups(id)              the wake-ups set, of conversation `id`, or of every conversation when `id` is empty: each a
 *                            WakeUp below, returned at once
 *   removeWakeup(id)         Promise<boolean>: deletes its files, false when there was none
 *   onDidChangeWakeups(fn)   { dispose }; fn({ sessionId }) when one is set, sent, paused, resumed, expires or goes
 *   checkWakeups()           Promise of how many were sent by a check made now
 *   wakeupMessage(text)      { prompt } when `text` is a message a wake-up sent, the prompt without its first line;
 *                            null for any other
 * and each Conversation wakeup(), its WakeUp or null, removeWakeup(), and setShown(shown), whether a window shows it
 * now (a conversation never told is taken as shown: a window's engine opens only what its tabs show).
 * A WakeUp is { sessionId, prompt, everyMinutes, setAt, expiresAt, firedAt, nextAt, paused, open, armed }: times in
 * epoch milliseconds, firedAt 0 before it was first sent, nextAt 0 while paused, `open` whether its conversation is open
 * in this engine and a window shows it, which is when it is sent, and `armed` whether it will be sent: open, not paused
 * and wake-ups on. A conversation's pending list (pending.js) carries it while it is open, so that the session table
 * knows the conversation set an alarm of its own.
 *
 * ctx.wakeupTiming, for tests: { now, tickMs, settleMs }, read each time; a tickMs of 0 starts no timer.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { hostName } = require('../../agent-host/dirs');
const replaceFile = require('./replace-file');

const PLAN_FOLDER = 'agent-work-plan-agent-tower';
const SUFFIX = '.wakeup';
const STATE = '.woke';
const CLAIM = '.waking';
/* A claim is held for as long as it takes to read and write one small file. */
const CLAIM_STALE_MS = 60e3;
/* The first line of every message a wake-up sends, by which the chat page tells it from what the user typed
   (chat/src/ui/view-model.js WAKEUP_LINE). */
const PREFIX = '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything '
  + 'waiting for one.]\n';
const THREAD = /^[0-9A-Fa-f][0-9A-Fa-f-]{7,}$/;
const TICK_MS = 30e3;
/* Agent Tower announces a reply after five seconds without a new turn; a wake-up sent inside that time would hold the
   notice back until its own turn ended. */
const SETTLE_MS = 10e3;

function readJson(file) {
  try { const v = JSON.parse(fs.readFileSync(file, 'utf8')); return v && typeof v === 'object' ? v : null; } catch (_) { return null; }
}

/* The temporary name carries the machine as well as the process: two machines sharing the folder can have one id. */
function writeJson(file, value) {
  const tmp = `${file}.${hostName()}.${process.pid}.tmp`;
  try { fs.writeFileSync(tmp, JSON.stringify(value)); replaceFile.renameSync(tmp, file); } catch (_) { try { fs.unlinkSync(tmp); } catch (e) { /* gone */ } }
}

/* The wake-ups in folder `dir` (only those of `names` when given), as { thread, everyMinutes, prompt, setMs, expiresMs,
   expired }; one that is not whole is left out. */
function listed(dir, now, names = null) {
  let all;
  try { all = (names || fs.readdirSync(dir)).filter((n) => n.endsWith(SUFFIX)); } catch (_) { return []; }
  const out = [];
  for (const n of all.sort()) {
    const thread = n.slice(0, -SUFFIX.length);
    const w = THREAD.test(thread) && readJson(path.join(dir, n));
    if (!w) continue;
    const every = Math.floor(+w.everyMinutes);
    const expiresMs = +w.expiresAt * 1000, setMs = +w.setAt * 1000;
    if (!(every >= 1) || typeof w.prompt !== 'string' || !w.prompt.trim() || !Number.isFinite(expiresMs) || !Number.isFinite(setMs)) continue;
    out.push({ thread, everyMinutes: every, prompt: w.prompt, setMs, expiresMs, expired: now >= expiresMs });
  }
  return out;
}

/* When wake-up `w` of folder `dir` was last sent and since when it is paused, 0 for either it has not been. The plugin's
   clear_wakeup leaves <thread>.woke behind, so a pause from before the wake-up was set belongs to an earlier one. */
function stateOf(dir, w) {
  const st = readJson(path.join(dir, `${w.thread}${STATE}`)) || {};
  const pausedMs = +st.pausedAt || 0;
  return { firedMs: +st.firedAt || 0, pausedMs: pausedMs >= w.setMs ? pausedMs : 0 };
}

const nextOf = (w, st) => (st.pausedMs ? 0 : Math.max(w.setMs, st.firedMs) + w.everyMinutes * 60e3);

/* Claims the send of wake-up `thread` in folder `dir`: a function that gives the claim up, or null when another window,
   here or on another machine, holds it. */
function claim(dir, thread) {
  const at = path.join(dir, `${thread}${CLAIM}`);
  for (let tries = 0; tries < 2; tries++) {
    try {
      fs.mkdirSync(at);
      try { fs.writeFileSync(path.join(at, 'owner.json'), JSON.stringify({ pid: process.pid, host: hostName(), at: Date.now() })); } catch (_) { /* held by age alone */ }
      return () => { try { fs.rmSync(at, { recursive: true, force: true }); } catch (_) { /* taken over */ } };
    } catch (e) {
      if (!e || e.code !== 'EEXIST') return null;
    }
    let stale = false;
    try { stale = Date.now() - fs.statSync(at).mtimeMs > CLAIM_STALE_MS; } catch (_) { continue; }
    if (!stale) return null;
    /* Moved aside first, so that of two windows taking it over only one does. */
    const aside = `${at}.stale-${crypto.randomBytes(4).toString('hex')}`;
    try { fs.renameSync(at, aside); } catch (_) { return null; }
    fs.rmSync(aside, { recursive: true, force: true });
  }
  return null;
}

function wakeupMessage(text) {
  const t = String(text == null ? '' : text).replace(/\r\n/g, '\n');
  return t.startsWith(PREFIX) ? { prompt: t.slice(PREFIX.length) } : null;
}

const utc = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace('T', ' ')} UTC`;

function create(api) {
  const { ctx = {}, log = () => {}, open } = api;
  const timing = () => (ctx.wakeupTiming && typeof ctx.wakeupTiming === 'object' ? ctx.wakeupTiming : {});
  const now = () => (typeof timing().now === 'function' ? timing().now() : Date.now());
  const settleMs = () => (Number.isFinite(timing().settleMs) ? timing().settleMs : SETTLE_MS);
  const env = ctx.env || process.env;
  const settings = () => { try { return typeof ctx.codexSettings === 'function' ? ctx.codexSettings() || null : null; } catch (_) { return null; } };
  const enabled = () => { const s = settings(); return !(s && s.wakeUps === false); };
  /* Why none is sent, for Show Status. */
  const offWhy = () => {
    const off = (settings() || {}).wakeUpsOff;
    if (off === 'restricted') return 'the workspace is in Restricted Mode';
    if (off === 'switch') return 'agentTower.chat.codex.wakeUps is off';
    if (typeof off === 'string' && off.startsWith('mode:') && off.length > 5) return `the token mode is ${off.slice(5)}`;
    return 'the token mode or agentTower.chat.codex.wakeUps turns them off';
  };
  /* Whether a window shows each conversation, as the conversation host tells it (setShown); one never told is shown. */
  const shown = new WeakMap();
  const shownOf = (c) => !!c && shown.get(c) !== false;
  const folderOf = (home) => path.join(home, 'plugins', 'data', PLAN_FOLDER);
  /* A channel's Codex home: its own CODEX_HOME over the extension's, else Codex's default. */
  const homeOfChannel = (ch) => (ch && ch.env && ch.env.CODEX_HOME) || env.CODEX_HOME || path.join(ctx.home || os.homedir(), '.codex');
  const channelNamed = (name) => { try { return typeof api.pick === 'function' ? api.pick(name) : null; } catch (_) { return null; } };
  /* The data folder of a conversation: in the Codex home its app-server said it uses, else its channel's. */
  const dirOfConv = (c) => {
    const s = c && c._server;
    return folderOf((s && s.info && s.info.codexHome) || homeOfChannel(channelNamed(c && c._channel)));
  };
  /* Every data folder this window's conversations can use: each running app-server's, each channel's, each open
     conversation's. */
  function dirs() {
    const out = new Set();
    for (const s of typeof api.ownServers === 'function' ? api.ownServers() : []) if (s && s.info && s.info.codexHome) out.add(folderOf(s.info.codexHome));
    let chans = [];
    try { chans = typeof ctx.channels === 'function' ? ctx.channels() || [] : []; } catch (_) { chans = []; }
    for (const c of chans.length ? chans : [null]) out.add(folderOf(homeOfChannel(c)));
    for (const c of open.values()) out.add(dirOfConv(c));
    return [...out];
  }

  /* For each conversation this engine made: whether a turn of it runs or is starting, when its last one ended, and the
     send waiting for the settling time after it. */
  const runs = new WeakMap();
  const runOf = (c) => {
    let r = runs.get(c);
    if (!r) { r = { busy: false, endMs: 0, timer: null }; runs.set(c, r); }
    return r;
  };
  const timers = new Set();
  const drop = (r) => { if (r && r.timer) { clearTimeout(r.timer); timers.delete(r.timer); r.timer = null; } };

  const listeners = new Set();
  /* What each wake-up looked like at the last look, so that a change is announced once. */
  const seen = new Map();

  function infoOf(dir, w) {
    const st = stateOf(dir, w);
    const shownHere = open.has(w.thread) && shownOf(open.get(w.thread));
    return { sessionId: w.thread, prompt: w.prompt, everyMinutes: w.everyMinutes, setAt: w.setMs, expiresAt: w.expiresMs,
      firedAt: st.firedMs, nextAt: nextOf(w, st), paused: !!st.pausedMs, open: shownHere,
      armed: !st.pausedMs && shownHere && enabled() };
  }

  /* The wake-ups set and not expired, a conversation's first one found when two folders have one. */
  function all() {
    const at = now();
    const out = [];
    const ids = new Set();
    for (const d of dirs()) {
      for (const w of listed(d, at)) {
        if (w.expired || ids.has(w.thread)) continue;
        ids.add(w.thread);
        out.push(infoOf(d, w));
      }
    }
    return out;
  }

  /* Announces each wake-up that is new, changed or gone since the last look, and those of `also` in any case. */
  function look(also = []) {
    const list = all();
    const fresh = new Map(list.map((w) => [w.sessionId, JSON.stringify([w.prompt, w.everyMinutes, w.setAt, w.expiresAt, w.firedAt, w.paused])]));
    const differ = [...fresh].filter(([id, sig]) => seen.get(id) !== sig).map(([id]) => id)
      .concat([...seen.keys()].filter((id) => !fresh.has(id)));
    for (const id of also) if (!differ.includes(id)) differ.push(id);
    seen.clear();
    for (const [id, sig] of fresh) seen.set(id, sig);
    for (const sessionId of differ) {
      for (const fn of [...listeners]) { try { fn({ sessionId }); } catch (e) { log(`wake-up listener: ${e.message}`); } }
    }
    return list;
  }

  function later(c, ms) {
    const r = runOf(c);
    drop(r);
    const timer = setTimeout(() => {
      timers.delete(timer);
      if (r.timer === timer) r.timer = null;
      try { if (wake(c)) look(); } catch (e) { log(`wake-up for ${c.id}: ${e.message}`); }
    }, Math.max(0, ms));
    if (timer.unref) timer.unref();
    r.timer = timer;
    timers.add(timer);
  }

  /* Sends `c`'s wake-up when it is due and `c` can take it now, and says whether it did. When only the settling time
     after its last turn is left, the send waits for that. */
  function wake(c) {
    if (!enabled() || !c || open.get(c.id) !== c || !shownOf(c)) return false;
    const dir = dirOfConv(c);
    const w = listed(dir, now(), [`${c.id}${SUFFIX}`])[0];
    if (!w || w.expired) return false;
    const st = stateOf(dir, w);
    if (st.pausedMs || now() < nextOf(w, st)) return false;
    const r = runOf(c);
    if (r.busy || (c.status !== 'idle' && c.turnRunning !== false)) return false;
    const left = r.endMs + settleMs() - now();
    if (left > 0) { later(c, left); return false; }
    const release = claim(dir, c.id);
    if (!release) return false;
    try {
      /* Read again under the claim: another machine with the conversation open may have sent it meanwhile. */
      const again = stateOf(dir, w);
      if (again.pausedMs || now() < nextOf(w, again)) return false;
      writeJson(path.join(dir, `${c.id}${STATE}`), { firedAt: now() });
    } finally { release(); }
    drop(r);
    r.busy = true;
    Promise.resolve(c.send(PREFIX + w.prompt)).then((end) => {
      if (end && end.reason === 'error') log(`wake-up for ${c.id}: ${(end.error && end.error.message) || 'not sent'}`);
    }, (e) => log(`wake-up for ${c.id}: ${e.message}`));
    return true;
  }

  function removeFiles(id) {
    let had = false;
    for (const d of dirs()) {
      try { fs.unlinkSync(path.join(d, `${id}${SUFFIX}`)); had = true; } catch (_) { /* none here */ }
      try { fs.unlinkSync(path.join(d, `${id}${STATE}`)); } catch (_) { /* none here */ }
      try { fs.rmSync(path.join(d, `${id}${CLAIM}`), { recursive: true, force: true }); } catch (_) { /* none here */ }
    }
    return had;
  }

  async function remove(id) {
    const thread = String(id || '');
    if (!THREAD.test(thread)) return false;
    const had = removeFiles(thread);
    const c = open.get(thread);
    if (c) drop(runs.get(c));
    look(had ? [thread] : []);
    return had;
  }

  /* One check: expired wake-ups are deleted and every due one of a conversation open here is sent. */
  async function check() {
    if (!enabled()) { look(); return 0; }
    const at = now();
    for (const d of dirs()) {
      for (const w of listed(d, at)) {
        if (!w.expired) continue;
        for (const f of [SUFFIX, STATE]) { try { fs.unlinkSync(path.join(d, `${w.thread}${f}`)); } catch (_) { /* gone */ } }
      }
    }
    let n = 0;
    for (const c of [...open.values()]) { try { if (wake(c)) n++; } catch (e) { log(`wake-up for ${c.id}: ${e.message}`); } }
    look();
    return n;
  }

  const tickMs = Number.isFinite(timing().tickMs) ? timing().tickMs : TICK_MS;
  let interval = null;
  if (tickMs > 0) {
    let busy = false;
    interval = setInterval(() => {
      if (busy) return;
      busy = true;
      check().catch((e) => log(`wake-ups: ${e.message}`)).finally(() => { busy = false; });
    }, tickMs);
    if (interval.unref) interval.unref();
  }

  const wakeups = (id) => (id ? all().filter((w) => w.sessionId === String(id)) : all());

  return {
    engine: {
      wakeups,
      removeWakeup: remove,
      onDidChangeWakeups(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
      checkWakeups: check,
      wakeupMessage,
    },
    conversation(c) {
      const r = runOf(c);
      c.on((ev) => {
        if (ev.type === 'userMessage' || ev.type === 'turnStart') r.busy = true;
        else if (ev.type === 'turnEnd') {
          r.busy = false;
          r.endMs = now();
          /* The turn may have set or cleared the wake-up. */
          look();
          if (fs.existsSync(path.join(dirOfConv(c), `${c.id}${SUFFIX}`))) later(c, settleMs());
        }
      });
      return {
        wakeup: () => wakeups(c.id)[0] || null,
        removeWakeup: () => remove(c.id),
        setShown(on) {
          const was = shownOf(c);
          shown.set(c, !!on);
          if (was === !!on) return;
          if (!on) drop(runs.get(c));
          try { if (!(on && wake(c))) look([c.id]); else look(); } catch (e) { log(`wake-up for ${c.id}: ${e.message}`); }
        },
      };
    },
    onNotification(method, p) {
      const id = p && typeof p.threadId === 'string' ? p.threadId : '';
      if (!THREAD.test(id)) return;
      if (method === 'thread/deleted') { if (removeFiles(id)) look([id]); return; }
      if ((method !== 'turn/completed' && method !== 'turn/started') || !enabled()) return;
      const c = open.get(id);
      const dir = c ? dirOfConv(c) : '';
      if (!dir || !fs.existsSync(path.join(dir, `${id}${SUFFIX}`))) return;
      const file = path.join(dir, `${id}${STATE}`);
      if (method === 'turn/completed' && p.turn && p.turn.status === 'interrupted') {
        writeJson(file, { ...(readJson(file) || {}), pausedAt: now() });
        drop(runs.get(c));
        look();
      } else if (method === 'turn/started') {
        const st = readJson(file);
        if (st && st.pausedAt) { writeJson(file, { firedAt: +st.firedAt || 0 }); look(); }
      }
    },
    /* Show Status's lines about wake-ups. */
    status() {
      const list = all();
      if (!list.length) return ['Wake-ups: none set'];
      return [`Wake-ups: ${list.length} set${enabled() ? '' : `, NOT SENT (${offWhy()})`}`,
        ...list.map((w) => `  ${w.sessionId}: every ${w.everyMinutes} min, ${w.paused ? 'paused until a turn starts' : `next ${utc(w.nextAt)}`}, `
          + `until ${utc(w.expiresAt)}, ${w.open ? 'a window shows its conversation' : 'no window here shows its conversation, so it is not sent'}`)];
    },
    dispose() {
      if (interval) clearInterval(interval);
      interval = null;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      listeners.clear();
    },
  };
}

module.exports = { create, wakeupMessage, listed, PREFIX, PLAN_FOLDER, SUFFIX, STATE, CLAIM, CLAIM_STALE_MS, TICK_MS, SETTLE_MS };
