// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An MCP server's form names the server by the title it gives itself, as Codex's page names it: Codex's question
 * (mcpServer/elicitation/request) gives only the server's name, and the title comes from what mcpServerStatus/list
 * says of the server (serverInfo), against the stand-in app-server with test/fake-codex/form-name.js and
 * test/fake-codex/approvals.js.
 */
const path = require('path');

module.exports = async ({ eq, bad, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = [path.join(root, 'test', 'fake-codex', 'form-name.js'), path.join(root, 'test', 'fake-codex', 'approvals.js')].join(path.delimiter);
  const { createEngine } = require(path.join(dir, 'index.js'));
  const items = require(path.join(dir, 'items.js'));
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra } }], env: process.env });
  try {
    const conv = await engine.createSession('/w');
    await items.waitMcpNames(conv._server);
    eq([items.mcpServerTitleOf('ledger'), items.mcpServerTitleOf('work_plan'), items.mcpServerTitleOf('nobody')], ['Ledger Books', 'plan-server', ''],
      "a server's title is the one its serverInfo gives, else the name it gives itself there; none for a server not listed");
    const evs = [];
    conv.on((ev) => evs.push(ev));
    const end = conv.send('mcp-form');
    await until(() => evs.some((e) => e.type === 'question'));
    const q = evs.find((e) => e.type === 'question');
    eq(q && [q.server, q.serverTitle], ['ledger', 'Ledger Books'], "the form's question names the server and carries the title it gives itself");
    if (q) conv.respondQuestion(q.requestId, { action: 'decline' });
    await end;
    eq(evs.find((e) => e.type === 'questionSettled') && evs.find((e) => e.type === 'questionSettled').action, 'decline', 'and it settles as answered');
    conv.dispose();
  } catch (e) {
    bad(`the form's server name threw: ${(e && e.stack) || e}`);
  } finally {
    await engine.dispose();
  }
};
