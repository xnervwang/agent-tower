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
