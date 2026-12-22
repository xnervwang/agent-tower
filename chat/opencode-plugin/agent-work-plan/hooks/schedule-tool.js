// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs one of the scheduled-task tools for the Agent Tower plugin: schedule_create, schedule_list, schedule_update and
 * schedule_delete.
 *
 *   schedule-tool.js <plans folder> < {"op": "create" | "list" | "update" | "delete", "session": "<session id>",
 *                                      "call": <the tool's parameters>}
 *
 * The plugin knows which session runs the tool and passes it in; the caller's key is "opencode:<session id>"
 * (scheduling.caller_key()). The parameters are passed on as the model gave them, so that the request matches the call
 * Agent Tower's conversation host finds in this conversation's events. It writes scheduling.describe() of the answer.
 * The tools refuse while config.json in the plans folder does not switch them on. This file is the plugin's own, not
 * one of the scripts copied from Agent Tower.
 */
const path = require('path');

const { json_loads, run_cli } = require('./pycompat');
const plan_agent = require('./plan_agent');
const { settings } = require('./plan_common');
const scheduling = require('./scheduling');

const UNREAD = 'Not done: the tool could not read its request.';

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const field = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined ? o[k] : null);

/* The reader's zone the extension wrote for tell-time-zone.js, or "". */
function reader_zone(directory) {
  try {
    return require(path.join(__dirname, 'tell-time-zone.js')).reported_zone(directory);
  } catch (_) {
    return '';
  }
}

function main(argv, io) {
  let asked;
  try {
    asked = json_loads(io.stdin());
  } catch (_) {
    io.out(`${UNREAD}\n`);
    return 2;
  }
  if (!isDict(asked) || !Array.from(scheduling.OPS).includes(field(asked, 'op')) || typeof field(asked, 'session') !== 'string'
      || !isDict(field(asked, 'call'))) {
    io.out(`${UNREAD}\n`);
    return 2;
  }
  const plans = argv.length > 0 && path.isAbsolute(argv[0]) ? argv[0] : '';
  if (!plans || !scheduling.on(settings(plans))) {
    io.out(`${scheduling.OFF}\n`);
    return 1;
  }
  const { op } = asked;
  const caller = scheduling.caller_key(plan_agent.SOURCE_ID, asked.session);
  const got = scheduling.request(op, caller, asked.call, { via: 'tool', zone: op === 'create' ? reader_zone(plans) : '' });
  io.out(`${scheduling.describe(got, op)}\n`);
  return scheduling.succeeded(got) ? 0 : 1;
}

module.exports = { UNREAD, reader_zone, main };

if (require.main === module) run_cli(main);
