// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Once the work plan hooks are trusted in Codex, the conversations already open run them from their next turn: the
 * Codex pages' ask and the Trust command of src/host/codex-work-plan.js call onTrusted when they find the hooks
 * trusted, whether the user trusts them now or did so earlier. src/host/codex-config-reload.js then has the Codex
 * engine's app-servers read config.toml again, and logs a line when there is no engine to ask or the reload fails.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');
const { createCodexWorkPlan, COMMANDS } = require('../../src/host/codex-work-plan');
/* Required where it is used, so that the trust flow's checks run on their own. */
const createConfigReload = (o) => require('../../src/host/codex-config-reload').createConfigReload(o);

const tmp = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'na-host-codex-reload-')));
const PY = { launcher: ['python3'], executable: '/usr/bin/python3', version: '3.7' };
const ASK = 'Trust the work plan hooks in Codex?';
const HOOK = (n) => ({ key: `agent-work-plan@agent-tower:hooks/hooks.json:user_prompt_submit:0:${n}`, eventName: 'userPromptSubmit',
  command: 'python3 "/x/hooks/inject-work-plan.py" "/x/data"', trustStatus: 'untrusted', currentHash: `sha256:${n}` });

/* Stand-ins for the Codex engine's work plan methods: the plugin is installed and loaded, and `review` waits for trust. */
function make({ onTrusted } = {}) {
  const codexHome = tmp();
  const { vscode, control } = fake.create();
  const order = [];
  const st = { review: [] };
  const e = {
    pluginStatus: async () => ({ home: codexHome, installed: { current: true }, load: 'loaded', unloadedByTokenMode: false, others: [] }),
    installPlugin: async () => ({ version: '1.0.0', python: 'python3', loaded: true, home: codexHome }),
    pluginHooks: async () => ({ total: 3, review: st.review.slice() }),
    trustPluginHooks: async () => { order.push('trust written'); const n = st.review.length; st.review = []; return { trusted: n, changed: false, review: [] }; },
    pluginTokenMode: async () => 'left',
    writePluginSettings: async () => true,
    writePluginTimeZone: () => true,
    dropStrayPlugins: async () => ({ dropped: [], left: [] }),
  };
  const trusted = [];
  const plan = createCodexWorkPlan({ vscode, storage: tmp(), open: async (fn) => fn(e), find: async () => PY, home: tmp(),
    env: { ...process.env, CODEX_HOME: codexHome }, zone: () => 'America/Los_Angeles',
    onTrusted: onTrusted || (() => { order.push('onTrusted'); trusted.push(true); }) });
  return { vscode, control, plan, st, order, trusted };
}
const asked = (t) => t.control.state.said.filter((s) => s.message.includes(ASK)).length;

test('Trust them on the pages\' ask saves the trust and then calls onTrusted', async () => {
  const t = make();
  t.st.review = [HOOK(0), HOOK(1)];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  assert.equal(await t.plan.answerTrustAsk('trust'), true);
  assert.deepEqual([asked(t), t.order], [0, ['trust written', 'onTrusted']]);
  t.plan.dispose();
});

test('no onTrusted when the user does not trust the hooks', async () => {
  const t = make();
  t.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  await t.plan.answerTrustAsk('show');
  await t.plan.answerTrustAsk('later');
  t.control.state.answers.push([ASK, undefined]);
  await t.control.state.handlers[COMMANDS.trust]();
  assert.deepEqual([asked(t), t.order], [1, []], 'no onTrusted after Not now on the pages or after a dialog closed without an answer');
  t.plan.dispose();
});

test('the Trust command calls onTrusted when the user answers Trust them, even after Not now on the pages', async () => {
  const t = make();
  t.st.review = [HOOK(0)];
  await t.plan.start();
  await t.plan.whenIdle();
  await t.plan.beforeTurn();
  await t.plan.answerTrustAsk('later');
  t.control.state.answers.length = 0;
  t.control.state.answers.push([ASK, 'Trust them']);
  assert.equal(await t.control.state.handlers[COMMANDS.trust](), true);
  assert.deepEqual(t.order, ['trust written', 'onTrusted']);
  t.plan.dispose();
});

test('the Trust command with every hook trusted already, as by another window, calls onTrusted too', async () => {
  const t = make();
  await t.plan.start();
  await t.plan.whenIdle();
  assert.equal(await t.control.state.handlers[COMMANDS.trust](), true);
  assert.deepEqual([t.order, t.control.state.said.some((s) => /trusted already/.test(s.message))], [['onTrusted'], true]);
  t.plan.dispose();
});

test('an onTrusted that throws or rejects leaves the trust given', async () => {
  for (const onTrusted of [() => { throw new Error('gone'); }, () => Promise.reject(new Error('gone'))]) {
    const t = make({ onTrusted });
    t.st.review = [HOOK(0)];
    await t.plan.start();
    await t.plan.whenIdle();
    t.control.state.answers.length = 0;
    t.control.state.answers.push([ASK, 'Trust them']);
    assert.equal(await t.control.state.handlers[COMMANDS.trust](), true);
    assert.deepEqual([t.order, t.plan.planNotice()], [['trust written'], null]);
    t.plan.dispose();
  }
});

test('the reload asks the Codex engine to have its app-servers read config.toml again', async () => {
  const lines = [];
  let calls = 0;
  const engine = { reloadUserConfig: async () => { calls++; return { reloaded: ['Codex'], failed: [] }; } };
  const reload = createConfigReload({ engine: () => engine, log: (l) => lines.push(l) });
  assert.deepEqual(await reload(), { reloaded: ['Codex'], failed: [] });
  assert.equal(calls, 1);
  assert.match(lines.join('\n'), /config\.toml read again by 1 app-server/);
});

test('with no Codex engine, or one without the method, there is none to ask, and the log says so', async () => {
  for (const engine of [() => null, () => ({}), () => { throw new Error('not made'); }]) {
    const lines = [];
    assert.equal(await createConfigReload({ engine, log: (l) => lines.push(l) })(), null);
    assert.match(lines.join('\n'), /none is asked to read config\.toml again/);
  }
});

test('an app-server that refuses, and an engine that fails, are named in the log', async () => {
  const lines = [];
  const some = { reloadUserConfig: async () => ({ reloaded: ['Codex'], failed: [{ channel: 'Other', error: 'bad toml' }] }) };
  await createConfigReload({ engine: () => some, log: (l) => lines.push(l) })();
  const none = { reloadUserConfig: async () => { throw new Error('host gone'); } };
  assert.equal(await createConfigReload({ engine: () => none, log: (l) => lines.push(l) })(), null);
  assert.deepEqual([/not by Other \(bad toml\)/.test(lines[0]), /host gone/.test(lines[1])], [true, true]);
});
