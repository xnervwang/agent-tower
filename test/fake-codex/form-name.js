// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The stand-in app-server's answer for test/parts/96zq-codex-form-name.js, loaded through FAKE_CODEX_EXTRA with
 * test/fake-codex/approvals.js (whose "mcp-form" turn asks the ledger server's form):
 *
 *   mcpServerStatus/list   the ledger server, with the title it gives itself in its serverInfo, 'Ledger Books', and the
 *                          plan server, whose serverInfo has no title
 */
const STATUS = [
  { name: 'ledger', authStatus: 'unsupported', tools: {}, resources: [], resourceTemplates: [], serverInfo: { name: 'ledger', title: 'Ledger Books', version: '1.0.0' } },
  { name: 'work_plan', authStatus: 'unsupported', tools: {}, resources: [], resourceTemplates: [], serverInfo: { name: 'plan-server', version: '2.0.0' } },
];

function handle(method, params, fake) {
  if (method === 'mcpServerStatus/list') { fake.reply({ data: STATUS, nextCursor: null }); return true; }
  return false;
}

module.exports = { handle, STATUS };
