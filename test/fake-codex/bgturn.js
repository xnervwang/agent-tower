// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The part of the stand-in app-server (test/fake-codex-app-server.js) that test/parts/96zzd-codex-bgturn-turn.js uses,
 * as Codex 0.177 answers:
 *   permissionProfile/list, configRequirements/read, config/read   from FAKE_BGTURN_PROFILES (the profiles' JSON),
 *                    FAKE_BGTURN_REQUIREMENTS and FAKE_BGTURN_CONFIG, each answered only when it is set
 *   thread/settings/update   accepted
 * The text of the message that starts a turn:
 *   "bgturn countdown"   asks to approve an MCP tool's call and to open a page, each with a 5-second countdown in its
 *                        _meta, and ends the turn once both are answered
 *   "bgturn edit"        asks to approve the edit of three files, one of them too large to preview, with a reason and a
 *                        folder to write under (grantRoot)
 * and test/answers gives the answers the countdown turn got.
 */
const answers = [];
let n = 0;

function handle(method, p, fake) {
  const reply = fake.reply;
  if (method === 'permissionProfile/list' && process.env.FAKE_BGTURN_PROFILES) { reply({ data: JSON.parse(process.env.FAKE_BGTURN_PROFILES), nextCursor: null }); return true; }
  if (method === 'configRequirements/read' && process.env.FAKE_BGTURN_REQUIREMENTS) { reply({ requirements: JSON.parse(process.env.FAKE_BGTURN_REQUIREMENTS) }); return true; }
  if (method === 'config/read' && process.env.FAKE_BGTURN_CONFIG) { reply({ config: JSON.parse(process.env.FAKE_BGTURN_CONFIG) }); return true; }
  if (method === 'thread/settings/update') { reply({}); return true; }
  if (method === 'test/answers') { reply({ answers }); return true; }
  if (method !== 'turn/start') return false;
  const text = ((p.input || []).find((c) => c.type === 'text') || {}).text || '';
  if (text !== 'bgturn countdown' && text !== 'bgturn edit') return false;
  const threadId = p.threadId;
  const turnId = `turn-bgturn-${++n}`;
  reply({ turn: { id: turnId, items: [], status: 'inProgress', error: null } });
  const s = (m, params) => fake.send({ method: m, params: { threadId, turnId, ...params } });
  setImmediate(async () => {
    s('turn/started', { turn: { id: turnId, items: [], status: 'inProgress', error: null } });
    if (text === 'bgturn countdown') {
      const meta = { autoResolutionMs: 5000 };
      const got = await Promise.all([
        fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'docs', mode: 'form', message: 'Allow the docs server to run search?',
          requestedSchema: { type: 'object', properties: {} }, _meta: { ...meta, codex_approval_kind: 'mcp_tool_call', tool_name: 'search', persist: ['session'] } }),
        fake.ask('mcpServer/elicitation/request', { threadId, turnId, serverName: 'docs', mode: 'url', url: 'https://docs.example.com/login', message: 'Sign in to the docs',
          elicitationId: 'e1', _meta: meta }),
      ]);
      answers.push(...got);
    } else {
      const changes = [
        { path: '/w/a.txt', kind: { type: 'update', move_path: null }, diff: '@@ -1 +1 @@\n-old\n+new' },
        { path: '/w/b.txt', kind: { type: 'add' }, diff: 'one\ntwo\n' },
        { path: '/w/big.txt', kind: { type: 'update', move_path: null }, diff: `@@ -0,0 +1,3 @@\n+${'x'.repeat(1048576)}\n+y\n+z` },
      ];
      s('item/started', { item: { type: 'fileChange', id: 'f-bgturn', status: 'inProgress', changes }, startedAtMs: Date.now() });
      const r = await fake.ask('item/fileChange/requestApproval', { threadId, turnId, itemId: 'f-bgturn', startedAtMs: Date.now(), reason: 'to fix the parser', grantRoot: '/w' });
      s('item/completed', { item: { type: 'fileChange', id: 'f-bgturn', status: r && r.decision === 'accept' ? 'completed' : 'declined', changes }, completedAtMs: Date.now() });
    }
    s('turn/completed', { turn: { id: turnId, items: [], status: 'completed', error: null } });
  });
  return true;
}

module.exports = { handle };
