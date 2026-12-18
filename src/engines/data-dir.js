// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each engine's own folder on this machine, ~/.agent-tower/engines/<engine> (under AGENT_TOWER_HOST_HOME when that is
 * set), given to the engine as ctx.dataDir both in a window and in the conversation host, so that what an engine keeps
 * there is one record for every window, VS Code product and profile on the machine. ctx.storageDir stays the
 * extension's storage folder in the window's profile (in the host, the first configured window's): an engine reads VS
 * Code's own storage beside it, as the lists and colours the replaced extensions kept.
 *
 *   dataDirOf(id, env)            the folder
 *   profileStorageDirs(storageDir)  the engine's storage folder of each VS Code profile beside `storageDir`
 *                                 (<User>/globalStorage/<extension>/<engine>): the default profile's, then each of
 *                                 <User>/profiles/<name>/globalStorage/<extension>/<engine> that exists
 *   mergeOnce({ to, from, log })  copies into `to` the files of each folder of `from` it has not merged before, keeping
 *                                 every file `to` already has and, where two of `from` hold the same file, the newer;
 *                                 nothing is deleted. The folders already merged are listed in `to`/MARK, so each is
 *                                 merged only once: an engine calls it as it starts keeping its files in `to`, after
 *                                 which the old folders are left as they were. Resolves { copied, merged } (merged: the
 *                                 folders merged this time); never rejects.
 */
const fs = require('fs');
const path = require('path');
const { home } = require('../agent-host/dirs');

const MARK = '.merged-from.json';
/* The most profiles looked at besides the default one. */
const MAX_PROFILES = 50;

const dataDirOf = (id, env = process.env) => path.join(home(env), 'engines', String(id));
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch (_) { return false; } };

function profileStorageDirs(storageDir) {
  if (!storageDir) return [];
  const own = path.resolve(String(storageDir));
  const engine = path.basename(own);
  const extension = path.basename(path.dirname(own));
  const global = path.dirname(path.dirname(own));
  if (path.basename(global) !== 'globalStorage') return isDir(own) ? [own] : [];
  const user = path.basename(path.dirname(path.dirname(global))) === 'profiles' ? path.dirname(path.dirname(path.dirname(global))) : path.dirname(global);
  const out = [path.join(user, 'globalStorage', extension, engine)];
  let names = [];
  try { names = fs.readdirSync(path.join(user, 'profiles')).sort().slice(0, MAX_PROFILES); } catch (_) { names = []; }
  for (const n of names) out.push(path.join(user, 'profiles', n, 'globalStorage', extension, engine));
  if (!out.includes(own)) out.unshift(own);
  return [...new Set(out)].filter(isDir);
}

/* The files under `dir`, as paths relative to it; links and other kinds are left out. */
function filesOf(dir) {
  const out = [];
  const walk = (rel) => {
    let list = [];
    try { list = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch (_) { return; }
    for (const e of list) {
      const r = rel ? path.join(rel, e.name) : e.name;
      if (e.isDirectory()) walk(r);
      else if (e.isFile()) out.push(r);
    }
  };
  walk('');
  return out;
}

async function mergeOnce({ to, from = [], log = () => {} } = {}) {
  const out = { copied: 0, merged: [] };
  try {
    if (!to) return out;
    const markFile = path.join(to, MARK);
    let mark = [];
    try { const m = JSON.parse(fs.readFileSync(markFile, 'utf8')); if (Array.isArray(m.merged)) mark = m.merged.filter((s) => typeof s === 'string'); } catch (_) { mark = []; }
    const target = path.resolve(to);
    const sources = [...new Set(from.filter(Boolean).map((f) => path.resolve(f)))].filter((f) => f !== target && !mark.includes(f) && isDir(f));
    if (!sources.length) return out;
    fs.mkdirSync(target, { recursive: true, mode: 0o700 });
    const had = new Set(filesOf(target));
    /* The time of each file copied in this merge, so that of two sources the newer copy stays. */
    const taken = new Map();
    for (const src of sources) {
      for (const rel of filesOf(src)) {
        if (rel === MARK || had.has(rel)) continue;
        let st;
        try { st = fs.statSync(path.join(src, rel)); } catch (_) { continue; }
        if (taken.has(rel) && taken.get(rel) >= st.mtimeMs) continue;
        const dest = path.join(target, rel);
        try {
          fs.mkdirSync(path.dirname(dest), { recursive: true });
          fs.copyFileSync(path.join(src, rel), dest);
          fs.utimesSync(dest, st.atime, st.mtime);
          if (!taken.has(rel)) out.copied += 1;
          taken.set(rel, st.mtimeMs);
        } catch (e) { log(`copying ${path.join(src, rel)} into ${target} failed: ${(e && e.message) || e}`); }
      }
      out.merged.push(src);
    }
    const part = `${markFile}.${process.pid}.tmp`;
    fs.writeFileSync(part, `${JSON.stringify({ format: 1, merged: [...mark, ...out.merged] }, null, 1)}\n`);
    fs.renameSync(part, markFile);
    if (out.copied) log(`brought ${out.copied} file${out.copied === 1 ? '' : 's'} into ${target} from ${out.merged.join(', ')}`);
  } catch (e) { log(`bringing the engine's files into ${to} failed: ${(e && e.message) || e}`); }
  return out;
}

module.exports = { dataDirOf, profileStorageDirs, mergeOnce, MARK };
