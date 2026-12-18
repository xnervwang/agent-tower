// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Starts the host against a fresh stand-in VS Code for one check. src/host.js is started directly so the test can pass
 * what extension.js does not: the gallery's fetch(), no wait before the one-off notices, and where the shared folder is.
 */
const path = require('path');
const fake = require('./fake-vscode');

/* Stand-ins of extensions that use Agent Tower through its protocol. Their ids are none of those Agent Tower replaces
   (src/old-extensions.js IDS), which are never sources of its, whatever they depend on. */
const CODEX = (over = {}) => ({ id: 'standin.codex-source', packageJSON: { name: 'codex-source', displayName: 'Codex Plus',
  version: '0.1.0', extensionDependencies: ['openai.chatgpt', 'xnervwang.agent-tower'], agentTower: { protocol: 1 }, ...over } });
const CLAUDE = (over = {}) => ({ id: 'standin.claude-source', packageJSON: { name: 'claude-source',
  displayName: 'Claude Code Plus', version: '1.1.0', extensionDependencies: ['xnervwang.agent-tower'], agentTower: { protocol: 1 }, ...over } });
const SELF = () => ({ id: 'xnervwang.agent-tower', packageJSON: { name: 'agent-tower', version: require('../package.json').version } });

/* `extensionPath` is where this extension is installed, by default the repository; the list of installed extensions
   the host watches is the extensions.json beside it (src/update-notice.js). `switchover` is passed on to the switchover
   (src/switchover/): by default it has a home folder of its own and starts no gather. */
function boot(root, tmp, { extensions = [CODEX()], trusted = true, config = {}, fetch, noticeDelayMs = 0, version, views, memento, home,
  viewOptions, limit, extensionPath = root, chat, switchover } = {}) {
  const { vscode, control } = fake.create({ trusted, version });
  const undo = fake.install(vscode);
  fake.fresh(root);
  control.state.extensions = [SELF()].concat(extensions);
  control.state.config = Object.assign({ 'agentTower.workPlanView': true, 'agentTower.conversationsView': true }, config);
  const storage = tmp('storage');
  const subs = [];
  const context = { subscriptions: subs, globalState: memento || fake.memento(), workspaceState: fake.memento(),
    globalStorageUri: vscode.Uri.file(storage), extensionPath, extensionUri: vscode.Uri.file(extensionPath) };
  const host = require(path.join(root, 'src', 'host.js'));
  const log = { appendLine: (l) => control.state.log.push(l), dispose() {} };
  const opts = { fetch, noticeDelayMs, home: home || tmp('shared'), viewOptions, limit, ...(chat ? { chat: true } : {}),
    switchover: switchover || { home: tmp('switchover-home'), run: async () => ({ outcome: 'none' }) } };
  if (views !== false) {
    try { opts.views = views || require(path.join(root, 'src', 'views.js')).create; } catch (_) { /* before the views exist */ }
  }
  const api = host.start(context, log, opts);
  return {
    vscode, control, context, api, storage, home: opts.home,
    close() { for (const d of subs.splice(0)) { try { d.dispose(); } catch (_) { /* gone */ } } undo(); },
  };
}

module.exports = { boot, CODEX, CLAUDE, SELF };
