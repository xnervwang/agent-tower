// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation lists the models of the channel it is on (src/engines/codex/conversation.js listModels), which a
 * window reaches through the conversation host, as its pages draw their model menu and model pill from it: channels
 * can run Codexes with models of their own, and the window's list is the first channel's. Against stand-in app-servers
 * whose model/list each channel's environment gives:
 *
 * - a conversation of the second channel lists that channel's models, and Codex's default there is that channel's
 *   (page-info.js defaultChoice({ sessionId })), while the window's list stays the first channel's;
 * - once it moves to another channel it says its list changed (modelsChanged) and then lists the new channel's;
 * - a new conversation's page that waits for its first message lists the channel picked on it, and again after another
 *   is picked;
 * - when a channel's settings change, its open conversations say their list changed and then list what its Codex
 *   started as the settings now say lists; a conversation of a channel whose settings did not change says nothing.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const moves = path.join(root, 'test', 'fake-codex', 'channel-move.js');
  const base = tmp('codex-cxchanmodels');
  const locks = path.join(base, 'locks');
  fs.mkdirSync(locks, { recursive: true });
  const extra = path.join(base, 'models.js');
  /* model/list as FAKE_MODELS says: "<id>:<name>[:default],...". */
  fs.writeFileSync(extra, `'use strict';
exports.handle = (method, params, fake) => {
  if (method !== 'model/list') return false;
  const data = String(process.env.FAKE_MODELS || '').split(',').filter(Boolean).map((s) => {
    const [id, name, mark] = s.split(':');
    return { id, model: id, displayName: name, isDefault: mark === 'default', hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
      supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high', description: '' }] };
  });
  fake.reply({ data, nextCursor: null });
  return true;
};
`);
  const channel = (name, models) => ({ name, program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: [extra, moves].join(path.delimiter), FAKE_MODELS: models, FAKE_MOVE_DIR: locks, FAKE_MOVE_LET_GO_MS: '100' } });
  const ONE = 'one-a:One A:default,one-b:One B';
  const TWO = 'two-a:Two A,two-b:Two B:default';
  let set = [channel('One', ONE), channel('Two', TWO)];
  const changes = new Set();
  const engine = createEngine({ home: path.join(base, 'home'), env: process.env, log: () => {}, channels: () => set,
    onDidChangeChannels: (fn) => { changes.add(fn); return { dispose: () => changes.delete(fn) }; } });
  /* The ids a conversation lists for its pages; null where it gives no list of its own. */
  const ids = async (c) => (typeof c.listModels === 'function' ? (await c.listModels()).map((m) => m.id) : null);
  const watch = (c) => { const evs = []; c.on((ev) => evs.push(ev.type)); return evs; };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  try {
    await section('a conversation of the second channel', async () => {
      const two = await engine.createSession('/w', { channel: 'Two' });
      eq(await ids(two), ['codex/two-a', 'codex/two-b'], 'a conversation of the second channel lists the models its own Codex lists');
      eq((two.remoteCalls || []).includes('listModels'), true, 'and a window reaches that list through the conversation host');
      eq(typeof engine.defaultChoice === 'function' ? await engine.defaultChoice({ sessionId: two.id }) : null, { model: 'two-b', effort: 'low' },
        'Codex\'s default for its effort box\'s Reset to default is its channel\'s');
      eq((await engine.listModels()).map((m) => m.id), ['codex/one-a', 'codex/one-b'], 'while the window\'s list stays the first channel\'s');
      eq(await engine.defaultChoice(), { model: 'one-a', effort: 'low' }, 'as does the default named for no conversation');
      const evs = watch(two);
      await two.setOption('channel', 'One');
      eq([two._channel, evs.includes('modelsChanged')], ['One', true], 'moved to the first channel, it says its list changed');
      eq(await ids(two), ['codex/one-a', 'codex/one-b'], 'and then lists the first channel\'s models');
      two.dispose();
    });

    await section('a new conversation\'s page', async () => {
      const page = await engine.createSession('/w', { channel: 'Two', standby: true });
      eq(await ids(page), ['codex/two-a', 'codex/two-b'], 'a new conversation\'s page waiting for its first message lists the models of the channel picked on it');
      const evs = watch(page);
      await page.setOption('channel', 'One');
      eq([evs.includes('modelsChanged'), await ids(page)], [true, ['codex/one-a', 'codex/one-b']], 'and those of the channel picked next, saying its list changed');
      page.dispose();
    });

    await section('a change of the channels\' settings', async () => {
      const one = await engine.createSession('/w', { channel: 'One' });
      const two = await engine.createSession('/w', { channel: 'Two' });
      eq([await ids(one), await ids(two)], [['codex/one-a', 'codex/one-b'], ['codex/two-a', 'codex/two-b']], 'each conversation lists its own channel\'s models');
      const ofOne = watch(one);
      const ofTwo = watch(two);
      set = [channel('One', ONE), channel('Two', 'two-c:Two C:default')];
      for (const fn of [...changes]) fn();
      eq([ofTwo.includes('modelsChanged'), ofOne.includes('modelsChanged')], [true, false],
        'the second channel\'s settings changed: its conversation says its list changed, the first channel\'s does not');
      eq(await ids(two), ['codex/two-c'], 'and it lists what that channel\'s Codex lists as the settings now say');
      one.dispose();
      two.dispose();
    });
  } finally {
    await engine.dispose();
  }
};
