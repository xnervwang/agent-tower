// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The modes and per-turn settings of a Codex conversation, against the stand-in app-server with
 * test/fake-codex/modes.js: the context window the meter and the information box give, the approval modes and the
 * sandbox a conversation opened again runs with, plan mode, the IDE's context with a message, forking from a turn and
 * rewinding to before a message.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'modes.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-modes-log'), 'requests.jsonl');
  const state = path.join(tmp('codex-modes-state'), 'state.json');
  const requests = () => readJsonLines(log);
  const sent = (method) => requests().filter((r) => r.method === method).map((r) => r.params);
  const until = async (fn) => { for (let i = 0; i < 500 && !fn(); i++) await wait(10); return fn(); };
  /* Each part starts with a stand-in that keeps nothing, every stand-in numbering its threads from the same start, and
     with an empty request log. */
  const section = async (name, fn) => { fs.writeFileSync(state, '{}'); fs.writeFileSync(log, ''); try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const watch = (conv) => { const evs = []; conv.on((ev) => evs.push(ev)); return evs; };
  const engineWith = (opts = {}) => createEngine({ storageDir: opts.storageDir, dataDir: opts.dataDir, codexSettings: opts.settings ? () => opts.settings : undefined,
    channels: () => [{ name: 'Test', program: process.execPath, args: [fake], env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_MODES_STATE: state, ...(opts.env || {}) } }],
    env: process.env });
  const row = (rows, label) => (rows.find((r) => r.label === label) || {}).value;

  await section('the context window', async () => {
    const storageDir = tmp('codex-modes-storage');
    /* Codex reports 95% of the window it is given, here 600,000. */
    const settings = { contextWindow: { 'gpt-test': 600000 } };
    let engine = engineWith({ storageDir, settings });
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      await conv.send('count');
      eq(row(await conv.info(), 'Context'), '1,200 of 570,000 (0%)', 'the box gives the window of the model call Codex reported');
      conv.dispose();
    } finally { await engine.dispose(); }

    /* Opened again in another window: Codex sends the count of the conversation's last run as it loads it. */
    fs.writeFileSync(state, JSON.stringify({ [id]: { last: 400000, turns: [] } }));
    engine = engineWith({ storageDir, settings });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      const u = evs.find((e) => e.type === 'usage') || {};
      eq([u.contextUsed, u.contextWindow, u.compactAt], [250, 570000, 540000],
        'the count Codex sends as it loads the conversation keeps its context in use, with the window Codex works with now rather than the last run\'s');
      eq(row(await conv.info(), 'Context'), '250 of 570,000 (0%)', 'and the box says the same window');
      const m = (await engine.listModels()).find((x) => x.id === 'codex/gpt-test');
      eq(m && m.contextWindow, 570000, 'the model list gives the window Codex was seen working with for the model, opened with the window set for it');
      conv.dispose();
    } finally { await engine.dispose(); }
    eq(JSON.parse(fs.readFileSync(path.join(storageDir, 'codex-windows.json'), 'utf8')), { 'gpt-test|600000': 570000 },
      'the window seen for each model and the model_context_window given is kept in the engine\'s storage folder');

    /* Nothing seen for the model as it is opened now (another window set for it): the last run's window, said so. */
    engine = engineWith({ storageDir, settings: { contextWindow: { 'gpt-test': 700000 } } });
    try {
      const conv = await engine.session(id, { cwd: '/w' });
      const evs = watch(conv);
      await until(() => evs.some((e) => e.type === 'usage'));
      const u = evs.find((e) => e.type === 'usage') || {};
      eq([u.contextUsed, u.contextWindow, u.compactAt], [250, undefined, undefined], 'a window not known yet is not given at all');
      eq(row(await conv.info(), 'Context'), '250 of 400,000 (0%), as of its last turn', 'the box gives the last run\'s window, saying it is that');
      const m = (await engine.listModels()).find((x) => x.id === 'codex/gpt-test');
      eq(m && m.contextWindow, 0, 'nor does the model list');
      await conv.send('count');
      eq(row(await conv.info(), 'Context'), '1,200 of 665,000 (0%)', 'until Codex reports the window in a model call');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the kept context windows are renamed into place', async () => {
    const storageDir = tmp('codex-modes-rename');
    const file = path.join(storageDir, 'codex-windows.json');
    const replaceFile = require(path.join(dir, 'replace-file.js'));
    const real = replaceFile.renameSync;
    const renames = [];
    let refuse = false;
    replaceFile.renameSync = (from, to, opts) => {
      if (to === file) {
        renames.push(from);
        if (refuse) throw Object.assign(new Error('EPERM: operation not permitted, rename'), { code: 'EPERM' });
      }
      return real(from, to, opts);
    };
    const beside = () => fs.readdirSync(storageDir).filter((f) => f.startsWith('codex-windows.json.'));
    const run = async (window) => {
      const engine = engineWith({ storageDir, settings: { contextWindow: { 'gpt-test': window } } });
      try {
        const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
        await conv.send('count');
        conv.dispose();
      } finally { await engine.dispose(); }
    };
    try {
      await run(600000);
      eq([renames, JSON.parse(fs.readFileSync(file, 'utf8')), beside()], [[`${file}.${process.pid}.tmp`], { 'gpt-test|600000': 570000 }, []],
        'the windows are written beside the file and renamed onto it, so a window reading it never gets part of one');
      refuse = true;
      await run(700000);
      eq([renames.length, JSON.parse(fs.readFileSync(file, 'utf8')), beside()], [2, { 'gpt-test|600000': 570000 }, []],
        'a rename that fails leaves the file as it was and nothing beside it');
    } finally { replaceFile.renameSync = real; }
  });

  const turnIds = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => e.turnId);
  const stateOf = (id) => (JSON.parse(fs.readFileSync(state, 'utf8'))[id] || {});
  const turnsOf = (id) => (stateOf(id).turns || []).map((x) => x.id);
  const refusal = async (p) => { try { await p; return null; } catch (e) { return e.message; } };

  await section('the approval modes', async () => {
    const storageDir = tmp('codex-modes-mode-storage');
    const modeOf = (conv) => conv.options().find((o) => o.id === 'mode');
    const keys = (params) => [params.permissions, params.approvalPolicy, params.approvalsReviewer, params.sandbox, params.sandboxPolicy];
    let engine = engineWith({ storageDir });
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      eq(keys(sent('thread/start').pop() || {}), [':workspace', 'on-request', 'user', undefined, undefined],
        'a new conversation starts in Ask for approval, with the workspace permission profile, as Codex\'s panel starts one');
      const m = modeOf(conv);
      eq([m.value, m.values.map((v) => [v.value, v.name])], ['ask', [['ask', 'Ask for approval'], ['auto-review', 'Approve for me'], ['full-access', 'Full access']]],
        'the modes are those of Codex\'s panel');
      await conv.setOption('mode', 'auto-review');
      eq(keys(sent('thread/settings/update').pop() || {}), [':workspace', 'on-request', 'auto_review', undefined, undefined],
        'Approve for me goes to Codex\'s settings for the conversation, with Codex\'s reviewer of approvals');
      eq([modeOf(conv).value, conv.policy().approvalsReviewer, conv.runsUnasked()], ['auto-review', 'auto_review', false], 'the conversation is in it, and still asks for what the reviewer will not approve');
      conv.dispose();

      const next = await engine.createSession('/w', { model: 'codex/gpt-test' });
      eq(keys(sent('thread/start').pop() || {}), [':workspace', 'on-request', 'auto_review', undefined, undefined], 'a mode picked before the first message is the one the next new conversation starts in');
      await next.send('count');
      await next.setOption('mode', 'full-access');
      eq([keys(sent('thread/settings/update').pop() || {}), next.runsUnasked()], [[':danger-full-access', 'never', 'user', undefined, undefined], true], 'Full access never asks');
      eq(JSON.parse(fs.readFileSync(path.join(storageDir, 'codex-mode.json'), 'utf8')), { mode: 'full-access' }, 'a pick in a conversation already under way is kept too, as Codex\'s composer keeps the mode picked last');
      eq(sent('turn/start').map((x) => x.permissions || x.approvalPolicy || x.sandboxPolicy || null), [null], 'a turn carries no approval settings, which Codex keeps with the conversation');
      id = next.id;

      const turning = await engine.createSession('/w', { model: 'codex/gpt-test' });
      eq(keys(sent('thread/start').pop() || {}).slice(0, 3), [':danger-full-access', 'never', 'user'], 'so the next new conversation starts in it');
      const running = turning.send('wait');
      await until(() => turning.status === 'working');
      await turning.setOption('mode', 'auto-review');
      const turnId = sent('turn/settings/update').pop() || null;
      eq(turnId && [turnId.threadId === turning.id, turnId.approvalsReviewer, typeof turnId.turnId], [true, 'auto_review', 'string'], 'a change of reviewer during a turn reaches that turn too');
      turning.abort();
      await running;
      turning.dispose();
      next.dispose();
    } finally { await engine.dispose(); }

    /* Opened again by another app-server: Codex gives the settings it keeps with the conversation, and none is sent. */
    engine = engineWith({ storageDir });
    try {
      const again = await engine.session(id, { cwd: '/w' });
      eq(keys(sent('thread/resume').pop() || {}), [undefined, undefined, undefined, undefined, undefined], 'opening a conversation again sends no approval settings');
      eq([modeOf(again).value, again.runsUnasked()], ['full-access', true], 'and it is in the mode it ran in');
      const fork = await again.forkThrough(turnIds(await again.history())[0] || '');
      eq(keys(sent('thread/fork').pop() || {}).slice(0, 3), [':danger-full-access', 'never', 'user'], 'a fork takes the mode of the conversation it comes from');
      again.dispose();

      /* One started with a legacy sandbox, which Codex does not keep: it opens read only, under Ask for approval, which
         Codex's menu describes as it always does. */
      const s = JSON.parse(fs.readFileSync(state, 'utf8'));
      s['01a2bbbb-0000-7000-8000-0000000000b1'] = { turns: [], settings: null };
      s['01a2bbbb-0000-7000-8000-0000000000b2'] = { turns: [], settings: { approvalPolicy: 'untrusted', sandbox: { type: 'workspaceWrite', networkAccess: true }, approvalsReviewer: 'user', activePermissionProfile: null } };
      fs.writeFileSync(state, JSON.stringify(s));
      const legacy = await engine.session('01a2bbbb-0000-7000-8000-0000000000b1', { cwd: '/w' });
      const lm = modeOf(legacy);
      eq([lm.value, lm.values.find((v) => v.value === 'ask').description], ['ask', 'Always ask to edit external files and use the internet'], 'it is in Ask for approval, with Codex\'s description of it');
      const before = sent('thread/settings/update').length;
      await legacy.setOption('mode', 'ask');
      eq([sent('thread/settings/update').length - before, legacy.policy().sandbox.type], [1, 'workspaceWrite'], 'and choosing it lets Codex edit the workspace');
      legacy.dispose();
      const custom = await engine.session('01a2bbbb-0000-7000-8000-0000000000b2', { cwd: '/w' });
      const cm = modeOf(custom);
      eq([cm.value, (cm.values.find((v) => v.value === 'custom') || {}).description], ['custom', 'Uses permissions defined in config.toml'],
        'settings of none of the modes are Custom, with Codex\'s description of it');
      const n = sent('thread/settings/update').length;
      await custom.setOption('mode', 'custom');
      eq([sent('thread/settings/update').length - n, custom.runsUnasked()], [0, false], 'which asks nothing of Codex when picked again');
      custom.dispose();
      void fork;
    } finally { await engine.dispose(); }

    /* config.toml says how Codex asks: a new conversation (with no pick kept) leaves it to Codex. */
    engine = engineWith({ storageDir: tmp('codex-modes-mode-none'), env: { FAKE_MODES_CONFIG: JSON.stringify({ approval_policy: 'never', sandbox_mode: 'workspace-write' }) } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      eq(keys(sent('thread/start').pop() || {}).slice(0, 3), [undefined, undefined, undefined], 'with config.toml setting how Codex asks, a new conversation takes config.toml\'s settings');
      conv.dispose();
    } finally { await engine.dispose(); }

    /* An app-server without thread/settings/update gets the mode with each turn. */
    engine = engineWith({ storageDir: tmp('codex-modes-mode-old'), env: { FAKE_MODES_NO_SETTINGS: '1' } });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.setOption('mode', 'full-access');
      await conv.send('count');
      eq(keys(sent('turn/start').pop() || {}).slice(0, 3), [':danger-full-access', 'never', 'user'], 'where Codex cannot keep the mode, the next turn carries it');
      eq(modeOf(conv).value, 'full-access', 'and the conversation is in it');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  /* Two windows that each run their own engine (agentTower.chat.runInBackground off) on one storage folder: the mode and
     the memory switches picked in one are what the other's next new conversation starts with, without a reload. */
  await section('the mode and memory switches picked in another window', async () => {
    const storageDir = tmp('codex-modes-two-windows');
    const keys = (params) => [params.permissions, params.approvalPolicy, params.approvalsReviewer];
    const one = engineWith({ storageDir });
    const two = engineWith({ storageDir });
    try {
      const first = await two.createSession('/w', { model: 'codex/gpt-test' });
      eq(keys(sent('thread/start').pop() || {}), [':workspace', 'on-request', 'user'], 'the second window starts in Ask for approval');
      first.dispose();
      const conv = await one.createSession('/w', { model: 'codex/gpt-test' });
      await conv.setOption('mode', 'full-access');
      await conv.setMemories({ useMemories: false });
      conv.dispose();
      const next = await two.createSession('/w', { model: 'codex/gpt-test' });
      const start = sent('thread/start').pop() || {};
      eq([keys(start), (start.config || {})['memories.use_memories'], (start.config || {})['memories.generate_memories']],
        [[':danger-full-access', 'never', 'user'], false, true], 'the second window\'s next new conversation starts with the mode and the memory switch the first window picked');
      next.dispose();
    } finally { await one.dispose(); await two.dispose(); }
  });

  /* The engine's own folder for the whole machine (ctx.dataDir): what a profile's storage folder held is brought in once,
     and what is picked from then on is kept there, the storage folder left as it was. */
  await section('the engine\'s own folder', async () => {
    const storageDir = tmp('codex-modes-profile-storage');
    const dataDir = path.join(tmp('codex-modes-data'), 'engines', 'codex');
    fs.writeFileSync(path.join(storageDir, 'codex-mode.json'), JSON.stringify({ mode: 'auto-review' }));
    const keys = (params) => [params.permissions, params.approvalPolicy, params.approvalsReviewer];
    const engine = engineWith({ storageDir, dataDir });
    try {
      eq(JSON.parse(fs.readFileSync(path.join(dataDir, 'codex-mode.json'), 'utf8')), { mode: 'auto-review' }, 'the mode a profile\'s storage folder held is brought into the engine\'s own folder as the engine starts');
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      eq(keys(sent('thread/start').pop() || {}), [':workspace', 'on-request', 'auto_review'], 'a new conversation starts in it');
      await conv.setOption('mode', 'full-access');
      conv.dispose();
      eq([JSON.parse(fs.readFileSync(path.join(dataDir, 'codex-mode.json'), 'utf8')), JSON.parse(fs.readFileSync(path.join(storageDir, 'codex-mode.json'), 'utf8'))],
        [{ mode: 'full-access' }, { mode: 'auto-review' }], 'a pick goes to the engine\'s own folder, the storage folder left as it was');
    } finally { await engine.dispose(); }
  });

  await section('plan mode', async () => {
    const collabOf = (conv) => conv.options().find((o) => o.id === 'collaborationMode');
    const mask = (mode) => ({ mode, settings: { model: 'gpt-test', reasoning_effort: 'medium', developer_instructions: null } });
    let engine = engineWith();
    let id = '';
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      id = conv.id;
      const c = collabOf(conv);
      eq(c && [c.value, c.values.map((v) => [v.value, v.name])], ['default', [['plan', 'Plan'], ['default', 'Default']]], 'plan mode is an option, from Codex\'s presets');
      await conv.setOption('collaborationMode', 'plan');
      eq(sent('thread/settings/update').pop(), { threadId: conv.id, collaborationMode: mask('plan') }, 'turning it on goes to the conversation\'s settings at once');
      await conv.send('count');
      const planned = sent('turn/start').pop() || {};
      eq([planned.collaborationMode, 'model' in planned, 'effort' in planned], [mask('plan'), false, false],
        'a turn in plan mode carries the mode with the model and effort picked here, as Codex\'s panel sends it');
      await conv.setOption('collaborationMode', 'default');
      await conv.send('count');
      const after = sent('turn/start').pop() || {};
      eq([after.collaborationMode, after.model], [mask('default'), 'gpt-test'], 'the first turn after it carries the default mode');
      await conv.send('count');
      eq('collaborationMode' in (sent('turn/start').pop() || {}), false, 'and later turns carry none');
      await conv.setOption('collaborationMode', 'plan');
      conv.dispose();
    } finally { await engine.dispose(); }

    engine = engineWith();
    try {
      const again = await engine.session(id, { cwd: '/w' });
      eq(collabOf(again).value, 'plan', 'a conversation opened again is in the mode Codex reports for it');
      const n = sent('turn/start').length;
      await again.implementPlan();
      const go = sent('turn/start').pop() || {};
      eq([sent('turn/start').length - n, go.input[0].text, collabOf(again).value, sent('thread/settings/update').pop().collaborationMode.mode],
        [1, 'Please implement the plan.', 'default', 'default'], 'implementing the plan leaves plan mode and asks Codex to carry it out');
      await again.implementPlan('1. Add the flag.');
      eq((sent('turn/start').pop() || {}).input[0].text, 'PLEASE IMPLEMENT THIS PLAN:\n1. Add the flag.', 'or to carry out the plan as the user changed it');
      eq(['implementPlan', 'forkThrough'].map((k) => again.remoteCalls.includes(k)), [true, true],
        'a window reaches these through the conversation host');
      eq(['forkBefore', 'rewindStage', 'rewindCommit', 'rewindClear'].map((k) => engine.remoteCalls.includes(k)), [true, true, true, true], 'and the engine\'s through its own calls');
      again.dispose();
    } finally { await engine.dispose(); }

    const mapper = require(path.join(dir, 'mapper.js'));
    const replay = mapper.historyEvents({ id: 'th', turns: [{ id: 't1', status: 'completed', items: [{ type: 'plan', id: 'p1', text: '# Dry run\n\n1. Add a flag.\n' }, { type: 'agentMessage', id: 'a1', text: 'Here is the plan.' }] }] });
    const card = replay.find((e) => e.type === 'other' && e.kind === 'plan');
    eq(card && [card.id, card.status, card.text], ['plan:p1', 'done', '# Dry run\n\n1. Add a flag.\n'], 'a proposed plan reaches the page as an other row of kind plan with its markdown');
  });

  await section('the IDE\'s context with a message', async () => {
    /* Beside the client time context each message carries whatever the settings (96u), which is left out here. */
    const engine = engineWith();
    const own = (c) => { if (!c || typeof c !== 'object') return c; const { codex_apps_client_time_context: time, ...rest } = c; void time; return rest; };
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      const ide = '# Context from my IDE setup:\n\n## Active file: src/a.ts\n\n## Open tabs:\n- a.ts: src/a.ts\n';
      eq(conv.attachments().ideContext, true, 'a Codex conversation takes the IDE\'s context with a message');
      await conv.send('count', { ideContext: ide });
      const first = sent('turn/start').pop() || {};
      eq([own(first.additionalContext), (first.input || [])[0].text, evs.find((e) => e.type === 'userMessage').text],
        [{ ide_context: { kind: 'untrusted', name: 'ide_context', value: ide } }, 'count', 'count'],
        'it goes as Codex\'s untrusted context entry ide_context, as Codex\'s panel sends it, and the message stays as written');
      await conv.send('count', { additionalContext: { clock: { kind: 'application', value: 'It is noon.' }, broken: { value: 3 } }, ideContext: '  ' });
      eq(own((sent('turn/start').pop() || {}).additionalContext), { clock: { kind: 'application', value: 'It is noon.' } }, 'entries of Codex\'s own shape pass as they are, others are left out');
      await conv.send('count');
      eq(Object.keys((sent('turn/start').pop() || {}).additionalContext || {}), ['codex_apps_client_time_context'], 'a message without context of its own gives Codex the client time context alone');
      await conv.send('count', { additionalContext: {} });
      eq(own((sent('turn/start').pop() || {}).additionalContext), {}, 'and an empty set clears the rest');
      const running = conv.send('wait');
      await until(() => conv.status === 'working');
      /* It ends with the turn it went into. */
      const steered = conv.send('more', { ideContext: ide, followUp: 'steer' });
      await until(() => sent('turn/steer').length > 0);
      eq(own((sent('turn/steer').pop() || {}).additionalContext), { ide_context: { kind: 'untrusted', name: 'ide_context', value: ide } }, 'a message that goes into a running turn carries it too');
      conv.abort();
      await Promise.all([running, steered]);
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('forking from a turn and rewinding', async () => {
    const engine = engineWith();
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = watch(conv);
      await conv.send('count');
      await conv.send('count');
      const [a, b] = turnIds(evs);
      const one = await conv.forkThrough(a);
      const asked = sent('thread/fork').pop() || {};
      eq([asked.threadId, asked.lastTurnId, asked.beforeTurnId, asked.excludeTurns, asked.cwd], [conv.id, a, undefined, true, '/w'],
        'branching from a reply forks the conversation through that reply\'s turn, as Codex\'s panel does');
      /* Its first message named the conversation "count", as Codex's page names one (first-title.js). */
      eq([turnsOf(one.id), one.title, one.cwd], [[a], 'count (2)', '/w'], 'the new conversation has the turns up to that one, and is named as Codex\'s panel names a fork');
      const two = await conv.forkThrough(b);
      eq([turnsOf(two.id), two.title], [[a, b], 'count (3)'], 'a second fork takes the number after the highest of the family');
      eq(sent('thread/name/set').map((x) => x.name), ['count', 'count (2)', 'count (3)'], 'Codex keeps the names');

      const before = await engine.forkBefore(conv.id, `u-${b}`);
      const last = sent('thread/fork').pop() || {};
      eq([last.beforeTurnId, last.lastTurnId, turnsOf(before.id), before.title], [b, undefined, [a], 'count (4)'],
        'forking before a user message leaves out that message\'s turn and the later ones');
      eq(await refusal(engine.forkBefore(conv.id, 'u-none')), 'Codex has no turn that begins with that message.', 'a message Codex has no turn for is refused');

      eq(await engine.rewindStage(conv.id, `u-${b}`), { messageId: `u-${b}`, tracked: false, files: [] },
        'rewinding to before a message leaves the files as they are, as Codex does, and says so');
      eq(sent('thread/revert').length, 0, 'staging asks Codex nothing');
      await engine.rewindClear(conv.id);
      eq(await refusal(engine.rewindCommit(conv.id)), 'No rewind is staged for this conversation.', 'a cleared rewind cannot be committed');
      await engine.rewindStage(conv.id, `u-${b}`);
      await engine.rewindCommit(conv.id);
      eq([sent('thread/revert').pop(), turnsOf(conv.id)], [{ threadId: conv.id, beforeTurnId: b }, [a]], 'committing drops that message\'s turn and the later ones from the history');
      eq([engine.canForkBefore(), engine.canRewind()], [true, true], 'the engine says it can do both');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('the title of a fork', async () => {
    const { forkTitle } = require(path.join(dir, 'branching.js'));
    eq([forkTitle('Fix the parser'), forkTitle('Fix the parser (2)'), forkTitle('Fix the parser', ['Fix the parser (5)', 'Other (9)']), forkTitle(''), forkTitle('x'.repeat(70)).length,
      forkTitle('x'.repeat(70)).endsWith('… (2)')],
    ['Fix the parser (2)', 'Fix the parser (3)', 'Fix the parser (6)', '', 60, true],
    'a fork is "<title> (n)", n from 2 and after the highest of its family, at most 60 characters');
  });
};
