// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The subagents of a Claude Code conversation in the conversation host that ended, a subagent the turn waited for and
 * one with no report too (src/agent-host/host.js track()): a window that attaches again gets each one's end, and its
 * session manager (chat/src/host/session-manager.js) keeps it for the agent map, with when it started and its tokens,
 * so that the map's pill stays once nothing runs, as on Claude Code's panel. The host runs the scripted engine of
 * test/fake-host-engine.js as the Claude Code engine. Ids are made up.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const H = (f) => require(path.join(root, 'src', 'agent-host', f));
  const { dirs } = H('dirs.js');
  const { createHost } = H('host.js');
  const remote = H('remote.js');
  const { createFakeEngine } = require(path.join(root, 'test', 'fake-host-engine.js'));
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const { createSessionManager } = require(path.join(root, 'chat', 'src', 'host', 'session-manager.js'));
  const { mapOf } = require(path.join(root, 'chat', 'src', 'host', 'agent-map.js'));

  const base = tmp('host-ended-subagents');
  const d = dirs(base);
  /* The scripted engine, its conversations named Claude Code's. */
  const fake = createFakeEngine();
  const asClaude = (conv) => { conv.engine = 'claude'; return conv; };
  const engine = { ...fake.engine, id: 'claude', label: 'Claude Code',
    createSession: async (cwd, opts) => asClaude(await fake.engine.createSession(cwd, opts)), session: async (id) => asClaude(await fake.engine.session(id)) };
  const host = createHost({ d, version: 't', log: () => {}, idleConversationMs: 600000, idleHostMs: 600000,
    makeBackend: () => createRouter({ engines: { claude: { channels: () => [] } }, loadEngine: () => ({ createEngine: () => engine }) }) });
  await host.listen();
  const w = remote.createBackend({ dirs: d, version: 't', start: () => {}, reconnectMs: 100, connectMs: 3000, engines: { claude: { channels: () => [], storageDir: base } } });
  try {
    const c = await w.createSession(base, { engine: 'claude' });
    await c.history();
    const T = 1700000000000;
    const ends = [
      { type: 'subagent', childId: 'toolu_fg1', title: 'List expense files', status: 'running', toolId: 'toolu_fg1', startedAt: T, tokens: 900 },
      { type: 'subagent', childId: 'toolu_fg1', title: 'List expense files', status: 'done', toolId: 'toolu_fg1', startedAt: T, tokens: 13700, at: T + 45000 },
      { type: 'subagent', childId: 'toolu_fg2', title: 'Count lines', status: 'running', toolId: 'toolu_fg2', startedAt: T + 1000 },
      { type: 'subagent', childId: 'toolu_fg2', title: 'Count lines', status: 'failed', toolId: 'toolu_fg2', startedAt: T + 1000, at: T + 3000 },
      { type: 'subagent', childId: 'toolu_bg1', title: 'Look for the bug', status: 'running', toolId: 'toolu_bg1', startedAt: T + 2000 },
      { type: 'subagent', childId: 'toolu_bg1', title: 'Look for the bug', status: 'done', toolId: 'toolu_bg1', summary: 'REPORT-OK', startedAt: T + 2000, at: T + 9000 },
      { type: 'subagent', childId: 'toolu_bg1', title: 'Look for the bug', status: 'done', toolId: 'toolu_bg1', startedAt: T + 2000, at: T + 9500 },
      { type: 'background', id: 'call_7', kind: 'shell', title: 'npm test', status: 'running' },
      { type: 'background', id: 'call_7', kind: 'shell', title: 'npm test', status: 'done' },
    ];
    await c.send(`emit ${JSON.stringify(ends)}`);
    /* Reading the whole history attaches again, as a reloaded window does. */
    await c.history();
    const said = (e) => [e.type, e.childId || e.id, e.status, e.summary || ''].join(':');
    eq(c.workLeft().map(said), ['subagent:toolu_fg1:done:', 'subagent:toolu_fg2:failed:', 'subagent:toolu_bg1:done:REPORT-OK'],
      "a window that attaches to a Claude Code conversation again gets the end of each subagent, one with no report too, and a report an earlier end gave; a command that ended is gone");
    eq([c.workLeft()[0].startedAt, c.workLeft()[0].tokens], [T, 13700], 'an end comes whole, with when its call was made and its tokens');
    c.dispose();

    /* The conversation opened again in this window, attached to the host (its history read), as a reloaded tab has it. */
    const again = await w.session(c.id);
    await again.history();
    const manager = createSessionManager({ makeConversation: async () => again, log: () => {}, now: () => T + 60000 });
    const r = await manager.open(c.id);
    if (!r.ok) throw new Error(`the manager could not open ${c.id}: ${r.error}`);
    const s = manager.snapshot(c.id);
    eq([s.activity, s.background, (s.ended || []).map((b) => [b.id, b.status, b.since, b.endedAt, b.tokens || 0, b.summary || ''])],
      ['stopped', [], [['toolu_fg1', 'done', T, T + 45000, 13700, ''], ['toolu_fg2', 'failed', T + 1000, T + 3000, 0, ''], ['toolu_bg1', 'done', T + 2000, T + 9000, 0, 'REPORT-OK']]],
      'the session manager of a window that opens it again keeps each one that ended, how long it ran and its tokens, and runs nothing');
    const m = mapOf(s, null);
    eq([m.shown, m.subagents.map((x) => [x.id, x.ended, x.status, x.endMs - x.startMs])], [true, [['toolu_fg2', true, 'failed', 2000], ['toolu_bg1', true, 'done', 7000], ['toolu_fg1', true, 'done', 45000]]],
      'and its agent map lists them, the latest to end last, so that it is there with nothing running');
    manager.disposeAll();
  } catch (e) {
    bad(`the ended subagents of a Claude Code conversation in the conversation host: ${(e && e.stack) || e}`);
  } finally {
    await w.dispose();
    host.close({});
    await wait(300);
  }
};
