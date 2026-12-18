// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tells a Claude Code conversation, with a turn of its own, that work it left running outside its program has news:
 * a `claude --bg` session it started has ended (done, failed, stopped, or its process died) or stopped to wait for an
 * answer or a permission (its `needs`), or a command it left detached is no longer running. Claude Code wakes a conversation when one of its own
 * background tasks ends, but not for these, so without this the conversation learns of them only by looking.
 *
 * The news comes from the conversation's `background` events (background.js, left-running.js), and only what changed
 * while a chat tab had the conversation is news, so that opening a conversation never starts a turn. Each follow()
 * (a tab took the conversation up) begins a stretch, from `followedAt`: an event made before it (a session's latest
 * event that follow.js hands a listener that comes later) or one with `found` set (a session found again in the
 * transcript, as the conversation is opened or its program starts) only says how the work is, and a change is news
 * only from there on. A session first heard of otherwise was launched while the tab has it, and what it does next is
 * news from its first event. A session that ended is news only if it ended within the stretch: by its record's end
 * time (`endedAt`), or, for one whose process died, which has none, if it was seen still running within it. What ends
 * while no tab has the conversation, and what still waited to be told when the tab let it go, is never told. Nor is a
 * session the conversation stopped or removed itself in a Bash call (OWN_STOP, OWN_LOOP), nor a detached command whose
 * program none of the conversation's Bash commands named (left-running.js `ran`), such as a server a tool started on
 * the way.
 *
 * Each change is told once to a conversation, whichever window or process sees it: before it is kept to be told its key
 * is claimed with a file of its own in TOLD_DIR of `toldDir` (the engine's storage folder, which every window of the
 * machine shares), made only if there is none (claim()). A window reloaded, a conversation opened again or one open in
 * two windows at once does not tell it again. Claims older than TOLD_KEEP_MS are removed as a follower first claims.
 *
 * Changes that come close together are told in one notice: it goes once BATCH_QUIET_MS have passed since the latest, or
 * BATCH_MAX_MS since the first, and only while the conversation is idle and a chat tab has it; otherwise when its next
 * turn ends. The notice is a message to the program (send()), which starts a turn when none
 * runs; its text begins with NOTICE_HEAD, which the chat page keys on to tell it from a message the user typed
 * (chat/src/ui/view-model.js). Nothing is told, or kept to be told, while `enabled()` says the notices are off (the
 * token mode decides it in the window, ctx.claudeSettings().detachedEndNotices); with no answer from the window they
 * are on, as in the default token mode. A detached command was not started by this extension, so its exit code is not
 * known.
 *
 * The follower also keeps the conversation's `claude --bg` sessions for Account & usage: rows() gives the Detached
 * sessions row, their count and the cost of those that have ended.
 *
 * Work that stopped with another process. A conversation open in one window and taken over by another loses the
 * background commands, monitors and subagents that ran inside the program of the window that let it go: they end with
 * that program (background.js stopped()), and the program of the window that took it over never had them. The window
 * that lets it go writes them with recordStopped() into STOPPED_DIR of the engine's storage folder, which every window
 * of the machine shares; the follower of the window that takes the conversation up (`stoppedDir`) reads the ones of its
 * conversation (takeStopped()) as it follows it and tells them like the rest, with Claude Code Plus's wording. Both
 * sides do this only while the notices are on. This is the one notice a tab can bring about as it takes a conversation
 * up: it takes it up from a window whose process was running it moments before.
 */
const fs = require('fs');
const path = require('path');
const { withEnd } = require('../../../chat/src/notices');

const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
const BATCH_QUIET_MS = 15000;
const BATCH_MAX_MS = 60000;
/* The folder of the claims of what was told, and how long a claim is kept. */
const TOLD_DIR = 'told-ends';
const TOLD_KEEP_MS = 7 * 24 * 3600e3;
const NOTICE_TEXT = 300;
const NOTICE_COMMAND = 200;
const ENDED = new Set(['done', 'failed', 'stopped', 'died']);
/* The sessions a Bash command stops or removes, read as the supervisors' notices read them (src/supervisors/turn-ends.js):
   `claude stop <id>`, `"$CC" rm <id>`, or a loop over the ids, `for j in <id> …; do "$CC" rm $j; done`. */
const OWN_STOP = /\b(?:stop|rm)\s+["']?([0-9a-f]{8})\b/g;
const OWN_LOOP = /\bfor\s+(\w+)\s+in\s+([^;\n]*)[\s\S]*?\b(?:stop|rm)\s+["']?\$\{?\1\b/g;
const JOB_ID = /\b[0-9a-f]{8}\b/g;
/* Sessions named in the hover of the Detached sessions row; the rest are counted. */
const MAX_LISTED = 10;
const NOT_YET = 'no cost until its process ends';
/* The folder of the stopped work's records, how long one is told after it was written, and how much of it is kept. */
const STOPPED_DIR = 'stopped-work';
const STOPPED_KEEP_MS = 30 * 60000;
const MAX_STOPPED = 20;
const STOPPED_TEXT = 200;
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* When, after follow(), the work that stopped with another window's process is looked for again. */
const PICK_UP_MS = [3000, 15000, 60000, 180000];

const clip = (s, n = NOTICE_TEXT) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t; };
const pad = (n) => String(n).padStart(2, '0');
const when = (ms) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC`;
};
const span = (ms) => {
  const m = Math.round(ms / 60000);
  if (m < 1) return 'under a minute';
  if (m < 90) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
};
const money = (usd) => (usd > 0 && usd < 0.01 ? '<$0.01' : `$${usd.toFixed(2)}`);

function sessionLine(e) {
  const at = e.endedAt > 0 ? ` at ${when(e.endedAt)}` : '';
  const what = e.kind === 'done' ? `finished${at}${e.result ? `. Its result: ${clip(e.result)}` : ''}`
    : e.kind === 'failed' ? `failed${at}${e.result ? `: ${clip(e.result)}` : ''}`
      : e.kind === 'stopped' ? `was stopped${at}`
        : e.kind === 'blocked' ? `is waiting for an answer${e.needs ? `: ${clip(e.needs)}` : ''}`
          : 'stopped running before it finished: its process is gone';
  return `- ${e.name ? `"${clip(e.name, 80)}" ` : ''}(${e.job}) ${what}`;
}

function detachedLine(e) {
  const parts = [`pid ${e.pid}`];
  if (e.startedAt > 0) parts.push(`started ${when(e.startedAt)}`, `ran for about ${span(e.goneAt - e.startedAt)}`);
  parts.push(`found gone ${when(e.goneAt)}`);
  if (e.stopped) parts.push('stopped from the agent map');
  const cmd = String(e.command || '(command line not read)');
  return `- \`${cmd.length > NOTICE_COMMAND ? `${cmd.slice(0, NOTICE_COMMAND - 3)}...` : cmd}\` (${parts.join(', ')})`;
}

/* What stopped with another process of the conversation, as Claude Code Plus words it. */
function stoppedPart(stops) {
  const lines = [];
  for (const s of stops) {
    lines.push(`Process ${s.pid}${s.window ? ` in window "${clip(s.window, 80)}"` : ''}, stopped ${when(s.goneAt)}:`);
    for (const w of s.work || []) {
      const what = [w.description ? clip(w.description, STOPPED_TEXT) : '', w.command ? `\`${clip(w.command, STOPPED_TEXT)}\`` : ''].filter(Boolean).join(': ');
      lines.push(`- ${w.type || 'task'} ${w.id}${what ? ` - ${what}` : ''}`);
    }
  }
  return 'Another process was also running this conversation and has been stopped. The background work below was running in it and stopped with it; '
    + `this process does not have it. Start again whatever is still needed.\n${lines.join('\n')}`;
}

/* The notice for `ends`, oldest first: the work that stopped with another process, the `claude --bg` sessions' news,
   then the detached commands that stopped; its last line says where it ends (withEnd), since the program joins it with
   a message the user typed while it waited. */
function noticeText(ends) {
  const list = ends.slice().sort((a, b) => a.goneAt - b.goneAt);
  const sessions = list.filter((e) => e.type === 'session'), cmds = list.filter((e) => e.type === 'detached');
  const stops = list.filter((e) => e.type === 'stopped');
  const parts = [];
  if (stops.length) parts.push(stoppedPart(stops));
  if (sessions.length) {
    const one = sessions.length === 1;
    parts.push(`News of ${one ? 'a `claude --bg` session' : '`claude --bg` sessions'} this conversation started.\n${sessions.map(sessionLine).join('\n')}\n`
      + '`claude logs <id>` shows a session\'s output, and `claude attach <id>` answers one that is waiting.');
  }
  if (cmds.length) {
    const one = cmds.length === 1;
    parts.push(`${one ? 'A command' : 'Commands'} this conversation left running detached ${one ? 'is' : 'are'} no longer running. `
      + `${one ? 'Its exit code' : 'Their exit codes'} cannot be known; look at ${one ? 'its' : 'their'} output if you need the result.\n${cmds.map(detachedLine).join('\n')}`);
  }
  return withEnd(`${NOTICE_HEAD} ${parts.join('\n\n')}`);
}

/* The work in `work` (background.js stopped()), each entry kept as the notice reads it. */
const workOf = (work) => (Array.isArray(work) ? work : []).filter((w) => w && typeof w.id === 'string' && w.id).slice(0, MAX_STOPPED)
  .map((w) => ({ id: w.id.slice(0, 80), type: String(w.type || '').slice(0, 40), description: String(w.description || '').slice(0, 1000), command: String(w.command || '').slice(0, 2000) }));

/*
 * Keeps, for the window that takes conversation `session` up, the background work that stopped with this window's
 * process `pid` of it: a file in `dir`/STOPPED_DIR. `window` names this window in the notice, `host` is this extension
 * host's pid. Returns whether it was written; nothing is written without work.
 */
function recordStopped({ dir, session, pid, work, window = '', host = process.pid, now = Date.now() } = {}) {
  const list = workOf(work);
  if (!dir || !SESSION.test(String(session || '')) || !list.length) return false;
  try {
    fs.mkdirSync(path.join(dir, STOPPED_DIR), { recursive: true });
    fs.writeFileSync(path.join(dir, STOPPED_DIR, `${String(session).toLowerCase()}.${Number(pid) || 0}-${now}.json`),
      `${JSON.stringify({ session: String(session).toLowerCase(), pid: Number(pid) || 0, window: String(window || '').slice(0, 200), host: Number(host) || 0, work: list,
        goneAt: now })}\n`, { flag: 'wx' });
    return true;
  } catch (_) { return false; }
}

/*
 * The records of conversation `session` in `dir`/STOPPED_DIR, oldest first, each taken: its file is removed, so that it
 * is told once. One older than STOPPED_KEEP_MS, or one extension host `host` wrote itself (it was for another window,
 * which did not take it), is removed without being given.
 */
function takeStopped({ dir, session, host = process.pid, now = Date.now() } = {}) {
  const sid = String(session || '').toLowerCase();
  if (!dir || !SESSION.test(sid)) return [];
  const folder = path.join(dir, STOPPED_DIR);
  let names = [];
  try { names = fs.readdirSync(folder).filter((n) => n.startsWith(`${sid}.`) && n.endsWith('.json')); } catch (_) { return []; }
  const out = [];
  for (const n of names) {
    const file = path.join(folder, n);
    let d = null;
    try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { d = null; }
    try { fs.unlinkSync(file); } catch (_) { continue; }
    if (!d || d.session !== sid || !(Number(d.goneAt) > 0) || now - Number(d.goneAt) > STOPPED_KEEP_MS || (Number(d.host) > 0 && Number(d.host) === Number(host))) continue;
    const work = workOf(d.work);
    if (work.length) out.push({ pid: Number(d.pid) || 0, window: String(d.window || ''), work, goneAt: Number(d.goneAt) });
  }
  return out.sort((a, b) => a.goneAt - b.goneAt);
}

/* A key as part of a file name: what is not a letter, a digit, a dot or a dash becomes a dash. */
const safe = (k) => String(k).replace(/[^A-Za-z0-9.-]/g, '-').slice(0, 160);

/*
 * One conversation's follower. follow(conv) listens to a Conversation (again after a chat tab let it go and another
 * took it up); `enabled()` says whether notices are on. `stoppedDir` is where the work that stopped with another
 * window's process is kept (takeStopped()), and `toldDir` where what was told is claimed (claim()). `timers` and `now`
 * are for the checks.
 */
function createNotices({ enabled = () => true, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, log = () => {}, onRows = () => {}, stoppedDir = '',
  toldDir = stoppedDir, host = process.pid } = {}) {
  const sessions = new Map();
  const selfStopped = new Set();
  /* How each session and detached command was last seen, by id: { sig, at }, `sig` 'running', 'blocked:<needs>' or
     'ended:<outcome>', `at` when it was seen so (followedAt for an event made before the stretch began). */
  const seen = new Map();
  const told = new Set();
  let followedAt = now();
  let pruned = false;
  let ends = [];
  let conv = null;
  let off = null;
  let timer = null;
  let sending = false;
  const on = () => { try { return enabled() !== false; } catch (_) { return true; } };
  /* Whether event `ev` was made within this stretch, not before it. */
  const fresh = (ev) => !(Number(ev.at) > 0) || Number(ev.at) >= followedAt;
  /* Claims change `key` of this conversation for this follower: false when it, or another window or process, told it
     already. Without a folder, or for a conversation with no session id yet, it is kept here alone. */
  const claim = (key) => {
    if (told.has(key)) return false;
    told.add(key);
    const sid = String((conv && conv.id) || '').toLowerCase();
    if (!toldDir || !SESSION.test(sid)) return true;
    const dir = path.join(toldDir, TOLD_DIR);
    try { fs.mkdirSync(dir, { recursive: true }); } catch (_) { return true; }
    if (!pruned) {
      pruned = true;
      try {
        for (const n of fs.readdirSync(dir)) {
          const f = path.join(dir, n);
          try { if (now() - fs.statSync(f).mtimeMs > TOLD_KEEP_MS) fs.unlinkSync(f); } catch (_) { /* gone */ }
        }
      } catch (_) { /* not read */ }
    }
    try { fs.writeFileSync(path.join(dir, `${sid}.${safe(key)}`), '', { flag: 'wx' }); return true; } catch (e) { return !(e && e.code === 'EEXIST'); }
  };
  /* The work that stopped with another window's process of the conversation. That process writes it as it exits, which
     can be after this window took the conversation up, so it is looked for again a few times after follow(), and as
     turns start and end. */
  const pickUp = () => {
    if (!stoppedDir || !conv || !conv.id || !on()) return;
    let stops = [];
    try { stops = takeStopped({ dir: stoppedDir, session: conv.id, host, now: now() }); } catch (_) { stops = []; }
    for (const st of stops) record({ type: 'stopped', key: `stopped:${st.pid}:${st.goneAt}`, ...st });
  };
  let pickTimers = [];
  const pickLater = () => {
    for (const t of pickTimers) clearTimer(t);
    pickTimers = [];
    if (!stoppedDir) return;
    for (const ms of PICK_UP_MS) {
      const t = setTimer(pickUp, ms);
      if (t && typeof t.unref === 'function') t.unref();
      pickTimers.push(t);
    }
  };

  /* `e` is kept to be told, unless the notices are off, no tab has the conversation, or it was told already. The work
     that stopped with another process was taken from its file once, and is not claimed again. */
  const record = (e) => {
    if (!on() || !conv || conv.letGo) return;
    if (e.type === 'stopped' ? told.has(e.key) : !claim(e.key)) return;
    told.add(e.key);
    ends.push(e);
    schedule();
  };
  const dueAt = () => {
    if (!ends.length) return 0;
    const newest = Math.max(...ends.map((e) => e.goneAt)), oldest = Math.min(...ends.map((e) => e.goneAt));
    return Math.min(newest + BATCH_QUIET_MS, oldest + BATCH_MAX_MS);
  };
  const schedule = () => {
    if (timer) { clearTimer(timer); timer = null; }
    if (!ends.length || !conv) return;
    timer = setTimer(() => { timer = null; tell(); }, Math.max(0, dueAt() - now()) + 50);
    if (timer && typeof timer.unref === 'function') timer.unref();
  };
  const idle = () => !!conv && !conv.letGo && conv.status === 'idle';
  async function tell() {
    if (sending || !ends.length || !conv) return;
    if (!on()) { ends = []; return; }
    if (now() < dueAt()) { schedule(); return; }
    if (!idle()) return;
    const batch = ends;
    ends = [];
    sending = true;
    try { await (typeof conv.sendNotice === 'function' ? conv.sendNotice(noticeText(batch)) : conv.send(noticeText(batch))); } catch (e) { log(`a notice of the work this conversation left running could not be sent: ${(e && e.message) || e}`); } finally { sending = false; }
  }

  const sessionEvent = (ev) => {
    const id = String(ev.id || '');
    const was = sessions.get(id);
    const s = { id, title: String(ev.title || id), ended: ev.status === 'done', outcome: String(ev.outcome || ''), costUsd: typeof ev.costUsd === 'number' ? ev.costUsd : null };
    sessions.set(id, s);
    if (!was || was.ended !== s.ended || was.costUsd !== s.costUsd || was.title !== s.title) { try { onRows(); } catch (_) { /* heard */ } }
    const blocked = ev.status === 'running' && (ev.state === 'blocked' || !!ev.needs);
    const sig = ev.status === 'running' ? (blocked ? `blocked:${ev.needs || ''}` : 'running') : ENDED.has(s.outcome) ? `ended:${s.outcome}` : '';
    if (!sig) return;
    const before = seen.get(id);
    const isFresh = fresh(ev);
    seen.set(id, { sig, at: isFresh ? Number(ev.at) || now() : followedAt });
    if (before && before.sig === sig) return;
    /* How the session is, not a change seen as it happened: one heard of before the stretch began, or found again. */
    if (!isFresh || (!before && ev.found === true)) return;
    /* One heard of first now was launched within the stretch. One that ended already is told nothing more. */
    const prior = before || { sig: 'launched', at: Number(ev.at) || now() };
    if (prior.sig.startsWith('ended:') || sig === 'running') return;
    if (blocked) { record({ type: 'session', key: `${id}:blocked:${ev.needs || ''}`, kind: 'blocked', job: id, name: s.title, needs: ev.needs, goneAt: now() }); return; }
    const endedAt = Number(ev.endedAt) || 0;
    /* It ended before the stretch began, or, for one with no end time of its record, was not seen running within it. */
    if (s.outcome === 'died' || !endedAt ? prior.at < followedAt : endedAt < followedAt) return;
    /* A removed session's record is gone, so it ends as one whose process died. */
    if ((s.outcome === 'stopped' || s.outcome === 'died') && selfStopped.has(id)) return;
    record({ type: 'session', key: `${id}:${s.outcome}`, kind: s.outcome, job: id, name: s.title, result: ev.result, endedAt, goneAt: now() });
  };

  const listener = (ev) => {
    if (!ev || typeof ev !== 'object') return;
    if (ev.type === 'toolCall' && ev.name === 'Bash' && ev.input && typeof ev.input.command === 'string') {
      const command = ev.input.command;
      for (const m of command.matchAll(OWN_STOP)) selfStopped.add(m[1]);
      for (const m of command.matchAll(OWN_LOOP)) for (const id of m[2].matchAll(JOB_ID)) selfStopped.add(id[0]);
    } else if (ev.type === 'background' && ev.kind === 'session') sessionEvent(ev);
    else if (ev.type === 'background' && ev.kind === 'detached') {
      const key = `detached:${String(ev.id)}`;
      if (ev.status === 'running') { seen.set(key, { sig: 'running', at: Number(ev.at) || now() }); return; }
      const before = seen.get(key);
      if (ev.status !== 'done') return;
      seen.set(key, { sig: 'ended', at: Number(ev.at) || now() });
      /* Its end is seen as the program finds it gone, a moment after: one found gone before the stretch is not told. */
      if (ev.ran !== true || !before || before.sig !== 'running' || !fresh(ev)) return;
      record({ type: 'detached', key: String(ev.id), pid: ev.pid, command: ev.command, startedAt: Number(ev.startedAt) || 0, stopped: ev.outcome === 'stopped', goneAt: now() });
    } else if (ev.type === 'turnStart') pickUp();
    else if (ev.type === 'turnEnd') { pickUp(); setTimer(() => tell(), 500); }
  };

  return {
    follow(c) {
      if (off) { try { off(); } catch (_) { /* gone */ } }
      /* A new stretch: what waited to be told when the tab let the conversation go is not told as one takes it up. */
      followedAt = now();
      if (ends.length) { log(`${ends.length} change(s) of the work ${(c && c.id) || 'a conversation'} left running are not told: no tab had it when they could be`); ends = []; }
      conv = c;
      const o = c && typeof c.on === 'function' ? c.on(listener) : null;
      off = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
      pickUp();
      pickLater();
      schedule();
    },
    /* Tries to tell what waits, for a tab that took the conversation up again. */
    tell,
    /* The Detached sessions row of Account & usage, or none before a `claude --bg` session. */
    rows() {
      const list = [...sessions.values()];
      if (!list.length) return [];
      const costs = list.filter((s) => s.ended && s.costUsd !== null);
      const total = costs.reduce((a, s) => a + s.costUsd, 0);
      /* "so far" while some session has no cost yet; the hover names MAX_LISTED and counts the rest. */
      const value = `${list.length} · ${costs.length ? `${money(total)}${costs.length < list.length ? ' so far' : ''}` : 'no cost yet'}`;
      const lines = list.slice(0, MAX_LISTED).map((s) => `${s.title}: ${s.costUsd !== null ? money(s.costUsd) : NOT_YET}`);
      if (list.length > MAX_LISTED) lines.push(`and ${list.length - MAX_LISTED} more`);
      return [{ label: 'Detached sessions', value, tooltip: lines.join('\n') }];
    },
    /* What waits to be told, for the checks. */
    waiting: () => ends.slice(),
    dispose() {
      if (off) { try { off(); } catch (_) { /* gone */ } off = null; }
      if (timer) { clearTimer(timer); timer = null; }
      for (const t of pickTimers) clearTimer(t);
      pickTimers = [];
      conv = null;
    },
  };
}

module.exports = { createNotices, noticeText, recordStopped, takeStopped, NOTICE_HEAD, BATCH_QUIET_MS, BATCH_MAX_MS, TOLD_DIR, TOLD_KEEP_MS, MAX_LISTED, STOPPED_DIR,
  STOPPED_KEEP_MS };
