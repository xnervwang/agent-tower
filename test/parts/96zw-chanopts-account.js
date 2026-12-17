// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex part of Account & usage (src/engines/codex/account.js) when the window's channels change
 * (src/engines/codex/index.js channelsChanged; account.js channelsChanged): a channel whose settings now start Codex
 * otherwise, here signed in to another account, has the reading of the app-server started before dropped, and the next
 * accountInfo() reads it from the app-server it starts now; its listeners are told at once. A second channel added
 * puts a Channel row in the part, and the listeners are told of that too.
 *
 * The stand-in app-server answers the account methods with test/fake-codex/account.js, the account given by the
 * channel's FAKE_CODEX_ACCOUNT_STATE.
 */
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'account.js');
  const home = tmp('chanopts-account-home');
  const chatgpt = (email) => JSON.stringify({ account: { account: { type: 'chatgpt', email, planType: 'pro', workspaceName: null }, requiresOpenaiAuth: true, userId: 'u' } });
  const channel = (name, email) => ({ name, program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_ACCOUNT_STATE: chatgpt(email), FAKE_CODEX_LOG: path.join(home, `${name}-${email}.jsonl`), CODEX_HOME: home } });
  const box = { chans: [channel('Work', 'first@example.com')], subs: new Set() };
  const engine = createEngine({ home: path.join(tmp('chanopts-account'), 'home'), env: process.env, storageDir: tmp('chanopts-account-store'), log: () => {},
    channels: () => box.chans, onDidChangeChannels: (fn) => { box.subs.add(fn); return { dispose: () => box.subs.delete(fn) }; } });
  const setChannels = (next) => { box.chans = next; for (const fn of [...box.subs]) fn(); };
  const until = async (fn, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end && !fn()) await wait(20); return fn(); };
  const rows = () => ((engine.accountInfo('') || {}).rows || []).map((r) => `${r.label}: ${r.value}`);
  let told = 0;
  const sub = engine.onDidChangeAccountInfo(() => { told++; });
  try {
    eq(await until(() => rows().includes('Email: first@example.com')), true, 'the part reads the account Work\'s app-server is signed in to');

    let was = told;
    setChannels([channel('Work', 'second@example.com')]);
    eq([told > was, rows().includes('Email: first@example.com')], [true, false],
      'with Work now starting Codex otherwise, the reading of the app-server started before is dropped, and the listeners are told at once');
    eq(await until(() => rows().includes('Email: second@example.com')), true, 'the next reading is the account of the app-server Work starts now');

    was = told;
    setChannels([channel('Work', 'second@example.com'), channel('Other', 'third@example.com')]);
    eq([told > was, rows().includes('Channel: Work'), rows().includes('Email: second@example.com')], [true, true, true],
      'with a second channel added, the part names the channel it is for, its reading kept, and the listeners are told');
  } catch (e) {
    bad(`the Codex account part after a channel change threw: ${(e && e.stack) || e}`);
  } finally {
    sub.dispose();
    await engine.dispose();
  }
};
