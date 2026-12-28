// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Codex conversation's model, effort and first message, as Codex's composer starts a new chat (openai.chatgpt
 * 26.1215): src/engines/codex/new-choice.js, and against the stand-in app-server with test/fake-codex/cxmodelfix.js
 * the engine's page that waits for its first message (createSession opts.standby) and the conversation its first
 * message starts (createSession opts.replaces, which chat/index.js startFromStandby passes).
 *
 *   a model the list does not have   kept with a custom provider or an API key, at config.toml's effort, else the
 *                                    default model's default effort, which its turns use; with a ChatGPT sign-in on
 *                                    the openai provider, the list's default in its place, at config.toml's effort
 *                                    if that model supports it, otherwise at the model's default effort
 *   the first message                its thread starts once Codex has answered configRequirements/read and
 *                                    permissionProfile/list, the page holding it back meanwhile
 *                                    (holdsFirstMessage); a conversation opened again sends at once
 *   config/read unanswered           no page is made, since it would name the list's default
 *   requirements                     a model they make run with automatic review starts in Approve for me
 *   the Windows sandbox              not set up: a message waits for the permission choices before it is judged
 *                                    read only, and is kept back where the requirements leave Read only out
 *   a model picked                   saved in config.toml with its effort (in the profile config.toml selects), as
 *                                    Codex's composer saves it, so the next new conversation starts on it; on a new
 *                                    conversation's page the picked effort is saved too, on an open one it is not
 *   a model another window picked    once config.toml changed, the app-server reads it again and a new conversation
 *                                    here starts on that model, not on the one read before (config-reload.js)
 *   the settings of new conversations   while the window fixes the model or the effort (codexSettings() newModel,
 *                                    newEffort), that key of config.toml is left as it is when a page picks
 *   the effort used last with a model   given by the router (createSession opts.effortFor), the effort a new conversation
 *                                    on config.toml's model starts at, where that model takes it
 *   the metadata warning             Codex's warning that a model has no metadata in its catalog, a warning toast in
 *                                    Codex's words each time Codex sends it
 *   a sign-in                        wanted only on the openai provider with no account, as Codex answers
 *                                    account/read, so that a custom provider gets the conversation's page in a tab
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const MODELS = [
  { id: 'gpt-astra', model: 'gpt-astra', isDefault: true, defaultReasoningEffort: 'low', supportedReasoningEfforts: [{ reasoningEffort: 'low' }, { reasoningEffort: 'high' }] },
  { id: 'gpt-5.5', model: 'gpt-5.5', isDefault: false, defaultReasoningEffort: 'medium', supportedReasoningEfforts: [{ reasoningEffort: 'medium' }] },
];
const BEDROCK = 'openai.gpt-oss-120b-1:0';
const METADATA = (model) => `Model metadata for \`${model}\` not found. Defaulting to fallback metadata; this can degrade performance and cause issues.`;
const OLD_THREAD = '01a2ffff-0000-7000-8000-000000000001';

module.exports = async ({ eq, bad, tmp, root }) => {
  let newChoice = null;
  try { ({ newChoice } = require(path.join(root, 'src', 'engines', 'codex', 'new-choice.js'))); } catch (e) { bad(`new-choice: src/engines/codex/new-choice.js could not be loaded: ${e.message}`); }
  const pick = (o) => { const r = newChoice({ models: MODELS, ...o }); return [r.model, r.effort, r.replaced]; };
  if (newChoice) {
    eq(pick({ config: { model: 'gpt-test', model_provider: 'local' } }), ['gpt-test', 'low', false],
      'new-choice: a custom provider keeps config.toml\'s model the list does not have, at the default model\'s default effort');
    eq(pick({ config: { model: BEDROCK, model_provider: 'bedrock', model_reasoning_effort: 'high' } }), [BEDROCK, 'high', false], 'new-choice: and at config.toml\'s effort where it sets one');
    eq(pick({ config: { model: 'gpt-test', model_provider: 'openai' } }), ['gpt-test', 'low', false], 'new-choice: the openai provider with an API key keeps that model too');
    eq(pick({ config: { model: 'gpt-test' }, chatgpt: true }), ['gpt-astra', 'low', true], 'new-choice: a ChatGPT sign-in on the openai provider takes the list\'s default and its default effort');
    eq(pick({ config: { model: 'gpt-test', model_reasoning_effort: 'high' }, chatgpt: true }), ['gpt-astra', 'high', true], 'new-choice: with config.toml\'s effort where the default takes it');
    eq(pick({ config: { model: 'gpt-test', model_reasoning_effort: 'xhigh' }, chatgpt: true }), ['gpt-astra', 'low', true], 'new-choice: else the default\'s own');
    eq(pick({ config: { model: 'gpt-test', model_provider: 'local' }, chatgpt: true }), ['gpt-test', 'low', false], 'new-choice: a ChatGPT sign-in with another provider keeps config.toml\'s model');
    eq(pick({ asked: 'codex/gpt-test', config: {}, chatgpt: true }), ['gpt-test', 'low', false], 'new-choice: a model asked for is kept');
    eq(pick({ config: { model: 'gpt-5.5' } }), ['gpt-5.5', '', false], 'new-choice: a listed model gets no invented effort (its options give its default)');
    eq(pick({ config: {} }), ['gpt-astra', '', false], 'new-choice: with no model in config.toml, the list\'s default');
    eq(newChoice({ config: { model: 'gpt-test' }, models: [], chatgpt: true }), { model: 'gpt-test', effort: '', replaced: false }, 'new-choice: without a list nothing is replaced or made up');
    eq(newChoice({ config: { model: 'gpt-test' }, models: [MODELS[1]] }).effort, 'medium', 'new-choice: with no default in the list, medium');
  }

  const { createEngine } = require(path.join(root, 'src', 'engines', 'codex', 'index.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'cxmodelfix.js');
  const until = async (fn, ms = 10000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v || Date.now() > end) return v || null;
      await new Promise((r) => setTimeout(r, 20));
    }
  };
  const engines = [];
  const make = (name, state, { hold = [], ctx = {}, env = {} } = {}) => {
    const dir = tmp(`cxmodelfix-${name}`);
    const log = path.join(dir, 'requests.jsonl');
    const holdFile = path.join(dir, 'hold');
    fs.writeFileSync(log, '');
    fs.writeFileSync(holdFile, hold.join('\n'));
    const engine = createEngine({ home: path.join(dir, 'home'), storageDir: path.join(dir, 'store'),
      channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CXMF_STATE: JSON.stringify(state), FAKE_CXMF_HOLD: holdFile, ...env } }],
      env: process.env, ...ctx });
    engines.push(engine);
    return { engine, sent: (m) => readJsonLines(log).filter((r) => r.method === m).map((r) => r.params || {}), release: () => fs.writeFileSync(holdFile, '') };
  };
  /* The conversation started by a page's first message, as chat/index.js startFromStandby requests it: with its model
     and the effort its options give (none for a model the list does not have). */
  const startFrom = (e, page) => {
    const effort = ((page.options() || []).find((o) => o && o.id === 'effort') || {}).value;
    return e.createSession('/w', { model: page.getModel(), ...(effort ? { effort } : {}), replaces: page.id });
  };
  const turnOf = async (h, conv, words) => { await conv.send(words); return h.sent('turn/start').pop() || {}; };
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };

  try {
    await section('a custom provider', async () => {
      const h = make('custom', { config: { model: 'gpt-test', model_provider: 'local' } });
      const page = await h.engine.createSession('/w', { standby: true });
      eq([page.getModel(), await page.givenEffort()], ['codex/gpt-test', 'low'], 'the page of a new conversation names config.toml\'s model, which the list does not have, at the default model\'s default effort');
      const conv = await startFrom(h.engine, page);
      const start = h.sent('thread/start').pop() || {};
      const turn = await turnOf(h, conv, 'hello');
      eq([start.model, turn.model, turn.effort], ['gpt-test', 'gpt-test', 'low'], 'its first message starts the thread on that model, and the turn carries that effort');
      conv.dispose();
      page.dispose();
      const again = await h.engine.createSession('/w', { standby: true });
      await again.setOption('effort', 'high');
      eq(await again.givenEffort(), 'high', 'the page reports the effort picked on it');
      const next = await startFrom(h.engine, again);
      eq((await turnOf(h, next, 'again')).effort, 'high', 'and the first turn carries that effort');
      next.dispose();
      again.dispose();
    });

    await section('a Bedrock model', async () => {
      const h = make('bedrock', { config: { model: BEDROCK, model_provider: 'bedrock' } });
      const page = await h.engine.createSession('/w', { standby: true });
      eq([page.getModel(), await page.givenEffort()], [`codex/${BEDROCK}`, 'low'], 'a Bedrock model\'s name is kept as config.toml writes it');
      const conv = await startFrom(h.engine, page);
      const turn = await turnOf(h, conv, 'hello');
      eq([turn.model, turn.effort], [BEDROCK, 'low'], 'and its turns go to that model');
      conv.dispose();
      page.dispose();
    });

    await section('the openai provider with an API key', async () => {
      const h = make('apikey', { config: { model: 'gpt-test', model_provider: 'openai' }, account: 'apikey' });
      const page = await h.engine.createSession('/w', { standby: true });
      eq([page.getModel(), await page.givenEffort()], ['codex/gpt-test', 'low'], 'with an API key config.toml\'s model stays, at the default model\'s default effort');
      const conv = await h.engine.createSession('/w', {});
      const start = h.sent('thread/start').pop() || {};
      const turn = await turnOf(h, conv, 'hello');
      eq(['model' in start, turn.model, turn.effort], [false, 'gpt-test', 'low'], 'a conversation started without asking for a model lets Codex choose, and its turns use that effort');
      conv.dispose();
      page.dispose();
    });

    await section('a ChatGPT sign-in', async () => {
      const h = make('chatgpt', { config: { model: 'gpt-test' }, account: 'chatgpt' });
      const page = await h.engine.createSession('/w', { standby: true });
      eq([page.getModel(), ((page.options() || []).find((o) => o.id === 'effort') || {}).value], ['codex/gpt-astra', 'low'],
        'with a ChatGPT sign-in on the openai provider, the page names the list\'s default at its default effort in place of config.toml\'s model');
      const conv = await h.engine.createSession('/w', {});
      eq((h.sent('thread/start').pop() || {}).model, 'gpt-astra', 'and a conversation started without asking for a model uses the default');
      conv.dispose();
      page.dispose();
      const other = make('chatgpt-local', { config: { model: 'gpt-test', model_provider: 'local' }, account: 'chatgpt' });
      const kept = await other.engine.createSession('/w', { standby: true });
      eq(kept.getModel(), 'codex/gpt-test', 'with another provider config.toml\'s model stays');
      kept.dispose();
    });

    await section('whether Codex wants a sign-in', async () => {
      const needed = async (name, state) => (await make(`signin-${name}`, state).engine.signInState({})).needed;
      eq([await needed('local', { config: { model: 'gpt-test', model_provider: 'local' } }), await needed('bedrock', { config: { model: BEDROCK, model_provider: 'bedrock' } }),
        await needed('openai', { config: { model: 'gpt-5.5' } }), await needed('apikey', { config: { model: 'gpt-5.5' }, account: 'apikey' })], [false, false, true, false],
        'a custom provider needs no OpenAI sign-in; the openai provider wants one while Codex has no account');
    });

    for (const method of ['configRequirements/read', 'permissionProfile/list']) {
      await section(`the first message while ${method} is unanswered`, async () => {
        const h = make(`hold-${method.split('/')[0]}`, { config: { model: 'gpt-5.5' } }, { hold: [method] });
        const page = await h.engine.createSession('/w', { standby: true });
        const events = [];
        page.on((ev) => events.push(ev));
        await until(() => h.sent(method).length > 0);
        eq(page.holdsFirstMessage(), true, `while Codex has not answered ${method}, the page holds its first message back`);
        const making = startFrom(h.engine, page);
        await until(() => h.sent(method).length > 0 && h.sent('model/list').length > 0);
        eq(h.sent('thread/start').length, 0, 'and no thread/start is sent meanwhile');
        h.release();
        const conv = await making;
        eq(h.sent('thread/start').length, 1, 'once Codex answers, the thread starts');
        const settled = await until(() => !page.holdsFirstMessage() && events.some((e) => e.type === 'options'));
        eq(!!settled, true, 'and the page stops holding the message once the options are sent again');
        conv.dispose();
        page.dispose();
      });
    }

    await section('a conversation opened again while the requirements are unanswered', async () => {
      const h = make('hold-resume', { config: {} }, { hold: ['configRequirements/read'] });
      const conv = await h.engine.session(OLD_THREAD, { cwd: '/w' });
      await conv.send('hello');
      eq([h.sent('turn/start').length, typeof conv.holdsFirstMessage === 'function' && conv.holdsFirstMessage()], [1, false],
        'sends at once, as Codex\'s composer sends a message to a conversation of its own');
      h.release();
      conv.dispose();
    });

    await section('config/read unanswered', async () => {
      const h = make('hold-config', { config: { model: 'gpt-test', model_provider: 'local' } }, { hold: ['config/read'], ctx: { configReadMs: 300 } });
      let error = null;
      try { (await h.engine.createSession('/w', { standby: true })).dispose(); } catch (e) { error = e; }
      eq([!!error && /did not give its settings for this folder.*Try again\./.test(error.message), h.sent('thread/start').length], [true, 0],
        'no page is made when Codex does not answer config/read in time, since it would name the list\'s default; the error says to try again');
      h.release();
      const page = await h.engine.createSession('/w', { standby: true });
      eq(page.getModel(), 'codex/gpt-test', 'tried again once Codex answers, the page names config.toml\'s model: the read that failed was not kept');
      page.dispose();
    });

    await section('requirements that make the model run with automatic review', async () => {
      const h = make('required', { config: { model: 'gpt-5.5' }, requirements: { autoReview: { requiredOnModels: ['gpt-5.5'] } } });
      const conv = await h.engine.createSession('/w', { model: 'codex/gpt-5.5' });
      const start = h.sent('thread/start').pop() || {};
      eq([start.approvalsReviewer, start.permissions], ['auto_review', ':workspace'], 'a new conversation of that model starts its thread in Approve for me');
      conv.dispose();
    });

    await section('a model picked for new conversations', async () => {
      const h = make('picked', { config: { model: 'gpt-test', model_provider: 'local' } });
      const writes = () => h.sent('config/batchWrite').map((w) => (w.edits || []).map((e) => [e.keyPath, e.value]));
      const page = await h.engine.createSession('/w', { standby: true });
      await page.setModel('codex/gpt-5.5');
      const effort = ((page.options() || []).find((o) => o.id === 'effort') || {}).value;
      const wrote = await until(() => writes().length > 0);
      eq([!!wrote, writes()[0]], [true, [['model', 'gpt-5.5'], ['model_reasoning_effort', effort]]],
        'a model picked on a new conversation\'s page is saved in config.toml with its effort, as Codex\'s composer saves it');
      page.dispose();
      const next = await h.engine.createSession('/w', { standby: true });
      eq(next.getModel(), 'codex/gpt-5.5', 'the next new conversation starts on that model instead of the one config.toml named before');
      await next.setOption('effort', 'high');
      await until(() => writes().length > 1);
      eq(writes()[1], [['model', 'gpt-5.5'], ['model_reasoning_effort', 'high']], 'on a new conversation\'s page the picked effort is saved too');
      next.dispose();
      const open = await h.engine.session(OLD_THREAD, { cwd: '/w' });
      await open.setOption('effort', 'low');
      await open.setModel('codex/gpt-astra');
      await until(() => writes().length > 2);
      eq(writes().slice(2).map((w) => w[0][1]), ['gpt-astra'], 'on an open conversation a picked model is saved but a picked effort is not');
      open.dispose();
      const alone = await h.engine.session('01a2ffff-0000-7000-8000-000000000002', { cwd: '/w' });
      await alone.setModel('codex/gpt-5.5', { forNew: false });
      await alone.send('hello');
      eq(writes().length, 3, 'a model set for one conversation alone (by a supervisor, or for Persistent mode) is not saved');
      alone.dispose();
      const prof = make('picked-profile', { config: { model: 'gpt-test', model_provider: 'local', profile: 'my work', profiles: { 'my work': { model: 'gpt-test' } } } });
      const pp = await prof.engine.createSession('/w', { standby: true });
      await pp.setModel('codex/gpt-astra');
      await until(() => prof.sent('config/batchWrite').length > 0);
      eq((prof.sent('config/batchWrite')[0].edits || []).map((e) => e.keyPath), ['profiles."my work".model', 'profiles."my work".model_reasoning_effort'],
        'with a profile selected, the profile\'s model and effort are the ones saved');
      pp.dispose();
    });

    await section('a model another window picks', async () => {
      /* Two windows' app-servers, which share one config.toml. */
      const home = tmp('cxmodelfix-shared-home');
      const file = path.join(home, 'config.toml');
      fs.writeFileSync(file, JSON.stringify({ model: 'gpt-5.5', model_provider: 'local' }));
      const shared = { env: { CODEX_HOME: home, FAKE_CXMF_CONFIG_FILE: file }, ctx: { configWatchMs: 100 } };
      const here = make('window-here', {}, shared);
      const there = make('window-there', {}, shared);
      const first = await here.engine.createSession('/w', { standby: true });
      eq(first.getModel(), 'codex/gpt-5.5', 'a new conversation here starts on config.toml\'s model');
      first.dispose();
      const page = await there.engine.createSession('/w', { standby: true });
      await page.setModel('codex/gpt-astra');
      await until(() => JSON.parse(fs.readFileSync(file, 'utf8')).model === 'gpt-astra');
      const reread = await until(() => here.sent('config/batchWrite').some((w) => w.reloadUserConfig === true && !(w.edits || []).length));
      eq(!!reread, true, 'once the other window wrote config.toml, the app-server here reads it again');
      const next = await here.engine.createSession('/w', { standby: true });
      eq(next.getModel(), 'codex/gpt-astra', 'and the next new conversation here starts on the model picked there, as one of Codex\'s own panels would');
      next.dispose();
      page.dispose();
    });

    await section('the settings of new conversations', async () => {
      /* The window's codexSettings(), which the test changes between picks. */
      let settings = { newModel: 'gpt-astra' };
      const h = make('fixed', { config: { model: 'gpt-test', model_provider: 'local' } }, { ctx: { codexSettings: () => settings } });
      const writes = () => h.sent('config/batchWrite').map((w) => (w.edits || []).map((e) => [e.keyPath, e.value]));
      const page = await h.engine.createSession('/w', { standby: true });
      await page.setModel('codex/gpt-5.5');
      const effort = ((page.options() || []).find((o) => o.id === 'effort') || {}).value;
      await until(() => writes().length > 0);
      eq(writes(), [[['model_reasoning_effort', effort]]], 'with the model of new conversations fixed, a model picked on a page leaves config.toml\'s model alone; its effort is still saved');
      settings = { newModel: 'gpt-astra', newEffort: 'high' };
      await page.setModel('codex/gpt-astra');
      await page.setOption('effort', 'high');
      await page.send('hello').catch(() => {});
      eq(writes().length, 1, 'with both fixed, nothing a page picks is saved in config.toml');
      settings = { newEffort: 'high' };
      await page.setModel('codex/gpt-5.5');
      await until(() => writes().length > 1);
      eq(writes()[1], [['model', 'gpt-5.5']], 'with the effort fixed, a model picked is saved without its effort');
      page.dispose();
    });

    await section('the effort used last with a model', async () => {
      /* gpt-astra takes low and high alone here. */
      const models = [{ id: 'gpt-astra', model: 'gpt-astra', displayName: 'GPT-Astra', isDefault: true, hidden: false, inputModalities: ['text'], defaultReasoningEffort: 'low',
        supportedReasoningEfforts: [{ reasoningEffort: 'low', description: '' }, { reasoningEffort: 'high', description: '' }] }];
      const h = make('kept-effort', { config: { model: 'gpt-astra', model_provider: 'local' }, models });
      const page = await h.engine.createSession('/w', { standby: true, effortFor: { byModel: { 'gpt-astra': 'high' } } });
      eq([page.getModel(), await page.givenEffort()], ['codex/gpt-astra', 'high'], 'a new conversation on config.toml\'s model starts at the effort used last with that model');
      page.dispose();
      const fixed = await h.engine.createSession('/w', { standby: true, effortFor: { fixed: 'medium', byModel: { 'gpt-astra': 'high' } } });
      eq(await fixed.givenEffort(), 'high', 'a fixed effort the model does not take gives way to the one used last with it');
      fixed.dispose();
      const none = await h.engine.createSession('/w', { standby: true, effortFor: { byModel: { 'gpt-5.5': 'medium' } } });
      eq(await none.givenEffort(), '', 'with none kept for the model, the effort is as before: none of its own, so the model\'s default');
      none.dispose();
      const conv = await h.engine.createSession('/w', { effortFor: { fixed: 'high', byModel: {} } });
      const start = h.sent('thread/start').pop() || {};
      const turn = await turnOf(h, conv, 'hello');
      eq([(start.config || {}).model_reasoning_effort, turn.effort], ['high', 'high'], 'a conversation started at once starts its thread at that effort, and its turns carry it');
      conv.dispose();
    });

    await section('the warning that a model has no metadata', async () => {
      const h = make('metadata', { config: { model: 'gpt-test', model_provider: 'local' } });
      const conv = await h.engine.createSession('/w', { model: 'codex/gpt-test' });
      const events = [];
      conv.on((ev) => events.push(ev));
      await conv.send('hello');
      await conv.send('again');
      const toasts = events.filter((e) => e && e.type === 'toast');
      eq([toasts.length, toasts.map((t) => t.level), toasts.map((t) => t.text)], [2, ['warning', 'warning'], [METADATA('gpt-test'), METADATA('gpt-test')]],
        'each time Codex sends its no-metadata warning for the model, it becomes a warning toast with Codex\'s text (a page shows it once)');
      conv.dispose();
      const listed = await h.engine.createSession('/w', { model: 'codex/gpt-5.5' });
      const seen = [];
      listed.on((ev) => seen.push(ev));
      await listed.send('hello');
      eq(seen.filter((e) => e && e.type === 'toast').length, 0, 'a listed model brings no such toast');
      listed.dispose();
    });

    await section('the Windows sandbox not set up', async () => {
      /* A conversation that runs in a workspace sandbox, opened again. */
      const WORKSPACE = { approvalPolicy: 'on-request', approvalsReviewer: 'user',
        sandbox: { type: 'workspaceWrite', writableRoots: ['/w'], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } };
      const opened = async (name, requirements) => {
        const h = make(name, { config: {}, readiness: 'notConfigured', requirements }, { hold: ['permissionProfile/list'], ctx: { platform: 'win32' },
          env: { FAKE_CODEX_RESUME_POLICY: JSON.stringify(WORKSPACE) } });
        const conv = await h.engine.session(OLD_THREAD, { cwd: '/w' });
        await until(() => h.sent('permissionProfile/list').length > 0);
        let done = null;
        const sending = conv.send('hello').then((r) => { done = r; return r; });
        await until(() => h.sent('windowsSandbox/readiness').length > 0);
        eq([h.sent('turn/start').length, done], [0, null], `${name}: a message sent before the permission choices are read waits for them`);
        h.release();
        return { h, conv, r: await sending };
      };
      const allowed = await opened('win-read-only', null);
      const t = allowed.h.sent('turn/start').pop() || {};
      eq([allowed.h.sent('turn/start').length, t.permissions], [1, ':read-only'], 'win-read-only: once the choices are read, the message is sent read only');
      allowed.conv.dispose();
      const left = await opened('win-no-read-only', { allowedSandboxModes: ['workspace-write'], allowedApprovalPolicies: ['on-request'] });
      eq([left.h.sent('turn/start').length, left.r && left.r.error && left.r.error.windowsSandbox], [0, true],
        'win-no-read-only: where the requirements leave Read only out, the message is held back');
      left.conv.dispose();
    });
  } finally {
    for (const e of engines) await e.dispose().catch(() => {});
  }
};
