// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Lists the conversations this one can message, or sends one a message, through Agent Tower, for the OpenCode plugin's
 * list_conversations and message_conversation tools.
 *
 *   message-tool.js < {"kind": "list" | "send", "session": "<session id>", "to": "<key>", "text": "<message>"}
 *
 * The plugin knows which session runs the tool and passes it in. messaging.request_message() writes the request and
 * waits for the answer; messaging.describe() turns the answer into the text the tool returns to the model. Agent Tower
 * asks the extension whether that session made the call with that text before it sends anything. The text is passed
 * on as it is, so that it matches the call. This file is the plugin's own, not one of the scripts copied from Agent
 * Tower.
 */
const { json_loads, run_cli } = require('./pycompat');
const { describe, request_message } = require('./messaging');

/* How a conversation of this plugin sends a message on Agent Tower's channel. */
const HOW = 'message_conversation to %s';
const UNREAD = 'The tool could not read its request, so nothing was done.';

const isDict = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const field = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined ? o[k] : null);
/* bool(v): None, False, a zero, '' and an empty list or dict are false. */
const truthy = (v) => (Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : Boolean(v));

function main(argv, io) {
  let asked;
  try {
    asked = json_loads(io.stdin());
  } catch (_) {
    io.out(`${UNREAD}\n`);
    return 2;
  }
  if (!isDict(asked) || !['list', 'send'].includes(field(asked, 'kind'))) {
    io.out(`${UNREAD}\n`);
    return 2;
  }
  const to = field(asked, 'to');
  const text = field(asked, 'text');
  const got = request_message(asked.kind, field(asked, 'session'), { to: truthy(to) ? to : '', text: truthy(text) ? text : '', via: 'tool' });
  io.out(`${describe(got, HOW)}\n`);
  return 0;
}

module.exports = { HOW, UNREAD, main };

if (require.main === module) run_cli(main);
