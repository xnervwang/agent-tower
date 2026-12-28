#!/usr/bin/env node
// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * UserPromptSubmit script: tell an Antigravity conversation whether it supervises others or has a supervisor.
 *
 * A conversation the user picked as a supervisor gets the list of the conversations it looks after and how each
 * stands; a conversation with a supervisor gets a note naming its lead. Both come from steward, which Agent Tower
 * shares with every agent, run here as Agent Tower's key for the conversation, antigravity:<conversation id>, and its
 * output goes into the turn unchanged. run-event runs this script on the first model call of each turn.
 *
 * The table is the supervisors' stewards.json (steward_table.claude_data_dir()), which only Agent Tower's VS Code
 * windows write. This script reads it once and stops there when the table does not name this conversation (named()
 * below).
 *
 * On Windows the text ends with how to start the supervisor scripts there (LAUNCH), the Node program the skill has the
 * supervisor put after & in PowerShell: the injected work plan block gives a row command with it only on some turns, and
 * without the launcher's record of that program the row command starts run-node.cmd, which the skill rules out.
 *
 * The note has no setting of its own; the token mode's Interface features turns it off. A conversation that loaded the
 * plugin before that mode turned it off goes on running its hooks, so this script adds nothing while the plugin's
 * config.json says `unloaded`, which Agent Tower writes in that mode and clears in any other.
 */
const { json_dumps, match, run_cli } = require('./pycompat');
const { truthy, get, or_empty, str, strip } = require('./pyextra');
const { SESSION_NAME, data_dir, read_payload, settings } = require('./plan_path');
const plan_agent = require('./plan_agent');
const steward_table = require('./steward_table');

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* The line on how to start the supervisor scripts on Windows; %s is plan_agent.script_launch(). */
const LAUNCH = "On this machine, start the supervisor scripts in Windows PowerShell with %s in place of "
  + "~/.agent-tower/bin/run-node, after $env:ELECTRON_RUN_AS_NODE = '1' on a line of its own.";

/* This conversation's key in the supervisors' table, or "" when the event has no session id SESSION_NAME accepts. */
function key_of(payload) {
  const conv = strip(str(or_empty(get(payload, 'session_id'))));
  return match(SESSION_NAME, conv) ? steward_table.managed_id(`${plan_agent.SOURCE_ID}:${conv}`) : '';
}

/* True when the table names `key`. */
function named(table, key) {
  if (Object.prototype.hasOwnProperty.call(table, key) || truthy(steward_table.stewards_of(table, key))) return true;
  const lead = steward_table.lead_entry(table, key);
  return truthy(get(truthy(lead) ? lead : {}, 'tell'));
}

/* `windows` is for a check off Windows (plan_agent.script_launch()). */
function respond(payload, { own = null, data = null, windows } = {}) {
  const event = Object.prototype.hasOwnProperty.call(payload, 'hook_event_name') ? payload.hook_event_name : 'UserPromptSubmit';
  if (event !== 'UserPromptSubmit') return '';
  const key = key_of(payload);
  if (!key) return '';
  own = truthy(own) ? own : data_dir();
  if (truthy(settings(own).unloaded)) return '';
  data = truthy(data) ? data : steward_table.claude_data_dir();
  if (!named(steward_table.read(data), key)) return '';
  const steward = require('./steward');
  const text = steward.turn_text(key, data, own);
  const launch = truthy(text) ? plan_agent.script_launch(windows === undefined ? {} : { windows }) : '';
  return launch ? `${text}\n${LAUNCH.replace('%s', launch)}` : text;
}

function main(argv, io) {
  let payload;
  try {
    payload = read_payload(io);
  } catch (_) {
    return 0;
  }
  if (!isDict(payload)) return 0;
  let text;
  try {
    text = respond(payload);
  } catch (_) {
    /* The table is written by another program, and the turn must not fail because of what is in it. */
    return 0;
  }
  if (truthy(text)) io.out(`${json_dumps({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: text } })}\n`);
  return 0;
}

module.exports = { key_of, named, respond, main, LAUNCH };

if (require.main === module) run_cli(main);
