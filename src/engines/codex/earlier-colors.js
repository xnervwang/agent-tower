// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The title colours an earlier extension's own session list kept for Codex's conversations, for the session list's
 * one-time import (session-list.js importSessions). The extension xnervwang.codex-plus, in its releases with a session
 * list of its own, kept them in its VS Code global state under codexPlus.titleColors, as { <thread id>: <colour> }, the
 * colours being named as the session list names its title colours. Its later releases hand them to the session list
 * they share with Agent Tower when that list imports a project, so those come over with that list; whoever goes
 * straight from an earlier release has them only in that global state.
 *
 * VS Code keeps an extension's global state as one JSON text under the extension's id, in table ItemTable of the state
 * database of a profile, state.vscdb in the profile's global storage folder. The default profile's global storage
 * folder also holds every extension's own folder, this engine's storageDir among them (<that folder>/<this extension's
 * id>/codex); another profile's is profiles/<profile>/globalStorage in the User folder above it. Each database there is
 * read, the default profile's first, through state-db.js's read-only query, and a conversation coloured in more than one
 * keeps the first colour. In a remote window VS Code keeps the global state on the computer the window runs on, not on
 * the one this engine runs on, so nothing is found there.
 *
 *   colorsBefore(storageDir)   Promise of { id: colour }, {} when nothing is found, can be read in WAIT_MS, or is valid
 */
const fs = require('fs');
const path = require('path');
const { query } = require('./state-db');
/* The title colours the shared session list knows (src/session-store.js COLORS), named here rather than required from
   there: the conversation host copies the engine's files, and that one is not among them. A check keeps the two equal. */
const COLORS = Object.freeze(['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']);

const EXTENSION = 'xnervwang.codex-plus';
const KEY = 'codexPlus.titleColors';
/* Names no value from outside: the key is the extension's id. */
const SQL = `select value from ItemTable where key = '${EXTENSION}'`;
const DB = 'state.vscdb';
const MAX_PROFILES = 50;
/* How long the reading may take: the import answers within the session list's wait for it. */
const WAIT_MS = 3000;

const isFile = (f) => { try { return fs.statSync(f).isFile(); } catch (_) { return false; } };

/* The state databases to read for the engine's storage folder `storageDir`, the default profile's first; none when it is
   not in a global storage folder. */
function databasesOf(storageDir) {
  if (!storageDir) return [];
  const global = path.dirname(path.dirname(path.resolve(String(storageDir))));
  if (path.basename(global) !== 'globalStorage') return [];
  const out = [path.join(global, DB)];
  const profiles = path.join(path.dirname(global), 'profiles');
  let names = [];
  try { names = fs.readdirSync(profiles).sort().slice(0, MAX_PROFILES); } catch (_) { names = []; }
  for (const n of names) out.push(path.join(profiles, n, 'globalStorage', DB));
  return out.filter(isFile);
}

/* The colours in the global state texts `values`, the first one's winning. */
function colorsIn(values) {
  const out = {};
  for (const v of values) {
    let state = null;
    try { state = JSON.parse(typeof v === 'string' ? v : Buffer.from(v).toString('utf8')); } catch (_) { state = null; }
    const map = state && typeof state === 'object' ? state[KEY] : null;
    if (!map || typeof map !== 'object' || Array.isArray(map)) continue;
    for (const [id, colour] of Object.entries(map)) if (id && !(id in out) && COLORS.includes(colour)) out[id] = colour;
  }
  return out;
}

async function read(storageDir) {
  const rows = await Promise.all(databasesOf(storageDir).map((f) => query(f, SQL).catch(() => null)));
  return colorsIn(rows.flatMap((r) => (Array.isArray(r) ? r : [])).map((r) => r && r.value).filter((v) => v != null));
}

function colorsBefore(storageDir) {
  let timer = null;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve({}), WAIT_MS); if (timer.unref) timer.unref(); });
  return Promise.race([read(storageDir).catch(() => ({})), late]).finally(() => clearTimeout(timer));
}

module.exports = { colorsBefore, databasesOf, colorsIn, EXTENSION, KEY, COLORS };
