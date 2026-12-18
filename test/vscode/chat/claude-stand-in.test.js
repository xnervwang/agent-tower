// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* Checks the stand-in claude program of the chat window test (helper/claude-stand-in.js): run by itself, and run by the
   Claude Code engine (src/engines/claude/) as the window's channel runs it, with the engine's events then made into the
   rows a chat page draws (chat/src/ui/view-model.js). */
const test = require('node:test');
const assert = require('node:assert');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..', '..');
const STAND_IN = path.join(__dirname, 'helper', 'claude-stand-in.js');
const { TURN, VERSION } = require(STAND_IN);
const { createEngine } = require(path.join(ROOT, 'src', 'engines', 'claude', 'index.js'));
const vm = require(path.join(ROOT, 'chat', 'src', 'ui', 'view-model.js'));
const { CHECKED } = require(path.join(ROOT, 'src', 'engines', 'claude', 'program.js'));

const tmp = (name) => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), `claude-stand-in-${name}-`)));

test('the stand-in claims the version the engine was checked with', () => {
  assert.strictEqual(VERSION, CHECKED);
});

test('run as a command rather than a conversation, the stand-in answers at once without reading its input', () => {
  const version = cp.spawnSync(process.execPath, [STAND_IN, '--version'], { encoding: 'utf8', input: '', timeout: 20000 });
  assert.deepStrictEqual([version.status, version.stdout], [0, `${VERSION} (Claude Code)\n`]);
  const plugin = cp.spawnSync(process.execPath, [STAND_IN, 'plugin', 'list'], { encoding: 'utf8', input: '', timeout: 20000 });
  assert.deepStrictEqual([plugin.status, plugin.stdout], [0, '']);
});

test("the engine runs a turn on the stand-in with its Bash, Read and Agent calls, and the page's rows name each call", async (t) => {
  const cwd = tmp('cwd');
  fs.writeFileSync(path.join(cwd, TURN.read.file), `${TURN.read.content}\n`);
  const log = path.join(tmp('log'), 'stand-in.jsonl');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_LOG: log } }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('config') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('storage'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const events = [];
  c.on((ev) => events.push(ev));
  const end = await Promise.race([c.send('Run the three calls.'),
    new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('the turn did not end in 30 s')), 30000); x.unref(); })]);

  const lines = fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepStrictEqual([lines[0].args.includes('--input-format'), lines[0].cwd, lines.filter((l) => 'received' in l).map((l) => l.received)],
    [true, cwd, ['Run the three calls.']], "the channel's program runs in the conversation's folder and reads the message");
  assert.deepStrictEqual([end.type, end.reason], ['turnEnd', 'endTurn']);
  const calls = events.filter((e) => e.type === 'toolCall');
  assert.deepStrictEqual(calls.map((e) => e.name), ['Bash', 'Read', 'Agent']);
  const results = events.filter((e) => e.type === 'toolResult');
  assert.deepStrictEqual(results.map((e) => [calls.findIndex((x) => x.id === e.id), e.isError]), [[0, false], [1, false], [2, false]],
    'each call gets its result, none an error');
  const reply = events.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  assert.ok(reply.startsWith(TURN.opening) && reply.endsWith(TURN.closing), reply);

  let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine: 'claude' });
  s = vm.reduceAll(events, s, Date.now());
  const rows = vm.toView(s).items.filter((i) => i.kind === 'tool').map((i) => [i.name, i.summary, i.state]);
  assert.deepStrictEqual(rows, [['Bash', TURN.bash.description, 'done'], ['Read', path.join(cwd, TURN.read.file), 'done'], ['Agent', TURN.agent.description, 'done']],
    "the page's rows: Bash named by the command's description, Read by the file, Agent by the subagent's description, each done");
});

test('a message that names a turn plays that turn, and a turn can ask the engine to approve a call and hear its answer', async (t) => {
  const cwd = tmp('named');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: {} }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('config-named') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('storage-named'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const events = [];
  c.on((ev) => {
    events.push(ev);
    if (ev.type === 'permission') c.respondPermission(ev.requestId, 'allowOnce');
  });
  const timeout = () => new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('the turn did not end in 30 s')), 30000); x.unref(); });
  await Promise.race([c.send('[turn:echo] Said back.'), timeout()]);
  assert.strictEqual(events.filter((e) => e.type === 'text').map((e) => e.delta).join(''), 'Said back.', 'the echo turn says the words after its tag');
  events.length = 0;
  await Promise.race([c.send('[turn:echo] ask touch x'), timeout()]);
  assert.deepStrictEqual([events.some((e) => e.type === 'permission'), events.filter((e) => e.type === 'text').map((e) => e.delta).join('')], [true, 'Allowed.'],
    "the turn's request reaches the page as a permission, and the answer reaches the turn");
});

test('a message that asks for one word or for [[quiet]] gets that reply alone, kept in the transcript, and the quiet one leaves the last reply where it was', async (t) => {
  const { shortReply, transcriptOf, SHORT_MS } = require(STAND_IN);
  assert.deepStrictEqual([shortReply('Reply with exactly the single word DATE and nothing else.'), shortReply('Reply with exactly [[quiet]] and nothing else.'), shortReply('Run the three calls.')],
    ['DATE', '[[quiet]]', null]);
  const cwd = tmp('cwd-short');
  const config = tmp('config-short');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_TRANSCRIPT: '1' } }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: config };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('storage-short'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const events = [];
  c.on((ev) => events.push(ev));
  const within = (p) => Promise.race([p, new Promise((_, reject) => { const x = setTimeout(() => reject(new Error('the turn did not end in 30 s')), 30000); x.unref(); })]);
  await within(c.send('Reply with exactly the single word DATE and nothing else.'));
  const words = events.filter((e) => e.type === 'text').map((e) => e.delta).join('');
  const reply = c.lastReplyAt;
  const ended = events.find((e) => e.type === 'turnEnd');
  assert.deepStrictEqual([words, events.some((e) => e.type === 'toolCall'), reply > 0], ['DATE', false, true], 'one answer of the word and no call');
  await within(c.send('Reply with exactly [[quiet]] and nothing else.'));
  assert.strictEqual(c.lastReplyAt, reply, 'the quiet reply leaves the last reply where it was');
  const file = transcriptOf(c.id, cwd, env);
  const recs = fs.readFileSync(file, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.deepStrictEqual(recs.map((r) => r.type), ['user', 'assistant', 'user', 'assistant'], 'each message and answer is a record of the transcript');
  assert.ok(recs.every((r) => r.sessionId === c.id && Date.parse(r.timestamp) > 0), 'each with the conversation and its time');
  /* Times from the two processes' clocks are compared only where one event follows the other: the turn's result is
     sent SHORT_MS after the word's record is stamped and heard after that, and the quiet record is stamped after the
     engine sent the quiet message, which it does once the word's turn has ended. */
  const wordAt = Date.parse(recs[1].timestamp), quietAt = Date.parse(recs[3].timestamp);
  assert.deepStrictEqual([ended.at - wordAt >= SHORT_MS, Math.max(wordAt, reply) < quietAt], [true, true],
    "the turn ending a moment after the word's record, and the word heard and kept before the quiet one");
  /* The engine stamps the word when it hears it and the stand-in stamps the word's record when it writes it, so either
     can be the later by a millisecond or more, as the two processes are scheduled. The row of a conversation open here
     takes the later of the two; the row read from the transcript alone, by an engine it is not open in, takes the
     record's. */
  const [row] = await engine.listSessions({ folders: [cwd] });
  assert.deepStrictEqual([row && row.id, row && row.lastReplyAt], [c.id, Math.max(wordAt, reply)],
    "the engine's row of the open conversation has the word's reply as the last one, not the quiet one after it");
  const other = createEngine({ env, storageDir: tmp('storage-short-other'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => other.dispose());
  const [fromFile] = await other.listSessions({ folders: [cwd] });
  assert.deepStrictEqual([fromFile && fromFile.id, fromFile && fromFile.lastReplyAt], [c.id, wordAt],
    "the row from the transcript has the word's record as the last reply, not the quiet one after it");
});

test('with the probes\' profile, the stoppable turn ends on an interrupt request as the program ends a turn stopped during a call, before the engine gives up on it', async (t) => {
  const turn = require(path.join(__dirname, 'helper', 'stand-in-turns', 'cc-probe.js'));
  const cwd = tmp('stoppable');
  const gates = tmp('stoppable-gates');
  const channels = () => [{ name: 'Stand-in', program: process.execPath, args: [STAND_IN], env: { CLAUDE_STAND_IN_PROFILE: 'cc-probe', T7_BG_GATES: gates } }];
  const env = { ...process.env, CLAUDE_CONFIG_DIR: tmp('config-stoppable') };
  for (const k of ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_ENTRYPOINT']) delete env[k];
  const engine = createEngine({ env, storageDir: tmp('storage-stoppable'), channels, log: () => {}, claudeSettings: () => ({}) });
  t.after(() => engine.dispose());
  const c = await engine.createSession(cwd, {});
  const events = [];
  let called = null;
  const call = new Promise((resolve) => { called = resolve; });
  c.on((ev) => { events.push(ev); if (ev.type === 'toolCall') called(ev); });
  const ended = c.send('[turn:cc-probe] stoppable');
  const within = (p, ms, what) => Promise.race([p, new Promise((_, reject) => { const x = setTimeout(() => reject(new Error(what)), ms); x.unref(); })]);
  const bash = await within(call, 20000, 'the turn did not call Bash in 20 s');
  const asked = Date.now();
  c.abort();
  const end = await within(ended, 8000, 'the turn did not end in 8 s of the interrupt');
  const result = events.find((e) => e.type === 'toolResult' && e.id === bash.id);
  assert.deepStrictEqual([bash.name, end.type, end.reason, !!result && result.isError, Date.now() - asked < 8000], ['Bash', 'turnEnd', 'aborted', true, true],
    'the call is stopped, its result an error, and the turn ends as stopped once the program has ended it');
  assert.ok(String(result.output || result.text || JSON.stringify(result)).includes('stopped while running'), JSON.stringify(result));
  assert.ok(turn.STOPPED.includes('stopped while running') && turn.INTERRUPT.startsWith('[Request interrupted'));
});

test('with the probes\' models profile, a model picked between two turns is the model the next turn runs on, and the program says it was set', async () => {
  const cwd = tmp('models');
  const child = cp.spawn(process.execPath, [STAND_IN, '--input-format', 'stream-json', '--output-format', 'stream-json'],
    { cwd, env: { ...process.env, CLAUDE_STAND_IN_PROFILE: 'cc-probe-models' }, stdio: ['pipe', 'pipe', 'ignore'] });
  const seen = [];
  const waiters = [];
  let buf = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (!line.trim()) continue;
      const m = JSON.parse(line);
      seen.push(m);
      for (const w of waiters.splice(0)) if (!w.ok(m)) waiters.push(w); else w.resolve(m);
    }
  });
  const next = (ok, what) => new Promise((resolve, reject) => {
    const hit = seen.find(ok);
    if (hit) { resolve(hit); return; }
    const x = setTimeout(() => reject(new Error(`no ${what} in 10 s`)), 10000);
    x.unref();
    waiters.push({ ok, resolve: (m) => { clearTimeout(x); resolve(m); } });
  });
  const write = (m) => child.stdin.write(`${JSON.stringify(m)}\n`);
  try {
    write({ type: 'control_request', request_id: 'r1', request: { subtype: 'initialize' } });
    const init = await next((m) => m.type === 'control_response' && m.response.request_id === 'r1', 'answer to initialize');
    assert.deepStrictEqual(init.response.response.models.map((m) => [m.value, m.displayName, m.supportsEffort]), [['default', 'Default', true], ['claude-stand-in-2', 'Stand-in 2', true]]);
    const result = (n) => next((m) => m.type === 'result' && seen.filter((x) => x.type === 'result').indexOf(m) === n, `result ${n + 1}`);
    const models = () => seen.filter((m) => (m.type === 'system' && m.subtype === 'init') || m.type === 'assistant').map((m) => (m.type === 'assistant' ? m.message.model : m.model));
    write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'First. Reply with the single word One.' }] } });
    await result(0);
    const before = models();
    write({ type: 'control_request', request_id: 'r2', request: { subtype: 'set_model', model: 'claude-stand-in-2' } });
    await next((m) => m.type === 'control_response' && m.response.request_id === 'r2', 'answer to set_model');
    const said = await next((m) => m.type === 'user' && typeof m.message.content === 'string' && m.message.content.includes('Set model to'), 'Set model to');
    write({ type: 'control_request', request_id: 'r3', request: { subtype: 'get_settings' } });
    const settings = await next((m) => m.type === 'control_response' && m.response.request_id === 'r3', 'answer to get_settings');
    write({ type: 'user', message: { role: 'user', content: [{ type: 'text', text: 'Second. Reply with the single word Two.' }] } });
    const second = await result(1);
    const after = models().slice(before.length);
    assert.deepStrictEqual([[...new Set(before)], said.message.content, settings.response.response.applied.model, [...new Set(after)], Object.keys(second.modelUsage)],
      [['claude-stand-in-1'], '<local-command-stdout>Set model to `claude-stand-in-2`</local-command-stdout>', 'claude-stand-in-2', ['claude-stand-in-2'], ['claude-stand-in-2']]);
  } finally {
    child.kill();
  }
});
