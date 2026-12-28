#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * One hook command for each event on which this plugin runs several scripts. hook_runner reads the event from standard
 * input, runs the scripts TABLE lists for it in one process and prints one answer.
 *
 *     run-event.js "<plugin data directory>" < hook input
 *
 * inject-work-plan, tell-supervisor, resume-work-plan and guard-work-plan, and mark-waiting on the events where it is
 * the only script, run as commands of their own (hooks.json).
 *
 * The Node form of run-event.py, running the Node form of each script.
 */
const hook_runner = require('./hook_runner');
const { run_cli } = require('./pycompat');

const TABLE = Object.freeze({
  UserPromptSubmit: [['tell-time-zone.js', 30], ['tell-reply-images.js', 30], ['tell-skill-search.js', 30], ['tell-message-from.js', 10],
    ['mark-waiting.js', 10]],
  PostToolUse: [['remind-work-plan.js', 30], ['refresh-work-plan.js', 30], ['mark-waiting.js', 10]],
  Stop: [['nudge-work-plan.js', 30], ['refresh-work-plan.js', 30], ['mark-waiting.js', 10]],
  SessionStart: [['tell-time-zone.js', 30], ['tell-reply-images.js', 30], ['tell-skill-search.js', 30]],
});

const UNLOADED_SKIPS = Object.freeze(['tell-message-from.js']);

/* TABLE as it stands now, without UNLOADED_SKIPS while the plugin is unloaded. It reads the settings in the data
   directory hook_runner.main is given. */
function table() {
  try {
    if (!require('./plan_path').settings().unloaded) return TABLE;
  } catch (_) {
    return TABLE;
  }
  return Object.fromEntries(Object.entries(TABLE).map(([event, scripts]) => [event, scripts.filter((s) => !UNLOADED_SKIPS.includes(s[0]))]));
}

function main(argv, io) {
  return hook_runner.main(table(), 'codex', { io });
}

module.exports = { TABLE, UNLOADED_SKIPS, table, main };

if (require.main === module) run_cli(main);
