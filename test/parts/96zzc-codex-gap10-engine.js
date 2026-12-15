// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's models as Codex's page reads them, against the stand-in app-server: one model/list at a time for an
 * app-server, with the hidden models, page after page (src/engines/codex/model-catalog.js). Every part of the engine that
 * asks for the models while one is under way (the model list, Codex's default, a new conversation's model, Persistent
 * mode's models, the upgrade banner, the speeds) waits for that one and gets its answer, or its failure; once it has
 * settled, the next ask sends model/list again. Each part lists what it listed before: the popup's lists leave the
 * hidden models out. An engine closed refuses such an ask and starts no app-server for it, which nothing would stop.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'model-hold.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  /* Once the calls made in the same turn of the event loop have all asked their app-server, or joined a request. */
  const turn = () => new Promise((r) => setImmediate(r));
  const settled = (p) => p.then((v) => ({ ok: true, v }), (e) => ({ ok: false, e: String((e && e.message) || e) }));

  const make = (name) => {
    const d = tmp(name);
    const log = path.join(d, 'requests.jsonl');
    const ctl = path.join(d, 'model-list');
    fs.writeFileSync(ctl, 'hold');
    const engine = createEngine({ log: () => {}, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
      env: { FAKE_CODEX_LOG: log, FAKE_CODEX_EXTRA: extra, FAKE_CODEX_MODEL_HOLD: ctl } }], env: process.env });
    const sent = (method) => (fs.existsSync(log) ? readJsonLines(log) : []).filter((r) => r.method === method);
    const asked = () => sent('model/list').map((r) => r.params);
    /* Each app-server the engine starts begins with initialize. */
    const starts = () => sent('initialize').length;
    /* Replaced whole, so that the stand-in, which reads the file every 20 ms, never reads it emptied halfway through a
       write, which it would take for an answer. */
    const set = (v) => { fs.writeFileSync(`${ctl}.new`, v); fs.renameSync(`${ctl}.new`, ctl); };
    return { engine, asked, starts, set };
  };

  /* ── asked from everywhere at once while Codex has not answered ── */
  {
    const { engine, asked, set } = make('codex-gap10-models');
    try {
      /* The app-server started, with nothing asked of its models yet. */
      await engine.newConversationMode({});
      eq(asked(), [], 'starting the app-server asks nothing of its models');
      const calls = [engine.listModels(), engine.listModels(), engine.listModels(), engine.defaultModel(), engine.defaultChoice(),
        engine.newConversationModel({}), engine.persistentModels({}), engine.modelUpgrade({ model: 'gpt-test' })].map(settled);
      await turn();
      set('answer');
      const got = await Promise.all(calls);
      eq(asked(), [{ includeHidden: true, cursor: null, limit: 100 }],
        'eight asks made while Codex had not answered send one model/list, with the hidden models, as Codex\'s page sends its one query');
      eq(got.map((g) => g.ok), [true, true, true, true, true, true, true, true], 'and all of them get its answer');
      const ids = (l) => (Array.isArray(l) ? l.map((m) => m.id) : l);
      eq([ids(got[0].v), ids(got[1].v), ids(got[2].v)], [['codex/gpt-test', 'codex/gpt-other'], ['codex/gpt-test', 'codex/gpt-other'], ['codex/gpt-test', 'codex/gpt-other']],
        'the model list leaves out the hidden model, as Codex\'s popup does');
      eq(got[3].v && got[3].v.id, 'codex/gpt-test', 'Codex\'s default');
      eq(got[4].v, { model: 'gpt-test', effort: 'medium' }, 'Codex\'s default choice');
      eq(got[5].v && got[5].v.models.map((m) => m.id), ['codex/gpt-test', 'codex/gpt-other'], 'a new conversation\'s models, the hidden one left out');
      eq(got[6].v, { models: [{ id: 'gpt-test', model: 'gpt-test', displayName: 'GPT Test', current: false }] }, 'Persistent mode\'s models');
      eq(got[7].v, null, 'no upgrade for a model Codex is not retiring');
      /* Asked again once it has settled, the parts that keep no list ask Codex again; the model list is kept. */
      const again = await Promise.all([engine.defaultChoice(), engine.listModels()].map(settled));
      eq([again.map((g) => g.ok), asked().length], [[true, true], 2], 'once it has settled, Codex\'s default asks Codex again, and the model list it keeps does not');
    } catch (e) {
      bad(`the shared model list run failed: ${(e && e.stack) || e}`);
    } finally {
      await engine.dispose();
    }
  }

  /* ── a model/list that fails fails for all that waited for it, and the next ask sends another ── */
  {
    const { engine, asked, set } = make('codex-gap10-models-fail');
    try {
      await engine.newConversationMode({});
      const calls = [engine.listModels(), engine.defaultChoice(), engine.persistentModels({}), engine.newConversationModel({})].map(settled);
      await turn();
      set('fail');
      const got = await Promise.all(calls);
      const FAILED = require(extra).FAILED;
      eq(got.map((g) => [g.ok, g.e]), [[false, FAILED], [false, FAILED], [false, FAILED], [false, FAILED]],
        'four asks made while Codex had not answered all get its failure');
      eq(asked().length, 1, 'from one model/list');
      set('answer');
      const next = await settled(engine.listModels());
      eq([next.ok, next.ok && next.v.map((m) => m.id), asked().length], [true, ['codex/gpt-test', 'codex/gpt-other'], 2],
        'the next ask after the failure sends model/list again, and lists the models');
    } catch (e) {
      bad(`the failing model list run failed: ${(e && e.stack) || e}`);
    } finally {
      await engine.dispose();
    }
  }

  /* ── an engine closed starts no app-server again: one asked of it then would go on running, nothing to stop it ── */
  {
    const { engine, starts, set } = make('codex-gap10-models-closed');
    set('answer');
    let closed = null;
    try {
      await engine.newConversationMode({});
      await engine.dispose();
      closed = await settled(engine.listModels());
    } catch (e) {
      bad(`the closed engine run failed: ${(e && e.stack) || e}`);
    } finally {
      await engine.dispose();
    }
    eq([closed && closed.ok, starts()], [false, 1], 'asked for its models once closed, the engine refuses, and starts no second app-server');
  }

  /* ── the parts read the models through the shared read only ── */
  for (const f of ['index.js', 'page-info.js', 'settings.js', 'model-offers.js']) {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    eq([f, /['"]model\/list['"]/.test(text)], [f, false], `${f} does not ask model/list itself, so that its asks join the others`);
  }
};
