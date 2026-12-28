// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Codex's goal tools in a new conversation while Persistent mode stands for Goal, against the stand-in app-server with
 * test/fake-codex/goals.js and test/fake-codex/chatgpt.js: as Codex's composer and its terminal interface start a new
 * chat then, the thread starts with features.goals false in its config; not one started for a goal, nor on a Cyber
 * model that does not take the persistent effort, nor where no model Codex lists takes it, nor for a ChatGPT sign-in,
 * which has no Persistent mode here; a thread opened again keeps what it had. A goal made active on a thread whose goal
 * tools are off (experimentalFeature/list for that thread) is refused, in the words of Codex's terminal interface; a
 * Codex that does not answer for the thread is not asked to refuse it.
 */
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const offers = require(path.join(dir, 'model-offers.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extras = [path.join(root, 'test', 'fake-codex', 'goals.js'), path.join(root, 'test', 'fake-codex', 'chatgpt.js')].join(path.delimiter);
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const sent = (log, method) => readJsonLines(log).filter((r) => r.method === method).map((r) => r.params);
  const lastStart = (log) => sent(log, 'thread/start').slice(-1)[0] || {};
  const goalsOf = (p) => {
    const c = (p && p.config) || {};
    return c['features.goals'] !== undefined ? c['features.goals'] : c.features && c.features.goals !== undefined ? c.features.goals : 'unset';
  };
  const refusal = async (fn) => { try { await fn(); return ''; } catch (e) { return String((e && e.message) || e); } };

  const efforts = (...names) => names.map((reasoningEffort) => ({ reasoningEffort, description: '' }));
  const model = (id, more) => ({ id, model: id, displayName: id, description: '', hidden: false, isDefault: false, inputModalities: ['text'],
    defaultReasoningEffort: 'medium', supportedReasoningEfforts: efforts('low', 'medium', 'high'), serviceTiers: [], defaultServiceTier: null, upgrade: null, upgradeInfo: null, ...more });
  const models = [model('gpt-test', { isDefault: true }), model('gpt-long', { supportedReasoningEfforts: efforts('low', 'medium', 'high', 'persistent') }),
    model('gpt-5.5-cyber')];
  const apiKey = { account: { type: 'apiKey' }, requiresOpenaiAuth: true, userId: null };
  const chatgpt = { account: { type: 'chatgpt', email: 'someone@example.com', planType: 'pro', workspaceName: null }, requiresOpenaiAuth: true, userId: 'user-1' };
  const engineOf = (log, env = {}) => createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extras, FAKE_CODEX_LOG: log, FAKE_CODEX_CHATGPT_STATE: JSON.stringify({ account: apiKey, models, config: { model: 'gpt-test' } }), ...env } }],
  env: process.env });

  await section('the start config', async () => {
    eq([offers.withoutGoalTools(null), offers.withoutGoalTools({ model: 'gpt-test' }), offers.withoutGoalTools({ features: { apps: true } })],
      [{ 'features.goals': false }, { model: 'gpt-test', 'features.goals': false }, { features: { apps: true, goals: false } }],
      'goals goes into a features table the config already has, as Codex\'s terminal interface puts it there, so that the table\'s other keys stay');
    const list = [{ id: 'gpt-long', model: 'gpt-long', current: false }];
    eq([offers.standsForGoal(list, 'gpt-test'), offers.standsForGoal([], 'gpt-test'), offers.standsForGoal(list, 'gpt-5.5-cyber'),
      offers.standsForGoal(list, 'codex-daybreak'), offers.standsForGoal([{ ...list[0], current: true }], 'gpt-long')],
    [true, false, false, false, true], 'Persistent mode stands for Goal while a model takes its effort, unless the model is a Cyber or Daybreak one that does not take it');
  });

  const log = path.join(tmp('codex-goal-tools-log'), 'log.jsonl');
  const engine = engineOf(log);
  try {
    let off = null, kept = null;
    await section('a new conversation while Persistent mode stands for Goal', async () => {
      off = await engine.createSession('/w');
      eq(goalsOf(lastStart(log)), false, 'its thread starts with Codex\'s goal tools off (features.goals false)');
      const onLong = await engine.createSession('/w', { model: 'codex/gpt-long' });
      eq(goalsOf(lastStart(log)), false, 'also on the model that takes the persistent effort');
      onLong.dispose();
    });
    await section('a new conversation started for a goal', async () => {
      kept = await engine.createSession('/w', { goal: true });
      eq(goalsOf(lastStart(log)), 'unset', 'keeps its goal tools, which the goal it is started for needs');
    });
    await section('a Cyber model, no Persistent mode, a ChatGPT sign-in', async () => {
      const cyber = await engine.createSession('/w', { model: 'codex/gpt-5.5-cyber' });
      eq(goalsOf(lastStart(log)), 'unset', 'on a Cyber model that does not take the persistent effort Goal stays Goal, as in Codex\'s composer');
      cyber.dispose();
      await off._server.request('fake/chatgpt', { models: models.filter((m) => m.id !== 'gpt-long') });
      const none = await engine.createSession('/w');
      eq(goalsOf(lastStart(log)), 'unset', 'with no model taking the persistent effort nothing is passed');
      none.dispose();
      await off._server.request('fake/chatgpt', { models, account: chatgpt });
      const signedIn = await engine.createSession('/w');
      eq(goalsOf(lastStart(log)), 'unset', 'nor for a ChatGPT sign-in, which has no Persistent mode here');
      signedIn.dispose();
      await off._server.request('fake/chatgpt', { account: apiKey });
    });
    await section('a goal on a thread whose goal tools are off', async () => {
      const before = sent(log, 'thread/goal/set').length;
      eq(await refusal(() => off.setGoal({ objective: 'Ship the parser', status: 'active' })), 'Use /goal to enable persistent mode, then send your task.',
        'made active, it is refused as Codex\'s terminal interface refuses it while Persistent mode is offered');
      eq(sent(log, 'thread/goal/set').length, before, 'and nothing is sent to Codex');
      eq(sent(log, 'experimentalFeature/list').slice(-1)[0], { threadId: off.id }, 'the thread\'s own features are read, as that interface reads them');
      await off._server.request('fake/chatgpt', { models: models.filter((m) => m.id !== 'gpt-long') });
      eq(await refusal(() => off.setGoal({ objective: 'Ship the parser', status: 'active' })), 'Goal tools are disabled in this chat. Use /new to start a chat with goals.',
        'with no Persistent mode offered any more, it says to start a new chat');
      await off._server.request('fake/chatgpt', { models });
      eq(await refusal(() => kept.setGoal({ objective: 'Ship the parser', status: 'active' })), '', 'the conversation started for a goal sets it');
      eq(sent(log, 'thread/goal/set').length, before + 1, 'and Codex is asked to');
    });
    await section('a thread opened again', async () => {
      const id = off.id;
      off.dispose();
      await engine.session(id, { cwd: '/w' });
      const resumed = sent(log, 'thread/resume').filter((p) => p.threadId === id).slice(-1)[0];
      eq(!!resumed && goalsOf(resumed), 'unset', 'an existing thread is opened as it is, with nothing passed for its goal tools');
    });
  } finally { await engine.dispose(); }

  const quiet = path.join(tmp('codex-goal-tools-quiet'), 'log.jsonl');
  const older = engineOf(quiet, { FAKE_CODEX_NO_THREAD_FEATURES: '1' });
  try {
    await section('a Codex that does not answer for the thread', async () => {
      const c = await older.createSession('/w');
      eq(goalsOf(lastStart(quiet)), false, 'its new thread starts with the goal tools off too');
      eq(await refusal(() => c.setGoal({ objective: 'Ship the parser', status: 'active' })), '', 'not knowing, it sets the goal');
      c.dispose();
    });
  } finally { await older.dispose(); }
};
