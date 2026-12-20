// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Finds which of this extension's conversations are supervisors. Their chat tabs get the supervisor's gold-framed letter icon
 * (src/host/logo.js STEWARD_STATES), and Agent Tower's lists get `steward: true` for them (its docs/protocol.md,
 * Conversations and Session). The supervisors' table is stewards.json in Agent Tower's supervisors folder (Agent Tower's
 * docs/protocol.md, "Conversation keys and the supervisors' table"). A conversation is a supervisor when the table has
 * an entry under its key that looks after a conversation or has "All, including new ones" or "New conversations" on,
 * as steward_table.is_steward decides in the work plan plugin. An OpenCode conversation's key is opencode:<session id>,
 * or opencode-plus:<session id> in a table written before the move (src/host/source-id.js); a Claude Code one's is its
 * bare session id, and any other agent's <its source id>:<session id> (src/engines/registry.js sourceIds), such as
 * codex:<thread id> and antigravity:<session id>. Tables older than version 5 are not read: they
 * come from builds that wrote no keys of other agents.
 *
 * Nothing here watches the file: check() finds it each time (src/host/claude-data.js supervisors()), and reads the
 * table again only when its path, size, modification time or inode changed; a
 * file that does not parse, such as one caught while it is being replaced, leaves the supervisors as they were and is
 * read again at the next check. The extension checks at the session list's poll, when Agent Tower says the supervisors
 * may have changed, and every half minute when it rewrites its window entry.
 */
const fs = require('fs');
const path = require('path');
const claudeData = require('./claude-data');
const ownId = require('./source-id');
const engineRegistry = require('../../../src/engines/registry');

const FILE = 'stewards.json';
const FIRST_VERSION = 5;

/* The table's path. */
function tablePath(env = process.env) {
  const dir = claudeData.supervisors(env);
  return dir ? path.join(dir, FILE) : null;
}

/* The session id a key of the table names, for the conversations these pages run: OpenCode's under its id in use or
   the one before the move, a Claude Code session as its bare lowercase id, and the conversation of any other engine
   whose key is not bare as <one of its source ids>:<id>, a Codex thread as codex:<id> and an Antigravity session as
   antigravity:<id>. '' for a key of no engine. */
const CLAUDE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KEYED_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,199}$/;
function sessionOfAnyKey(key) {
  if (typeof key !== 'string') return '';
  const own = ownId.sessionOfKey(key);
  if (own) return own;
  if (CLAUDE_ID.test(key)) return key;
  const i = key.indexOf(':');
  const engine = i > 0 ? engineRegistry.bySource(key.slice(0, i)) : null;
  return engine && !engine.bareKey && KEYED_ID.test(key.slice(i + 1)) ? key.slice(i + 1) : '';
}

/** The session ids of the supervisors among the conversations these pages run, in a parsed table. */
function supervisorsIn(data) {
  const out = new Set();
  if (!data || typeof data !== 'object' || !Number.isInteger(data.version) || data.version < FIRST_VERSION) return out;
  const entries = data.stewards && typeof data.stewards === 'object' ? data.stewards : {};
  for (const [key, e] of Object.entries(entries)) {
    const id = sessionOfAnyKey(key);
    if (!id || !e || typeof e !== 'object') continue;
    const manages = Array.isArray(e.manages) && e.manages.length > 0;
    if (manages || e.all === true || (typeof e.newSince === 'number' && e.newSince > 0)) out.add(id);
  }
  return out;
}

/*
 * deps, all optional:
 *   file       the table's path; unless given, tablePath() at every check
 *   log(line)
 */
function createSupervisorMarks({ file = null, log = () => {} } = {}) {
  let stamp = null;
  let ids = new Set();
  let gone = false;
  const moved = new Set();
  const say = (line) => { try { log(line); } catch (_) { /* not logged */ } };

  function check() {
    if (gone) return false;
    const at = file || tablePath();
    let now = '';
    try {
      const st = fs.statSync(at);
      now = `${at}:${st.size}:${st.mtimeMs}:${st.ino}`;
    } catch (_) { now = ''; }
    if (now === stamp) return false;
    let next = new Set();
    if (now) {
      try {
        next = supervisorsIn(JSON.parse(fs.readFileSync(at, 'utf8')));
      } catch (_) {
        stamp = null;
        return false;
      }
    }
    stamp = now;
    if (next.size === ids.size && [...next].every((id) => ids.has(id))) return false;
    ids = next;
    say(ids.size ? `supervisors in the supervisors' table: ${[...ids].join(', ')}` : 'no supervisors in the supervisors\' table');
    for (const fn of [...moved]) { try { fn(); } catch (e) { say(`a supervisor marks listener failed: ${(e && e.message) || e}`); } }
    return true;
  }

  return {
    check,
    /** Whether conversation `id` is a supervisor, as of the last check. */
    has: (id) => typeof id === 'string' && ids.has(id),
    list: () => [...ids],
    onDidChange(fn) { moved.add(fn); return { dispose: () => moved.delete(fn) }; },
    dispose() { gone = true; moved.clear(); },
  };
}

module.exports = { sessionOfAnyKey, createSupervisorMarks, supervisorsIn, tablePath, FILE, FIRST_VERSION };
