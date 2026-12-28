// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One conversation is open in one host at a time. Before a host opens one it creates
 * run/<host>/leases/<engine>-<hash of the id>.json exclusively (O_EXCL), holding { engine, id, instanceId, pid, start, at },
 * `start` the start of its process (proc-start.js startOf(), null where that cannot be read, as on Windows).
 * A lease stands as long as the process that holds it runs, whoever holds the single-instance lock (host.js): a host
 * whose lock was taken as stale while it did not answer still has those conversations open, and hands them over once
 * it finds the lock gone (host.js reviewLock(), retire()). Its process is the one the lease names, started when the
 * lease says (holderRuns(), the judgement runners.js heldBy() makes of a checkpoint's stamp: where no start is known,
 * the pid alone); one of this process is of a host that is no longer one, as one host runs in a process. A lease that
 * names no start, from a build before leases named it, stands only while `live(holder)` says so: whether its holder is
 * an earlier host that hands its conversations over one by one (handoff.js) and still runs. Any other lease is left
 * over from one that stopped without removing it: it is moved aside and removed (files.js removeAside), and taken
 * again. A lease that cannot be read for a moment is one another process is still writing.
 */
const fs = require('fs');
const path = require('path');
const { hashOf } = require('./dirs');
const { readJson, removeAside } = require('./files');
const procStart = require('../supervisors/proc-start');

const ENGINE = /^[a-z][a-z0-9-]{0,31}$/;

/* Whether the process lease holder `h` names still runs, started when the lease says (above); false for a lease that
   names no start, and for one of this process. */
function holderRuns(h) {
  if (!h || typeof h !== 'object' || !Object.prototype.hasOwnProperty.call(h, 'start')) return false;
  const pid = Number(h.pid);
  if (!(pid > 0) || pid === process.pid) return false;
  return procStart.alive(pid, h.start);
}

/* self: { instanceId, pid, start }; live(holder), optional: whether the holder of another instance's lease that names
   no start still runs as a host whose leases stand (above). */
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
          try { fs.writeSync(fd, JSON.stringify({ engine, id: String(id), instanceId: self.instanceId, pid: self.pid, start: self.start === undefined ? null : self.start, at: now() })); } finally { fs.closeSync(fd); }
          mine.set(file, String(id));
          return { ok: true };
        } catch (e) {
          if (!e || e.code !== 'EEXIST') throw e;
        }
        const h = readJson(file);
        if (ours(h)) { mine.set(file, String(id)); return { ok: true }; }
        if (h) { let up = false; try { up = holderRuns(h) || live(h) === true; } catch (_) { up = false; } if (up) return { ok: false, holder: h }; }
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
    /* The holder of a lease ({ engine, id, instanceId, pid, start, at }), or null. */
    holder(engine, id) {
      try { return readJson(fileOf(engine, id)); } catch (_) { return null; }
    },
    /* Every lease that can be read now, as holder() gives each. */
    all() {
      let names = [];
      try { names = fs.readdirSync(dir); } catch (_) { return []; }
      return names.filter((n) => n.endsWith('.json')).map((n) => readJson(path.join(dir, n))).filter((h) => h && typeof h === 'object' && h.engine && h.id);
    },
    fileOf,
  };
}

module.exports = { createLeases, holderRuns };
