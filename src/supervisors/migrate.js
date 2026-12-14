// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moving the supervisors' table from Claude Code Plus to Agent Tower (docs/protocol.md, "Supervisors in any agent").
 * Which extension keeps it is the part `supervisors` of the machine's switch record (src/switch-record.js, given here
 * as `record`). The part follows the part `claude`: once `claude` is no longer `legacy`, step() takes the record's lock
 * once, moves `supervisors` to `migrating`, carries out the move and moves it to `agent-tower`.
 *
 * While both parts are `legacy` and Claude Code Plus's data folder holds a table, step() copies the table and its
 * records into the precopy folder under ~/.agent-tower at most every PRECOPY_MS, read only and again only for a file that
 * changed: Claude Code deletes a plugin's data folder when the plugin is uninstalled, and the folder Claude Code Plus
 * leaves then holds only plans.
 *
 * The move is one transaction that can run again with the same result: under a lock, the records of each source are
 * merged into a new folder beside the target (TMP), every file is checked, and the folder is renamed to the target, or,
 * when the target exists, each file is moved into it. The sources, oldest first: the precopy, Claude Code Plus's data
 * folder, and the target itself. A record that two have takes the newer file; stewards.json is merged entry by entry
 * (mergeTables), keeping what this build does not know. Afterwards nothing reads or writes the old folder, and nothing
 * points back at it.
 *
 * No editor API here: the tests and the conversation host load this file directly.
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { sharedHome, writeAtomic } = require('../files');
const claudeData = require('../../chat/src/host/claude-data');
const { withLock } = require('./lock');

const PART = 'supervisors';
const DIR = 'supervisors';
const TABLE = 'stewards.json';
/* The records beside the table: single files, and folders whose .json files are copied. */
const FILES = [TABLE, 'steward-questions.json', 'relay/sent.json', 'relay/sends.json'];
const FOLDERS = ['steward-notices', 'stewards-told', 'relay/queued'];
/* A supervisor's record of what its last turn saw (steward.py), and another agent's supervisor's titling record. */
const KEPT = /^(?:[0-9a-f-]{36}|[a-z0-9][a-z0-9-]{0,63}__[A-Za-z0-9][A-Za-z0-9_-]{0,199})\.(?:steward-seen|titling\.json)$/i;
const PRECOPY_MS = 10 * 60000;

const stateOf = (record, part) => {
  let s;
  try { s = record.read(part); } catch (_) { s = 'legacy'; }
  return typeof s === 'string' && s ? s : 'legacy';
};

/* The records in `dir`, as paths relative to it with '/' between parts. */
function recordsIn(dir) {
  const out = [];
  for (const f of FILES) if (fs.existsSync(path.join(dir, f))) out.push(f);
  for (const d of FOLDERS) {
    let names = [];
    try { names = fs.readdirSync(path.join(dir, d)).filter((n) => n.endsWith('.json')); } catch (_) { names = []; }
    for (const n of names) out.push(`${d}/${n}`);
  }
  let top = [];
  try { top = fs.readdirSync(dir).filter((n) => KEPT.test(n)); } catch (_) { top = []; }
  return out.concat(top);
}
const stat = (file) => { try { return fs.statSync(file); } catch (_) { return null; } };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return undefined; } };

/*
 * Merges parsed tables, oldest first: an entry under `stewards`, `leads` or `tickets` comes from the newest table that
 * has it, `former` keeps every key any of them has, `rev` goes past the highest, and any other field comes from the
 * newest table that has it. The result is a table of the newest version among them.
 */
function mergeTables(tables) {
  const out = {};
  const byKey = { stewards: {}, leads: {}, tickets: {} };
  const former = [];
  let rev = 0, version = 0;
  for (const t of tables) {
    if (!t || typeof t !== 'object' || Array.isArray(t)) continue;
    for (const [k, v] of Object.entries(t)) {
      if (k in byKey) { if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(byKey[k], v); }
      else if (k === 'former') { for (const x of Array.isArray(v) ? v : []) if (!former.includes(x)) former.push(x); }
      else if (k === 'rev') rev = Math.max(rev, Number(v) || 0);
      else if (k === 'version') version = Math.max(version, Number.isInteger(v) ? v : 0);
      else out[k] = v;
    }
  }
  return Object.assign(out, { version: version || 5 }, byKey, former.length ? { former } : {}, { rev: rev + 1 });
}

/*
 * deps, all optional:
 *   record           the switch record: src/switch-record.js, or a stand-in with read(part) and withLock(fn), fn given
 *                    { read(part), advance(part, to, by) } and resolving to what fn returns
 *   home             the home folder, os.homedir()
 *   shared           Agent Tower's shared folder, src/files.js sharedHome()
 *   env              for Claude Code Plus's data folder (chat/src/host/claude-data.js folder())
 *   now(), log(line)
 */
function create(deps = {}) {
  const home = deps.home || os.homedir();
  const target = path.join(deps.shared || sharedHome(), DIR);
  const work = path.join(home, '.agent-tower', 'migrate', PART);
  const precopyDir = path.join(work, 'precopy');
  const now = () => (deps.now ? deps.now() : Date.now());
  const say = (l) => { try { if (deps.log) deps.log(l); } catch (_) { /* not logged */ } };
  const record = deps.record || null;
  const oldDir = () => { try { return claudeData.folder(deps.env || process.env) || ''; } catch (_) { return ''; } };
  const state = () => (record ? stateOf(record, PART) : 'legacy');

  /* Copies what changed of Claude Code Plus's records into the precopy; returns the paths copied. */
  function precopy() {
    const from = oldDir();
    if (!record || state() !== 'legacy' || !from || !fs.existsSync(path.join(from, TABLE))) return [];
    const copied = [];
    for (const rel of recordsIn(from)) {
      const src = path.join(from, rel), dst = path.join(precopyDir, rel);
      const a = stat(src), b = stat(dst);
      if (!a || (b && b.size === a.size && Math.abs(b.mtimeMs - a.mtimeMs) < 1)) continue;
      try {
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        writeAtomic(dst, fs.readFileSync(src));
        fs.utimesSync(dst, a.atime, a.mtime);
        copied.push(rel);
      } catch (_) { /* copied at the next pass */ }
    }
    if (copied.length) say(`supervisors: precopied ${copied.length} record(s) from Claude Code Plus's data folder`);
    return copied;
  }

  /* The move; returns { merged, from }, `from` the sources merged, oldest first. Throws when a file does not check. */
  function transaction() {
    fs.mkdirSync(work, { recursive: true });
    return withLock(path.join(work, 'move'), () => {
      const sources = [precopyDir, oldDir(), target].filter((d) => d && fs.existsSync(d) && recordsIn(d).length);
      const tmp = path.join(path.dirname(target), `${DIR}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`);
      fs.mkdirSync(tmp, { recursive: true });
      try {
        const newest = new Map();
        const tables = [];
        for (const d of sources) {
          for (const rel of recordsIn(d)) {
            const st = stat(path.join(d, rel));
            if (!st) continue;
            if (rel === TABLE) { tables.push({ at: st.mtimeMs, d }); continue; }
            const had = newest.get(rel);
            if (!had || st.mtimeMs >= had.at) newest.set(rel, { at: st.mtimeMs, d });
          }
        }
        const merged = [];
        for (const [rel, { d }] of newest) {
          const text = fs.readFileSync(path.join(d, rel));
          if (rel.endsWith('.json') && readJson(path.join(d, rel)) === undefined) continue;
          fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true });
          fs.writeFileSync(path.join(tmp, rel), text);
          merged.push(rel);
        }
        let entries = 0;
        if (tables.length) {
          tables.sort((a, b) => a.at - b.at);
          const parsed = tables.map((t) => readJson(path.join(t.d, TABLE))).filter((t) => t && typeof t === 'object');
          const table = mergeTables(parsed);
          entries = Object.keys(table.stewards).length;
          fs.writeFileSync(path.join(tmp, TABLE), JSON.stringify(table, null, 1) + '\n');
          merged.push(TABLE);
        }
        /* Every file in the new folder parses, and the table has the entries merged into it. */
        for (const rel of merged) {
          if (!rel.endsWith('.json')) continue;
          const d = readJson(path.join(tmp, rel));
          if (d === undefined) throw new Error(`the merged ${rel} does not parse`);
          if (rel === TABLE && Object.keys(d.stewards || {}).length !== entries) throw new Error('the merged table lost entries');
        }
        if (!fs.existsSync(target)) fs.renameSync(tmp, target);
        else {
          for (const rel of merged) {
            fs.mkdirSync(path.dirname(path.join(target, rel)), { recursive: true });
            fs.renameSync(path.join(tmp, rel), path.join(target, rel));
          }
          fs.rmSync(tmp, { recursive: true, force: true });
        }
        say(`supervisors: moved ${merged.length} record(s) into ${target} from ${sources.join(', ') || 'nowhere'}`);
        return { merged: merged.sort(), from: sources };
      } catch (e) {
        try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* removed at the next run */ }
        throw e;
      }
    });
  }

  /*
   * Moves the part on as far as it can go now, and resolves to its state afterwards: while `claude` is `legacy` too, a
   * precopy when one is due; once `claude` is not, under the record's lock, `supervisors` to `migrating`, the move and
   * `agent-tower`. A move that fails leaves the part `migrating`, and the next step runs it again.
   */
  let precopiedAt = 0;
  async function step() {
    if (!record) return 'legacy';
    const s = state();
    if (s === 'legacy' && stateOf(record, 'claude') === 'legacy') {
      if (now() - precopiedAt >= PRECOPY_MS) { precopiedAt = now(); precopy(); }
      return s;
    }
    if (s !== 'legacy' && s !== 'migrating') return s;
    try {
      const r = await record.withLock(async (rec) => {
        if (stateOf(rec, PART) === 'legacy') {
          const a = rec.advance(PART, 'migrating', 'host');
          if (!a || !a.ok) return a || { ok: false, error: 'no answer' };
        }
        if (stateOf(rec, PART) !== 'migrating') return { ok: true };
        transaction();
        return rec.advance(PART, 'agent-tower', 'host');
      });
      if (r && r.ok === false) say(`supervisors: the move waits: ${r.error || 'the switch record was not changed'}`);
    } catch (e) {
      say(`supervisors: the move did not finish, and is run again later: ${(e && e.message) || e}`);
    }
    return state();
  }

  return { step, precopy, transaction, state, kept: () => state() !== 'legacy', dir: target, precopyDir };
}

module.exports = { create, mergeTables, recordsIn, PART, DIR, FILES, FOLDERS };
