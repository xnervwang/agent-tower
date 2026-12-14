// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What Claude Code tells the user rather than the model, an informational system message, as a line in the
 * conversation, as Claude Code's own panel shows it: the mapper gives the line of one the panel shows (mapper.js
 * noticeLine) with the program's level, the conversation passes it on once the conversation shows anything and puts the
 * refusal of the model a message was started with after that message, and the replay gives the same line from the
 * transcript's record, by the same id and in the same place (history.js). One of level 'info' is left out. With a
 * stand-in program of the check's own that words and orders these messages as Claude Code 2.1.346 does, and made-up ids.
 */
const fs = require('fs');
const path = require('path');

/*
 * The stand-in: FAKE_ALLOWED, a comma list, stands for the organization's availableModels; a --model not on it is
 * refused as the first turn starts, and a set_model to one not on it as it is asked, the program running on
 * FAKE_FALLBACK, or keeping its model. Each refusal is an informational message, and a record in the transcript with
 * the same time and words and another uuid, written before the message the program starts on, as Claude Code does; the
 * time of a refusal as the first turn starts is when the program began.
 * FAKE_TURN_INFO is the words of a message of level 'info' it gives as each turn starts; FAKE_STARTUP, a JSON list of
 * { content, level, tag }, the messages it gives after its first initialize; with FAKE_NO_REPLAY it does not replay the
 * messages it is sent.
 */
function noticeProgram() {
  const fs = require('fs');
  const path = require('path');
  const args = process.argv.slice(2);
  const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : ''; };
  const sessionId = opt('--resume') || opt('--session-id');
  const bare = (n) => String(n || '').replace(/\[1m\]$/i, '');
  const allowed = process.env.FAKE_ALLOWED ? process.env.FAKE_ALLOWED.split(',') : null;
  const allows = (n) => !allowed || allowed.includes(bare(n));
  const fallback = process.env.FAKE_FALLBACK || 'claude-fake-1';
  const asked = opt('--model') || 'claude-fake-1';
  let model = allows(asked) ? bare(asked) : fallback;
  let refusal = allows(asked) ? null : { requested: asked, effective: fallback, at: 'start' };
  const served = () => bare(model).replace(/^.*?(?=claude-)/, '');
  let seq = 0, cost = 0, last = null, initialized = false;
  const began = new Date().toISOString();
  const out = (m) => process.stdout.write(JSON.stringify(m) + '\n');
  const uuid = () => `00000000-0000-4000-9200-${String(process.pid % 1000).padStart(4, '0')}${String(++seq).padStart(8, '0')}`;
  const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'projects', process.cwd().replace(/[^a-zA-Z0-9]/g, '-'), `${sessionId}.jsonl`);
  try { for (const l of fs.readFileSync(file, 'utf8').split('\n')) if (l.trim()) { const r = JSON.parse(l); if (r.uuid) last = r.uuid; } } catch (_) { /* a new transcript */ }
  const write = (o, timestamp = new Date().toISOString()) => {
    const id = o.uuid || uuid();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, JSON.stringify({ parentUuid: last, isSidechain: false, cwd: process.cwd(), sessionId, timestamp, ...o, uuid: id }) + '\n');
    last = id;
  };
  /* An informational message, given with one uuid and kept with another, at the same time and in the same words. */
  const inform = (content, level, given = {}, kept = {}, timestamp = new Date().toISOString()) => {
    out({ type: 'system', subtype: 'informational', content, isMeta: false, timestamp, uuid: uuid(), level, ...given, session_id: sessionId });
    write({ type: 'system', subtype: 'informational', content, isMeta: false, level, ...kept }, timestamp);
  };
  const refuse = (r) => {
    const content = `Model "${r.requested}" is restricted by your organization's settings. Using ${r.effective} instead.`;
    inform(content, 'warning', { model_restriction: { requested_model: r.requested, effective_model: r.effective, at: r.at } },
      { modelRestriction: { requestedModel: r.requested, effectiveModel: r.effective, at: r.at } }, r.at === 'start' ? began : undefined);
    return content;
  };
  const usage = { input_tokens: 10, output_tokens: 20, cache_read_input_tokens: 15000, cache_creation_input_tokens: 100 };
  const onControl = (m) => {
    const req = m.request || {};
    const ok = (response) => out({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response } });
    if (req.subtype === 'initialize') {
      ok({ commands: [], models: [{ value: 'default', resolvedModel: model, displayName: 'Default', supportsEffort: true, supportedEffortLevels: ['low', 'medium', 'high'] }],
        current_permission_mode: 'default', account: { apiProvider: 'bedrock' }, claude_code_version: '2.1.346', pid: process.pid });
      if (!initialized) {
        for (const n of JSON.parse(process.env.FAKE_STARTUP || '[]')) {
          out({ type: 'system', subtype: 'informational', content: n.content, isMeta: false, timestamp: new Date().toISOString(), uuid: uuid(), level: n.level,
            ...(n.tag ? { tag: n.tag } : {}), session_id: sessionId });
        }
      }
      initialized = true;
    } else if (req.subtype === 'get_settings') {
      ok({ effective: {}, sources: [], applied: { model, effort: 'medium' } });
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
    out({ type: 'system', subtype: 'init', model, permissionMode: 'default', tools: ['Bash'], cwd: process.cwd(), session_id: sessionId, uuid: uuid() });
    if (refusal) { refuse(refusal); refusal = null; }
    if (process.env.FAKE_TURN_INFO) inform(process.env.FAKE_TURN_INFO, 'info');
    if (!process.env.FAKE_NO_REPLAY) out({ type: 'user', message: m.message, parent_tool_use_id: null, session_id: sessionId, uuid: m.uuid, isReplay: true });
    write({ type: 'user', uuid: m.uuid, message: m.message });
    const reply = uuid();
    const msg = { model: served(), id: `msg_${seq}`, type: 'message', role: 'assistant', content: [{ type: 'text', text: `echo: ${text}` }], usage, stop_reason: 'end_turn' };
    const stream = (event) => out({ type: 'stream_event', event, parent_tool_use_id: null, api_message_id: msg.id, session_id: sessionId, uuid: uuid() });
    stream({ type: 'message_start', message: { model: served(), id: msg.id, role: 'assistant', content: [], usage } });
    out({ type: 'assistant', message: msg, parent_tool_use_id: null, session_id: sessionId, uuid: reply });
    stream({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage });
    stream({ type: 'message_stop' });
    write({ type: 'assistant', uuid: reply, message: msg, requestedModel: bare(model) });
    cost = Math.round((cost + 0.01) * 1e6) / 1e6;
    out({ type: 'result', subtype: 'success', is_error: false, stop_reason: 'end_turn', terminal_reason: 'completed', total_cost_usd: cost, usage,
      modelUsage: { [model]: { contextWindow: 200000, maxOutputTokens: 128000, costUSD: cost } }, num_turns: 1, result: '', session_id: sessionId, uuid: uuid() });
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
  const M = require(path.join(root, 'src', 'engines', 'claude', 'mapper.js'));
  const { createEngine } = require(path.join(root, 'src', 'engines', 'claude', 'index.js'));
  const ID = (n) => `${String(n).padStart(8, '0')}-7e7e-4e7e-8f7f-${String(n).padStart(12, '0')}`;
  const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`${what} timed out`)), ms))]);
  const T = '2026-12-14T09:00:00.000Z';
  const said = (requested, effective) => `Model "${requested}" is restricted by your organization's settings. Using ${effective} instead.`;

  /* ---------- the mapper ---------- */
  {
    const feed = (msg) => M.createMapper({ now: () => 1000 }).feed(msg);
    const words = said('global.anthropic.claude-fake-9[1m]', 'us.anthropic.claude-fake-9');
    const given = { type: 'system', subtype: 'informational', content: words, isMeta: false, timestamp: T, uuid: ID(1), level: 'warning',
      model_restriction: { requested_model: 'global.anthropic.claude-fake-9[1m]', effective_model: 'us.anthropic.claude-fake-9', at: 'start' }, session_id: ID(9) };
    const kept = { parentUuid: null, isSidechain: false, type: 'system', subtype: 'informational', content: words, isMeta: false, timestamp: T, uuid: ID(2), level: 'warning',
      modelRestriction: { requestedModel: 'global.anthropic.claude-fake-9[1m]', effectiveModel: 'us.anthropic.claude-fake-9', at: 'start' } };
    const [n] = feed(given);
    const l = n && n.line ? n.line : {};
    eq([n && n.type, n && n.level, n && n.text, n && n.onStart, l.type, l.kind, l.title, l.text, l.status, l.level, String(l.id || '').startsWith(`informational:${T}:`)],
      ['notice', 'warning', words, true, 'other', 'localCommand', words, words, 'done', 'warning', true],
      'a refusal of the model is a notice for the log that carries its line, a grey localCommand line of the program\'s words and level, and says the program gave it as it started on a message');
    eq([M.noticeLine(kept, { at: 1 }).id, M.restrictionAt(kept)], [l.id, 'start'], 'the transcript\'s record of it, with another uuid, gives a line of the same id');
    const blank = feed({ ...given, content: '  \n ' });
    const info = feed({ type: 'system', subtype: 'informational', content: 'Checking the settings.', level: 'info', timestamp: T, uuid: ID(3) });
    const none = feed({ type: 'system', subtype: 'informational', content: 'No level said.', timestamp: T, uuid: ID(4) });
    const error = feed({ type: 'system', subtype: 'informational', content: 'Could not read the managed settings.', level: 'error', timestamp: T, uuid: ID(5) });
    const tagged = feed({ type: 'system', subtype: 'informational', content: 'Managed MCP servers arrived.', level: 'info', tag: 'managed_mcp_arrived', uuid: ID(6) });
    const switched = feed({ ...given, model_restriction: { ...given.model_restriction, at: 'switch' } });
    const shape = (evs) => evs.map((e) => [e.type, e.line ? `${e.line.level || ''}:${e.line.title}` : '', !!e.onStart, !!e.anytime]);
    eq([shape(blank), shape(info), shape(none), shape(error), shape(tagged), shape(switched)],
      [[['notice', '', false, false]], [['notice', '', false, false]], [['notice', ':No level said.', false, false]], [['notice', 'error:Could not read the managed settings.', false, false]],
        [['notice', 'info:Managed MCP servers arrived.', false, true]], [['notice', `warning:${words}`, false, false]]],
      'Claude Code\'s panel leaves out a message with no words and one of level info, and shows the rest at their level; a tagged one it shows at any level and before the conversation shows anything; a refused switch is not given as a message starts');
    eq([tagged[0].line.id, M.noticeLine({ type: 'system', subtype: 'informational', content: 'x', level: 'warning' }).id], [`informational:${ID(6)}`, undefined],
      'without a time the line goes by the message\'s uuid, and without either it has no id');
    const blocked = feed({ type: 'system', subtype: 'informational', content: 'UserPromptSubmit operation blocked by hook:\n[/h.sh]: No.\n\n\nOriginal prompt: hi', level: 'warning',
      prompt_submit_outcome: { kind: 'blocked_by_hook', prompt_kept: false, reason: 'No.' }, timestamp: T, uuid: ID(7) });
    eq(blocked.map((e) => [e.type, e.kind || '']), [['turnStart', ''], ['other', 'promptBlocked']], 'a message a hook blocked stays its promptBlocked line alone');
  }

  /* ---------- conversations of the stand-in ---------- */
  const fakeDir = tmp('notices-fake');
  const fake = path.join(fakeDir, 'fake-claude.js');
  fs.writeFileSync(fake, `'use strict';\n(${noticeProgram.toString()})();\n`);
  const setup = (name, env = {}) => {
    const storageDir = tmp(`notices-storage-${name}`), config = tmp(`notices-config-${name}`), cwd = tmp(`notices-cwd-${name}`);
    const logged = [];
    const make = () => createEngine({ env: { ...process.env, CLAUDE_CONFIG_DIR: config }, storageDir, log: (l) => logged.push(l),
      channels: () => [{ name: 'Fake', program: process.execPath, args: [fake], env }] });
    return { make, cwd, logged };
  };
  /* The conversation's turns, messages and lines in order, a turn's text once. */
  const seq = (evs) => {
    const out = [];
    for (const e of evs) {
      const s = e.type === 'other' && e.kind === 'localCommand' ? `line:${e.level || ''}:${e.title}` : ['turnStart', 'userMessage', 'text', 'turnEnd'].includes(e.type) ? e.type : '';
      if (s && !(s === 'text' && out[out.length - 1] === 'text')) out.push(s);
    }
    return out;
  };
  const ids = (evs) => evs.filter((e) => e.type === 'other' && e.kind === 'localCommand').map((e) => e.id);
  /* Whether the first line comes no earlier than the message before it. */
  const inOrder = (evs) => {
    const i = evs.findIndex((e) => e.type === 'other' && e.kind === 'localCommand');
    const before = evs.slice(0, i).reverse().find((e) => e.type === 'userMessage');
    return i >= 0 && !!before && before.at > 0 && evs[i].at >= before.at;
  };
  const models = (evs) => evs.filter((e) => e.type === 'turnStart').map((e) => e.modelId || '');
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
  const X = 'global.anthropic.claude-fake-9[1m]', Y = 'us.anthropic.claude-fake-9';

  /* The organization refuses the model chosen as the first message starts, and a model picked between turns. */
  {
    const t = setup('refused', { FAKE_ALLOWED: Y, FAKE_FALLBACK: Y, FAKE_TURN_INFO: 'Loaded the project settings.' });
    const engine = t.make();
    let id = '';
    let live = [];
    try {
      const c = await engine.createSession(t.cwd, { model: `claude/${X}` });
      id = c.id;
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.start(), 20000, 'the program\'s start');
      await wait(300);
      await withTimeout(c.send('One'), 20000, 'the first message');
      eq(seq(evs), ['turnStart', 'userMessage', `line:warning:${said(X, Y)}`, 'text', 'turnEnd'],
        'the refusal the program gives as it starts on the message, before it replays it, is a warning line after the message, as on Claude Code\'s panel; the message of level info is not shown');
      eq(inOrder(evs), true, 'the line comes no earlier than the message, though the time the program gives it is when it began');
      eq([models(evs), replies(evs), c.getModel()], [[`claude/${Y}`], ['claude/claude-fake-9'], `claude/${Y}`],
        'the turn, its reply and the conversation still name the model the program runs on instead');
      const from = evs.length;
      const refused = await c.setModel('claude/claude-fake-bad').then(() => '', (e) => e.message);
      eq([seq(evs.slice(from)), refused === said('claude-fake-bad', Y)], [[`line:warning:${said('claude-fake-bad', Y)}`], true],
        'a model picked between turns that the program refuses is refused with its words, and its line comes between the turns');
      await withTimeout(c.send('Two'), 20000, 'the second message');
      live = evs;
      eq(seq(evs.slice(from)), [`line:warning:${said('claude-fake-bad', Y)}`, 'turnStart', 'userMessage', 'text', 'turnEnd'], 'the next turn shows no line of its own');
      const replay = await c.history();
      eq([seq(replay), ids(replay), inOrder(replay)], [seq(live), ids(live), true], 'the replay while the program runs gives each line once, in the same place, by the same id and no earlier than the message');
      eq(t.logged.filter((l) => /^Claude Code: /.test(l)).length, 4, 'every message of the program\'s to the user is logged, the ones of level info too');
    } finally {
      await engine.dispose();
    }
    const next = t.make();
    try {
      const c = await next.session(id, { cwd: t.cwd });
      const replay = await c.history();
      eq([seq(replay), ids(replay), models(replay), replies(replay)], [seq(live), ids(live), ['claude/claude-fake-9', 'claude/claude-fake-9'], ['claude/claude-fake-9', 'claude/claude-fake-9']],
        'the next window, before its program starts, replays the same lines from the transcript, and its turns name the model of their replies without the [1m] mark of the one chosen, a refused switch after the refused start notwithstanding');
    } finally {
      await next.dispose();
    }
  }

  /* Messages the program gives as it starts, before the conversation shows anything; and a refusal whose message is not
     replayed. */
  {
    const startup = JSON.stringify([{ content: 'The managed settings could not be checked.', level: 'warning' }, { content: 'Managed MCP servers arrived.', level: 'info', tag: 'managed_mcp_arrived' }]);
    const t = setup('startup', { FAKE_STARTUP: startup });
    const engine = t.make();
    let id = '';
    try {
      const c = await engine.createSession(t.cwd, {});
      id = c.id;
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.start(), 20000, 'the program\'s start');
      await withTimeout(c.send('One'), 20000, 'the first message');
      eq(seq(evs), ['line:info:Managed MCP servers arrived.', 'turnStart', 'userMessage', 'text', 'turnEnd'],
        'before a new conversation shows anything, only the line Claude Code\'s panel shows then too is shown');
    } finally {
      await engine.dispose();
    }
    const next = t.make();
    try {
      const c = await next.session(id, { cwd: t.cwd });
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.start(), 20000, 'the program\'s start in the next window');
      eq(seq(evs), ['line:warning:The managed settings could not be checked.', 'line:info:Managed MCP servers arrived.'],
        'a conversation opened on its transcript shows something already, and shows both');
    } finally {
      await next.dispose();
    }
    const u = setup('unreplayed', { FAKE_ALLOWED: Y, FAKE_FALLBACK: Y, FAKE_NO_REPLAY: '1' });
    const e2 = u.make();
    try {
      const c = await e2.createSession(u.cwd, { model: `claude/${X}` });
      const evs = [];
      c.on((ev) => evs.push(ev));
      await withTimeout(c.send('One'), 20000, 'a message the program does not replay');
      const shown = seq(evs);
      eq([shown.filter((s) => s.startsWith('line:')).length, shown.indexOf(`line:warning:${said(X, Y)}`) < shown.indexOf('turnEnd')], [1, true],
        'a line that waits for a message the program never replays shows once, before its turn ends');
    } finally {
      await e2.dispose();
    }
  }
};
