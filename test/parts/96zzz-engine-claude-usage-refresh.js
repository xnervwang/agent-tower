// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Each time the Account and usage dialog of a Claude Code chat page opens, it asks the conversation's program for fresh
 * usage figures, as Claude Code's own dialog sends get_usage when it opens. The engine's account
 * (src/engines/claude/account.js refresh()) asks again and resolves once the answer is kept, and the engine offers this
 * as refreshUsage() among its remoteCalls. The page's host (chat/src/host/claude-extras.js) answers 'claudeDialog' {
 * kind: 'usage' } with the figures only once the new answer has arrived, so that Elapsed time counts from the opening,
 * not from the end of the last turn. Until then the host answers with the figures it kept, with state 'loading', so the
 * dialog can show the account while it waits. The get_usage shapes are those of Claude Code 2.1.346, with made-up ids.
 */
const fs = require('fs');
const path = require('path');

const ID = '0b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e';

/* A Conversation as account.js reads it, whose get_usage calls wait until the check settles them (pending[i]). */
function fakeConv() {
  const listeners = new Set();
  const c = {
    id: ID, cwd: '', title: 'Elapsed', info: null, alive: false, usageCalls: 0, pending: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(ev) { for (const l of [...listeners]) l(ev); },
    programInfo() { return c.info; },
    running() { return c.alive; },
    channel() { return 'Claude Code'; },
    usage() { c.usageCalls++; return new Promise((resolve) => c.pending.push(resolve)); },
  };
  return c;
}
const session = (wall) => ({ session: { total_cost_usd: 0.05, total_api_duration_ms: 1200, total_duration_ms: wall, total_lines_added: 1, total_lines_removed: 0,
  model_usage: {} }, subscription_type: null, rate_limits_available: false, rate_limits: null, behaviors: null });
const tick = () => new Promise((r) => setImmediate(r));

module.exports = async ({ eq, tmp, root }) => {
  const { createAccount } = require(path.join(root, 'src', 'engines', 'claude', 'account.js'));

  /* ---------- the account asks again and resolves once the answer is kept ---------- */
  {
    const a = createAccount({ channels: () => [{ name: 'Claude Code', program: '', args: [], env: {} }], env: { ANTHROPIC_API_KEY: 'k' }, home: tmp('refresh-home'), managed: '', transcriptOf: () => '' });
    const c = fakeConv();
    a.track(c);
    eq(await a.refresh(ID).then(() => c.usageCalls), 0, 'usage refresh: a conversation whose program does not run is not asked, and the refresh resolves at once');
    c.info = { account: { apiProvider: 'firstParty', apiKeySource: 'ANTHROPIC_API_KEY' }, pid: 4321, claude_code_version: '2.1.346', models: [] };
    c.alive = true;
    c.emit({ type: 'options', options: [] });
    c.pending[0](session(3000));
    await tick();
    eq(a.accountInfo(ID).details.figures.wallMs, 3000, 'usage refresh: the answer asked once the program started is kept');

    let settled = false;
    const r = a.refresh(ID).then(() => { settled = true; });
    eq(c.usageCalls, 2, 'usage refresh: opening the dialog asks get_usage again');
    await tick();
    eq([settled, a.accountInfo(ID).details.figures.wallMs], [false, 3000], 'usage refresh: until the program answers, the refresh waits and the figures stay');
    c.pending[1](session(307000));
    await r;
    eq(a.accountInfo(ID).details.figures.wallMs, 307000, 'usage refresh: once it answers, the dialog reads the time the conversation has run as of now');

    const again = a.refresh(ID);
    c.emit({ type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 1 });
    c.pending[2](session(400000));
    await again;
    eq(a.accountInfo(ID).details.figures.wallMs, 307000, 'usage refresh: an answer that a later ask overtook is dropped, and the refresh still resolves');
    c.pending[3](session(412000));
    await tick();
    eq(a.accountInfo(ID).details.figures.wallMs, 412000, 'usage refresh: the later answer counts');

    a.closed(ID);
    eq(await a.refresh(ID).then(() => c.usageCalls), 4, 'usage refresh: a conversation no chat tab has open is not asked');
    a.dispose();
  }

  /* ---------- the engine gives it among the calls the conversation host passes on ---------- */
  {
    const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
    const config = tmp('refresh-config');
    fs.writeFileSync(path.join(config, 'settings.json'), '{}');
    const engine = createEngine({ env: { PATH: '/nowhere', CLAUDE_CONFIG_DIR: config }, storageDir: tmp('refresh-store'), log: () => {},
      channels: () => [{ name: 'Claude Code', program: process.execPath, args: [], env: {} }], spawn: () => { throw new Error('no program in this check'); } });
    try {
      eq([engine.remoteCalls.includes('refreshUsage'), typeof engine.refreshUsage], [true, 'function'], 'usage refresh: the engine names refreshUsage() among its remoteCalls');
      const info = await engine.refreshUsage('');
      eq(info, engine.accountInfo(''), 'usage refresh: refreshUsage() resolves with what accountInfo() then answers');
    } finally {
      await engine.dispose();
    }
  }

  /* ---------- the page's host answers the dialog once the program answered again ---------- */
  {
    const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const details = (wall) => ({ sessionId: 'conv-usage', signIn: { method: 'apiKey', label: 'API key', plan: '' }, account: {}, figures: { costUsd: 0.05, apiMs: 1200, wallMs: wall, added: 1, removed: 0 },
      models: [], subscription: '', limits: [], at: 1, onboarding: false });
    const hostWith = (engine) => {
      const posted = [];
      let heard = null;
      const answered = new Promise((resolve) => { heard = resolve; });
      const conv = { id: 'conv-usage', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [] };
      const x = X.createClaudeExtras({ vscode: createFakeVscode(), conversation: conv, engine: () => engine,
        post: (m) => { posted.push(m); if (m.type === 'claudeDialog' && m.state !== 'loading') heard(m); } });
      return { x, posted, answered };
    };

    let release = null;
    let called = null;
    const asked = [];
    const reached = new Promise((resolve) => { called = resolve; });
    const engine = {
      accountInfo: () => ({ rows: [], bars: [], links: [], details: details(3000) }),
      refreshUsage: (id) => { asked.push(id); called(); return new Promise((resolve) => { release = () => resolve({ rows: [], bars: [], links: [], details: details(307000) }); }); },
    };
    const h = hostWith(engine);
    h.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 5 });
    await reached;
    eq([asked, h.posted.filter((m) => m.type === 'claudeDialog').map((m) => [m.state, m.data.figures.wallMs])], [['conv-usage'], [['loading', 3000]]],
      'usage refresh: the host asks the engine for fresh figures for this conversation, and until they arrive it gives only what it kept, for the dialog to show while it waits');
    release();
    const m = await h.answered;
    eq([m.seq, m.state, m.data.figures.wallMs], [5, 'ready', 307000], 'usage refresh: the dialog gets the figures of the new answer');

    const old = hostWith({ accountInfo: () => ({ rows: [], bars: [], links: [], details: details(3000) }) });
    old.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 6 });
    eq((await old.answered).data.figures.wallMs, 3000, 'usage refresh: an engine without refreshUsage(), as a host of an earlier build, still fills the dialog with what it keeps');

    const failing = hostWith({ accountInfo: () => ({ rows: [], bars: [], links: [], details: details(3000) }), refreshUsage: async () => { throw new Error('gone'); } });
    failing.x.onMessage({ type: 'claudeDialog', kind: 'usage', seq: 7 });
    eq((await failing.answered).data.figures.wallMs, 3000, 'usage refresh: a refresh that fails leaves the figures kept before');
  }

  /* ---------- the session list's View details, drawn in place, asks again too ---------- */
  {
    const A = require(path.join(root, 'chat', 'src', 'host', 'claude-account.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const details = (wall) => ({ signIn: { method: 'bedrock', label: 'Amazon Bedrock' }, account: {}, figures: { costUsd: 0.05, apiMs: 1200, wallMs: wall, added: 0, removed: 0 }, models: [], limits: [], at: 5 });
    const asked = [];
    const engine = { id: 'claude', label: 'Claude Code', channels: () => [], program: async () => '', accountInfo: () => ({ rows: [], links: [], details: details(3000) }),
      refreshUsage: async (id) => { asked.push(id); return { rows: [], links: [], details: details(427000) }; } };
    const a = A.createClaudeAccount({ vscode: createFakeVscode(), engines: () => [engine], openUsage: async () => true });
    const got = await a.detailsView({ sessionId: 's1' }, 0);
    eq([asked, got.view.usage.rows.find((r) => r[0] === 'Elapsed time')], [['s1'], ['Elapsed time', '7m 7s']],
      'usage refresh: the session list\'s Account and usage asks the program again for the conversation it names, and shows that answer');
    const failing = A.createClaudeAccount({ vscode: createFakeVscode(), engines: () => [{ ...engine, refreshUsage: async () => { throw new Error('gone'); } }], openUsage: async () => true });
    eq((await failing.detailsView({ sessionId: 's1' }, 0)).view.usage.rows.find((r) => r[0] === 'Elapsed time'), ['Elapsed time', '3s'],
      'usage refresh: where asking again fails, the session list shows the figures kept before');
  }

  /* ---------- the dialog's Elapsed time is the answer's ---------- */
  {
    const E = require(path.join(root, 'chat', 'media', 'claude-extras.js'));
    const rows = (wall) => E.usageView({ signIn: { method: 'apiKey' }, account: {}, figures: { costUsd: 0.05, apiMs: 1200, wallMs: wall, added: 1, removed: 0 }, models: [], at: 1 }, 0).usage.rows;
    eq([rows(3000).find((r) => r[0] === 'Elapsed time'), rows(307000).find((r) => r[0] === 'Elapsed time')], [['Elapsed time', '3s'], ['Elapsed time', '5m 7s']],
      'usage refresh: Elapsed time reads the total_duration_ms of the answer it was given');
  }
};
