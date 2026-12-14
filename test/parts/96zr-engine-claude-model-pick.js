// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The model a Claude Code conversation starts with and the model its turns and replies name: a new conversation with
 * no model chosen starts its program without --model, as Claude Code's own panel does, and one with a model chosen
 * passes it; when the organization's settings refuse the model, the conversation names the one the program runs on
 * instead (conversation.js), on its turns, its usage events and its effort option, and its replay goes by the
 * transcript's record of the refusal (history.js restrictionOf); each usage event names the model its reply came from
 * (mapper.js), with the [1m] mark of the model the conversation runs on (history.js withMillionMark), as it runs and as
 * it is replayed. With a stand-in program of the check's own that names models as Claude Code does on Bedrock, and
 * made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in: asked for --model, else the `model` of the user's settings, else claude-fake-1. FAKE_ALLOWED, a comma
 * list, stands for the organization's availableModels: a model asked for that is not on it is refused, and the program
 * runs on FAKE_FALLBACK instead, as Claude Code 2.1.346 does: an informational message with model_restriction at the
 * first turn's start (at: start), a set_model error restricted_by_org naming the model it keeps (at: switch), and a
 * modelRestriction record in the transcript for each. Its names leave the [1m] mark out, as Claude Code's do, except a
 * fallback that has one; its replies name the model without the provider's prefix. Each start appends its arguments
 * to FAKE_LOG.
 */
function pickProgram() {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id');
  if (process.env.FAKE_LOG) fs.appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args }) + '\n');
  let settings = '';
  try { settings = JSON.parse(fs.readFileSync(path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json'), 'utf8')).model || ''; } catch (_) { settings = ''; }
  const bare = (n) => String(n || '').replace(/\[1m\]$/i, '');
  const allowed = process.env.FAKE_ALLOWED ? process.env.FAKE_ALLOWED.split(',') : null;
  const allows = (n) => !allowed || allowed.includes(bare(n));
  const fallback = process.env.FAKE_FALLBACK || 'claude-fake-1';
  const asked = opt('--model') || settings || 'claude-fake-1';
  let model = allows(asked) ? bare(asked) : fallback;
  let refusal = allows(asked) ? null : { requested: asked, effective: fallback, at: 'start' };
  const served = () => bare(model).replace(/^.*?(?=claude-)/, '');
  let seq = 0, cost = 0;
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const uuid = () => `00000000-0000-4000-9100-${String(++seq).padStart(12, '0')}`;
  const base = () => ({ session_id: sessionId, uuid: uuid() });
  const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);
  const write = (o) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, JSON.stringify({ parentUuid: null, isSidechain: false, cwd: process.cwd(), sessionId, timestamp: new Date().toISOString(), ...o }) + '\n'); };
  const refuse = (r) => {
    const content = `Model "${r.requested}" is restricted by your organization's settings. Using ${r.effective} instead.`;
    out({ type: 'system', subtype: 'informational', content, level: 'warning', model_restriction: { requested_model: r.requested, effective_model: r.effective, at: r.at }, ...base() });
    write({ type: 'system', subtype: 'informational', content, level: 'warning', uuid: uuid(), modelRestriction: { requestedModel: r.requested, effectiveModel: r.effective, at: r.at } });
    return content;
  };
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 15000, cache_creation_input_tokens: 100 };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] },
        { value: 'claude-fake-2', resolvedModel: 'claude-fake-2', displayName: 'Fake Two', supportsEffort: false }],
      current_permission_mode: 'default', account: { apiProvider: 'bedrock' }, claude_code_version: '2.1.346', pid: process.pid });
    } else if (req.subtype === 'get_settings') {
      ok({ effective: settings ? { model: settings } : {}, sources: [], applied: { model, effort: 'medium' } });
    } else if (req.subtype === 'set_model') {
      if (allows(req.model)) { model = bare(req.model); ok({ model }); return; }
      const error = refuse({ requested: req.model, effective: model, at: 'switch' });
      out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error, error_code: 'restricted_by_org', model } });
    } else if (req.subtype === 'get_usage') {
      ok({ session: { total_cost_usd: cost, total_api_duration_ms: 10, total_duration_ms: 10, total_lines_added: 0, total_lines_removed: 0, model_usage: {} } });
    } else out({ type: 'control_response', response: { subtype: 'error', request_id: m.request_id, error: `Unsupported: ${req.subtype}` } });
  };
  const turn = (m) => {
    const text = (m.message.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: ['Bash'], cwd: process.cwd(), ...base() });
    if (refusal) { refuse(refusal); refusal = null; }
    out({ type: 'user', message: m.message, parent_tool_use_id: null, ...base(), uuid: m.uuid, isReplay: true });
    write({ type: 'user', uuid: m.uuid, message: m.message });
    const reply = uuid();
    const msg = { model: served(), id: `msg_${seq}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: `echo: ${text}` }], usage, stop_reason: 'end_turn' };
    const stream = (event) => out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msg.id, ...base() });
    stream({ type: 'message_start', message: { model: served(), id: msg.id, role: 'assistant', content: [], usage } });
    out({ type: 'assistant', message: msg, parent_tool_use_id: null, session_id: sessionId, uuid: reply });
    stream({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage });
    stream({ type: 'message_stop' });
    write({ type: 'assistant', uuid: reply, message: msg, requestedModel: bare(model) });
    cost = Math.round((cost + 0.01) * 1e6) / 1e6;
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: cost, usage,
      modelUsage: { [model]: { contextWindow: 1000000, maxOutputTokens: 128000, costUSD: cost } }, num_turns: 1, result: '', ...base() });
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
  const { createMapper } = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7d7d-4e7e-8f7f-${String(n).padStart(12, '0')}`;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const models = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => e.modelId || '');
  /* The models a turn's usage events name, the last of each turn: the one its reply figures go by. */
  const replies = (evs) => {
    const out = [];
    let last = null;
    for (const e of evs) {
      if (e.type === 'turnStart') last = '';
      else if (e.type === 'usage' && last !== null && e.model) last = e.model;
      else if (e.type === 'turnEnd' && last !== null) { out.push(last); last = null; }
    }
    return out;
  };

  /* ---------- the mapper: each usage event names the model of its call ---------- */
  {
    const m = createMapper({ now: () => 1000, newTurnId: () => 'own-1', durable: () => [], claudeDir: () => '' });
    const se = (event, id) => ({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: id, session_id: 's', uuid: `u-${id}-${event.type}` });
    const use = { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 30, cache_creation_input_tokens: 4 };
    m.startTurn('turn-1');
    const evs = [];
    for (const msg of [{ type: 'system', subtype: 'init', model: 'us.anthropic.claude-fake-5', session_id: 's' },
      se({ type: 'message_start', message: { model: 'claude-fake-5', id: 'm1', usage: use } }, 'm1'), se({ type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: use }, 'm1'),
      se({ type: 'message_start', message: { model: 'claude-fake-6', id: 'm2', usage: use } }, 'm2'), se({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: use }, 'm2'),
      { type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.01, usage: use, modelUsage: {}, num_turns: 1, session_id: 's' }]) evs.push(...m.feed(msg));
    m.startTurn('turn-2');
    const none = m.feed({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', total_cost_usd: 0.02, usage: use, modelUsage: {}, num_turns: 1, session_id: 's' });
    eq([evs.filter((e) => e.type === 'usage').map((e) => e.model), none.filter((e) => e.type === 'usage').map((e) => e.model === undefined)],
      [['claude-fake-5', 'claude-fake-6', 'claude-fake-6'], [true]],
      'each usage event names the model its call came from (its message_start\'s), the turn\'s last one the model of its last call, and a turn with no call names none');
  }

  /* ---------- restrictionOf ---------- */
  {
    const dir = tmp('pick-restriction');
    let t0 = Date.parse('2026-12-14T09:00:00.000Z');
    const line = (o) => JSON.stringify({ isSidechain: false, cwd: '/w', sessionId: ID(1), timestamp: new Date(t0 += 1000).toISOString(), ...o });
    const refused = (requested, effective) => line({ type: 'system', subtype: 'informational', content: 'restricted', modelRestriction: { requestedModel: requested, effectiveModel: effective, at: 'start' } });
    const reply = (requested, model) => line({ type: 'assistant', uuid: ID(++t0 % 1000), message: { id: 'm', role: 'assistant', model, content: [{ type: 'text', text: 'ok' }] }, requestedModel: requested });
    const file = (name, lines) => { const f = path.join(dir, `${name}.jsonl`); fs.writeFileSync(f, lines.join('\n') + '\n'); return f; };
    const X = 'global.anthropic.claude-fake-9[1m]';
    const kept = file('kept', [refused(X, 'us.anthropic.claude-fake-9'), reply('us.anthropic.claude-fake-9', 'claude-fake-9')]);
    const lifted = file('lifted', [refused(X, 'us.anthropic.claude-fake-9'), reply('us.anthropic.claude-fake-9', 'claude-fake-9'), reply('global.anthropic.claude-fake-9', 'claude-fake-9')]);
    const other = file('other', [refused('claude-fake-3', 'claude-fake-1'), reply('claude-fake-1', 'claude-fake-1')]);
    eq([await H.restrictionOf(kept, X), await H.restrictionOf(kept, 'claude/global.anthropic.claude-fake-9'), await H.restrictionOf(lifted, X),
      await H.restrictionOf(other, X), await H.restrictionOf(path.join(dir, 'missing.jsonl'), X), await H.restrictionOf(kept, '')],
    ['us.anthropic.claude-fake-9', '', '', '', '', ''],
    'the transcript\'s newest refusal of the model gives the one run in its place, until a reply was asked of that model itself; a refusal of another model, or no transcript, gives none');
  }

  /* ---------- conversations of the stand-in ---------- */
  const fakeDir = tmp('pick-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${pickProgram.toString()})();\n`);
  const setup = (name, { settingsModel = '', allowed = '', fallback = '', storageDir = tmp(`pick-storage-${name}`), config = tmp(`pick-config-${name}`), cwd = tmp(`pick-cwd-${name}`) } = {}) => {
    if (settingsModel) fs.writeFileSync(path.join(config, 'settings.json'), JSON.stringify({ model: settingsModel }));
    const log = path.join(config, 'starts.jsonl');
    const make = () => createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir, log: () => {},
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env: { FAKE_LOG: log, ...(allowed ? { FAKE_ALLOWED: allowed } : {}), ...(fallback ? { FAKE_FALLBACK: fallback } : {}) } }] });
    const starts = () => { try { return fs.readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).args); } catch (_) { return []; } };
    const modelArg = (a) => (a.includes('--model') ? a[a.indexOf('--model') + 1] : '');
    return { make, starts, modelArg, storageDir, config, cwd };
  };
  const X = 'global.anthropic.claude-fake-9[1m]';

  /* A new conversation with no model chosen, and ones with a model chosen. */
  {
    const t = setup('new', { settingsModel: X });
    const engine = t.make();
    try {
      const c = await engine.createSession(t.cwd, {});
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.send('One'), 20000, 'the first message');
      const picked = await engine.createSession(t.cwd, { model: 'claude/claude-fake-2' });
      await withTimeout(picked.send('One'), 20000, 'the first message of a conversation with a model chosen');
      const later = await engine.createSession(t.cwd, {});
      await later.setModel('claude/claude-fake-2');
      await withTimeout(later.send('One'), 20000, 'the first message after a pick');
      eq([t.starts().map(t.modelArg), models(evs), replies(evs)], [['', 'claude-fake-2', 'claude-fake-2'], [`claude/${X}`], ['claude/claude-fake-9[1m]']],
        'a new conversation with no model chosen starts its program without --model, as Claude Code\'s panel starts one, and runs on the settings\' model, its reply naming the model it came from with that model\'s [1m] mark; a model chosen when it was made, or picked before its first message, is passed');
      const replay = await c.history();
      eq([models(replay), replies(replay)], [['claude/claude-fake-9[1m]'], ['claude/claude-fake-9[1m]']], 'its replay names the reply\'s model the same way');
    } finally {
      await engine.dispose();
    }
  }

  /* The organization's settings refuse the model chosen, and the program runs on another, of another name. */
  {
    const t = setup('refused', { settingsModel: X, allowed: 'claude-fake-4-6,claude-fake-2', fallback: 'claude-fake-4-6[1m]' });
    const engine = t.make();
    try {
      const c = await engine.createSession(t.cwd, { model: `claude/${X}` });
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.start(), 20000, 'the program\'s start');
      const before = c.getModel();
      await withTimeout(c.send('One'), 20000, 'the first message');
      eq([t.modelArg(t.starts()[0]), before, models(evs), replies(evs)],
        [X, 'claude/claude-fake-4-6[1m]', ['claude/claude-fake-4-6[1m]'], ['claude/claude-fake-4-6[1m]']],
        'the model chosen is passed, and once the program applies another in its place, the conversation names that one, before its first turn too, and so do the turn and its reply, which takes that model\'s [1m] mark');
    } finally {
      await engine.dispose();
    }
  }

  /* The organization's settings refuse the model chosen in favour of the same model under another provider's prefix;
     a pick the program refuses while it runs; and the replay after it. */
  {
    const t = setup('same', { allowed: 'us.anthropic.claude-fake-9,claude-fake-2', fallback: 'us.anthropic.claude-fake-9' });
    const engine = t.make();
    let id = '';
    try {
      const c = await engine.createSession(t.cwd, { model: `claude/${X}` });
      id = c.id;
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.start(), 20000, 'the program\'s start');
      const before = c.getModel();
      await withTimeout(c.send('One'), 20000, 'the first message');
      eq([before, models(evs), replies(evs), c.getModel()], ['claude/us.anthropic.claude-fake-9', ['claude/us.anthropic.claude-fake-9'], ['claude/claude-fake-9'], 'claude/us.anthropic.claude-fake-9'],
        'a model chosen with its provider\'s prefix that the program applies under another: the conversation, the turn and its reply name the one applied, without the [1m] mark of the one chosen');
      const refused = await c.setModel('claude/claude-fake-bad').then(() => '', (e) => e.message);
      eq([/restricted by your organization/.test(refused), c.getModel()], [true, 'claude/us.anthropic.claude-fake-9'],
        'a model the organization refuses while the program runs is refused with its words, and the conversation names the model the program keeps');
      const from = evs.length;
      await c.setModel('claude/claude-fake-2');
      await withTimeout(c.send('Two'), 20000, 'a turn after a switch');
      eq([models(evs.slice(from)), replies(evs.slice(from)), c.getModel()], [['claude/claude-fake-2'], ['claude/claude-fake-2'], 'claude/claude-fake-2'],
        'after a switch to a model the program takes, the turn and the usage of its reply name that model');
    } finally {
      await engine.dispose();
    }
    /* The next window, before its program starts: the replay goes by the transcript. */
    const next = t.make();
    try {
      const c = await next.session(id, { cwd: t.cwd });
      const replay = await c.history();
      eq([models(replay), replies(replay)], [['claude/claude-fake-9', 'claude/claude-fake-2'], ['claude/claude-fake-9', 'claude/claude-fake-2']],
        'the replay\'s usage events name each reply\'s model, the one switched to after the switch');
    } finally {
      await next.dispose();
    }
    /* A conversation whose model the transcript records as refused, with no switch after it. */
    const third = setup('same-replay', { allowed: 'us.anthropic.claude-fake-9', fallback: 'us.anthropic.claude-fake-9' });
    const e3 = third.make();
    let id3 = '';
    try {
      const c = await e3.createSession(third.cwd, { model: `claude/${X}` });
      id3 = c.id;
      await withTimeout(c.send('One'), 20000, 'the first message');
    } finally {
      await e3.dispose();
    }
    const e4 = third.make();
    try {
      const c = await e4.session(id3, { cwd: third.cwd });
      const replay = await c.history();
      eq([models(replay), replies(replay)], [['claude/claude-fake-9'], ['claude/claude-fake-9']],
        'before a program starts, the replay of a reply of the model the transcript says the program ran on in place of the one chosen leaves out the [1m] mark of the one chosen');
    } finally {
      await e4.dispose();
    }
  }

  /* A model chosen by a name without a provider's prefix, which the program may apply with one: that it was refused is
     known once the program says so, as its first turn starts. */
  {
    const t = setup('plain', { allowed: 'us.anthropic.claude-fake-9', fallback: 'us.anthropic.claude-fake-9' });
    const engine = t.make();
    try {
      const c = await engine.createSession(t.cwd, { model: 'claude/claude-fake-9[1m]' });
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.start(), 20000, 'the program\'s start');
      const before = c.getModel();
      await withTimeout(c.send('One'), 20000, 'the first message');
      const after = c.getModel();
      await withTimeout(c.send('Two'), 20000, 'the second message');
      eq([before, models(evs), replies(evs), after], ['claude/claude-fake-9[1m]', ['claude/claude-fake-9[1m]', 'claude/us.anthropic.claude-fake-9'], ['claude/claude-fake-9', 'claude/claude-fake-9'], 'claude/us.anthropic.claude-fake-9'],
        'the first turn, begun before the program said so, names the model chosen, and its reply the model it came from without that model\'s [1m] mark; the conversation and the turns after it name the model the program runs on');
    } finally {
      await engine.dispose();
    }
  }
};
