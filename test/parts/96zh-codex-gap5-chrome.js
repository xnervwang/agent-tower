// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The effort a Codex conversation runs at once another model is picked from the list, as Codex's composer picks it
 * (src/engines/codex/effort-pick.js): the effort the composer shows, Medium for one the model in use does not offer,
 * kept when the new model offers it among the efforts of the model controls, else the new model's default, else its
 * first such effort. Against the stand-in app-server with test/fake-codex/effort-pick.js's model list.
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { effortAfterPick, shownEffort } = require(path.join(dir, 'effort-pick.js'));
  const { MODELS } = require(path.join(root, 'test', 'fake-codex', 'effort-pick.js'));
  const m = (id) => MODELS.find((x) => x.id === id);

  eq([shownEffort(null, 'ultra'), shownEffort(null, 'high'), shownEffort(null, ''), shownEffort(m('gpt-5.5'), 'ultra'), shownEffort(m('gpt-6-luna'), 'max')],
    ['medium', 'high', 'medium', 'medium', 'max'],
    'the composer shows the effort the model in use offers, Medium for any other; a model model/list does not give offers Minimal to Max');
  eq([
    effortAfterPick({ from: null, effort: 'ultra', to: m('gpt-5.6-sol') }),
    effortAfterPick({ from: null, effort: 'high', to: m('gpt-5.6-sol') }),
    effortAfterPick({ from: m('gpt-5.5'), effort: 'high', to: m('gpt-5.6-sol') }),
    effortAfterPick({ from: m('gpt-5.6-sol'), effort: 'ultra', to: m('gpt-5.5') }),
    effortAfterPick({ from: m('gpt-6-luna'), effort: 'max', to: m('gpt-5.6-sol') }),
    effortAfterPick({ from: m('gpt-6.3-astra'), effort: 'persistent', to: m('gpt-5.6-sol') }),
    effortAfterPick({ from: m('gpt-5.5'), effort: 'medium', to: m('gpt-plain') }),
  ], ['medium', 'high', 'high', 'medium', 'low', 'ultra', 'low'],
  'Custom Ultra picks 5.6 Sol at Medium; an effort both offer is kept; one the new model lacks, or Max, which the model controls do not offer, gives its default; Persistent its highest; no efforts, its default');

  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'effort-pick.js');
  const log = path.join(tmp('codex-gap5-log'), 'requests.jsonl');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const engine = createEngine({ home: tmp('codex-gap5-home'),
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log } }], env: process.env });
  const sent = (method) => (fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 300 && !fn(); i++) await wait(10); return fn(); };
  try {
    const conv = await engine.createSession('/w', { model: 'codex/openai.gpt-6.1-sol', effort: 'ultra' });
    const effortNow = () => { const o = conv.options().find((x) => x.id === 'effort'); return o ? o.value : null; };
    await conv.setModel('codex/gpt-5.6-sol');
    await until(() => sent('thread/settings/update').some((p) => p.threadId === conv.id));
    eq([conv.getModel(), effortNow(), (sent('thread/settings/update').filter((p) => p.threadId === conv.id).pop() || {}).effort], ['codex/gpt-5.6-sol', 'medium', 'medium'],
      'a conversation on a model Codex does not list, at Ultra, shown as Custom Medium, goes to 5.6 Sol at Medium, as Codex\'s composer picks it');
    await conv.setOption('effort', 'max');
    await conv.setModel('codex/gpt-6-luna');
    eq(effortNow(), 'medium', 'Max, which the model controls do not offer, gives the new model its default even where it has Max');
    await conv.setOption('effort', 'high');
    await conv.setModel('codex/gpt-5.5');
    eq(effortNow(), 'high', 'an effort both models offer stays');
    conv.dispose();
  } catch (e) { bad(`the effort after a model is picked threw: ${(e && e.stack) || e}`); } finally { await engine.dispose(); }
};
