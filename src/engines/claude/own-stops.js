// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The `claude --bg` sessions a conversation stopped or removed itself, for the notices of how the work it left running
 * ended (src/engines/claude/notices.js, src/supervisors/turn-ends.js, src/engines/codex/background.js): the conversation
 * knows how such a session ended, whatever state it ended in, so its end is not one it has yet to see.
 *
 * They are read from the conversation's own shell tool calls and their results:
 *
 *   the output    the line Claude Code's CLI prints once its daemon has stopped or removed the session, `stopped <id>` or
 *                 `removed <id>`, alone on its line, in the output of a command that names `stop` or `rm` as a word
 *                 (stopsInOutput(); doneIn() also says which of the two). It finds an id the command took from a
 *                 variable or read from a file as well. The
 *                 output of a command that only shows a file (`cat`, `grep stopped`, `claude logs`) does not count:
 *                 its command names neither word.
 *   the command   `claude stop <id>`, `"$CC" rm <id>`, or a loop over the ids, `for j in <id> …; do "$CC" rm $j; done`
 *                 (stopsInCommand()), known before the command runs and so before the session's end is heard. It
 *                 counts from then on unless the call's result says otherwise (stopsSaid()): a result that has text,
 *                 but not the CLI's line for that id, is a stop that did not happen, as when a wrapper on PATH took the
 *                 command for a question, or the CLI refused. A result with no text (the output went elsewhere) leaves
 *                 it counted.
 *
 * A stop from anywhere else (the agent map, another conversation, the system) is in none of the conversation's own
 * calls, and its session's end goes on being told.
 *
 * createOwnStops({ dir, now }) -> { add(conversation, job), has(conversation, job) } keeps them. With `dir`, the Claude
 * engine's folder for the machine, which every window and the conversation host share, each is also an empty file
 * OWN_DIR/<conversation>.<job> there, made only if there is none, so that a window reloaded, a conversation host that
 * took the conversation over or a page opened again still knows it. Files older than KEEP_MS are removed as a process
 * makes its first one. A conversation is named by its session id, or by a key that ends with it after a colon
 * (`claude:<id>`): what follows the last colon, in lower case.
 *
 * createTracker({ store, conversation }) follows one conversation's calls for the Claude engine's events: call(id,
 * command, { background }) for each shell tool call, result(id, output) for its result, has(job) whether the
 * conversation stopped or removed session `job` itself. A call with no id, or one run in the background, has no result
 * to wait for, and the ids its command names count at once. `conversation()` names the conversation in `store`.
 */
const fs = require('fs');
const path = require('path');

const OWN_DIR = 'own-stops';
const KEEP_MS = 7 * 24 * 3600e3;
/* `claude stop <id>`, `"$CC" rm <id>`, `& '…\claude.exe' stop <id>`. */
const OWN_STOP = /\b(?:stop|rm)\s+["']?([0-9a-f]{8})\b/g;
/* A loop over job ids whose body stops or removes the loop's variable: the list of ids is group 2. */
const OWN_LOOP = /\bfor\s+(\w+)\s+in\s+([^;\n]*)[\s\S]*?\b(?:stop|rm)\s+["']?\$\{?\1\b/g;
const JOB_ID = /\b[0-9a-f]{8}\b/g;
const JOB = /^[0-9a-f]{8}$/;
/* A command that may stop or remove a session. */
const MAY_STOP = /\b(?:stop|rm)\b/;
/* The CLI's line once a session is stopped or removed, colour codes allowed around it. */
const DONE_LINE = /^[ \t]*(?:\x1b\[[0-9;]*m)*(stopped|removed) ([0-9a-f]{8})(?:\x1b\[[0-9;]*m)*[ \t]*\r?$/gm;
const COLOUR = /\x1b\[[0-9;]*m/g;
/* What Claude Code's tools give for a command that printed nothing. */
const NOTHING = /^\((?:[A-Za-z]+ completed with no output|no content|no output)\)$/;
/* The line Codex's command tools put before a command's output, after their own lines. */
const OUTPUT_HEAD = /^Output:\r?\n/m;
const NAME = /^[a-z0-9][a-z0-9_-]{0,199}$/;
const MAX_KEPT = 2000;
const MAX_CALLS = 200;

/* The ids of the sessions command `command` stops or removes by naming them. */
function stopsInCommand(command) {
  const c = String(command || '');
  const out = [];
  for (const m of c.matchAll(OWN_STOP)) if (!out.includes(m[1])) out.push(m[1]);
  for (const m of c.matchAll(OWN_LOOP)) for (const id of m[2].matchAll(JOB_ID)) if (!out.includes(id[0])) out.push(id[0]);
  return out;
}

/* Whether command `command` may stop or remove a session, so that its output is read (stopsInOutput()). */
const mayStop = (command) => MAY_STOP.test(String(command || ''));

/* The ids of the sessions the output `output` of command `command` says were stopped or removed. */
function stopsInOutput(command, output) {
  return [...doneIn(command, output).keys()];
}

/* The same as a Map of job id -> what the CLI did to it, 'stopped' or 'removed' (the latest line for it). */
function doneIn(command, output) {
  const out = new Map();
  if (!mayStop(command)) return out;
  for (const m of String(output || '').matchAll(DONE_LINE)) { out.delete(m[2]); out.set(m[2], m[1]); }
  return out;
}

/* What output `output` says, '' for none: past Codex's own lines before it, with Claude Code's words for no output. */
function saidOf(output) {
  let t = String(output || '').replace(COLOUR, '');
  const at = t.search(OUTPUT_HEAD);
  if (at >= 0) t = t.slice(t.indexOf('\n', at) + 1);
  t = t.trim();
  return NOTHING.test(t) ? '' : t;
}

/*
 * What the result of command `command` says of the sessions it may stop: { stopped, refused }, `stopped` the ids its
 * output gives the CLI's line for, `refused` those the command names whose stop the output shows did not happen (it
 * has text, but not their line).
 */
function stopsSaid(command, output) {
  const stopped = stopsInOutput(command, output);
  const said = saidOf(output) !== '';
  return { stopped, refused: said ? stopsInCommand(command).filter((j) => !stopped.includes(j)) : [] };
}

/* The name a conversation's files take: its session id, from a key that may carry its source before a colon. */
const conversationOf = (k) => { const s = String(k || ''); return s.slice(s.lastIndexOf(':') + 1).toLowerCase(); };

function createOwnStops({ dir = '', now = Date.now } = {}) {
  const kept = new Set();
  let pruned = false;
  const folder = () => (dir ? path.join(String(dir), OWN_DIR) : '');
  const nameOf = (conversation, job) => {
    const c = conversationOf(conversation), j = String(job || '');
    return NAME.test(c) && JOB.test(j) ? `${c}.${j}` : '';
  };
  const keep = (n) => { kept.add(n); if (kept.size > MAX_KEPT) kept.delete(kept.values().next().value); };
  const prune = (d) => {
    if (pruned) return;
    pruned = true;
    try {
      for (const n of fs.readdirSync(d)) {
        const f = path.join(d, n);
        try { if (now() - fs.statSync(f).mtimeMs > KEEP_MS) fs.unlinkSync(f); } catch (_) { /* gone */ }
      }
    } catch (_) { /* not read */ }
  };
  return {
    /* Records that conversation `conversation` stopped or removed session `job` itself; whether the names are ones. */
    add(conversation, job) {
      const n = nameOf(conversation, job);
      if (!n) return false;
      if (kept.has(n)) return true;
      keep(n);
      const d = folder();
      if (!d) return true;
      try {
        fs.mkdirSync(d, { recursive: true });
        prune(d);
        fs.writeFileSync(path.join(d, n), '', { flag: 'wx' });
      } catch (_) { /* there already, or kept here alone */ }
      return true;
    },
    /* Whether conversation `conversation` stopped or removed session `job` itself, as this process or another heard. */
    has(conversation, job) {
      const n = nameOf(conversation, job);
      if (!n) return false;
      if (kept.has(n)) return true;
      const d = folder();
      if (!d) return false;
      let there = false;
      try { there = fs.existsSync(path.join(d, n)); } catch (_) { there = false; }
      if (there) keep(n);
      return there;
    },
  };
}

function createTracker({ store = createOwnStops(), conversation = () => '' } = {}) {
  /* The calls whose result is awaited: id -> { command, named }; and the sessions found stopped, for a conversation
     with no name for the store yet. */
  const calls = new Map();
  const own = new Set();
  const name = () => { try { return conversation() || ''; } catch (_) { return ''; } };
  const mark = (job) => { own.add(job); store.add(name(), job); };
  return {
    call(id, command, { background = false } = {}) {
      const named = stopsInCommand(command);
      const key = String(id || '');
      if (!key || background) { for (const j of named) mark(j); return; }
      if (!named.length && !mayStop(command)) return;
      calls.set(key, { command: String(command), named });
      while (calls.size > MAX_CALLS) {
        const [k, c] = calls.entries().next().value;
        calls.delete(k);
        for (const j of c.named) mark(j);
      }
    },
    result(id, output) {
      const key = String(id || '');
      const c = calls.get(key);
      if (!c) return;
      calls.delete(key);
      const { stopped, refused } = stopsSaid(c.command, output);
      for (const j of stopped) mark(j);
      for (const j of c.named) if (!refused.includes(j)) mark(j);
    },
    has(job) {
      const j = String(job || '');
      if (own.has(j)) return true;
      for (const c of calls.values()) if (c.named.includes(j)) return true;
      return store.has(name(), j);
    },
  };
}

module.exports = { stopsInCommand, stopsInOutput, doneIn, stopsSaid, saidOf, mayStop, createOwnStops, createTracker, conversationOf, OWN_DIR, KEEP_MS };
