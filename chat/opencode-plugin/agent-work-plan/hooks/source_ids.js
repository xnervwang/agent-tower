// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/hooks/source_ids.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * Resolve the source id for OpenCode conversations (Agent Tower's docs/protocol.md, "Source ids").
 *
 * "opencode" names the agent, as "claude-code" and "codex" do. "opencode-plus" is OpenCode's earlier id; existing
 * transcripts, plans and title records still contain it, so readers must continue to treat both ids as one source.
 *
 * Agent Tower's chat pages register OpenCode's conversations as "opencode" and write it to source-ids.json in the shared
 * folder. In a process they start, writers use the AGENT_TOWER_OPENCODE_ID environment variable if set. Otherwise they
 * use the id in source-ids.json, or "opencode-plus" if the file is missing or unreadable.
 *
 * canonical_source() and canonical_key() map both OpenCode ids to the id writers use, so two keys of one conversation
 * compare equal, and leave other values unchanged.
 *
 * This module requires nothing from the plugin, so any of the shared modules can require it.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const OPENCODE = 'opencode';
const OPENCODE_EARLIER = 'opencode-plus';
const OPENCODE_IDS = [OPENCODE, OPENCODE_EARLIER];
const FILE = 'source-ids.json';
const FORMAT = 1;
/* The chat pages set this for the processes they start, so that they write the id the window registered under even
   when the file, written by another window or another editor, says otherwise. */
const ENV = 'AGENT_TOWER_OPENCODE_ID';

const read = { stamp: null, id: OPENCODE_EARLIER };

/* The folder Agent Tower's windows share (`~/.agent-work-plan`, or AGENT_WORK_PLAN_HOME). */
function shared_home() {
  return process.env.AGENT_WORK_PLAN_HOME || path.join(os.homedir(), '.agent-work-plan');
}

function fromFile() {
  const file = path.join(shared_home(), FILE);
  let stamp;
  try {
    const st = fs.statSync(file, { bigint: true });
    stamp = `${st.ino}:${st.size}:${st.mtimeNs}`;
  } catch (_) {
    return OPENCODE_EARLIER;
  }
  if (stamp !== read.stamp) {
    let found = OPENCODE_EARLIER;
    try {
      const data = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (data && typeof data === 'object' && !Array.isArray(data) && data.format === FORMAT && OPENCODE_IDS.includes(data.opencode)) found = data.opencode;
    } catch (_) { /* unreadable: the earlier id */ }
    read.stamp = stamp;
    read.id = found;
  }
  return read.id;
}

function opencode_id() {
  const given = process.env[ENV];
  return OPENCODE_IDS.includes(given) ? given : fromFile();
}

/* `source`, or the id in use when `source` is either of OpenCode's ids. */
function canonical_source(source) {
  return OPENCODE_IDS.includes(source) ? opencode_id() : source;
}

/* `key` with an OpenCode id before the colon replaced by the id in use; the session id keeps its case. */
function canonical_key(key) {
  if (typeof key === 'string' && key.includes(':')) {
    const at = key.indexOf(':');
    if (OPENCODE_IDS.includes(key.slice(0, at))) return `${opencode_id()}:${key.slice(at + 1)}`;
  }
  return key;
}

/* The names of a file kept for a key (steward_table.kept_path()): `name` (steward_table.file_name() of a key with the
   id in use) first, then, for an OpenCode key, the same name with OpenCode's other id. */
function file_names(name) {
  for (const [a, b] of [[`${OPENCODE}__`, `${OPENCODE_EARLIER}__`], [`${OPENCODE_EARLIER}__`, `${OPENCODE}__`]]) {
    if (typeof name === 'string' && name.startsWith(a)) return [name, b + name.slice(a.length)];
  }
  return [name];
}

/* The path of `paths` changed last; the first when none of them can be read. */
function newest(paths) {
  let best = paths[0];
  let when = null;
  for (const p of paths) {
    let t;
    try { t = fs.statSync(p, { bigint: true }).mtimeNs; } catch (_) { continue; }
    if (when === null || t > when) { best = p; when = t; }
  }
  return best;
}

module.exports = { OPENCODE, OPENCODE_EARLIER, OPENCODE_IDS, FILE, FORMAT, ENV, shared_home, opencode_id, canonical_source, canonical_key, file_names, newest };
