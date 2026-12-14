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
 * A mark is current when it is less than MAX_AGE_MS old and the conversation has not been written since, by Codex's
 * thread `updatedAt`: Codex writes nothing while it waits for an answer, and the turn that goes on after one writes its
 * next item, so a denied call, which gets no hook to clear its mark, stops counting at once. The marks are looked for
 * under Agent Tower's plan folder and under Codex Plus's, whose plugin leaves the same marks while it keeps the plugin.
 *
 * While a listing has shown rows, the folders are looked at every POLL_MS, and a conversation whose marks changed is
 * told to onDidChangeSessions listeners so the list reads it again.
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
/* The tool names of Codex's hooks, as the engine names the same tools (src/engines/codex/conversation.js). */
const TOOL_NAMES = Object.freeze({ Bash: 'shell', write_stdin: 'shell', request_permissions: 'permissions' });

/* The marks under the plan folders `dirs`, as thread -> [{ at, tool }], oldest first. */
function readMarks(dirs, { now = Date.now() } = {}) {
  const out = new Map();
  for (const dir of dirs) {
    let list = [];
    try { list = fs.readdirSync(path.join(dir, WAITING_DIR)); } catch (_) { continue; }
    for (const n of list) {
      const m = NAME.exec(n);
      if (!m) continue;
      let d;
      try { d = JSON.parse(fs.readFileSync(path.join(dir, WAITING_DIR, n), 'utf8')); } catch (_) { continue; }
      const at = d && Number(d.at);
      if (!(at > 0) || now - at > MAX_AGE_MS) continue;
      const thread = m[1].toLowerCase();
      if (!out.has(thread)) out.set(thread, []);
      out.get(thread).push({ at, tool: String((d && d.tool) || '') });
    }
  }
  for (const l of out.values()) l.sort((a, b) => a.at - b.at);
  return out;
}

/* The mark of `marks` (readMarks's for one thread) that is current for a conversation last written at `writtenMs`. */
function currentMark(marks, writtenMs) {
  const ok = (marks || []).filter((k) => !(writtenMs > k.at + SLACK_MS));
  return ok.length ? ok[ok.length - 1] : null;
}

function create(api) {
  const { ctx, log } = api;
  const pollMs = Number.isFinite(ctx.waitingPollMs) ? ctx.waitingPollMs : POLL_MS;
  const now = () => (typeof ctx.now === 'function' ? ctx.now() : Date.now());
  let read = { at: 0, marks: new Map() };
  let seen = '';
  let timer = null;
  let disposed = false;

  /* The plan folders of this window's app-servers' CODEX_HOMEs: Agent Tower's and Codex Plus's. */
  const dirs = () => {
    const homes = [...new Set(api.ownServers().map((o) => api.codexHomeOf(o)).filter(Boolean))];
    return homes.flatMap((h) => [names.planDir(h), ...names.LEGACY.map((l) => path.join(names.dataRoot(h), l.dataDir))]);
  };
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

  return {
    sessionInfo(info, t) {
      watch();
      const id = String(info.id || '').toLowerCase();
      if (!id || api.open.has(info.id)) return {};
      const mark = currentMark(marks().get(id), secondsToMs(t && t.updatedAt));
      if (!mark) return {};
      seen = key(read.marks);
      return { status: 'waiting', waitingFor: { kind: 'permission', tool: TOOL_NAMES[mark.tool] || mark.tool } };
    },
    dispose() { disposed = true; if (timer) clearInterval(timer); timer = null; },
  };
}

module.exports = { create, readMarks, currentMark, WAITING_DIR, MAX_AGE_MS };
