// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex signed in outside its app-server, as by Codex's login in a terminal: the app-server's account/read answers the
 * new account, but no account/updated comes, so the engine's reading stays as it was until the window asks it to read
 * the account again (accountChanged(), which a window reaches through the conversation host as well); then its
 * listeners hear the change and authState() says how Codex is signed in now. Against the stand-in app-server with
 * test/fake-codex/chatgpt.js, whose fake/chatgpt replaces what account/read answers without a notification.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'chatgpt.js');
  const signedOut = { account: { account: null, requiresOpenaiAuth: true, userId: null } };
  const log = path.join(tmp('codex-cxpagefix-log'), 'log.jsonl');
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_CHATGPT_STATE: JSON.stringify(signedOut) } }], env: process.env });
  /* The next onDidChangeAccountInfo, or 'no change' after 15 seconds. */
  const next = () => new Promise((resolve) => {
    let d = null;
    const timer = setTimeout(() => { if (d) d.dispose(); resolve('no change'); }, 15000);
    d = engine.onDidChangeAccountInfo(() => { clearTimeout(timer); d.dispose(); resolve('changed'); });
  });
  try {
    eq([typeof engine.accountChanged, (engine.remoteCalls || []).includes('accountChanged')], ['function', true],
      'the engine has accountChanged(), among the calls a window makes through the conversation host');
    if (typeof engine.accountChanged !== 'function') return;
    const c = await engine.createSession('/w');
    const before = await engine.authState({ sessionId: c.id });
    eq([before.authMethod, before.requiresAuth], [null, true], 'Codex is signed out at first');
    await c._server.request('fake/chatgpt', { account: { account: { type: 'apiKey' }, requiresOpenaiAuth: true, userId: null } });
    const still = await engine.authState({ sessionId: c.id });
    eq(still.authMethod, null, 'signed in outside the app-server, with no account/updated, the reading stays as it was');
    const changed = next();
    eq(await engine.accountChanged(), true, 'accountChanged() answers true');
    eq(await changed, 'changed', 'and its listeners hear that the account changed');
    const after = await engine.authState({ sessionId: c.id });
    eq([after.authMethod, after.openAIAuth], ['apikey', 'apikey'], 'authState() then says Codex is signed in with the API key');
    c.dispose();
  } catch (e) { bad(`the account read again threw: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
};
