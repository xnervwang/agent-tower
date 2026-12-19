// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One conversation is open in one host at a time. Before a host opens one it creates
 * run/<host>/leases/<engine>-<hash of the id>.json exclusively (O_EXCL), holding { engine, id, instanceId, pid, at }.
 * One host holds the single-instance lock (host.js); beside it may run only an earlier host that hands its
 * conversations over to it one by one (handoff.js), whose leases stand until it lets each conversation go: `live(holder)`
 * says whether a lease's holder is such a host, still running. A lease of any other instance is left over from one
 * that stopped without removing it: it is moved aside and removed (files.js removeAside), and taken again. A lease
 * that cannot be read for a moment is one another process is still writing.
 */
const fs = require('fs');
const path = require('path');
const { hashOf } = require('./dirs');
const { readJson, removeAside } = require('./files');

const ENGINE = /^[a-z][a-z0-9-]{0,31}$/;

/* self: { instanceId, pid }; live(holder), optional, whether the host of another instance's lease still runs. */
function createLeases({ dir, self, now = Date.now, live = () => false }) {
  const mine = new Map();
  const fileOf = (engine, id) => {
    if (!ENGINE.test(String(engine)) || !id) throw new Error(`not a conversation: ${String(engine).slice(0, 40)} ${String(id).slice(0, 80)}`);
    return path.join(dir, `${engine}-${hashOf(id)}.json`);
  };
  const ours = (h) => !!h && h.instanceId === self.instanceId;

  return {
    /* { ok: true } once this host holds the lease, or { ok: false, holder } when it could not take it. */
    async acquire(engine, id) {
      const file = fileOf(engine, id);
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      for (let i = 0; i < 5; i++) {
        try {
          const fd = fs.openSync(file, 'wx', 0o600);
          try { fs.writeSync(fd, JSON.stringify({ engine, id: String(id), instanceId: self.instanceId, pid: self.pid, at: now() })); } finally { fs.closeSync(fd); }
          mine.set(file, String(id));
          return { ok: true };
        } catch (e) {
          if (!e || e.code !== 'EEXIST') throw e;
        }
        const h = readJson(file);
        if (ours(h)) { mine.set(file, String(id)); return { ok: true }; }
        if (h) { let up = false; try { up = live(h) === true; } catch (_) { up = false; } if (up) return { ok: false, holder: h }; }
        if (!h) {
          let age = Infinity;
          try { age = now() - fs.statSync(file).mtimeMs; } catch (_) { continue; }
          if (age < 5000) { await new Promise((r) => setTimeout(r, 100)); continue; }
        }
        removeAside(file);
      }
      return { ok: false, holder: readJson(file) };
    },
    release(engine, id) {
      let file;
      try { file = fileOf(engine, id); } catch (_) { return; }
      mine.delete(file);
      if (ours(readJson(file))) { try { fs.unlinkSync(file); } catch (_) { /* gone */ } }
    },
    releaseAll() {
      for (const file of [...mine.keys()]) {
        mine.delete(file);
        if (ours(readJson(file))) { try { fs.unlinkSync(file); } catch (_) { /* gone */ } }
      }
    },
    /* The holder of a lease ({ engine, id, instanceId, pid, at }), or null. */
    holder(engine, id) {
      try { return readJson(fileOf(engine, id)); } catch (_) { return null; }
    },
    fileOf,
  };
}

module.exports = { createLeases };
