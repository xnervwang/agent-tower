// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What another Codex process changes in Codex's files, for the session list: this window's app-server tells of what
 * it does itself (index.js reads the list again on its notifications), but not of a rename in the terminal interface,
 * a conversation another window archived or a goal set by `codex exec`. So while the list has been read in the last
 * LIST_IDLE_MS, the files that record those (list-files.js) are looked at every POLL_MS (ctx.outsidePollMs) in each
 * CODEX_HOME of this window's app-servers. When their size or time has changed since the last look, what of them the
 * list shows is read (list-files.js content), and onDidChangeSessions gets {} once only if that changed: Codex writes
 * its databases for more than the list, this window's app-server too while it answers the listing itself, and reading
 * the list again for each such write would have Codex answer listings for as long as a window shows the list. Where the
 * databases cannot be read, a change of size or time is taken as a change.
 *
 * A change this window's own app-server made is told as well; reading the list again then costs a listing, which the
 * session list's part keeps short by reading again only what changed (session-list.js).
 */
const os = require('os');
const path = require('path');
const listFiles = require('./list-files');

const POLL_MS = 3000;
const LIST_IDLE_MS = 10 * 60 * 1000;

function create(api) {
  const ctx = api.ctx || {};
  let listedAt = 0;
  let timer = null;
  let stopped = false;
  /* home -> { files, content, read }: the stamp of each CODEX_HOME at the last look, and what the list shows of it then
     (null where it cannot be read), the first look's `read` until that is read. */
  const seen = new Map();
  const homes = () => {
    const own = typeof api.ownServers === 'function' ? api.ownServers() : [];
    const list = own.map((o) => api.codexHomeOf(o)).filter(Boolean);
    if (!list.length) list.push((ctx.env && ctx.env.CODEX_HOME) || process.env.CODEX_HOME || path.join(ctx.home || os.homedir(), '.codex'));
    return [...new Set(list)];
  };
  /* The first look at `h`: what the list shows of it, kept to compare the next change with. */
  const first = (h) => {
    const at = { files: listFiles.stamp(h), content: null, read: null };
    at.read = listFiles.content(h).catch(() => null).then((c) => { at.content = c; at.read = null; });
    seen.set(h, at);
  };
  const look = async () => {
    let changed = false;
    for (const h of homes()) {
      const was = seen.get(h);
      if (!was) { first(h); continue; }
      if (was.read) await was.read;
      if (stopped) return;
      const files = listFiles.stamp(h);
      if (files === was.files) continue;
      const content = await listFiles.content(h).catch(() => null);
      if (stopped) return;
      if (content === null || was.content === null || content !== was.content) changed = true;
      seen.set(h, { files, content });
    }
    if (changed) api.fireSessions({});
  };
  const again = () => {
    if (timer || stopped || Date.now() - listedAt > LIST_IDLE_MS) return;
    timer = setTimeout(() => {
      look().catch((e) => api.log(`Codex's files: ${e.message}`)).then(() => { timer = null; again(); });
    }, Number.isFinite(ctx.outsidePollMs) ? ctx.outsidePollMs : POLL_MS);
    if (timer.unref) timer.unref();
  };
  return {
    sessionInfo() {
      if (!listedAt || !timer) { for (const h of homes()) if (!seen.has(h)) first(h); }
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

module.exports = { create, stampOf: listFiles.stamp, POLL_MS };
