#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * UserPromptSubmit hook: tell a Codex conversation whether it supervises others or has a supervisor.
 *
 * A conversation the user picked as a supervisor gets the list of the conversations it looks after and how each stands;
 * a conversation with a supervisor gets a note naming its lead. Both come from steward, which Agent Tower shares with
 * every agent (docs/protocol.md there, "Shared functions"), run here as Agent Tower's key for the conversation,
 * codex:<thread>, and its output goes into the turn unchanged.
 *
 * The table is the supervisors' stewards.json (steward_table.claude_data_dir()), which only Agent Tower's VS Code
 * windows write. This hook reads it once and stops there when the table does not name this conversation (named()
 * below). A table older than FIRST_VERSION (5) is treated the same way.
 *
 * The note has no setting of its own; the token mode's Interface features turns it off. Codex goes on running this hook
 * in a conversation that loaded the plugin before that mode stopped it being loaded, so the hook adds nothing while the
 * plugin's config.json says `unloaded`, which Agent Tower writes in that mode and clears in any other, and the note
 * follows a change of mode from the next message.
 *
 * The Node form of tell-supervisor.py: the same answers to the same input
 * (test/py-js/cases/codex-tell-supervisor-*.json).
 */
const { json_dumps, match, run_cli } = require('./pycompat');
const { SESSION_NAME, data_dir, read_payload, settings } = require('./plan_path');
const plan_agent = require('./plan_agent');
const steward_table = require('./steward_table');

const isDict = (v) => v !== null && typeof v === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const has = (d, key) => Object.prototype.hasOwnProperty.call(d, key);
/* d.get(key, fallback) for a dict `d`; anything else raises what Python raised for it. */
function get(d, key, fallback = null) {
  if (!isDict(d)) {
    const kind = d === null || d === undefined ? 'NoneType' : Array.isArray(d) ? 'list' : typeof d === 'string' ? 'str' : typeof d === 'boolean' ? 'bool'
      : typeof d === 'number' ? (Number.isInteger(d) ? 'int' : 'float') : typeof d;
    const e = new Error(`'${kind}' object has no attribute 'get'`);
    e.name = 'AttributeError';
    throw e;
  }
  return has(d, key) && d[key] !== undefined ? d[key] : fallback;
}
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v && (typeof v !== 'object' || Number(v) !== 0)));
/* str.strip(): the characters str.isspace() calls space. */
const SPACE = '\t\n\u000b\u000c\r\u001c\u001d\u001e\u001f \u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000';
function strip(s) {
  const c = [...s];
  let a = 0;
  let b = c.length;
  while (a < b && SPACE.includes(c[a])) a += 1;
  while (b > a && SPACE.includes(c[b - 1])) b -= 1;
  return c.slice(a, b).join('');
}
/* str(v or "") of a session id: a str as it is; anything else cannot be one, and only needs to fail the pattern as
   Python's str() of it does. */
const text = (v) => (!truthy(v) ? '' : typeof v === 'string' ? v : v === true ? 'True' : typeof v === 'number' ? String(v)
  : Array.isArray(v) ? `[${v.length}]` : typeof v === 'object' && !isDict(v) ? json_dumps(v) : '{}');

/* This conversation's key in the supervisors' table, or "" when the event has no session id SESSION_NAME accepts. */
function key_of(payload) {
  const thread = strip(text(get(payload, 'session_id')));
  return match(SESSION_NAME, thread) ? steward_table.managed_id(`${plan_agent.SOURCE_ID}:${thread}`) : '';
}

/* The first version of the table whose writer knew Codex conversations. */
const FIRST_VERSION = 5;

/* True when the table names `key`. */
function named(table, key) {
  const version = table && typeof table.version === 'number' ? table.version : 0;
  if (version < FIRST_VERSION) return false;
  if (has(table, key) || steward_table.stewards_of(table, key).length > 0) return true;
  const entry = steward_table.lead_entry(table, key);
  return truthy(get(truthy(entry) ? entry : {}, 'tell'));
}

function respond(payload, own = null, data = null) {
  if (get(payload, 'hook_event_name', 'UserPromptSubmit') !== 'UserPromptSubmit') return '';
  const key = key_of(payload);
  if (!key) return '';
  const mine = truthy(own) ? own : data_dir();
  if (settings(mine).unloaded) return '';
  const table = truthy(data) ? data : steward_table.claude_data_dir();
  if (!named(steward_table.read(table), key)) return '';
  return require('./steward').turn_text(key, table, mine);
}

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  let said;
  try {
    said = respond(payload);
  } catch (_) {
    /* The table is written by another program, and the turn must not fail because of what is in it. */
    return 0;
  }
  if (said) io.out(`${json_dumps({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: said } })}\n`);
  return 0;
}

module.exports = { key_of, FIRST_VERSION, named, respond, main };

if (require.main === module) run_cli(main);
