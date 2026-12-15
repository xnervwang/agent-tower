// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The approvals Codex asks for in another window or in its terminal interface, which this window's app-server never
 * hears of. The work plan plugin's PermissionRequest hook (chat/codex-plugin/agent-work-plan/hooks/mark-waiting.py)
 * leaves a mark in the Codex process that has the conversation, just before the approval is asked for:
 * <plan dir>/waiting/<thread>.<key>.json holding { at, session, thread, turn, tool }. The hook takes it away when the
 * tool has run, the turn ends or the next one starts. A listed row whose conversation has a current mark and is not
 * open in this window is shown waiting for that permission.
 *
 * A denied call gets no hook to take its mark away, so whether a mark still stands is read from the conversation's
 * rollout (Codex's thread `path`), as Codex's own record of its turns: counted() takes a mark for an approval still
 * asked for while the rollout shows the conversation's turn running and the mark is of that turn; once a turn starts
 * after the mark, or the conversation's turn ends after it, the mark is over. A mark stays until then, so a denied call
 * shows waiting until its turn ends or the next message starts one. A conversation whose rollout says its approvals are
 * decided by automatic review (approvals_reviewer auto_review) waits for none of its marks: the hook runs before the
 * review sees the request, and the review decides without the user. Marks that are over, and those older than
 * MAX_AGE_MS, which a Codex that crashed or was killed never got to clear, are removed when read.
 *
 * A conversation whose rollout cannot be read (Codex gives no path, or keeps it compressed) has its marks judged by
 * Codex's thread `updatedAt` instead (currentMark): Codex writes nothing while it waits for an answer, and the turn that
 * goes on after one writes its next item.
 *
 * The marks are looked for under the plugin's plan folder in each CODEX_HOME this window's app-servers use. While a
 * listing has shown rows, the folders are looked at every POLL_MS, and a conversation whose marks changed is told to
 * onDidChangeSessions listeners so the list reads it again.
 */
const fs = require('fs');
const path = require('path');
const names = require('./plugin-names');
const { secondsToMs } = require('./mapper');

const WAITING_DIR = 'waiting';
const NAME = /^([0-9a-f][0-9a-f-]{7,})\.([0-9a-f]{16})\.json$/i;
/* A mark this old is of a Codex that never got to clear it (a crash, a killed terminal). */
const MAX_AGE_MS = 24 * 3600e3;
/* A conversation written this long after its mark was still at the same step (the hook runs just after Codex writes
   the call it asks about). */
const SLACK_MS = 2000;
const POLL_MS = 5000;
/* The marks read for one listing are taken as current for this long, so that each row does not read the folder. */
const READ_MS = 1000;
/* How much of the end of a rollout is read for its newest turn and settings. */
const ROLLOUT_TAIL = 256 * 1024;
/* Rollouts whose state is kept, by path. */
const ROLLOUTS_KEPT = 200;

function removeFiles(list) {
  for (const file of list) { try { fs.unlinkSync(file); } catch (_) { /* gone already */ } }
}

/* The marks under the plan folders `dirs`, as thread -> [{ at, turn, tool, file }], oldest first. A mark older than
   MAX_AGE_MS is removed. */
function readMarks(dirs, { now = Date.now() } = {}) {
  const out = new Map();
  for (const dir of dirs) {
    let list = [];
    try { list = fs.readdirSync(path.join(dir, WAITING_DIR)); } catch (_) { continue; }
    for (const n of list) {
      const m = NAME.exec(n);
      if (!m) continue;
      const file = path.join(dir, WAITING_DIR, n);
      let d;
      try { d = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { continue; }
      const at = d && Number(d.at);
      if (!(at > 0)) continue;
      if (now - at > MAX_AGE_MS) { removeFiles([file]); continue; }
      const thread = m[1].toLowerCase();
      if (!out.has(thread)) out.set(thread, []);
      out.get(thread).push({ at, turn: typeof d.turn === 'string' ? d.turn : '', tool: String((d && d.tool) || ''), file });
    }
  }
  for (const l of out.values()) l.sort((a, b) => a.at - b.at);
  return out;
}

/* The mark of `marks` (readMarks's for one thread) that is current for a conversation last written at `writtenMs`,
   for a conversation whose rollout cannot be read. */
function currentMark(marks, writtenMs) {
  const ok = (marks || []).filter((k) => !(writtenMs > k.at + SLACK_MS));
  return ok.length ? ok[ok.length - 1] : null;
}

/* The lines of the last `limit` bytes of `file`, from a line's start. */
function tailLines(file, size, limit) {
  const from = Math.max(0, size - limit);
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(size - from);
    fs.readSync(fd, buf, 0, buf.length, from);
    const text = buf.toString('utf8');
    return (from ? text.slice(text.indexOf('\n') + 1) : text).split('\n');
  } finally { fs.closeSync(fd); }
}

const ROW_WORTH = /"(?:task_started|task_complete|turn_aborted|turn_context)"/;
const rolloutCache = new Map();
/*
 * What rollout `file` says of its conversation's newest turn, read back from its end: { working, turnId, startedMs,
 * endedMs, autoReview }. `working` is whether the newest turn has started and not ended, `turnId` that turn's id (the
 * one that ended last when none runs), `startedMs` and `endedMs` when the newest turn started and when the newest
 * ended (0 for none), `autoReview` whether the newest turn's settings have automatic review decide its approvals. Null
 * for a rollout that cannot be read: none, not a file, or compressed.
 */
function rolloutState(file) {
  if (typeof file !== 'string' || !file || /\.zst$/i.test(file)) return null;
  let stat;
  try { stat = fs.statSync(file); } catch (_) { return null; }
  if (!stat.isFile()) return null;
  const key = `${stat.mtimeMs}:${stat.size}`;
  const kept = rolloutCache.get(file);
  if (kept && kept.key === key) return kept.state;
  let lines;
  try { lines = tailLines(file, stat.size, ROLLOUT_TAIL); } catch (_) { return null; }
  const st = { working: false, turnId: '', startedMs: 0, endedMs: 0, autoReview: false };
  let sawStart = false;
  let sawEnd = false;
  let sawSettings = false;
  for (let i = lines.length - 1; i >= 0 && !(sawStart && sawEnd && sawSettings); i--) {
    if (!ROW_WORTH.test(lines[i])) continue;
    let row;
    try { row = JSON.parse(lines[i]); } catch (_) { continue; }
    if (!row || typeof row !== 'object') continue;
    const at = Date.parse(row.timestamp) || 0;
    const p = row.payload && typeof row.payload === 'object' ? row.payload : {};
    if (row.type === 'turn_context') {
      if (!sawSettings) { sawSettings = true; st.autoReview = p.approvals_reviewer === 'auto_review'; }
    } else if (row.type === 'event_msg' && (p.type === 'task_complete' || p.type === 'turn_aborted')) {
      if (!sawEnd) {
        sawEnd = true;
        st.endedMs = Number(p.completed_at) > 0 ? Number(p.completed_at) * 1000 : at;
        if (!sawStart) st.turnId = String(p.turn_id || '');
      }
    } else if (row.type === 'event_msg' && p.type === 'task_started') {
      if (!sawStart) {
        sawStart = true;
        st.startedMs = Number(p.started_at) > 0 ? Number(p.started_at) * 1000 : at;
        if (!sawEnd) { st.working = true; st.turnId = String(p.turn_id || ''); }
      }
    }
  }
  rolloutCache.delete(file);
  rolloutCache.set(file, { key, state: st });
  while (rolloutCache.size > ROLLOUTS_KEPT) rolloutCache.delete(rolloutCache.keys().next().value);
  return st;
}

/*
 * The marks of `list` (readMarks's for one thread) against rollout state `state` (rolloutState's): { mark, over },
 * `mark` the oldest one that stands for an approval still asked for, null for none, and `over` the files of those a
 * turn has since started or ended after. A mark of a turn that has not shown in the rollout yet is neither: it is kept
 * and not counted.
 */
function counted(list, state) {
  const over = [];
  let mark = null;
  if (!state || state.autoReview) return { mark, over };
  for (const m of list || []) {
    if (state.startedMs > m.at || (!state.working && state.endedMs > m.at)) { over.push(m.file); continue; }
    if (state.working && !(m.turn && state.turnId && m.turn !== state.turnId) && !mark) mark = m;
  }
  return { mark, over };
}

function create(api) {
  const { ctx, log } = api;
  const pollMs = Number.isFinite(ctx.waitingPollMs) ? ctx.waitingPollMs : POLL_MS;
  const now = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
  let read = { at: 0, marks: new Map() };
  let seen = '';
  let timer = null;
  let disposed = false;

  /* The plugin's plan folders in the CODEX_HOMEs of this window's app-servers. */
  const dirs = () => [...new Set(api.ownServers().map((o) => api.codexHomeOf(o)).filter(Boolean))].map((h) => names.planDir(h));
  const marks = () => {
    if (now() - read.at >= READ_MS) read = { at: now(), marks: readMarks(dirs(), { now: now() }) };
    return read.marks;
  };
  const key = (m) => [...m].map(([t, l]) => `${t}:${l.map((k) => k.at).join(',')}`).sort().join(';');

  /* Tells the list of the conversations whose marks changed since the last look. */
  function look() {
    if (disposed) return;
    const before = read.marks;
    read = { at: 0, marks: new Map() };
    const after = marks();
    const k = key(after);
    if (k === seen) return;
    seen = k;
    const changed = [...new Set([...before.keys(), ...after.keys()])].filter((t) => JSON.stringify(before.get(t) || []) !== JSON.stringify(after.get(t) || []));
    for (const t of changed) api.fireSessions({ sessionId: t });
  }
  const watch = () => {
    if (timer || disposed || !(pollMs > 0)) return;
    timer = setInterval(() => { try { look(); } catch (e) { log(`waiting marks: ${e.message}`); } }, pollMs);
    if (timer.unref) timer.unref();
  };

  /* The mark that stands for conversation `id` (thread `t`), removing those its rollout shows are over. */
  function markOf(id, t) {
    const list = marks().get(id);
    if (!list || !list.length) return null;
    const state = rolloutState(t && t.path);
    if (!state) return currentMark(list, secondsToMs(t && t.updatedAt));
    const { mark, over } = counted(list, state);
    if (over.length) {
      removeFiles(over);
      read.marks.set(id, list.filter((m) => !over.includes(m.file)));
    }
    return mark;
  }

  return {
    sessionInfo(info, t) {
      watch();
      const id = String(info.id || '').toLowerCase();
      if (!id || api.open.has(info.id)) return {};
      const mark = markOf(id, t);
      seen = key(read.marks);
      if (!mark) return {};
      /* The hook's name for the tool, which is also the one an approval asked for in this window gets
         (src/engines/codex/conversation.js). */
      return { status: 'waiting', waitingFor: { kind: 'permission', tool: mark.tool } };
    },
    dispose() { disposed = true; if (timer) clearInterval(timer); timer = null; },
  };
}

module.exports = { create, readMarks, currentMark, counted, rolloutState, WAITING_DIR, MAX_AGE_MS };
