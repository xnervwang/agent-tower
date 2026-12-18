// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What a Codex conversation's chat page gets beyond its messages (src/engines/codex/page-info.js and the mapper): a
 * Stop hook's prompt marked as one, the figures behind the context meter, compacting from the meter, the rows of the
 * information box, and a replayed turn's model, effort and context share read from the rollout.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  const mapper = require(path.join(dir, 'mapper.js'));
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'page.js');
  const section = async (name, fn) => { try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); } };
  const until = async (fn) => { for (let i = 0; i < 300 && !fn(); i++) await wait(10); return fn(); };
  /* Codex compacts at 90% of the full window, and reports 95% of that window. */
  const line = (window) => Math.floor(window * 0.9 / 0.95 + 1e-6);

  await section('the live mapper', async () => {
    const got = [];
    const m = mapper.createLiveMapper((ev) => got.push(ev), { now: () => 5 });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't1' } });
    const hook = { type: 'hookPrompt', id: 'hp', fragments: [{ hookRunId: 'r', text: 'Rows are open.' }, { hookRunId: 'r', text: 'Carry on.' }] };
    m.handle('item/started', { threadId: 'th', item: hook, startedAtMs: 7 });
    m.handle('item/completed', { threadId: 'th', item: hook, completedAtMs: 8 });
    eq(got.filter((e) => e.type === 'userMessage'), [{ type: 'userMessage', text: 'Rows are open.\nCarry on.', at: 7, synthetic: true, hook: true }],
      'a Stop hook\'s prompt is one message for the model, marked as a hook\'s, however many of its item\'s events arrive');

    got.length = 0;
    m.handle('thread/tokenUsage/updated', { threadId: 'th', tokenUsage: { modelContextWindow: 828400,
      total: { totalTokens: 44343, inputTokens: 44303, cachedInputTokens: 21991, cacheWriteInputTokens: 22308, outputTokens: 40, reasoningOutputTokens: 30 },
      last: { totalTokens: 22029, inputTokens: 21993, cachedInputTokens: 0, cacheWriteInputTokens: 21991, outputTokens: 36, reasoningOutputTokens: 30 } } });
    const u = got[0] || {};
    eq([u.contextUsed, u.contextWindow, u.reasoning, u.totals, u.compactAt, u.compactSource],
      [21993, 828400, 30, { input: 44303, cacheRead: 21991, cacheWrite: 22308, output: 40, reasoning: 30, total: 44343 }, 784800, 'window'],
      'usage carries the last call\'s reasoning, the conversation\'s totals, and where Codex compacts: 90% of the full window, of which it reports 95%');

    got.length = 0;
    m.handle('item/started', { threadId: 'th', item: { type: 'contextCompaction', id: 'cc' } });
    m.handle('thread/tokenUsage/updated', { threadId: 'th', tokenUsage: { modelContextWindow: 828400,
      total: { totalTokens: 44343, inputTokens: 44303, cachedInputTokens: 21991, cacheWriteInputTokens: 22308, outputTokens: 40, reasoningOutputTokens: 30 },
      last: { totalTokens: 21994, inputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0, outputTokens: 0, reasoningOutputTokens: 0 } } });
    m.handle('item/completed', { threadId: 'th', item: { type: 'contextCompaction', id: 'cc' } });
    m.handle('thread/compacted', { threadId: 'th', turnId: 't1' });
    eq(got.map((e) => (e.type === 'usage' ? ['usage', e.contextUsed] : [e.type, e.status])), [['compaction', 'running'], ['usage', 21994], ['compaction', 'completed']],
      'after a compaction, whose count has no input, the context in use is the compacted total, and Codex\'s older notice of the same compaction adds no second one');
    got.length = 0;
    m.handle('turn/completed', { threadId: 'th', turn: { id: 't1', status: 'completed' } });
    m.handle('turn/started', { threadId: 'th', turn: { id: 't2' } });
    m.handle('thread/compacted', { threadId: 'th', turnId: 't2' });
    eq(got.filter((e) => e.type === 'compaction').map((e) => e.status), ['completed'], 'a build that only sends the older notice still shows the compaction');

    /* A compaction the conversation asked for is the user's, which the page names as such; one Codex began is automatic. */
    let asked = 1;
    const told = [];
    const own = mapper.createLiveMapper((ev) => told.push(ev), { now: () => 5, compactionAsked: () => (asked > 0 ? (asked--, true) : false) });
    own.handle('item/started', { threadId: 'th', item: { type: 'contextCompaction', id: 'm1' } });
    own.handle('item/completed', { threadId: 'th', item: { type: 'contextCompaction', id: 'm1' } });
    own.handle('item/started', { threadId: 'th', item: { type: 'contextCompaction', id: 'a1' } });
    own.handle('item/completed', { threadId: 'th', item: { type: 'contextCompaction', id: 'a1' } });
    asked = 1;
    own.handle('turn/started', { threadId: 'th', turn: { id: 't9' } });
    own.handle('thread/compacted', { threadId: 'th', turnId: 't9' });
    eq(told.filter((e) => e.type === 'compaction').map((e) => [e.id || '', e.status, e.trigger]),
      [['m1', 'running', 'manual'], ['m1', 'completed', 'manual'], ['a1', 'running', 'auto'], ['a1', 'completed', 'auto'], ['', 'completed', 'manual']],
      'a compaction the conversation asked for says manual on its start and end, one Codex began says auto, and so does the older notice');
  });

  await section('the replay', async () => {
    const rollout = path.join(tmp('codex-page-rollout'), 'rollout.jsonl');
    const row = (type, payload) => JSON.stringify({ timestamp: '2026-12-01T10:00:00.000Z', type, payload });
    const count = (input, total, window, reasoning = 0) => row('event_msg', { type: 'token_count', info: {
      last_token_usage: { input_tokens: input, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 3, reasoning_output_tokens: reasoning, total_tokens: total },
      total_token_usage: { input_tokens: input * 2, cached_input_tokens: 5, cache_write_input_tokens: 0, output_tokens: 6, reasoning_output_tokens: reasoning, total_tokens: input * 2 + 6 },
      model_context_window: window } });
    fs.writeFileSync(rollout, [
      row('session_meta', { id: 'x' }),
      row('event_msg', { type: 'task_started', turn_id: 'ta' }),
      row('turn_context', { turn_id: 'ta', model: 'gpt-old', effort: 'low', cwd: '/w' }),
      row('response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'First' }] }),
      count(1000, 1003, 400000),
      count(2000, 2003, 400000, 2),
      row('event_msg', { type: 'task_complete', turn_id: 'ta', duration_ms: 900 }),
      row('event_msg', { type: 'task_started', turn_id: 'tb' }),
      row('turn_context', { turn_id: 'tb', model: 'gpt-new', effort: 'high', cwd: '/w' }),
      '{"type":"event_msg","payload":{"type":"token_count"', // a line Codex was still writing
    ].join('\n') + '\n');
    const replay = mapper.historyEvents({ id: 'th-replay', path: rollout, turns: [
      { id: 'ta', status: 'completed', startedAt: 1797000000, completedAt: 1797000010, items: [
        { type: 'userMessage', id: 'u1', content: [{ type: 'text', text: 'First' }] },
        { type: 'hookPrompt', id: 'hp', fragments: [{ hookRunId: 'r', text: 'Keep going.' }] },
        { type: 'agentMessage', id: 'a1', text: 'Done.' }] },
      { id: 'tb', status: 'completed', startedAt: 1797000020, completedAt: 1797000030, items: [{ type: 'agentMessage', id: 'a2', text: 'Again.' }] },
      { id: 'tc', status: 'completed', startedAt: 1797000040, completedAt: 1797000050, items: [] }] });
    const starts = replay.filter((e) => e.type === 'turnStart').map((e) => [e.turnId, e.modelId || '', e.effort || '']);
    eq(starts, [['ta', 'codex/gpt-old', 'low'], ['tb', 'codex/gpt-new', 'high'], ['tc', '', '']],
      'a replayed turn names the model and effort its rollout records for it, and one the rollout does not know names none');
    const kinds = replay.map((e) => (e.type === 'usage' ? `usage:${e.contextUsed}` : e.type));
    eq(kinds, ['turnStart', 'userMessage', 'userMessage', 'text', 'usage:2000', 'turnEnd', 'turnStart', 'text', 'turnEnd', 'turnStart', 'turnEnd'],
      'each replayed turn that made a model call ends with the usage of its last call, so its reply shows its context share');
    const u = replay.find((e) => e.type === 'usage');
    eq([u.contextWindow, u.reasoning, u.totals.input, u.compactAt], [400000, 2, 4000, line(400000)], 'the replayed usage has the window, the reasoning, the totals and the compaction point');
    eq(replay.filter((e) => e.type === 'userMessage').map((e) => [e.text, e.synthetic === true, e.hook === true]), [['First', false, false], ['Keep going.', true, true]],
      'a replayed Stop hook prompt is marked as one');
    const plain = mapper.historyEvents({ id: 'th-none', path: path.join(tmp('codex-page-gone'), 'gone.jsonl'), turns: [{ id: 'ta', status: 'completed', items: [] }] });
    eq(plain.map((e) => [e.type, e.modelId || '']), [['turnStart', ''], ['turnEnd', '']], 'a thread whose rollout is gone replays as before');

    /* Codex keeps no time on a stored item. Its replies then take the times the rollout wrote them at, in order, when
       the turn has as many of them there as it has replies without a time. */
    const timed = path.join(tmp('codex-page-reply-times'), 'rollout.jsonl');
    const at = (when, type, payload) => JSON.stringify({ timestamp: when, type, payload });
    const said = (when, text) => at(when, 'response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] });
    fs.writeFileSync(timed, [
      at('2026-12-01T10:00:00.000Z', 'event_msg', { type: 'task_started', turn_id: 'ra' }),
      at('2026-12-01T10:00:00.500Z', 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Hi' }] }),
      said('2026-12-01T10:00:03.000Z', 'Looking.'),
      said('2026-12-01T10:00:09.000Z', 'Done.'),
      at('2026-12-01T10:01:00.000Z', 'event_msg', { type: 'task_started', turn_id: 'rb' }),
      said('2026-12-01T10:01:02.000Z', 'One.'),
      said('2026-12-01T10:01:04.000Z', 'Two.'),
      at('2026-12-01T10:02:00.000Z', 'event_msg', { type: 'task_started', turn_id: 'rc' }),
      said('2026-12-01T10:02:05.000Z', 'Own.'),
    ].join('\n') + '\n');
    const replies = mapper.historyEvents({ id: 'th-times', path: timed, turns: [
      { id: 'ra', status: 'completed', startedAt: 1796032800, items: [{ type: 'userMessage', id: 'u', content: [{ type: 'text', text: 'Hi' }] },
        { type: 'agentMessage', id: 'r1', text: 'Looking.' }, { type: 'agentMessage', id: 'r2', text: 'Done.' }] },
      { id: 'rb', status: 'completed', items: [{ type: 'agentMessage', id: 'r3', text: 'Two.' }] },
      { id: 'rc', status: 'completed', items: [{ type: 'agentMessage', id: 'r4', text: 'Own.', startedAtMs: 1796032925123 }] }] }).filter((e) => e.type === 'text');
    eq(replies.map((e) => [e.delta, e.at]), [['Looking.', Date.parse('2026-12-01T10:00:03.000Z')], ['Done.', Date.parse('2026-12-01T10:00:09.000Z')],
      ['Two.', 0], ['Own.', 1796032925123]],
      'a replayed reply has the time its rollout wrote it at; a turn whose counts differ has none; one with a time of its own keeps it');
  });

  await section('the information box keeps to its own engine', async () => {
    const { withModelChoice } = require(path.join(root, 'chat', 'src', 'host', 'model-choice.js'));
    const inner = { on: () => () => {}, info: async () => [{ label: 'Rollout', value: '/r' }], compact: async () => 'asked' };
    const facade = withModelChoice(inner, { needsChoice: false, choose: async () => null, tell: () => {} });
    const bare = withModelChoice({ on: () => () => {} }, { needsChoice: false, choose: async () => null, tell: () => {} });
    eq([await facade.info(), await facade.compact(), typeof bare.info, typeof bare.compact], [[{ label: 'Rollout', value: '/r' }], 'asked', 'undefined', 'undefined'],
      'the chat host\'s wrapper passes info() and compact() through when the engine\'s conversation has them, and has none otherwise');
  });

  /* ── against the stand-in ── */
  const { createEngine } = require(path.join(dir, 'index.js'));
  const features = require(path.join(dir, 'features.js'));
  const account = { create: () => ({ engine: { accountInfo: () => ({ rows: [{ label: 'Sign-in', value: 'ChatGPT' }, { label: 'Email', value: 'someone@example.com' }, { label: 'Tokens today', value: '5' }] }) } }) };
  const log = path.join(tmp('codex-page-fake'), 'requests.jsonl');
  const requests = () => readJsonLines(log);
  const rollout = path.join(tmp('codex-page-thread'), 'rollout-1.jsonl');
  const row = (type, payload) => JSON.stringify({ timestamp: '2026-12-01T10:00:00.000Z', type, payload });
  /* Every thread the stand-in reads names this one file as its rollout; each part below writes what it needs there. */
  fs.writeFileSync(rollout, `${row('session_meta', { id: 'x' })}\n`);
  const earlier = [
    row('event_msg', { type: 'task_started', turn_id: 't0' }),
    row('turn_context', { turn_id: 't0', model: 'gpt-old', effort: 'low' }),
    row('event_msg', { type: 'token_count', info: { model_context_window: 400000,
      last_token_usage: { input_tokens: 3000, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 10, reasoning_output_tokens: 4, total_tokens: 3010 },
      total_token_usage: { input_tokens: 3000, cached_input_tokens: 0, cache_write_input_tokens: 0, output_tokens: 10, reasoning_output_tokens: 4, total_tokens: 3010 } } }),
    row('event_msg', { type: 'task_complete', turn_id: 't0' }),
  ].join('\n') + '\n';
  features.push(account);
  const engine = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_CODEX_PAGE_ROLLOUT: rollout, FAKE_CODEX_PAGE_LIMIT: '1000' } }], env: process.env });
  try {
    await section('compacting', async () => {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const events = [];
      conv.on((ev) => events.push(ev));
      eq(typeof conv.compact, 'function', 'a Codex conversation can be compacted from the page');
      await conv.send('hello');
      events.length = 0;
      await conv.compact();
      await until(() => events.some((e) => e.type === 'turnEnd'));
      const asked = requests().filter((r) => r.method === 'thread/compact/start');
      eq([asked.length, asked[0] && asked[0].params.threadId === conv.id], [1, true], 'compacting asks Codex to compact this conversation now');
      /* pending.js's list after each turn is left out, and so are the commands a turn changes (96u-codex-thread): they
         are not part of the compaction. */
      eq(events.filter((e) => e.type !== 'pending' && e.type !== 'commands').map((e) => (e.type === 'compaction' ? `compaction:${e.status}` : e.type === 'usage' ? `usage:${e.contextUsed}` : e.type)),
        ['turnStart', 'compaction:running', 'usage:60', 'compaction:completed', 'turnEnd'], 'its progress comes as Codex\'s compaction turn, which leaves the compacted context in use');
      eq(events.filter((e) => e.type === 'compaction').map((e) => e.trigger), ['manual', 'manual'], 'and it is one the user asked for, which the page says as Context compacted');

      const running = conv.send('wait');
      await until(() => conv.status === 'working');
      let refused = null;
      try { await conv.compact(); } catch (e) { refused = e; }
      eq([refused && refused.message, requests().filter((r) => r.method === 'thread/compact/start').length], ['Compact is disabled while a chat is in progress', 1],
        'while a turn runs it is refused, since Codex would end that turn to compact');
      conv.abort();
      await running;
      conv.dispose();
    });

    await section('the information box', async () => {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const first = await conv.info();
      await conv.send('hello');
      const rows = await conv.info();
      const value = (label) => (rows.find((r) => r.label === label) || {}).value;
      eq([value('Process'), value('Rollout'), value('On disk'), value('Model'), value('Account')],
        [String(conv._server.pid), rollout, `${fs.statSync(rollout).size} B`, 'gpt-test medium', 'ChatGPT, someone@example.com'],
        'the box names this window\'s app-server process, the rollout and its size, the model and effort, and the account the account part gives');
      eq([value('Context'), value('Tokens')], ['120 of 400,000 (0%)', '150 (120 in, 30 out, 100 cached, 5 reasoning)'],
        'with the context in use and the conversation\'s tokens, as Codex\'s own page lists them');
      eq([first.map((r) => r.label).includes('Context'), first.map((r) => r.label).includes('Model')], [false, true], 'before any reply the box has no context row yet');
      conv.dispose();
    });

    await section('a Stop hook keeps Codex going', async () => {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const events = [];
      conv.on((ev) => events.push(ev));
      await conv.send('hook');
      eq(events.filter((e) => e.type === 'userMessage' || e.type === 'text').map((e) => [e.type, e.text || e.delta, e.hook === true]),
        [['userMessage', 'hook', false], ['text', 'First go.', false], ['userMessage', 'The plan still has open rows.\nCarry on.', true], ['text', 'Carried on.', false]],
        'the prompt a Stop hook gives Codex in the middle of a turn reaches the page once, between the replies, marked as a hook\'s');
      conv.dispose();
    });

    await section('a conversation opened again', async () => {
      fs.writeFileSync(rollout, earlier);
      const conv = await engine.session('01a2dddd-0000-7000-8000-0000000000c1', { cwd: '/w' });
      /* The compaction point a replay gives takes config.toml's limit once it has been read for the conversation's
         folder, which info() waits for. */
      await conv.info();
      const replay = await conv.history();
      const start = replay.find((e) => e.type === 'turnStart');
      const usage = replay.find((e) => e.type === 'usage');
      eq([start && start.modelId, start && start.effort, usage && usage.contextUsed, usage && usage.compactAt], ['codex/gpt-old', 'low', 3000, 1000],
        'its replayed turn has the model, effort and context its rollout records, and the compaction point config.toml sets');
      const rows = await conv.info();
      eq((rows.find((r) => r.label === 'Context') || {}).value, '3,000 of 400,000 (1%)', 'and before a new turn the box takes the context from the rollout');
      conv.dispose();
    });
  } finally {
    await engine.dispose();
    features.splice(features.indexOf(account), 1);
  }

  /* A model Codex does not list has no effort among the conversation's options; the page shows the one Codex gives. */
  const modeLog = path.join(tmp('codex-page-mode-log'), 'requests.jsonl');
  const starts = () => readJsonLines(modeLog).filter((r) => r.method === 'thread/start');
  const efforts = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_PAGE_ROLLOUT: rollout, FAKE_CODEX_PAGE_EFFORT: 'ultra', FAKE_CODEX_LOG: modeLog } }], env: process.env, storageDir: tmp('codex-page-mode') });
  try {
    await section('the effort Codex gives a model it does not list', async () => {
      const conv = await efforts.createSession('/w', { model: 'codex/gpt-unlisted' });
      const events = [];
      conv.on((ev) => events.push(ev));
      eq([(conv.options() || []).some((o) => o.id === 'effort'), await conv.givenEffort()], [false, 'ultra'],
        'its options have no effort, and givenEffort() is the one Codex reports for the thread');
      await conv.setOption('effort', 'low');
      await until(() => events.filter((e) => e.type === 'options').length >= 2);
      eq([events.filter((e) => e.type === 'options').length >= 2, await conv.givenEffort()], [true, 'low'],
        'an effort picked here is what Codex tells back, and the conversation sends its options again for a page to read it');
      await conv.send('hello');
      eq((events.find((e) => e.type === 'turnStart') || {}).effort, 'low', 'its turns go with that effort');
      conv.dispose();
      const none = await efforts.createSession('/none', { model: 'codex/gpt-unlisted' });
      eq(await none.givenEffort(), 'medium', 'a new conversation whose thread has no effort from Codex runs at the default effort of Codex\'s default model, as Codex\'s composer starts it');
      none.dispose();
    });

    await section('Codex\'s default model and the model a new conversation runs', async () => {
      eq(await efforts.defaultChoice(), { model: 'gpt-test', effort: 'medium' }, 'the model model/list marks as its default, at its default effort');
      const r = await efforts.newConversationModel({ cwd: '/w' });
      eq([r.model, r.effort, r.def], ['codex/gpt-test', 'medium', { model: 'gpt-test', effort: 'medium' }], 'with none named and none in config.toml, the default at its effort');
      eq(r.models.map((m) => [m.id, m.name, m.efforts.join(','), m.defaultEffort]), [['codex/gpt-test', 'GPT Test', 'low,medium,high', 'medium'],
        ['codex/gpt-other', 'GPT Other', '', 'low'], ['codex/gpt-mini', 'GPT Mini', 'low,medium', 'low']], 'the models Codex lists with their efforts');
      const named = await efforts.newConversationModel({ cwd: '/w', model: 'codex/gpt-mini' });
      eq([named.model, named.effort], ['codex/gpt-mini', 'low'], 'the setting\'s model at its own default effort');
    });

    await section('the mode a new conversation starts with', async () => {
      const modeOf = (c) => ((c.options() || []).find((o) => o.id === 'mode') || {}).value;
      /* The approval settings thread/start asked for: Ask for approval's ask on request, Full access's never. */
      const asked = () => { const s = starts(); return s.length ? s[s.length - 1].params.approvalPolicy : null; };
      const first = await efforts.newConversationMode({ cwd: '/w' });
      eq([first.mode, first.modes.map((m) => m.value)], ['ask', ['ask', 'auto-review', 'full-access']], 'with none picked and none in config.toml, Ask for approval');
      const c = await efforts.createSession('/w', { model: 'codex/gpt-test' });
      eq([modeOf(c), asked()], ['ask', 'on-request'], 'which is the mode a new conversation starts with');
      await c.setOption('mode', 'full-access');
      c.dispose();
      const kept = await efforts.newConversationMode({ cwd: '/w' });
      const next = await efforts.createSession('/w', { model: 'codex/gpt-test' });
      eq([kept.mode, asked()], ['full-access', 'never'], 'a mode picked before the first message is the next new conversation\'s, here as in the engine');
      next.dispose();
    });
  } finally {
    await efforts.dispose();
  }
  const configured = createEngine({ channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_PAGE_APPROVAL: 'on-failure' } }], env: process.env, storageDir: tmp('codex-page-mode-config') });
  try {
    await section('config.toml says how Codex asks', async () => {
      const r = await configured.newConversationMode({ cwd: '/w' });
      eq([r.mode, r.modes.map((m) => m.value)], ['custom', ['ask', 'auto-review', 'full-access', 'custom']], 'a new conversation then has config.toml\'s own, Custom');
    });
  } finally {
    await configured.dispose();
  }
};
