// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The conversation host and a conversation whose engine is not known (src/agent-host/host.js, module-api.js): opening
 * one no engine owns, and taking a new one its backend made without naming its engine, are refused with
 * EngineError('notFound') and a line in the host's log, before any lease is taken; and a row of the backend's listing
 * that names no engine, which the router would have marked, has no key in the host's list of conversations and is
 * left out. Before, each of these was taken for an OpenCode conversation. The host is a real one on its own folder, with
 * a stand-in backend; the window is a bare connection.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createClient } = H('client.js');
  const { createModuleApi } = H('module-api.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const OPENED = 'ses_NobodyOwnsIt01';
  const MADE = 'ses_MadeNoEngine01';

  /* ── Opening and making a conversation without an engine ── */
  {
    const base = tmp('host-no-engine');
    const d = dirs(base);
    const lines = [];
    /* A router with no engine loaded owns no conversation; its createSession is replaced by one that names none. */
    const backend = () => ({ ...createRouter({ engines: {} }), createSession: async (cwd) => ({ id: MADE, cwd, on: () => () => {} }), engineOf: () => '' });
    const host = createHost({ d, version: 't', log: (l) => lines.push(l), idleConversationMs: 60000, idleHostMs: 60000, makeBackend: backend, onExit: () => {} });
    const client = createClient({ d, version: 't', connectMs: 3000 });
    const refusal = async (p) => { try { await p; return 'answered'; } catch (e) { return [e.code || '', String(e.message || '')]; } };
    try {
      await host.listen();
      await client.request('configure', { engines: {} });
      eq(await refusal(client.request('open', { id: OPENED, cwd: base })), ['notFound', `No engine in the conversation host has conversation ${OPENED}.`],
        'a conversation no engine owns is not opened: notFound, not an OpenCode conversation');
      eq(await refusal(client.request('createSession', { cwd: base, opts: {} })), ['notFound', `The new conversation ${MADE} names no engine.`],
        'nor is a new conversation kept that names no engine');
      eq([lines.includes(`opening ${OPENED}: no engine here owns it`), lines.includes(`a new conversation ${MADE} names no engine`)], [true, true],
        'each refusal is a line in the host log');
      eq([...host.records.keys()], [], 'the host keeps no record of either');
      /* A lease is a file <engine>-<hash of the id>.json in the host's leases folder (leases.js). */
      eq(fs.existsSync(d.leases) ? fs.readdirSync(d.leases) : [], [], 'and takes no lease for either, under OpenCode or any engine');
    } catch (e) {
      bad(`the host could not be asked: ${(e && e.stack) || e}`);
    } finally {
      try { client.close(); } catch (_) { /* closed */ }
      await host.close();
    }
  }

  /* ── A listed row that names no engine ── */
  {
    const rows = [
      { id: 'ses_ListedOpenCode1', engine: 'opencode', title: 'Marked by the router', cwd: '/w', lastActiveAt: 1 },
      { id: '0199a1b2-0000-7000-8000-00000000c0de', title: 'No engine, the router knows it', cwd: '/w', lastActiveAt: 2 },
      { id: 'mystery-row-0001', title: 'No engine anywhere', cwd: '/w', lastActiveAt: 3 },
    ];
    const known = { '0199a1b2-0000-7000-8000-00000000c0de': 'codex' };
    const inner = { records: new Map(), log: () => {}, now: () => 1765555200000, stateOf: () => 'stopped', recordOut: (r) => r,
      backend: () => ({ listSessions: async () => rows, isChild: () => false, engineOf: (id) => known[id] || '' }) };
    const { api } = createModuleApi(inner);
    await api.relist();
    eq(api.sessions().map((r) => [r.sessionId, r.engine, r.key]),
      [['ses_ListedOpenCode1', 'opencode', `${require(path.join(root, 'src', 'source-ids.js')).opencodeId()}:ses_ListedOpenCode1`],
        ['0199a1b2-0000-7000-8000-00000000c0de', 'codex', 'codex:0199a1b2-0000-7000-8000-00000000c0de']],
      "a listed row is keyed by its engine, or the one the router knows for it; one that names none and the router does not know is left out, not keyed as OpenCode's");
  }
};
