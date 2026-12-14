// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a copy of a Claude Code conversation says it was made of reaches a window through the conversation host
 * (src/agent-host/): Fork Conversation and Fork session from here give the window the copy's `copiedFrom` (the original
 * and the record of the copy each record of the original became) and its `copyNotice`, as the engine made them; and
 * the engine's refusal while a turn runs reaches it with its code, 'busy'.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const { createRunners } = H('runners.js');
  const remote = H('remote.js');
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { EngineError } = require(path.join(root, 'src', 'engines', 'contract.js'));
  const { NO_PLAN } = require(path.join(root, 'src', 'engines', 'claude', 'fork.js'));

  const run = async (label, engines, check) => {
    const base = tmp(`fork-copy-host-${label}`);
    const d = dirs(base);
    const runners = createRunners({ d, node: process.execPath, log: () => {} });
    const host = createHost({ d, version: 't', log: () => {}, runners, descendants: async () => 0, idleConversationMs: 600000, idleHostMs: 60000,
      makeBackend: () => createRouter(engines) });
    await host.listen();
    const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, hostEngines: ['claude'], engines: { claude: { channels: () => [], storageDir: base } } });
    try {
      await w.listSessions();
      await check(w);
    } catch (e) {
      bad(`${label}: ${(e && e.stack) || e}`);
    } finally {
      await w.dispose();
      host.close({});
    }
  };

  /* Claude Code's engine itself, with a conversation of two messages whose plan file is gone. */
  const config = tmp('fork-copy-host-config');
  const cwd = tmp('fork-copy-host-cwd');
  const SID = 'c0c0c0c0-0000-4000-8000-0000000000f1';
  const u = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, 'f')}`;
  const at = (s) => `2026-12-01T09:00:${String(s).padStart(2, '0')}.000Z`;
  const slug = 'quiet-river-delta';
  const base = (n, parent, s) => ({ uuid: u(n), parentUuid: parent ? u(parent) : null, timestamp: at(s), cwd, sessionId: SID, slug });
  const typed = (n, parent, text, s, more = {}) => ({ type: 'user', ...base(n, parent, s), message: { role: 'user', content: [{ type: 'text', text }] }, ...more });
  const said = (n, parent, text, s) => ({ type: 'assistant', ...base(n, parent, s), message: { model: 'claude-x', id: `m${n}`, role: 'assistant', content: [{ type: 'text', text }] } });
  const proj = path.join(config, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(proj, { recursive: true });
  const records = [typed(1, 0, 'ONE', 1), said(2, 1, 'one', 2), typed(3, 2, 'TWO', 3), said(4, 3, 'two', 4),
    typed(5, 4, '', 5, { toolUseResult: { filePath: path.join(config, 'plans', `${slug}.md`), plan: '# The plan' },
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tp1', content: 'plan written' }] } }),
    said(6, 5, 'planned', 6)];
  fs.writeFileSync(path.join(proj, `${SID}.jsonl`), `${records.map((r) => JSON.stringify(r)).join('\n')}\n`);
  const claude = { env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir: tmp('fork-copy-host-store'), log: () => {}, checkpointDiff: null,
    channels: () => [{ name: 'Fake', program: process.execPath, args: ['-e', ''], env: {} }] };
  await run('claude', { engines: { claude } }, async (w) => {
    const f = await w.forkSession(SID);
    const rec = (f && f.copiedFrom && f.copiedFrom.records) || {};
    eq([f.copiedFrom && f.copiedFrom.sessionId, [u(1), u(2), u(3), u(4)].every((x) => typeof rec[x] === 'string' && rec[x] !== x && rec[x] !== SID), f.copyNotice, w.engineOf(f.id)],
      [SID, true, NO_PLAN, 'claude'],
      'a copy of the whole conversation reaches the window with what it was made of and what it could not copy');
    const g = await w.forkBefore(SID, u(3));
    const kept = (g && g.copiedFrom && g.copiedFrom.records) || {};
    eq([g.copiedFrom && g.copiedFrom.sessionId, typeof kept[u(1)] === 'string', u(3) in kept, u(5) in kept], [SID, true, false, false],
      'a copy from before a message names only the records it holds');
  });

  /* An engine that refuses while a turn runs. */
  const BUSY = 'Claude is still working. Fork the session once it has finished.';
  const busy = {
    id: 'claude', label: 'Claude Code', owns: (x) => String(x).startsWith('claude-'),
    listSessions: async () => [{ id: 'claude-1', title: 'One', cwd: '/w', status: 'working' }],
    canFork: () => true, forkSession: async () => { throw new EngineError('busy', BUSY); }, dispose: async () => {},
  };
  await run('busy', { engines: { claude: {} }, loadEngine: () => ({ createEngine: () => busy }) }, async (w) => {
    let got = null;
    try { await w.forkSession('claude-1'); } catch (e) { got = e; }
    eq([got && got.code, got && got.message], ['busy', BUSY], 'the refusal while a turn runs reaches the window with its code');
  });
};
