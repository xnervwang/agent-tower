// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Where the conversation host reads and writes beside a conversation's plan (src/agent-host/module-api.js planOf): the
 * work plan plugin's data folder in the agent's own folder, Claude Code's configuration folder (CLAUDE_CONFIG_DIR, else
 * ~/.claude) or Codex's CODEX_HOME (else ~/.codex). With no environment given it is this process's own.
 */
const os = require('os');
const path = require('path');

const CL = '7c000000-0000-4000-8000-0000000000c1';
const CX = '01a20000-0000-7000-8000-00000000c0d1';
const OC = 'ses_engineenv000000000000001';

module.exports = async ({ eq, root }) => {
  const M = require(path.join(root, 'src', 'agent-host', 'module-api.js'));
  const PLANS = path.join('plugins', 'data', 'agent-work-plan-agent-tower');
  const ownClaude = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), PLANS);
  const ownCodex = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), PLANS);

  eq([M.planOf('claude', CL), M.planOf('codex', CX), M.planOf('opencode', OC), M.planOf('nobody', CL)],
    [path.join(ownClaude, `${CL}.json`), path.join(ownCodex, `${CX}.json`), require(path.join(root, 'chat', 'src', 'workplan')).planPath(OC), ''],
    'planOf with no environment: the plan in this process\'s Claude Code folder or CODEX_HOME; OpenCode\'s in Agent Tower\'s own folder; none for an engine with no plans');

  /* A host's module API over one open Claude Code conversation and the engines' list, with no environment of its own. */
  const apiOf = (inner = {}) => {
    const rec = { key: `claude:${CL}`, id: CL, engine: 'claude', conv: { title: 'Parser', cwd: '/work/parser', status: 'idle', channel: () => 'Work' }, clients: new Set() };
    const backend = { listSessions: async () => [{ id: CX, engine: 'codex', channel: 'Night', title: 'Nightly', cwd: '/work/nightly' }] };
    return M.createModuleApi({ records: new Map([[rec.key, rec]]), backend: () => backend, stateOf: () => 'idle', log: () => {}, ...inner }).api;
  };
  {
    const api = apiOf();
    await api.relist();
    const rows = api.sessions();
    eq(rows.map((r) => [r.engine, r.plan]), [['claude', path.join(ownClaude, `${CL}.json`)], ['codex', path.join(ownCodex, `${CX}.json`)]],
      'with no environment from the host, the session table names each plan in this process\'s folders, open or listed');
  }
};
