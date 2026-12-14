// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What another Codex process changes in Codex's files, for the session list: this window's app-server tells of what
 * it does itself (index.js reads the list again on its notifications), but not of a rename in the terminal interface,
 * a conversation another window archived or a goal set by `codex exec`. So while the list has been read in the last
 * LIST_IDLE_MS, the files that record those are looked at every POLL_MS (ctx.outsidePollMs) in each
 * CODEX_HOME of this window's app-servers: Codex's state database and its write-ahead log (state_<n>.sqlite), its
 * goals database and log (goals_<n>.sqlite), and session_index.jsonl. When the size or time of any of them has changed
 * since the last look, onDidChangeSessions gets {} once, and the list reads Codex again.
 *
 * A change this window's own app-server made is told as well; reading the list again then costs a listing, which the
 * session list's part keeps short by reading again only what changed (session-list.js).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const POLL_MS = 3000;
const LIST_IDLE_MS = 10 * 60 * 1000;
/* The files of a CODEX_HOME that record what the list shows. */
const DATABASE = /^(?:state|goals)_\d+\.sqlite(?:-wal)?$/;
const INDEX = 'session_index.jsonl';

/* The size and time of each of the files of `home` that the list depends on, as one string; '' when none is there. */
function stampOf(home) {
  let names = [];
  try { names = fs.readdirSync(home).filter((n) => DATABASE.test(n) || n === INDEX).sort(); } catch (_) { return ''; }
  const parts = [];
  for (const n of names) {
    try { const st = fs.statSync(path.join(home, n)); parts.push(`${n}:${st.size}:${st.mtimeMs}`); } catch (_) { /* gone meanwhile */ }
  }
  return parts.join(',');
}

function create(api) {
  const ctx = api.ctx || {};
  let listedAt = 0;
  let timer = null;
  let stopped = false;
  /* The last stamp of each CODEX_HOME looked at. */
  const stamps = new Map();
  const homes = () => {
    const own = typeof api.ownServers === 'function' ? api.ownServers() : [];
    const list = own.map((o) => api.codexHomeOf(o)).filter(Boolean);
    if (!list.length) list.push((ctx.env && ctx.env.CODEX_HOME) || process.env.CODEX_HOME || path.join(ctx.home || os.homedir(), '.codex'));
    return [...new Set(list)];
  };
  const look = () => {
    let changed = false;
    for (const h of homes()) {
      const now = stampOf(h);
      if (stamps.has(h) && stamps.get(h) !== now) changed = true;
      stamps.set(h, now);
    }
    if (changed) api.fireSessions({});
  };
  const again = () => {
    if (timer || stopped || Date.now() - listedAt > LIST_IDLE_MS) return;
    timer = setTimeout(() => {
      timer = null;
      try { look(); } catch (e) { api.log(`Codex's files: ${e.message}`); }
      again();
    }, Number.isFinite(ctx.outsidePollMs) ? ctx.outsidePollMs : POLL_MS);
    if (timer.unref) timer.unref();
  };
  return {
    sessionInfo() {
      if (!listedAt || !timer) { for (const h of homes()) if (!stamps.has(h)) stamps.set(h, stampOf(h)); }
      listedAt = Date.now();
      again();
      return {};
    },
    dispose() {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}

module.exports = { create, stampOf, POLL_MS };
