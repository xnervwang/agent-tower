// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversations every VS Code window on this machine has open, for Agent Tower's listAllConversations(): without it
 * Agent Tower, and a steward in another window, only see the conversations of the window they ask.
 *
 * Each window writes the ones it has open, in Agent Tower's Conversation shape, to <dir>/<pid>.json (a temporary file,
 * then a rename) whenever they change, and removes the file when it has none or goes away. A reader takes every file
 * whose pid still runs and removes the others, left by a window that crashed. A conversation in two files (two windows
 * should not hold one; see src/host/locks.js) is taken from this window's file if it is there, otherwise from the
 * newest file.
 *
 *   { format: 1, pid, domain, at, conversations: [...] }
 *
 * Machines that share a home folder (a home on NFS) share this folder, and a pid names a process only on the machine
 * that wrote it. So a window also writes its pid domain (`domain`, src/engines/claude/machine.js) and names its file
 * <pid>-<machine>.json as shared/host/window-entries.js fileName() does. A reader checks the pid of a file of its own
 * domain, or of one without a domain (written by an earlier build), and neither removes nor skips one of another
 * domain: nothing here can tell that window has gone, and that machine's own windows remove its file once it has.
 */
const fs = require('fs');
const path = require('path');
const { fileName, checkable } = require('../shared/window-entries');
const { ownDomain } = require('../claude-workplan/pythons');

const FORMAT = 1;
const MAX_FILE = 4 * 1024 * 1024;
const NAME = /^(\d+)(?:-[A-Za-z0-9._-]+)?\.json$/;

function processAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
}

/*
 * deps:
 *   dir                    the folder of the window files
 *   list()                 this window's conversations now
 *   pid, domain, alive(pid), now(), log(line)   optional; `domain` is this machine's pid domain
 */
function createWindowStates(deps) {
  const pid = deps.pid || process.pid;
  const domain = deps.domain || ownDomain();
  const alive = deps.alive || processAlive;
  const now = deps.now || Date.now;
  const log = (line) => { try { if (deps.log) deps.log(line); } catch (_) { /* not logged */ } };
  const own = path.join(deps.dir, fileName(pid, domain));
  let written = '';
  let closed = false;

  function write() {
    if (closed) return false;
    let list = [];
    try { list = Array.isArray(deps.list()) ? deps.list() : []; } catch (e) { log(`window state: ${(e && e.message) || e}`); return false; }
    const key = JSON.stringify(list);
    if (key === written) return false;
    try {
      if (!list.length) {
        try { fs.unlinkSync(own); } catch (_) { /* not there */ }
      } else {
        fs.mkdirSync(deps.dir, { recursive: true, mode: 0o700 });
        const tmp = `${own}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify({ format: FORMAT, pid, domain, at: now(), conversations: list }), { mode: 0o600 });
        fs.renameSync(tmp, own);
      }
      written = key;
      return true;
    } catch (e) {
      log(`writing the window state failed: ${(e && e.message) || e}`);
      return false;
    }
  }

  /* Every running window's conversations, this one's from memory. */
  function readAll() {
    const mine = (() => { try { return Array.isArray(deps.list()) ? deps.list() : []; } catch (_) { return []; } })();
    const others = [];
    let names = [];
    try { names = fs.readdirSync(deps.dir); } catch (_) { names = []; }
    for (const name of names) {
      const m = NAME.exec(name);
      if (!m) continue;
      const file = path.join(deps.dir, name);
      let v = null;
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size > MAX_FILE) continue;
        v = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (_) { v = null; }
      const theirs = v && typeof v === 'object' && typeof v.domain === 'string' ? v.domain : '';
      const owner = v && typeof v === 'object' && Number.isInteger(v.pid) && v.pid > 0 ? v.pid : Number(m[1]);
      const local = checkable(theirs, domain);
      if (local && owner === pid) continue;
      if (local && !alive(owner)) {
        try { fs.unlinkSync(file); } catch (_) { /* another reader took it */ }
        continue;
      }
      if (!v || v.format !== FORMAT || !Array.isArray(v.conversations)) continue;
      others.push({ at: Number(v.at) || 0, conversations: v.conversations });
    }
    others.sort((a, b) => b.at - a.at);
    const out = [];
    const seen = new Set();
    for (const c of [mine, ...others.map((o) => o.conversations)].flat()) {
      if (!c || typeof c.sessionId !== 'string' || !c.sessionId || seen.has(c.sessionId)) continue;
      seen.add(c.sessionId);
      out.push(c);
    }
    return out;
  }

  return {
    write,
    readAll,
    file: own,
    dispose() {
      if (closed) return;
      closed = true;
      try { fs.unlinkSync(own); } catch (_) { /* never written */ }
    },
  };
}

module.exports = { createWindowStates, processAlive, FORMAT };
