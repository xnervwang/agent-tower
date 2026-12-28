// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.
// Source: agent-tower shared/plugin/claude/run-event.js; sync-shared.js copies it, so edit it there.

'use strict';
/*
 * One command per event: runs the scripts TABLE lists for the event on standard input with hook_runner.js, and prints
 * one answer for them all.
 *
 *     <launcher> run-event.js "<plugin data directory>" < hook input
 */
const hook_runner = require('./hook_runner');
const { PyFloat, run_cli } = require('./pycompat');

// Event name -> the scripts to run, in order, each with the seconds it may take. The command's timeout in hooks.json
// is their sum for that event. record-background.js goes first on Stop, so that a script after it that uses up the time
// does not keep the conversation's background work from being recorded.
const TABLE = {
  UserPromptSubmit: [['tell-time-zone.js', 5], ['tell-reply-images.js', 5], ['tell-message-from.js', 5],
    ['skill-list.js', 5], ['tell-skill-search.js', 5]],
  PostToolBatch: [['remind-work-plan.js', 15], ['refresh-work-plan.js', 15]],
  Stop: [['record-background.js', 10], ['nudge-work-plan.js', 30], ['refresh-work-plan.js', 15], ['skill-list.js', 5]],
  SessionStart: [['tell-time-zone.js', 5], ['tell-reply-images.js', 5], ['tell-skill-search.js', 5]],
};

// Left out while the plugin's config.json says `unloaded` (plan_agent.js): the note on a message from another
// conversation has no setting of its own, and the token mode's Interface features turns it off. The other scripts read
// the settings that mode turns off themselves.
const UNLOADED_SKIPS = ['tell-message-from.js'];

/* Python's name for the type of `v`, as its messages give it. Unlike pycompat's type_name, a str, a list or
   a dict is named by its typeof (string, object): asList() names only a value that is none of them. */
function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'float';
  if (v instanceof PyFloat) return 'float';
  return typeof v;
}

const isOptions = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;

/* The `argv` of a call of table(), bound as Python binds table(argv=None): in order, or by name from a last options
   object whose every key is `argv`. Null when it is not given. */
function bindArgv(given) {
  const args = [...given];
  let named = null;
  const last = args[args.length - 1];
  if (isOptions(last) && Object.keys(last).length && Object.keys(last).every((k) => k === 'argv')) {
    named = last;
    args.pop();
  }
  if (args.length > 1) throw new TypeError(`table() takes from 0 to 1 positional arguments but ${args.length} were given`);
  if (named) {
    if (args.length) throw new TypeError("table() got multiple values for argument 'argv'");
    return named.argv === undefined ? null : named.argv;
  }
  return args.length && args[0] !== undefined ? args[0] : null;
}

/* What list(v) makes of `v`: a string's characters, a list's items, a dict's keys; the TypeError it raises for
   anything it cannot go through. */
function asList(v) {
  if (typeof v === 'string') return [...v];
  if (Array.isArray(v)) return [...v];
  if (isOptions(v)) return Object.keys(v);
  throw new TypeError(`'${typeName(v)}' object is not iterable`);
}

/**
 * TABLE as it stands now, without UNLOADED_SKIPS while the plugin is unloaded. It reads the settings in the data
 * directory that hook_runner.main is given. `argv` is a command line with the program first, sys.argv's shape, and
 * left out is this process's; one that cannot be read as a list is a TypeError. Nothing else is taken from it: Node
 * keeps no compiled files to place in the data directory.
 */
function table(...given) {
  const argv = bindArgv(given);
  if (argv !== null) asList(argv);
  try {
    // Required here rather than at the top, so that a plan_path that fails to load leaves the whole TABLE.
    const { settings } = require('./plan_path');
    if (!settings().unloaded) return TABLE;
  } catch (_) {
    return TABLE;
  }
  const out = {};
  for (const [event, scripts] of Object.entries(TABLE)) out[event] = scripts.filter((s) => !UNLOADED_SKIPS.includes(s[0]));
  return out;
}

/* Runs as `<launcher> run-event.js [<data directory>]` with the event on standard input. */
function main(argv, io) {
  return hook_runner.main(table(), 'claude', { io });
}

module.exports = { TABLE, UNLOADED_SKIPS, table, main };

if (require.main === module) run_cli(main);
