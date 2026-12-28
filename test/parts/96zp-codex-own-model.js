// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex conversation opened again runs with the model and effort Codex keeps for it in its rollout: thread/resume
 * restores them when it names no model, and Codex 0.180 was measured to do so whatever config.toml names, so the
 * engine names neither (src/engines/codex/index.js session). Through the router, as a window and the conversation host
 * open one: with the settings of new conversations naming another model and effort, the efforts used last with each
 * model kept, and another conversation's pick saved in config.toml since, the conversation opened again still runs on
 * the model and effort thread/resume answers with, and its page says nothing of them. The stand-in app-server answers
 * thread/resume with gpt-mini at high (FAKE_CODEX_THREAD_MODEL); ids are made up.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, tmp, root }) => {
  const { createBackend: createRouter } = require(path.join(root, 'src', 'engines', 'index.js'));
  const startChoice = require(path.join(root, 'src', 'engines', 'start-choice.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const log = path.join(tmp('codex-own-model'), 'requests.jsonl');
  const kept = startChoice.createKept({ file: path.join(tmp('codex-own-model-kept'), startChoice.KEPT_FILE) });
  kept.keep('codex', { model: 'gpt-mini', effort: 'low', asLast: false });
  kept.keep('codex', { model: 'gpt-test', effort: 'low', asLast: false });
  const settings = { newModel: 'gpt-test', newEffort: 'low' };
  const router = createRouter({ kept, log: () => {}, engines: { codex: { channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_LOG: log, FAKE_CODEX_THREAD_MODEL: 'gpt-mini' } }], env: process.env, codexSettings: () => settings } } });
  try {
    const made = await router.createSession('/w', { engine: 'codex' });
    /* The pick of a conversation started since, saved in config.toml as Codex's composer saves it. */
    await made.setModel('codex/gpt-test');
    const id = '01a2eeee-0000-7000-8000-0000000000d1';
    const c = await router.session(id, { cwd: '/w' });
    const resumed = readJsonLines(log).filter((r) => r.method === 'thread/resume' && r.params.threadId === id).map((r) => r.params);
    eq(resumed.map((p) => [p.model, p.config && p.config.model_reasoning_effort]), [[undefined, undefined]],
      'thread/resume names no model and no effort, so that Codex restores the conversation\'s own from its rollout');
    const effort = (c.options().find((o) => o.id === 'effort') || {}).value || (typeof c._effort === 'function' ? c._effort() : '');
    eq([c.getModel(), effort, c.openNotes], ['codex/gpt-mini', 'high', undefined],
      'the conversation runs on the model and effort Codex gave it back, not those set or used last for new conversations, nor another conversation\'s pick, and its page says nothing of them');
  } finally {
    await router.dispose();
    fs.rmSync(path.dirname(log), { recursive: true, force: true });
  }
};
