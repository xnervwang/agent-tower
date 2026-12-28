// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * When the sign-in expires, as Claude Code's panel reads it (src/engines/claude/program-notes.js signInStatusOf(),
 * extras.js signInStatus(), chat/src/host/claude-extras.js): the loginExpiresAt of `claude auth status --json`, read
 * once for a channel and folder and kept for the window, read again when asked (after a sign-in, or once the account
 * changes), and the later of it and a result's credential_expires_at. A program that does not answer the command, fails
 * or takes too long gives nothing, and the page hears nothing of it. Times, names and paths are made up.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, wait, root }) => {
  const block = async (name, fn) => {
    try { await fn(); } catch (e) { bad(`${name}: threw ${String((e && e.stack) || e).split('\n').slice(0, 2).join(' ')}`); }
  };
  const HOUR = 3600000;
  const NOW = Date.now();
  const iso = (h) => new Date(NOW + h * HOUR).toISOString();
  const status = (more = {}) => ({ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', email: 'e@example.invalid', loginExpiresAt: iso(30), ...more });

  /* ── what the command prints ── */
  await block('what the command prints', async () => {
    const N = require(path.join(root, 'src', 'engines', 'claude', 'program-notes.js'));
    eq([N.signInStatusOf(JSON.stringify(status())), N.signInStatusOf(JSON.stringify(status({ loginExpiresAt: null, loggedIn: false, authMethod: 'none' }))),
      N.signInStatusOf(JSON.stringify(status({ loginExpiresAt: 'soon' }))), N.signInStatusOf('not json'), N.signInStatusOf('[]'), N.signInStatusOf('')],
    [{ loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', loginExpiresAt: iso(30) }, { loggedIn: false, authMethod: 'none', apiProvider: 'firstParty', loginExpiresAt: '' },
      { loggedIn: true, authMethod: 'claude.ai', apiProvider: 'firstParty', loginExpiresAt: '' }, null, null, null],
    'engine: the sign-in, its method and when it expires; no time where it gives none or one that is not a time; nothing for output that is not an object');
  });

  /* ── the engine reads it once for a channel and folder, and again when asked ── */
  await block('the engine reads it once for a channel and folder, and again when asked', async () => {
    const X = require(path.join(root, 'src', 'engines', 'claude', 'extras.js'));
    const calls = [];
    const answers = [];
    const run = async (command, args, o) => {
      calls.push({ args: args.slice(-3), cwd: o.cwd, timeout: o.timeout });
      const a = answers.shift();
      if (a instanceof Error) throw a;
      return a;
    };
    let env = {};
    const ex = X.createExtras({ run, channels: () => [{ name: 'Default', program: '/opt/example/claude', args: [], env }] });
    const ask = (o) => ex.engineCalls.signInStatus({ channel: 'Default', cwd: '/w', ...o });
    answers.push({ code: 0, stdout: JSON.stringify(status()) });
    const first = await ask();
    const kept = await ask();
    answers.push({ code: 0, stdout: JSON.stringify(status({ loginExpiresAt: iso(50) })) });
    const again = await ask({ again: true });
    env = { CLAUDE_CONFIG_DIR: '/elsewhere' };
    answers.push(new Error('spawn failed'));
    const failed = await ask();
    answers.push({ code: 1, stdout: 'error: unknown command auth' });
    const unknown = await ask({ again: true });
    answers.push({ code: null, stdout: '', timedOut: true });
    const late = await ask({ again: true });
    eq([first && first.loginExpiresAt, kept && kept.loginExpiresAt, again && again.loginExpiresAt, failed, unknown, late, calls.length, calls[0].args, calls[0].timeout, X.ENGINE_CALLS.includes('signInStatus')],
      [iso(30), iso(30), iso(50), null, null, null, 5, ['auth', 'status', '--json'], 10000, true],
      'engine: claude auth status --json is run once for a channel and folder and kept, run again when asked or for another channel; a failure, another answer or a time-out gives nothing');
  });

  /* ── the host tells the page the later time, and reads again after the account changes ── */
  await block('the host tells the page the later time, and reads again after the account changes', async () => {
    const X = require(path.join(root, 'chat', 'src', 'host', 'claude-extras.js'));
    const B = require(path.join(root, 'chat', 'media', 'claude-banners.js'));
    const { createFakeVscode } = require(path.join(root, 'chat', 'test', 'ui', 'fake-vscode.js'));
    const make = (answer, { field = '' } = {}) => {
      const posted = [];
      const asked = [];
      const listeners = [];
      let email = 'e@example.invalid';
      const engine = {
        accountInfo: () => ({ rows: [], links: [], details: { signIn: { method: 'claudeAi' }, subscription: 'pro', account: { email, organization: 'Org' }, limits: [] } }),
        signInStatus: (o) => { asked.push(o); return typeof answer === 'function' ? answer(asked.length) : answer; },
        onDidChangeAccountInfo: (cb) => { listeners.push(cb); return { dispose() {} }; },
      };
      const conv = { id: 'conv-auth', engine: 'claude', cwd: '/w', readSessionChanges: async () => ({ files: [] }), sessionChangeText: async () => null, commands: () => [], options: () => [],
        signInExpiresAt: () => field };
      const x = X.createClaudeExtras({ vscode: createFakeVscode(), conversation: conv, engine: () => engine, post: (m) => posted.push(m),
        limitFile: path.join(tmp('auth-limits'), 'l.json'), noticeFile: path.join(tmp('auth-notices'), 'n.json') });
      return { x, posted, asked, fire: () => listeners.forEach((f) => f()), setEmail: (e) => { email = e; },
        said: () => posted.filter((m) => m.type === 'claudeSignInExpiry').map(({ type, ...r }) => r) };
    };
    const h = make(Promise.resolve(status()));
    h.x.onMessage({ type: 'claudeReady' });
    await wait(10);
    h.x.onEvent({ type: 'signInExpiry', at: iso(50) });
    h.x.onEvent({ type: 'signInExpiry', at: iso(10) });
    h.fire();
    const sameAccount = h.asked.length;
    h.setEmail('other@example.invalid');
    h.fire();
    await wait(10);
    eq([h.said(), sameAccount, h.asked.map((o) => o.again === true)],
      [[{ at: iso(30), signIn: 'claudeAi', promptOff: false }, { at: iso(50), signIn: 'claudeAi', promptOff: false }, { at: iso(30), signIn: 'claudeAi', promptOff: false },
        { at: iso(30), signIn: 'claudeAi', promptOff: false }], 1, [false, true]],
      'host: as the page opens, the time auth status gives; a later result\'s time over it, an earlier one not; the account changing reads it again, the same account does not');

    const failing = make(() => Promise.reject(new Error('no such command')));
    failing.x.onMessage({ type: 'claudeReady' });
    await wait(10);
    const nothing = make(Promise.resolve(null), { field: iso(20) });
    nothing.x.onMessage({ type: 'claudeReady' });
    await wait(10);
    const consoleSignIn = make(Promise.resolve(status({ authMethod: 'console' })));
    consoleSignIn.x.onMessage({ type: 'claudeReady' });
    await wait(10);
    const shown = (m) => B.expiryView(m, NOW);
    eq([failing.said(), nothing.said(), consoleSignIn.said().map((m) => m.signIn), !!shown(consoleSignIn.said()[0]), !!shown(h.said()[0])],
      [[], [{ at: iso(20), signIn: 'claudeAi', promptOff: false }], ['console'], false, true],
      'host: a read that fails tells the page nothing and throws nothing; with none, a result\'s time alone; a sign-in other than claude.ai shows no warning');
    for (const x of [h, failing, nothing, consoleSignIn]) x.x.dispose();
  });
};
