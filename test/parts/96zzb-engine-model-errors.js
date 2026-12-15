// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The router puts every engine's models into one list, one that fails giving none: modelErrors() says why each engine
 * whose last listing failed could not list them, so that a page can tell a failure from a list of none, and the
 * conversation host forwards it as the other backend calls.
 */
const fs = require('fs');
const path = require('path');

const engine = (id, list) => ({
  id, label: id, loginArgs: [], program: async () => `/bin/${id}`, owns: (sid) => sid.startsWith(`${id}-`), listSessions: async () => [],
  listModels: async () => { if (list.fails) throw new Error(list.fails); return list.models; },
  refreshModels: async () => { if (list.fails) throw new Error(list.fails); return list.models; },
});

module.exports = async ({ eq, root }) => {
  const { createBackend } = require(path.join(root, 'src', 'engines', 'index.js'));
  const lists = { opencode: { models: [{ id: 'amazon-bedrock/m' }] }, claude: { models: [] }, codex: { models: [{ id: 'codex/gpt' }], fails: 'app-server is not running' } };
  const engines = { opencode: engine('opencode', lists.opencode), claude: engine('claude', lists.claude), codex: engine('codex', lists.codex) };
  const contexts = Object.fromEntries(Object.keys(engines).map((id) => [id, { channels: () => [] }]));
  const b = createBackend({ engines: contexts, loadEngine: (id) => ({ createEngine: () => engines[id] }), log: () => {} });
  eq(b.modelErrors(), {}, 'nothing failed before any listing');
  eq((await b.listModels()).map((m) => m.id), ['amazon-bedrock/m'], 'one engine failing leaves the others\' models');
  eq(b.modelErrors(), { codex: 'app-server is not running' }, 'the engine that failed says why; one that lists no model is not one that failed');
  lists.codex.fails = '';
  await b.listModels();
  eq(b.modelErrors(), {}, 'a listing that works again clears it');
  lists.claude.fails = 'claude is not installed';
  await b.refreshModels();
  eq(b.modelErrors(), { claude: 'claude is not installed' }, 'so does listing them anew');
  const host = fs.readFileSync(path.join(root, 'src', 'agent-host', 'host.js'), 'utf8');
  const remote = fs.readFileSync(path.join(root, 'src', 'agent-host', 'remote.js'), 'utf8');
  eq([/'refreshModels', 'modelErrors'/.test(host), /'refreshModels', 'modelErrors'/.test(remote)], [true, true], 'the conversation host forwards it');
};
