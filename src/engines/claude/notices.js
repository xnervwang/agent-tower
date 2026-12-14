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
 * The news comes from the conversation's `background` events (background.js, left-running.js). A session that had
 * already ended when it was first seen (one found again in the transcript as the program started) is not news. Nor is
 * a session the conversation stopped itself with `claude stop <id>` in a Bash call, nor a detached command whose program
 * none of the conversation's Bash commands named (left-running.js `ran`), such as a server a tool started on the way.
 *
 * Changes that come close together are told in one notice: it goes once BATCH_QUIET_MS have passed since the latest, or
 * BATCH_MAX_MS since the first, and only while the conversation is idle and a chat tab has it; otherwise when its next
 * turn ends or a tab opens it again. The notice is a message to the program (send()), which starts a turn when none
 * runs; its text begins with NOTICE_HEAD, which the chat page keys on to tell it from a message the user typed
 * (chat/src/ui/view-model.js). Nothing is told, or kept to be told, while `enabled()` says the notices are off (the
 * token mode decides it in the window, ctx.claudeSettings().detachedEndNotices); with no answer from the window they
 * are on, as in the default token mode. A detached command was not started by this extension, so its exit code is not
 * known.
 *
 * The follower also keeps the conversation's `claude --bg` sessions for Account & usage: rows() gives the Detached
 * sessions row, their count and the cost of those that have ended.
 */

const NOTICE_HEAD = 'Agent Tower notice, not a message from the user:';
const BATCH_QUIET_MS = 15000;
const BATCH_MAX_MS = 60000;
/* A session first seen already over counts as news only if it ended this close to the moment the follower began. */
const SEEN_SLACK_MS = 60000;
const NOTICE_TEXT = 300;
const NOTICE_COMMAND = 200;
const ENDED = new Set(['done', 'failed', 'stopped', 'died']);
const STOP_CMD = /\bclaude\s+stop\s+([0-9a-f]{8})\b/g;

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

/* The notice for `ends`, oldest first: the `claude --bg` sessions' news, then the detached commands that stopped. */
function noticeText(ends) {
  const list = ends.slice().sort((a, b) => a.goneAt - b.goneAt);
  const sessions = list.filter((e) => e.type === 'session'), cmds = list.filter((e) => e.type === 'detached');
  const parts = [];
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
  return `${NOTICE_HEAD} ${parts.join('\n\n')}`;
}

/*
 * One conversation's follower. follow(conv) listens to a Conversation (again after a chat tab let it go and another
 * took it up); `enabled()` says whether notices are on. `timers` and `now` are for the checks.
 */
function createNotices({ enabled = () => true, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout, log = () => {}, onRows = () => {} } = {}) {
  const began = now();
  const sessions = new Map();
  const selfStopped = new Set();
  const seenRunning = new Set();
  const told = new Set();
  let ends = [];
  let conv = null;
  let off = null;
  let timer = null;
  let sending = false;
  const on = () => { try { return enabled() !== false; } catch (_) { return true; } };

  const record = (e) => {
    if (!on() || told.has(e.key)) return;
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
    if (ev.status === 'running') {
      seenRunning.add(id);
      if (ev.state === 'blocked' || ev.needs) record({ type: 'session', key: `${id}:blocked:${ev.needs || ''}`, kind: 'blocked', job: id, name: s.title, needs: ev.needs, goneAt: now() });
      return;
    }
    if (!ENDED.has(s.outcome)) return;
    const endedAt = Number(ev.endedAt) || 0;
    if (!seenRunning.has(id) && !(endedAt && endedAt >= began - SEEN_SLACK_MS)) return;
    if (s.outcome === 'stopped' && selfStopped.has(id)) return;
    record({ type: 'session', key: `${id}:${s.outcome}`, kind: s.outcome, job: id, name: s.title, result: ev.result, endedAt, goneAt: now() });
  };

  const listener = (ev) => {
    if (!ev || typeof ev !== 'object') return;
    if (ev.type === 'toolCall' && ev.name === 'Bash' && ev.input && typeof ev.input.command === 'string') {
      for (const m of ev.input.command.matchAll(STOP_CMD)) selfStopped.add(m[1]);
    } else if (ev.type === 'background' && ev.kind === 'session') sessionEvent(ev);
    else if (ev.type === 'background' && ev.kind === 'detached') {
      if (ev.status === 'running') { seenRunning.add(String(ev.id)); return; }
      if (ev.status !== 'done' || ev.ran !== true || !seenRunning.has(String(ev.id))) return;
      record({ type: 'detached', key: String(ev.id), pid: ev.pid, command: ev.command, startedAt: Number(ev.startedAt) || 0, stopped: ev.outcome === 'stopped', goneAt: now() });
    } else if (ev.type === 'turnEnd') setTimer(() => tell(), 500);
  };

  return {
    follow(c) {
      if (off) { try { off(); } catch (_) { /* gone */ } }
      conv = c;
      const o = c && typeof c.on === 'function' ? c.on(listener) : null;
      off = typeof o === 'function' ? o : o && typeof o.dispose === 'function' ? () => o.dispose() : null;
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
      const value = `${list.length} · ${costs.length ? `${money(total)} so far` : 'no cost yet'}`;
      const tooltip = list.map((s) => `${s.title}: ${s.costUsd !== null ? money(s.costUsd) : 'no cost until its process ends'}`).join('\n');
      return [{ label: 'Detached sessions', value, tooltip }];
    },
    /* What waits to be told, for the checks. */
    waiting: () => ends.slice(),
    dispose() { if (off) { try { off(); } catch (_) { /* gone */ } off = null; } if (timer) { clearTimer(timer); timer = null; } conv = null; },
  };
}

module.exports = { createNotices, noticeText, NOTICE_HEAD, BATCH_QUIET_MS, BATCH_MAX_MS, SEEN_SLACK_MS };
