// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a work plan pass in Codex found (codex-work-plan.js), kept from one window load to the next in the extension's
 * global storage (STORE_FILE) with what it rests on. A window whose pass finds all of that as it was takes the findings
 * up and starts no app-server for them; anything else has the pass look at Codex again.
 *
 * What the findings rest on, `facts`, is read without Codex and without reading the plugin's files or Codex's: times,
 * sizes and inodes, the names in two folders, and what the pass goes by.
 *   files    config.toml; every file and folder of Codex's copies of the plugin (plugin-names.js cacheDir) and of the
 *            marketplace this extension stages (stageDir); the folder of the plugins' data folders, where another copy's
 *            comes or goes; in this copy's data folder the files the pass writes or goes by (config.json, this
 *            machine's file of the reader's time zone, the token mode's marker, the record of the plan copies taken in,
 *            the folder of the machines' Python files) and whether this machine's Python file is there, with its size (each pass marks it
 *            as still in use, which changes its time); by name, the plan copies an uninstall left in Codex's home; and
 *            each editor's extensions folder with its .obsolete and extensions.json, which say whether an installed
 *            extension still keeps another copy of the plugin (plugin-strays.js)
 *   source   the version and digest of the plugin this extension carries (plugin.js sourceDigest)
 *   inputs   what the caller gives: the Codex home and the program the app-server would start with, the channel, the
 *            Python found, the settings config.json is written from, the token mode's decision, the reader's time zone,
 *            the workspace folders, this machine, this system and this editor's extensions. The channel is kept as a
 *            digest, since its environment can hold keys.
 *
 * Findings are kept only from a pass that met no failure and found the facts the same after it as before it: a pass
 * that installed or wrote something, or during which another window did, is not kept, and the next load looks again.
 * Nor are they kept while one of those files or folders was changed less than SETTLE_MS before: a system dates a change
 * by a clock that moves in steps, so a second change within the same step could leave the same time and size behind.
 * Up to KEEP records are kept, one for each set of inputs, so that windows with other folders or settings do not
 * replace each other's. A record older than MAX_AGE_MS is not taken up: a pass also marks this machine's Python file as
 * still in use, which other machines go by to remove the files of machines gone a month (pythons.js RECORD_TTL_MS).
 * Windows of several builds share the file. One that finds it in a form newer than FORMAT, kept by a later build,
 * takes nothing up from it and neither rewrites nor removes it, so that the later build's windows still find what they
 * kept; a file in an earlier form, or one that cannot be read, is written over.
 *
 *   facts({ home, stage, inputs, source, homeDir })   the facts now; throws when one cannot be read
 *   statOf(path)    what the facts say of one file or folder: its kind, times, size and inode, or '-' when it is not there
 *   createStore(storage, { now })   { find(facts) -> { found, at } or { why }, keep(facts, found) -> why it was not
 *                   kept, or '' once it is, drop() }
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const names = require('../../../src/engines/codex/plugin-names');
const pythons = require('../claude-workplan/pythons');
const copies = require('../shared/installed-copies');
const { writeAtomic } = require('../../../src/files');
const hookSettings = require('../shared/hook-settings');

const STORE_FILE = 'codex-work-plan-pass.json';
const FORMAT = 1;
const KEEP = 8;
const MAX_AGE_MS = 24 * 3600 * 1000;
const SETTLE_MS = 2000;
/* A folder with more entries than this is not walked, and nothing is kept. */
const WALK_LIMIT = 4000;
const MISSING = '-';
/* What read() gives for a file kept by a later build in a newer form. */
const NEWER = Symbol('newer');

const gone = (e) => !!e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');
function stat(p) {
  try {
    const s = fs.statSync(p);
    return `${s.isDirectory() ? 'd' : 'f'}:${s.mtimeMs}:${s.ctimeMs}:${s.size}:${s.ino}`;
  } catch (e) { if (gone(e)) return MISSING; throw e; }
}
/* `p` and everything under it, as [relative path, stat], in path order; __pycache__ is left out, as staging leaves it. */
function walk(root) {
  const out = [['.', stat(root)]];
  if (out[0][1] === MISSING) return out;
  const go = (dir, rel) => {
    let list;
    try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { if (gone(e)) return; throw e; }
    for (const d of list.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      if (d.name === '__pycache__') continue;
      const r = rel ? `${rel}/${d.name}` : d.name;
      const p = path.join(dir, d.name);
      out.push([r, stat(p)]);
      if (out.length > WALK_LIMIT) throw new Error(`${root} holds more than ${WALK_LIMIT} files`);
      if (d.isDirectory()) go(p, r);
    }
  };
  go(root, '');
  return out;
}
const sizeOf = (p) => { try { return String(fs.statSync(p).size); } catch (e) { if (gone(e)) return MISSING; throw e; } };
const namesIn = (dir, prefix) => { try { return fs.readdirSync(dir).filter((n) => n.startsWith(prefix)).sort(); } catch (e) { if (gone(e)) return []; throw e; } };
const digestOf = (v) => crypto.createHash('sha256').update(JSON.stringify(v === undefined ? null : v)).digest('hex');

function facts({ home, stage, inputs = {}, source = {}, homeDir = os.homedir() } = {}) {
  if (!home) throw new Error('no Codex home');
  const plugin = require('../../../src/engines/codex/plugin');
  const plans = require('../../../src/engines/codex/plugin-plans');
  const data = names.planDir(home);
  const machine = String(inputs.machine || '');
  return {
    source: { version: String(source.version || ''), digest: String(source.digest || '') },
    inputs: { ...inputs, channel: digestOf(inputs.channel) },
    files: {
      config: stat(path.join(home, 'config.toml')),
      codexCopy: walk(names.cacheDir(home)),
      stage: stage ? walk(stage) : [],
      dataRoot: stat(names.dataRoot(home)),
      settings: stat(path.join(data, 'config.json')),
      zone: stat(hookSettings.zoneFile(data, machine)),
      unloaded: stat(path.join(data, plugin.UNLOADED_MARKER)),
      taken: stat(path.join(data, plans.TAKEN_FILE)),
      pythons: stat(path.join(data, pythons.DIR)),
      ownPython: machine ? sizeOf(path.join(data, pythons.DIR, machine)) : MISSING,
      leftCopies: namesIn(home, plans.COPY_PREFIX),
      editors: copies.roots(undefined, homeDir).map((d) => [d, stat(d), stat(path.join(d, '.obsolete')), stat(path.join(d, 'extensions.json'))]),
    },
  };
}

/* The time of the latest change the facts `f` record (its modification time), or -Infinity for none. */
function newestChange(f) {
  const times = [];
  const add = (s) => { const t = typeof s === 'string' && s !== MISSING ? Number(s.split(':')[1]) : NaN; if (Number.isFinite(t)) times.push(t); };
  const files = (f && f.files) || {};
  for (const k of ['config', 'dataRoot', 'settings', 'zone', 'unloaded', 'taken', 'pythons']) add(files[k]);
  for (const k of ['codexCopy', 'stage']) for (const e of files[k] || []) add(e[1]);
  for (const e of files.editors || []) e.slice(1).forEach(add);
  const program = f && f.inputs && f.inputs.program;
  if (Array.isArray(program)) add(program[1]);
  return times.length ? Math.max(...times) : -Infinity;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const keyOf = (f) => digestOf(f && f.inputs);
/* The first group of `a` that differs from `b`'s, as group.name, for the log. */
function firstDiff(a, b) {
  for (const g of ['source', 'inputs', 'files']) {
    const x = (a && a[g]) || {}, y = (b && b[g]) || {};
    for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])]) if (!same(x[k], y[k])) return `${g}.${k}`;
  }
  return '';
}

function createStore(storage, { now = Date.now } = {}) {
  const file = storage ? path.join(storage, STORE_FILE) : '';
  /* The records; null when the file is there but not in a form this build reads; NEWER when a later build wrote it in
     a newer form. */
  const read = () => {
    if (!file) return [];
    let v;
    try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return gone(e) ? [] : null; }
    if (v && Number.isFinite(v.format) && v.format > FORMAT) return NEWER;
    if (!v || v.format !== FORMAT || !Array.isArray(v.records)) return null;
    return v.records.filter((r) => r && typeof r.key === 'string' && Number.isFinite(r.at) && r.facts && r.found && typeof r.found === 'object');
  };
  const write = (records) => {
    if (!file) return false;
    try {
      fs.mkdirSync(storage, { recursive: true });
      writeAtomic(file, `${JSON.stringify({ format: FORMAT, records })}\n`);
      return true;
    } catch (_) { return false; }
  };
  const fresh = (r) => now() - r.at >= 0 && now() - r.at < MAX_AGE_MS;
  return {
    file,
    find(f) {
      const records = read();
      if (records === NEWER) return { why: `the kept findings are in a newer form than this build's (${FORMAT}), kept by a later build` };
      if (records === null) return { why: 'the kept findings are in a form this build does not read' };
      const hit = records.find((r) => same(r.facts, f));
      if (hit && fresh(hit)) return { found: hit.found, at: hit.at };
      if (hit) return { why: 'the kept findings are more than a day old' };
      /* For the log: what differs from the record of the same inputs, else from the newest. */
      const near = records.find((r) => r.key === keyOf(f)) || records[0];
      return { why: near ? `${firstDiff(near.facts, f)} changed since the last look` : 'nothing was kept yet' };
    },
    keep(f, found) {
      if (now() - newestChange(f) < SETTLE_MS) return `something it goes by changed less than ${SETTLE_MS / 1000} seconds ago`;
      const was = read();
      if (was === NEWER) return `a later build keeps its findings in ${file} in a newer form, which this build leaves as it is`;
      const key = keyOf(f);
      const others = (was || []).filter((r) => r.key !== key && fresh(r));
      return write([{ key, at: now(), facts: f, found }, ...others].slice(0, KEEP)) ? '' : `${file} could not be written`;
    },
    drop() {
      if (!file || read() === NEWER) return;
      try { fs.unlinkSync(file); } catch (_) { /* not there */ }
    },
  };
}

module.exports = { facts, createStore, statOf: stat, newestChange, STORE_FILE, FORMAT, KEEP, MAX_AGE_MS, SETTLE_MS, WALK_LIMIT };
