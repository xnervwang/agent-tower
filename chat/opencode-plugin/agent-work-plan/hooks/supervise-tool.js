// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Runs one of a supervisor's tools for the Agent Tower plugin (Agent Tower's docs/protocol.md, "Supervisors in any
 * agent"): supervise_list, supervise_peek, supervise_relay, supervise_manage, supervise_take_lead, supervise_hand_over,
 * supervise_model, supervise_open, supervise_resume, supervise_close, supervise_archive, supervise_transfer and
 * supervise_draft.
 *
 *   supervise-tool.js <plans folder> < {"kind": "list" | "peek" | "relay" | "manage" | "take-lead" | "hand-over" | "model"
 *                                               | "open" | "resume" | "close" | "archive" | "transfer" | "draft",
 *                                       "session": "<session id>", <the tool's parameters>}
 *
 * The plugin knows which session runs the tool and passes it in; the caller's key is "<source id>:<session id>", with
 * OpenCode's source id in use (plan_agent.SOURCE_ID). Parameters are passed on as they are, a parameter left out or
 * null taking the tool's default, so that the request matches the call that Agent Tower's window asks this
 * conversation's chat page about.
 *
 * It writes, for list, this supervisor's list as it is now, recording nothing (steward.js --list); for peek,
 * peeking.peek(); for the eleven requests, supervising.describe() of the result. This file is the plugin's own, not one
 * of the scripts copied from Agent Tower.
 */
const path = require('path');

const { json_loads, run_cli } = require('./pycompat');
const plan_agent = require('./plan_agent');
const steward = require('./steward');
const steward_table = require('./steward_table');
const { peek } = require('./peeking');
const { describe, request_archive, request_close, request_draft, request_hand_over, request_manage, request_model, request_open,
  request_relay, request_resume, request_take_lead, request_transfer } = require('./supervising');

const KINDS = ['list', 'peek', 'relay', 'manage', 'take-lead', 'hand-over', 'model', 'open', 'resume', 'close', 'archive', 'transfer', 'draft'];
const UNREAD = 'The tool could not read its request, so nothing was done.';
const NOTHING_LISTED = 'No conversation is on your list now. The user ticks conversations for you in Agent Tower\'s '
  + 'Supervisor panel, or asks you in this conversation to take one with supervise_manage.';

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/* asked.get(name), or `fallback` when it is missing or null. */
function given(asked, name, fallback) {
  const v = Object.prototype.hasOwnProperty.call(asked, name) ? asked[name] : null;
  return v === null || v === undefined ? fallback : v;
}

function main(argv, io) {
  let asked;
  try {
    asked = json_loads(io.stdin());
  } catch (_) {
    io.out(`${UNREAD}\n`);
    return 2;
  }
  if (!isDict(asked) || !KINDS.includes(given(asked, 'kind', null)) || typeof given(asked, 'session', null) !== 'string') {
    io.out(`${UNREAD}\n`);
    return 2;
  }
  const { kind } = asked;
  const caller = `${plan_agent.SOURCE_ID}:${asked.session}`;
  const plans = argv.length > 0 && path.isAbsolute(argv[0]) ? argv[0] : steward.own_dir([]);
  if (kind === 'list') {
    io.out(`${steward.turn_text(caller, steward_table.supervisors_dir(), plans, { record: false }) || NOTHING_LISTED}\n`);
    return 0;
  }
  if (kind === 'peek') {
    io.out(`${peek(caller, given(asked, 'key', ''), { said: given(asked, 'said', false) === true })}\n`);
    return 0;
  }
  let got;
  if (kind === 'relay') {
    got = request_relay(caller, given(asked, 'to', ''), given(asked, 'text', ''), { action: given(asked, 'action', 'send'),
      asked: given(asked, 'asked', false), via: 'tool' });
  } else if (kind === 'manage') {
    got = request_manage(caller, given(asked, 'op', ''), { key: given(asked, 'key', ''), value: given(asked, 'value', ''), via: 'tool' });
  } else if (kind === 'take-lead') {
    got = request_take_lead(caller, given(asked, 'key', ''), { ask: given(asked, 'ask', false), via: 'tool' });
  } else if (kind === 'model') {
    got = request_model(caller, given(asked, 'key', ''), given(asked, 'model', ''), given(asked, 'effort', ''), { via: 'tool' });
  } else if (kind === 'open') {
    got = request_open(caller, given(asked, 'folder', ''), given(asked, 'text', ''), { agent: given(asked, 'agent', ''),
      model: given(asked, 'model', ''), effort: given(asked, 'effort', ''), temp: given(asked, 'temp', false),
      tab: given(asked, 'tab', false), show: given(asked, 'show', false), worktree: given(asked, 'worktree', ''), base: given(asked, 'base', ''), via: 'tool' });
  } else if (kind === 'resume') {
    got = request_resume(caller, given(asked, 'to', ''), given(asked, 'text', ''), { tab: given(asked, 'tab', false),
      show: given(asked, 'show', false), via: 'tool' });
  } else if (kind === 'close') {
    got = request_close(caller, given(asked, 'to', ''), { confirmed: given(asked, 'confirmed', false), via: 'tool' });
  } else if (kind === 'archive') {
    got = request_archive(caller, given(asked, 'ids', ''), { via: 'tool' });
  } else if (kind === 'transfer') {
    got = request_transfer(caller, given(asked, 'to', ''), given(asked, 'ids', ''), { auto: given(asked, 'auto', false),
      text: given(asked, 'text', ''), via: 'tool' });
  } else if (kind === 'draft') {
    got = request_draft(caller, given(asked, 'to', ''), given(asked, 'row', ''), given(asked, 'text', ''), { via: 'tool' });
  } else {
    got = request_hand_over(caller, given(asked, 'key', ''), given(asked, 'text', ''), { via: 'tool' });
  }
  io.out(`${describe(got, kind)}\n`);
  return 0;
}

module.exports = { KINDS, UNREAD, NOTHING_LISTED, given, main };

if (require.main === module) run_cli(main);
