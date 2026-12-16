// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The Codex engine keeps the models each channel's Codex lists apart (src/engines/codex/index.js modelList): channels
 * can run Codexes with models of their own, so one channel's list is never used for another's conversation or after
 * the channels set changes, even inside the five minutes a list is kept.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, tmp, root }) => {
  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const dir = tmp('codex-models-by-channel');
  const extra = path.join(dir, 'models.js');
  /* One model, `shared`, named and with efforts as the channel's environment says. */
  fs.writeFileSync(extra, `'use strict';
exports.handle = (method, params, fake) => {
  if (method !== 'model/list') return false;
  const efforts = String(process.env.FAKE_MODEL_EFFORTS).split(',').map((e) => ({ reasoningEffort: e, description: '' }));
  fake.reply({ data: [{ id: 'shared', model: 'shared', displayName: process.env.FAKE_MODEL_NAME, isDefault: true, hidden: false,
    inputModalities: ['text'], defaultReasoningEffort: efforts[0].reasoningEffort, supportedReasoningEfforts: efforts }], nextCursor: null });
  return true;
};
`);
  const channel = (name, label, efforts) => ({ name, program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_MODEL_NAME: label, FAKE_MODEL_EFFORTS: efforts } });
  let set = [channel('One', 'Model of One', 'low'), channel('Two', 'Model of Two', 'low,high')];
  const engine = createEngine({ channels: () => set, env: process.env, log: () => {} });
  try {
    const names = async () => (await engine.listModels()).map((m) => m.name || m.displayName);
    eq(await names(), ['Model of One'], 'the window\'s list is the first channel\'s');
    const two = await engine.createSession('/w', { channel: 'Two', model: 'shared' });
    const efforts = (c) => ((c.options().find((o) => o.id === 'effort') || { values: [] }).values).map((v) => v.value);
    eq(efforts(two), ['low', 'high'], 'a conversation of the second channel has the efforts its own Codex lists, not the first one\'s kept list');
    two.dispose();
    set = [channel('Three', 'Model of Three', 'medium')];
    eq(await names(), ['Model of Three'], 'once the channels change, the list is the new channel\'s at once, not the old one\'s kept five minutes');
  } finally {
    await engine.dispose();
  }
};
