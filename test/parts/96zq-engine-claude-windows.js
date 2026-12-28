// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The context window and the model a Claude Code conversation's replies name when no turn of that model ran here: the
 * window the program reports in its get_usage answer once it starts, which the newest replayed reply gets then and
 * every replay after; a million for the [1m] model the conversation runs on; and the [1m] mark of that model on the
 * replies of a replay, as on the turns that run (history.js withMillionMark, conversation.js). With a stand-in program
 * of the check's own that names models as Claude Code does on Bedrock, and made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in: --model, else the `model` of the user's settings, else claude-fake-1, as the [1m] mark leaves it out of
 * every name it gives (init, get_settings' applied, the transcript), the settings' own name in get_settings' effective.
 * get_usage names the models the session used, those of FAKE_USED and the one a turn here ran, each with a window of
 * FAKE_WINDOW. A message is answered with one reply, written to the transcript FAKE_TRANSCRIPT as Claude Code writes it.
 * Its model list is Default and the entries of FAKE_MODELS (JSON), none with a window, as Claude Code's list has none;
 * Default resolves to the model it runs with no --model, as Claude Code's Default names its own default whatever model
 * it was started on.
 */
function windowsProgram() {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id');
  let settings = '';
  try { settings = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf8')).model || ''; } catch (_) { settings = ''; }
  const named = opt('--model') || settings || 'claude-fake-1';
  const model = named.replace(/\[1m\]$/i, '');
  const served = model.replace(/^.*?(?=claude-)/, '');
  const WINDOW = Number(process.env.FAKE_WINDOW) || 1000000;
  const used = new Set(String(process.env.FAKE_USED || '').split(',').filter(Boolean));
  let listed = [];
  try { listed = JSON.parse(process.env.FAKE_MODELS || '[]'); } catch (_) { listed = []; }
  let seq = 0, cost = 0;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const uuid = () => `00000000-0000-4000-9000-${String(++seq).padStart(12, '0')}`;
  const base = () => ({ session_id: sessionId, uuid: uuid() });
  const write = (o) => { if (process.env.FAKE_TRANSCRIPT) fs.appendFileSync(process.env.FAKE_TRANSCRIPT, JSON.stringify({ isSidechain: false, cwd: process.cwd(), sessionId, timestamp: new Date().toISOString(), ...o }) + '\n'); };
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 150000, cache_creation_input_tokens: 100 };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      ok({ commands: [], models: [{ value: 'default', resolvedModel: (settings || 'claude-fake-1').replace(/\[1m\]$/i, ''), displayName: 'Default', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }, ...listed],
        current_permission_mode: 'default', account: { apiProvider: 'bedrock' }, claude_code_version: '2.1.346', pid: process.pid });
    } else if (req.subtype === 'get_settings') {
      ok({ effective: settings ? { model: settings } : {}, sources: [], applied: { model, effort: 'medium' } });
    } else if (req.subtype === 'get_usage') {
      const modelUsage = {};
      for (const n of used) modelUsage[n] = { inputTokens: 10, outputTokens: 20, costUSD: 0.001, contextWindow: WINDOW, maxOutputTokens: 128000 };
      ok({ session: { total_cost_usd: cost, total_api_duration_ms: 10, total_duration_ms: 10, total_lines_added: 0, total_lines_removed: 0, model_usage: modelUsage } });
    } else out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Unsupported: ${req.subtype}` } });
  };
  const turn = (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: ['Bash'], cwd: process.cwd(), ...base() });
    out({ type: 'user', message: m.message, parent_tool_use_id: null, ...base(), uuid: m.uuid, isReplay: true });
    write({ type: 'user', uuid: m.uuid, message: m.message });
    const reply = uuid();
    const msg = { model: served, id: `msg_${seq}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: `echo: ${text}` }], usage, stop_reason: 'end_turn' };
    const stream = (event) => out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msg.id, ...base() });
    stream({ type: 'message_start', message: { model: served, id: msg.id, role: 'assistant', content: [], usage } });
    out({ type: 'assistant', message: msg, parent_tool_use_id: null, session_id: sessionId, uuid: reply });
    stream({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage });
    stream({ type: 'message_stop' });
    write({ type: 'assistant', uuid: reply, requestedModel: model, message: msg });
    used.add(model);
    cost = Math.round((cost + 0.01) * 1e6) / 1e6;
    write({ type: 'cost-state', totalCostUSD: cost, modelUsage: { [model]: { inputTokens: 10, outputTokens: 20, cacheReadInputTokens: 150000, cacheCreationInputTokens: 100, costUSD: cost } } });
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: cost, usage,
      modelUsage: { [model]: { contextWindow: WINDOW, maxOutputTokens: 128000, costUSD: cost } }, num_turns: 1, result: '', ...base() });
  };
  let buf = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i); buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      if (m.type === 'control_request') onControl(m);
      else if (m.type === 'user') turn(m);
    }
  });
  process.stdin.on('end', () => process.exit(0));
}

module.exports = async ({ eq, tmp, root, wait }) => {
  const H = require(path.join(root, 'src', 'engines', 'claude', 'history.js'));
  const C = require(path.join(root, 'src', 'engines', 'claude', 'conversation.js'));
  const RF = require(path.join(root, 'src', 'engines', 'claude', 'reply-figures.js'));
  const VM = require(path.join(root, 'chat', 'src', 'ui', 'view-model.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7a7a-4b7b-8c7c-${String(n).padStart(12, '0')}`;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const until = async (test, ms, what) => { const end = Date.now() + ms; while (!test()) { if (Date.now() > end) throw new Error(`${what} did not come`); await wait(50); } };
  /* What the chat page writes under each reply, in order, with the time it took left out. */
  const tails = (evs) => VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...evs], null, () => Date.parse('2026-12-14T12:00:00.000Z')).items
    .filter((it) => it.kind === 'figures').map((it) => it.text.replace(/^\d+s · /, ''));
  const models = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => e.modelId || '');

  /* ---------- the [1m] mark and the settings' model ---------- */
  {
    const m = H.withMillionMark;
    eq([m('claude-opus-5-5', 'global.anthropic.claude-opus-5-5[1m]'), m('claude-opus-5-5', 'global.anthropic.claude-opus-5-5'),
      m('claude-sonnet-5-5', 'global.anthropic.claude-opus-5-5[1m]'), m('claude-opus-4-6', 'us.anthropic.claude-opus-4-6-v1[1m]'),
      m('claude-opus-5-5[1m]', 'claude-opus-5-5[1m]'), m('', 'claude-opus-5-5[1m]'), m('claude-opus-5-5', '')],
    ['claude-opus-5-5[1m]', 'claude-opus-5-5', 'claude-sonnet-5-5', 'claude-opus-4-6[1m]', 'claude-opus-5-5[1m]', '', 'claude-opus-5-5'],
    'a model gets the [1m] mark of the model the conversation runs on when it is that model, its provider and version apart; another model, or a pick with no mark, leaves it as it is');
    const cwd = tmp('windows-settings-cwd');
    const home = tmp('windows-settings-home');
    fs.writeFileSync(path.join(home, 'settings.json'), JSON.stringify({ model: 'global.anthropic.claude-opus-5-5[1m]' }));
    const user = C.settingsModel(cwd, home);
    fs.mkdirSync(path.join(cwd, '.claude'), { recursive: true });
    fs.writeFileSync(path.join(cwd, '.claude', 'settings.json'), JSON.stringify({ model: 'claude-project-1' }));
    const project = C.settingsModel(cwd, home);
    fs.writeFileSync(path.join(cwd, '.claude', 'settings.local.json'), JSON.stringify({ permissions: {} }));
    eq([user, project, C.settingsModel(cwd, home), C.settingsModel('', home), C.settingsModel(cwd, home, { ANTHROPIC_MODEL: 'claude-env-1' }), C.settingsModel('', tmp('windows-none'))],
      ['global.anthropic.claude-opus-5-5[1m]', 'claude-project-1', 'claude-project-1', 'global.anthropic.claude-opus-5-5[1m]', 'claude-env-1', ''],
      'the settings\' model: the project\'s over the user\'s, a file that names none passed over, ANTHROPIC_MODEL over them all');
  }

  /* ---------- the newest reply kept with its cost alone ---------- */
  {
    const dir = tmp('windows-kept');
    const SID = ID(50);
    let t0 = Date.parse('2026-12-14T09:00:00.000Z');
    const line = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: SID, timestamp: new Date(t0 += 1000).toISOString(), ...o });
    const use = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100 };
    const file = path.join(dir, `${SID}.jsonl`);
    fs.writeFileSync(file, [line({ type: 'user', uuid: ID(51), message: { role: 'user', content: [{ type: 'text', text: 'One' }] } }),
      line({ type: 'assistant', uuid: ID(52), message: { id: 'msg_52', role: 'assistant', model: 'claude-fake-9', content: [{ type: 'text', text: 'ok' }], usage: use, stop_reason: 'end_turn' } }),
      line({ type: 'cost-state', totalCostUSD: 0.004, modelUsage: { 'claude-fake-9': { inputTokens: 1000, costUSD: 0.002 } } })].join('\n') + '\n');
    const handed = [];
    const costOnly = new Map([[ID(52), { contextUsed: null, contextWindow: null, costUsd: 0.004, turnCostUsd: 0.001 }]]);
    await H.historyOf(file, { figures: costOnly, onNewest: (f) => handed.push(f) });
    const full = new Map([[ID(52), { contextUsed: 1130, contextWindow: 1000000, costUsd: 0.004, turnCostUsd: 0.001 }]]);
    await H.historyOf(file, { figures: full, onNewest: (f) => handed.push(f) });
    const shown = await H.historyOf(file, { figures: costOnly });
    eq([handed, shown.filter((e) => e.type === 'usage' && e.contextUsed > 0).map((e) => e.contextUsed)], [[], [1130]],
      'the newest reply kept with its cost alone is not handed over again, though it shows its context while it is the newest');
  }

  /* ---------- a conversation a terminal ran, opened here ---------- */
  const fakeDir = tmp('windows-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${windowsProgram.toString()})();\n`);
  let at = Date.parse('2026-12-14T10:00:00.000Z');
  /* Two turns of global.anthropic.claude-fake-9, a model no turn here ran, each 150130 tokens of context: 15% of a
     window of a million, 75% of one of 200,000. */
  const terminal = (config, sid, cwd) => {
    const tx = path.join(config, 'projects', 'p', `${sid}.jsonl`);
    fs.mkdirSync(path.dirname(tx), { recursive: true });
    const line = (o) => JSON.stringify({ isSidechain: false, cwd, sessionId: sid, timestamp: new Date(at += 1000).toISOString(), ...o });
    const use = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 150000, cache_creation_input_tokens: 100 };
    const ask = (uuid, text) => line({ type: 'user', uuid, message: { role: 'user', content: [{ type: 'text', text }] } });
    const answer = (uuid, text) => line({ type: 'assistant', uuid, requestedModel: 'global.anthropic.claude-fake-9',
      message: { id: `msg_${uuid.slice(-4)}`, role: 'assistant', model: 'claude-fake-9', content: [{ type: 'text', text }], usage: use, stop_reason: 'end_turn' } });
    const cost = (total) => line({ type: 'cost-state', totalCostUSD: total, modelUsage: { 'global.anthropic.claude-fake-9': { inputTokens: 20, outputTokens: 40, cacheReadInputTokens: 300000, cacheCreationInputTokens: 200, costUSD: total } } });
    fs.writeFileSync(tx, [ask(ID(1), 'One'), answer(ID(2), 'First.'), cost(0.05), ask(ID(3), 'Two'), answer(ID(4), 'Second.'), cost(0.1)].join('\n') + '\n');
    return tx;
  };
  const engineFor = (name, { settingsModel = '', storageDir = tmp(`windows-storage-${name}`) } = {}) => {
    const config = tmp(`windows-config-${name}`);
    if (settingsModel) fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: settingsModel }));
    const cwd = tmp(`windows-cwd-${name}`);
    const sid = ID(name.length * 100);
    const tx = terminal(config, sid, cwd);
    const make = () => createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir, log: () => {},
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_USED: 'global.anthropic.claude-fake-9', FAKE_TRANSCRIPT: tx, FAKE_MODELS: JSON.stringify(LISTED) } }] });
    return { make, sid, cwd, tx, storageDir, config };
  };
  /* Two more entries of the program's list: one that resolves to the model whose window the program reports, one named
     with the [1m] mark. */
  const LISTED = [{ value: 'fake-9', resolvedModel: 'global.anthropic.claude-fake-9', displayName: 'Fake 9' }, { value: 'claude-fake-7[1m]', displayName: 'Fake 7 (1M context)' }];
  const windowsKept = (storageDir) => { try { return JSON.parse(fs.readFileSync(path.join(storageDir, 'claude-windows.json'), 'utf8')); } catch (_) { return null; } };

  {
    /* The settings name the model with no mark: the window is not known until the program says it. */
    const t = engineFor('plain');
    const engine = t.make();
    try {
      const c = await engine.session(t.sid, { cwd: t.cwd });
      const events = [];
      c.on((ev) => events.push(ev));
      const shown = await c.history();
      eq([tails(shown), models(shown), windowsKept(t.storageDir)], [['fake-9', 'ctx 150.1k · cost $0.100 · fake-9'], ['claude/claude-fake-9', 'claude/claude-fake-9'], null],
        'with no turn of its model run here the newest reply shows its context and no share: the window is not known, nor taken from the model\'s name');
      const windows = async () => (await engine.listModels()).map((m) => [m.id, m.contextWindow]);
      eq(await windows(), [['claude/default', 0], ['claude/opus', 0], ['claude/sonnet', 0], ['claude/haiku', 0]],
        'before a program has listed its models, the model list names no window for them: none is guessed');
      await withTimeout(c.start(), 20000, 'the program\'s start');
      await until(() => events.some((e) => e.type === 'usage'), 20000, 'the window of the newest reply');
      await until(() => events.map((e) => e.type).lastIndexOf('modelsChanged') > events.findIndex((e) => e.type === 'usage'), 5000,
        'the conversation saying its models changed once the window its program reported is kept');
      eq(await windows(), [['claude/default', 0], ['claude/fake-9', 1000000], ['claude/claude-fake-7[1m]', 1000000]],
        'the list then names an entry by the window kept for the model it resolves to, and one with the [1m] mark by a million; one whose model reported none, none');
      const late = events.filter((e) => e.type === 'usage');
      eq([late, windowsKept(t.storageDir)], [[{ type: 'usage', input: 0, output: 0, cacheRead: 0, cacheWrite: 0, contextUsed: 150130, contextWindow: 1000000 }], { 'claude-fake-9': 1000000 }],
        'once the program starts, the window its get_usage answer gives for the session\'s model is kept, and the newest reply gets it in a usage event outside any turn');
      const page = VM.reduceAll([{ type: 'ui.agent', engine: 'claude' }, ...shown, ...late], null, () => Date.parse('2026-12-14T12:00:00.000Z'));
      eq([page.model && page.model.contextWindow, page.contextUsed], [1000000, 150130], 'the page takes it for the model\'s window and the context in use');
      eq(RF.read(path.join(t.storageDir, RF.DIR, `${t.sid}.json`)).map((r) => r.slice(0, 4)), [[ID(4), 150130, 1000000, 0.1]],
        'and the newest reply, kept at the replay with its cost alone, is kept with its context and that window');
      eq(tails(await c.history()), ['fake-9', 'ctx 15% · cost $0.100 · fake-9'], 'and the replay after it shows the newest reply\'s share of that window');
      const again = await engine.session(t.sid, { cwd: t.cwd });
      eq(again === c, true, 'the same conversation');
    } finally {
      await engine.dispose();
    }
    const next = t.make();
    try {
      const c = await next.session(t.sid, { cwd: t.cwd });
      eq(tails(await c.history()), ['fake-9', 'ctx 15% · cost $0.100 · fake-9'], 'a window kept so is the next window\'s too, before its program starts');
    } finally {
      await next.dispose();
    }
  }

  {
    /* The settings choose the [1m] model: its replies are that model's, with a window of a million. */
    const t = engineFor('marked', { settingsModel: 'global.anthropic.claude-fake-9[1m]' });
    const engine = t.make();
    let liveModel = '';
    try {
      const c = await engine.session(t.sid, { cwd: t.cwd });
      const shown = await c.history();
      eq([tails(shown), models(shown)], [['fake-9[1m]', 'ctx 15% · cost $0.100 · fake-9[1m]'], ['claude/claude-fake-9[1m]', 'claude/claude-fake-9[1m]']],
        'before the program starts, the replies of the model the settings choose with the [1m] mark have the mark, and the newest its share of a million');
      eq(RF.read(path.join(t.storageDir, RF.DIR, `${t.sid}.json`)).map((r) => r.slice(0, 4)), [[ID(4), null, null, 0.1]],
        'the newest reply is kept with its cost and not that share, of a window the program did not report');
      const events = [];
      c.on((ev) => events.push(ev));
      await withTimeout(c.send('Three'), 20000, 'a turn here');
      const live = events.filter((e) => e.type === 'turnStart');
      liveModel = live.length ? live[0].modelId : '';
      eq([live.map((e) => e.modelId), tails(events).slice(-1)], [['claude/global.anthropic.claude-fake-9[1m]'], ['ctx 15% · cost $0.010 · fake-9[1m]']],
        'a turn that runs names the model with the mark of the one the program applies from the settings, though the program\'s own names leave it out');
      eq(RF.read(path.join(t.storageDir, RF.DIR, `${t.sid}.json`)).find((r) => r[0] === ID(4)).slice(0, 4), [ID(4), 150130, 1000000, 0.1],
        'once the program has reported the window of its model, the reply shown with the [1m] mark\'s million is kept with that window');
      const after = await c.history();
      eq([models(after), tails(after).slice(-1)], [['claude/claude-fake-9[1m]', 'claude/claude-fake-9[1m]', 'claude/claude-fake-9[1m]'], ['ctx 15% · cost $0.110 · fake-9[1m]']],
        'the replay of that turn names its model as it ran');
    } finally {
      await engine.dispose();
    }
    /* The next window: the model kept for the conversation is the one the settings name, mark and all. */
    fs.writeFileSync(path.join(t.config, 'settings.json'), JSON.stringify({}));
    const next = t.make();
    try {
      const c = await next.session(t.sid, { cwd: t.cwd });
      const shown = await c.history();
      const events = [];
      c.on((ev) => events.push(ev));
      await withTimeout(c.send('Four'), 20000, 'a turn in the next window');
      const live = events.filter((e) => e.type === 'turnStart').map((e) => e.modelId);
      eq([models(shown).slice(-1), live, liveModel], [['claude/claude-fake-9[1m]'], ['claude/global.anthropic.claude-fake-9[1m]'], 'claude/global.anthropic.claude-fake-9[1m]'],
        'with the model kept for the conversation, the replay and the turn that runs name it as before; the page writes both as fake-9[1m]');
    } finally {
      await next.dispose();
    }
  }
};
