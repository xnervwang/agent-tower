// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * How the supervisors table (src/supervisors/table.js) and the relay (src/supervisors/relay.js) name a conversation, a
 * managed one and a supervisor alike. A Claude Code conversation is its session id in lower case, as every build has written it; a
 * conversation of another agent that registers with Agent Tower is `<source id>:<session id>`, the session id unchanged,
 * since OpenCode's ids are case sensitive. hooks/steward_table.py checks keys with the same pattern.
 *
 * A Windows file name cannot contain a colon. The plan of a conversation is the path its source gives (planPathOf), and
 * the table keeps that path: Claude Code Plus keeps one only for another agent's conversation, Agent Tower for every
 * conversation, a Claude Code one's too, since its Claude Code plans are not beside the table. A file named after a supervisor, such as what it
 * has been told, takes fileNameOf(key): the colon becomes two underscores. A source id has no
 * underscore, so the name cannot stand for two keys; nothing reads a key back from it. On macOS and Windows, whose file
 * systems ignore letter case by default, two OpenCode ids that differ only in case still share one file.
 *
 * The table keeps every well-formed key, including keys of sources this build does not know, so that a later build's
 * ticks survive this one rewriting the table; OTHER_SOURCES says which sources the panel lists and the relay passes
 * messages to.
 *
 * OpenCode has two source ids (src/source-ids.js). Every key built or read here carries the one in use, so a
 * conversation keyed with the other compares equal to it, and what is written follows the id the chat pages
 * register. A file named after a key may still have the other id's name (fileNamesOf).
 */
const path = require('path');
const sourceIds = require('../source-ids');
const engineRegistry = require('../engines/registry');

/* A Claude Code session id. */
const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* The source id of the agent whose conversations are keyed by session id alone (src/engines/registry.js bareKey). */
const CLAUDE = engineRegistry.ENGINES.find((d) => d.bareKey).sourceIds[0];
/* The session id may be anything the chat pages accept in a conversation's URI (sessionOfUri in
   chat/src/host/agenttower-source.js); Agent Tower's docs/protocol.md, "Conversation keys and the supervisors' table", has the
   same pattern. */
const KEY = /^([a-z0-9][a-z0-9-]{0,63}):([A-Za-z0-9][A-Za-z0-9_-]{0,199})$/;
/* Antigravity's session ids are UUIDs, as Claude Code's are, so its conversations are told apart only by their key.
   Tables older than version 5 do not hold Antigravity back as they do Codex (table.js NEW_IN_5): builds that do not know
   it keep its keys when they write the table, so "all" in a version 5 table covers its conversations. */
const OTHER_SOURCES = Object.freeze(engineRegistry.ENGINES.filter((d) => !d.bareKey).flatMap((d) => d.sourceIds));
/* Source names for a conversation that Agent Tower lists without a label. */
const LABELS = Object.freeze(Object.fromEntries(engineRegistry.ENGINES.filter((d) => !d.bareKey).flatMap((d) => d.sourceIds.map((id) => [id, d.label]))));

function keyOf(sourceId, sessionId) {
  const id = String(sessionId || '');
  if (sourceId === CLAUDE) return SESSION.test(id) ? id.toLowerCase() : '';
  const key = `${sourceIds.canonical(sourceId)}:${id}`;
  return KEY.test(key) ? key : '';
}

/* { sourceId, sessionId } of a key, or null; an OpenCode key gives the id in use. */
function parse(key) {
  if (typeof key !== 'string') return null;
  if (SESSION.test(key)) return { sourceId: CLAUDE, sessionId: key.toLowerCase() };
  const m = KEY.exec(key);
  return m ? { sourceId: sourceIds.canonical(m[1]), sessionId: m[2] } : null;
}

const isClaude = (key) => typeof key === 'string' && SESSION.test(key);
const isOther = (key) => typeof key === 'string' && !SESSION.test(key) && KEY.test(key) && !key.startsWith(CLAUDE + ':');
const allowed = (key) => isOther(key) && OTHER_SOURCES.includes(parse(key).sourceId);
/* The other agents whose supervisors ask with steward-relay.py from a shell tool, as Claude Code's do, and have no
   supervise_* tools. */
const SCRIPT_SOURCES = Object.freeze(['antigravity']);
/* The relay script a supervisor named by `key` runs, as its skill names it: a Claude Code supervisor's plugin runs its
   scripts on Node, and the others of SCRIPT_SOURCES run its Python form. */
const relayScript = (key) => (isClaude(key) ? 'steward-relay.js' : 'steward-relay.py');
/* Whether supervisor `key` asks with the supervise_* tools: another agent's, other than those of SCRIPT_SOURCES. */
const usesTools = (key) => isOther(key) && !SCRIPT_SOURCES.includes(parse(key).sourceId);

function managedId(x) {
  if (typeof x !== 'string') return '';
  if (SESSION.test(x)) return x.toLowerCase();
  const p = KEY.exec(x);
  if (!p) return '';
  return p[1] === CLAUDE ? keyOf(CLAUDE, p[2]) : `${sourceIds.canonical(p[1])}:${p[2]}`;
}

/* Whether `x` is a current key: one with the OpenCode id in use. */
const current = (x) => typeof x === 'string' && managedId(x) === x;

function planFileOk(key, file) {
  const p = parse(key);
  return !!p && typeof file === 'string' && path.isAbsolute(file) && path.basename(file) === p.sessionId + '.json';
}

const labelOf = (key) => { const p = parse(key); return p ? LABELS[p.sourceId] || p.sourceId : ''; };

/* File name for conversation `key`: its session id for a Claude Code conversation, `<source id>__<session id>` for
   another agent's, '' for a key that is not well formed. hooks/steward_table.py file_name,
   copied from Agent Tower, names them the same way. */
function fileNameOf(key) {
  const k = managedId(key);
  if (!k || isClaude(k)) return k;
  const p = parse(k);
  return `${p.sourceId}__${p.sessionId}`;
}

/* The names a file for `key` may have: fileNameOf(key) first, then, for an OpenCode conversation, its name under the other
   id, as older files have. */
function fileNamesOf(key) {
  const name = fileNameOf(key), p = name && !isClaude(managedId(key)) ? parse(managedId(key)) : null;
  if (!p || !sourceIds.isOpencode(p.sourceId)) return name ? [name] : [];
  return [name, ...sourceIds.OPENCODE_IDS.filter((id) => id !== p.sourceId).map((id) => `${id}__${p.sessionId}`)];
}

module.exports = { CLAUDE, SESSION, KEY, OTHER_SOURCES, LABELS, SCRIPT_SOURCES, keyOf, parse, isClaude, isOther, allowed, usesTools, relayScript, managedId,
  current, planFileOk, labelOf, fileNameOf, fileNamesOf };
