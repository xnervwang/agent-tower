// BSD 3-Clause License
// Copyright (c) 2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A new Codex conversation's short title, asked of a model after its first message as Codex's own page asks for one
 * (src/engines/codex/model-title.js), against the stand-in app-server with test/fake-codex/title.js:
 *
 * - the first message names the conversation with its words cut to 60 characters, as before, and then a temporary
 *   thread (ephemeral, never asking, read-only, low effort where the model has it, its MCP servers, hooks and web search
 *   off) is asked for { title } in a turn with a schema; the title it gives, cleaned and cut at a word, becomes the
 *   conversation's name, and the temporary thread is let go;
 * - nothing of that thread reaches the conversation or the list;
 * - no title (a failed turn, words that are no JSON) leaves the first name; a turn that failed on a model other than the
 *   conversation's, as on a catalog's default the account is throttled on, is asked once more on the conversation's
 *   model; a rename before the title comes keeps the rename; a name given before the conversation had a thread asks
 *   no model;
 * - a title that does not come within the time allowed is given up: its turn is interrupted, its thread let go.
 */
const fs = require('fs');
const path = require('path');
const { readJsonLines } = require('../lib/jsonl');

const LONG = 'Please add a budget check to the monthly report so that any category over its limit shows in red, and keep the totals as they are';
const FIRST = 'Please add a budget check to the monthly report so that any…';

module.exports = async ({ eq, bad, tmp, root, wait }) => {
  const dir = path.join(root, 'src', 'engines', 'codex');
  let mt = null;
  try { mt = require(path.join(dir, 'model-title.js')); } catch (e) { bad(`the model title is not there: ${e.message.split('\n')[0]}`); }

  /* ── the rules alone ── */
  if (mt) {
    const { cleanTitle, titleModel, SCHEMA, MAX_CHARS } = mt;
    eq(MAX_CHARS, 60, 'a title is at most 60 characters, as on Codex\'s page');
    eq([cleanTitle('Title: "Fix the parser."'), cleanTitle('`Add budget check`\nsecond line'), cleanTitle('  Fix   the   parser!  '), cleanTitle('')],
      ['Fix the parser', 'Add budget check', 'Fix the parser', ''], 'a title: its first line, no label, no quotes, single spaces, no closing punctuation');
    const long = 'Investigate why the nightly export to the reporting bucket stops halfway through';
    const cut = cleanTitle(long);
    eq([cut.length <= MAX_CHARS, cut.endsWith('\u2026'), long.startsWith(cut.slice(0, -1)), long[cut.length - 1] === ' '], [true, true, true, true],
      `a long title is cut at a word before ${MAX_CHARS} characters, with an ellipsis: ${JSON.stringify(cut)}`);
    const word = 'x'.repeat(70);
    eq(cleanTitle(word), `${'x'.repeat(59)}\u2026`, 'a title with no word break is cut at 60 characters');
    const low = [{ reasoningEffort: 'low', description: '' }];
    const models = [
      { model: 'big-one', isDefault: true, hidden: false, supportedReasoningEfforts: [{ reasoningEffort: 'high', description: '' }] },
      { model: 'small-one', isDefault: false, hidden: false, supportedReasoningEfforts: low },
      { model: 'hidden-one', isDefault: false, hidden: true, supportedReasoningEfforts: low },
      { model: 'review-one', isDefault: false, hidden: false, modelSpecialty: 'review', supportedReasoningEfforts: low },
    ];
    eq([titleModel(models, 'mine'), titleModel([...models, { model: 'gpt-6-luna', isDefault: false, hidden: false, supportedReasoningEfforts: [] }], 'mine'),
      titleModel([{ ...models[1], isDefault: true }, models[0]], 'mine'), titleModel([models[0]], 'mine'), titleModel([], '')],
    [{ model: 'small-one', low: true }, { model: 'gpt-6-luna', low: false }, { model: 'small-one', low: true }, { model: 'mine', low: false }, { model: '', low: false }],
    'the model: Codex\'s own title model where the catalog lists it, else the default, or the first, that takes low effort and is for no special work, else the conversation\'s');
    eq([SCHEMA.type, SCHEMA.required, SCHEMA.properties.title.type, SCHEMA.properties.title.maxLength, SCHEMA.additionalProperties], ['object', ['title'], 'string', 60, false],
      'the turn asks for { title }, a string of at most 60 characters');
  }

  /* ── a title that does not come, with a clock of the test's own ── */
  if (mt) {
    const timers = [];
    const calls = [];
    const titles = mt.createTitles({ timeoutMs: 30000, setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: () => {} });
    const s = { request: async (method, params) => {
      calls.push([method, params]);
      if (method === 'thread/start') return { thread: { id: 'eph-1', ephemeral: true } };
      if (method === 'turn/start') return { turn: { id: 'tt-1' } };
      return {};
    } };
    eq(titles.take('thread/started', { thread: { id: 'eph-0', ephemeral: true } }), false, 'a temporary thread nobody asked for is not taken');
    const asked = titles.ask(s, { cwd: '/w', words: 'Fix the parser', models: [], model: 'gpt-test' });
    for (let i = 0; i < 50 && !calls.some(([m]) => m === 'turn/start'); i++) await new Promise((r) => setImmediate(r));
    eq([titles.take('item/completed', { threadId: 'eph-1', turnId: 'tt-1', item: { type: 'reasoning' } }), titles.take('item/completed', { threadId: 'other' })], [true, false],
      'what the temporary thread sends is taken; another thread\'s is not');
    const timer = timers.find((t) => t.ms === 30000);
    eq(!!timer, true, 'a title is waited for 30 seconds');
    if (timer) timer.fn();
    eq(await asked, '', 'none came: no title');
    eq([calls.some(([m, p]) => m === 'turn/interrupt' && p.threadId === 'eph-1' && p.turnId === 'tt-1'), calls.some(([m, p]) => m === 'thread/unsubscribe' && p.threadId === 'eph-1')],
      [true, true], 'its turn is interrupted and its thread let go');
  }

  /* ── against the stand-in ── */
  const fake = path.join(root, 'test', 'fake-codex-app-server.js');
  const extra = path.join(root, 'test', 'fake-codex', 'title.js');
  const { createEngine } = require(path.join(dir, 'index.js'));
  const log = path.join(tmp('codex-title-log'), 'requests.jsonl');
  const titleLog = path.join(tmp('codex-title-own'), 'title.jsonl');
  const gate = path.join(tmp('codex-title-gate'), 'go');
  const home = tmp('codex-title-home');
  const own = () => readJsonLines(titleLog);
  const named = () => own().filter((r) => r.method === 'thread/name/set').map((r) => r.params.name);
  const until = async (fn, ms = 10000) => { for (let t = 0; t < ms; t += 20) { const v = fn(); if (v) return v; await wait(20); } return fn(); };
  const engineWith = (env = {}) => createEngine({ home, channels: () => [{ name: 'Test', program: process.execPath, args: [fake],
    env: { FAKE_CODEX_EXTRA: extra, FAKE_CODEX_LOG: log, FAKE_TITLE_LOG: titleLog, ...env } }], env: process.env });
  const section = async (name, fn) => {
    for (const f of [log, titleLog]) fs.writeFileSync(f, '');
    try { fs.unlinkSync(gate); } catch (_) { /* none */ }
    try { await fn(); } catch (e) { bad(`${name} threw: ${(e && e.stack) || e}`); }
  };

  await section('a first message gets the model\'s short title', async () => {
    const engine = engineWith({ FAKE_TITLE: 'Add budget check', FAKE_TITLE_MCP: '1' });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      const evs = [];
      conv.on((ev) => evs.push(ev));
      await conv.send(LONG);
      const done = await until(() => own().some((r) => r.method === 'thread/unsubscribe') && named().length >= 2);
      eq(!!done, true, 'the temporary thread was let go and the conversation renamed');
      eq(named(), [FIRST, 'Add budget check'], 'first the words cut to 60 characters, then the model\'s title');
      const start = (own().find((r) => r.method === 'thread/start') || {}).params || {};
      const cfg = start.config || {};
      eq([start.ephemeral, start.approvalPolicy, start.sandbox, start.cwd, start.model, cfg.model_reasoning_effort, cfg['features.hooks'], cfg.web_search,
        cfg['mcp_servers.work_plan.enabled']],
      [true, 'never', 'read-only', '/w', 'gpt-test', 'low', false, 'disabled', false],
      'the temporary thread: ephemeral, never asking, read-only, in the folder, on a model that takes low effort at low effort, hooks, web search and MCP servers off');
      const turn = (own().find((r) => r.method === 'turn/start') || {}).params || {};
      const text = ((turn.input || []).find((c) => c && c.type === 'text') || {}).text || '';
      eq([!!turn.outputSchema && turn.outputSchema.required, text.includes(LONG.slice(0, 40))], [['title'], true], 'its turn asks for { title } about the message\'s words');
      eq(conv.title, 'Add budget check', 'the conversation has the title');
      eq(evs.some((e) => (e.type === 'text' && /Add budget check/.test(String(e.delta || e.text || ''))) || (e.type === 'usage' && e.input === 30)), false,
        'nothing the temporary thread said reaches the conversation');
      eq(readJsonLines(log).filter((r) => r.method === 'thread/start').length, 1, 'the stand-in\'s own log has the conversation\'s thread alone');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('no title leaves the first name', async () => {
    for (const mode of ['fail', 'text']) {
      fs.writeFileSync(titleLog, '');
      const engine = engineWith({ FAKE_TITLE_MODE: mode });
      try {
        const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
        await conv.send(LONG);
        await until(() => own().some((r) => r.method === 'thread/unsubscribe'));
        eq([named(), conv.title], [[FIRST], FIRST], `a ${mode === 'fail' ? 'failed turn' : 'reply that is no JSON'} gives no title, and the first name stays`);
        eq(own().filter((r) => r.method === 'thread/start').length, 1, `on the conversation's own model, a ${mode === 'fail' ? 'failed turn' : 'reply that is no JSON'} is not asked again`);
        conv.dispose();
      } finally { await engine.dispose(); }
    }
  });

  await section('a title model the account cannot use gives way to the conversation\'s own model', async () => {
    const engine = engineWith({ FAKE_TITLE: 'Add budget check', FAKE_TITLE_FAIL_MODEL: 'gpt-test' });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-mini' });
      await conv.send(LONG);
      await until(() => named().length >= 2 || own().filter((r) => r.method === 'thread/unsubscribe').length >= 2);
      const starts = own().filter((r) => r.method === 'thread/start').map((r) => [r.params.model, (r.params.config || {}).model_reasoning_effort]);
      eq(starts, [['gpt-test', 'low'], ['gpt-mini', 'low']], 'the catalog\'s model first; its turn failed, so once more on the conversation\'s model, at low effort');
      eq(named(), [FIRST, 'Add budget check'], 'and that one\'s title names the conversation');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a rename before the title comes keeps the rename', async () => {
    const engine = engineWith({ FAKE_TITLE: 'Add budget check', FAKE_TITLE_GATE: gate });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send(LONG);
      await until(() => own().some((r) => r.method === 'turn/start'));
      await engine.renameSession(conv.id, 'My own name');
      fs.writeFileSync(gate, '');
      await until(() => own().some((r) => r.method === 'thread/unsubscribe'));
      eq(named(), [FIRST, 'My own name'], 'the model\'s title does not replace a rename');
      conv.dispose();
    } finally { await engine.dispose(); }
  });

  await section('a name given before the thread asks no model', async () => {
    const engine = engineWith({ FAKE_TITLE: 'Add budget check' });
    try {
      const conv = await engine.createSession('/w', { model: 'codex/gpt-test' });
      await conv.send(LONG, { threadName: 'Budget work' });
      await conv.send('And the totals?');
      eq([own().some((r) => r.method === 'thread/start'), named()], [false, ['Budget work']], 'no temporary thread, and the given name stays');
      conv.dispose();
    } finally { await engine.dispose(); }
  });
};
