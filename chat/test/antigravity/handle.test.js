// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The ACP session handle (src/antigravity/handle.js) driven by a dialect, an event mapper and an agent of this file's
 * own, none of them any real agent's: "Peer", whose program is "peerd". A conversation is started, runs a turn, asks
 * a permission, takes a message into its running turn, is stopped, and goes on after its process exits and starts
 * again; the dialect's names, sign-in error and engine id come out where the handle uses them. The transport is the
 * ACP one (src/opencode/client.js), over two streams in this process. A last check reads handle.js itself for the names
 * of the agents that use it.
 *
 * The agent (createPeer) answers a prompt by its first word:
 *   wait   says "working." and keeps the turn open: session/cancel ends it as cancelled, and a prompt that comes
 *          meanwhile joins it, says "noted: <its text>" and ends it, answering both
 *   ask    asks permission to run a command, then says "allowed" or "denied"
 *   other  says "you said <text>"
 * Ids are made up.
 */
const nodeTest = require('node:test');
const test = (name, fn) => nodeTest(name, { timeout: 15000 }, fn);
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { PassThrough } = require('stream');
const transport = require('../../src/opencode/client');
const { EngineError } = require('../../../src/engines/contract');
const { fakePid } = require('../../../test/lib/fake-pids');

const HANDLE = path.join(__dirname, '..', '..', 'src', 'antigravity', 'handle.js');
const CWD = '/work/project';

const INIT = Object.freeze({
  protocolVersion: 1,
  agentCapabilities: { loadSession: true, promptCapabilities: {}, sessionCapabilities: { resume: {}, close: {} } },
  agentInfo: { name: 'Peer', version: '0.1.0' },
  authMethods: [],
});

/* Peer's config options: its model, and a depth that the conversation shows as its effort. */
function configOptions(s) {
  return [
    { id: 'model', name: 'Model', category: 'model', type: 'select', currentValue: s.model, options: [{ value: 'small', name: 'Small' }, { value: 'large', name: 'Large' }] },
    { id: 'depth', name: 'Depth', type: 'select', currentValue: s.depth, options: [{ value: 'shallow', name: 'Shallow' }, { value: 'deep', name: 'Deep' }] },
  ];
}

/* Agent number `n`, as a child process the handle started. `signedIn: false` answers session/new as wanting a log-in. */
function createPeer(n, { signedIn = true } = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.pid = fakePid(n);
  child.exitCode = null;
  child.signalCode = null;
  /* A real child keeps the event loop alive until it exits; so does this, so a stuck check times out instead. */
  const alive = setInterval(() => {}, 1 << 30);
  const received = [];
  const seen = new EventEmitter();
  const asked = new Map();
  const sessions = new Map();
  const turns = new Map();
  let askSeq = 0;
  let sessionSeq = 0;
  const running = () => child.exitCode === null && !child.signalCode;
  const write = (msg) => { if (running()) child.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`); };
  const exit = (code, signal = null) => {
    if (!running()) return;
    clearInterval(alive);
    child.exitCode = code;
    child.signalCode = signal;
    setImmediate(() => { child.stdout.end(); child.emit('exit', code, signal); });
  };
  child.kill = (signal) => { exit(null, signal || 'SIGTERM'); return true; };
  const say = (sessionId, text) => write({ method: 'session/update', params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } } });
  const ask = (method, params) => new Promise((resolve) => {
    const id = `peer-${++askSeq}`;
    asked.set(id, resolve);
    write({ id, method, params });
  });
  const stateOf = (id) => {
    if (!sessions.has(id)) sessions.set(id, { model: 'small', depth: 'shallow' });
    return sessions.get(id);
  };
  function endTurn(sessionId, stopReason) {
    const t = turns.get(sessionId);
    if (!t) return;
    turns.delete(sessionId);
    for (const id of t.ids) write({ id, result: { stopReason } });
  }
  async function prompt(msg) {
    const { sessionId } = msg.params;
    const text = msg.params.prompt.map((b) => b.text || '').join('');
    const turn = turns.get(sessionId);
    if (turn) {
      turn.ids.push(msg.id);
      say(sessionId, `noted: ${text}`);
      endTurn(sessionId, 'end_turn');
      return;
    }
    const word = text.split(/\s+/)[0];
    if (word === 'wait') {
      turns.set(sessionId, { ids: [msg.id] });
      say(sessionId, 'working.');
      return;
    }
    if (word === 'ask') {
      const r = await ask('session/request_permission', {
        sessionId,
        toolCall: { toolCallId: 'call_1', title: 'Run make', kind: 'execute', status: 'pending' },
        options: [{ optionId: 'yes', name: 'Yes', kind: 'allow_once' }, { optionId: 'no', name: 'No', kind: 'reject_once' }],
      });
      say(sessionId, r && r.outcome && r.outcome.optionId === 'yes' ? 'allowed' : 'denied');
    } else {
      say(sessionId, `you said ${text}`);
    }
    write({ id: msg.id, result: { stopReason: 'end_turn' } });
  }
  function take(msg) {
    received.push(msg);
    const m = msg.method;
    if (m === undefined) {
      const resolve = asked.get(msg.id);
      asked.delete(msg.id);
      if (resolve) resolve(msg.result);
    } else if (m === 'initialize') {
      write({ id: msg.id, result: INIT });
    } else if (m === 'session/new') {
      if (!signedIn) write({ id: msg.id, error: { code: -32000, message: 'Please log in' } });
      else { const id = `ses-${n}-${++sessionSeq}`; write({ id: msg.id, result: { sessionId: id, configOptions: configOptions(stateOf(id)) } }); }
    } else if (m === 'session/resume') {
      write({ id: msg.id, result: { configOptions: configOptions(stateOf(msg.params.sessionId)) } });
    } else if (m === 'session/set_config_option') {
      const s = stateOf(msg.params.sessionId);
      s[msg.params.configId] = msg.params.value;
      write({ id: msg.id, result: { configOptions: configOptions(s) } });
    } else if (m === 'session/prompt') {
      prompt(msg);
    } else if (m === 'session/cancel') {
      endTurn(msg.params.sessionId, 'cancelled');
    } else if (msg.id !== undefined) {
      write({ id: msg.id, result: {} });
    }
    seen.emit('message', msg);
  }
  let buf = '';
  child.stdin.setEncoding('utf8');
  child.stdin.on('data', (d) => {
    buf += d;
    for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
      const line = buf.slice(0, i);
      buf = buf.slice(i + 1);
      if (line.trim()) take(JSON.parse(line));
    }
  });
  const sent = (method) => received.filter((x) => x.method === method);
  return {
    child,
    exit,
    sent,
    methods: () => received.filter((x) => x.method).map((x) => x.method),
    /* Resolves once the agent has received `count` messages of `method`. */
    got(method, count = 1) {
      return new Promise((resolve) => {
        if (sent(method).length >= count) { resolve(); return; }
        const on = () => { if (sent(method).length >= count) { seen.off('message', on); resolve(); } };
        seen.on('message', on);
      });
    },
  };
}

/* An event mapper of the fewest events the handle's turns need. */
function createMapper({ now }) {
  return {
    begin: (turnId, text, at) => [{ type: 'turnStart', turnId, at }, { type: 'userMessage', text, at }],
    update: (u) => (u && u.sessionUpdate === 'agent_message_chunk' ? [{ type: 'text', delta: u.content.text }] : []),
    end(result, error) {
      if (error) return [{ type: 'turnEnd', reason: error.message === 'aborted' ? 'aborted' : 'error', error: { message: error.message }, at: now() }];
      return [{ type: 'turnEnd', reason: result && result.stopReason === 'cancelled' ? 'aborted' : 'endTurn', at: now() }];
    },
    permission: (requestId, toolCall) => ({ tool: 'shell', events: [{ type: 'permission', requestId, toolId: toolCall && toolCall.toolCallId }] }),
    settled: (requestId, decision) => [{ type: 'permissionSettled', requestId, decision }],
    replayStart() {},
    replayEnd: () => [],
    snapshot: () => null,
    restore() {},
  };
}
const mapper = { createMapper, imageAttachment: (name, mediaType) => ({ kind: 'image', name, mediaType }) };

const PREFIX = 'peer:';
const dialect = Object.freeze({
  id: 'peer',
  label: 'Peer',
  program: 'peerd',
  authMessage: 'Log in to Peer first',
  isAuthError: (e) => !!e && e.code === -32000 && /log in/i.test(String(e.message || '')),
  sessionId: /^ses-\d+-\d+$/,
  modelOption: 'model',
  shownOptions: Object.freeze([['effort', 'depth']]),
  modelId: (v) => `${PREFIX}${v}`,
  modelValue: (m) => {
    const id = String((m && typeof m === 'object' ? m.invokeId || m.id : m) || '');
    return id.startsWith(PREFIX) ? id.slice(PREFIX.length) : id;
  },
  models: () => [],
  modelCache: 'peer-models.json',
});

/*
 * A handle on Peer. `plans[i]` are the options of the i-th agent started (the last one's for those after it), and
 * `checkpoint`, when given, is each agent's child.checkpoint(), as a runner of the conversation host has.
 */
function setup(t, { plans = [], checkpoint, runner = {} } = {}) {
  const { createAcpHandle } = require('../../src/antigravity/handle');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-tower-acp-handle-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  /* The handle's own timers do not keep the event loop alive, as an engine's must not; while no agent runs, as between
     one's exit and the start of the next, this keeps the check alive instead. */
  const alive = setInterval(() => {}, 1 << 30);
  t.after(() => clearInterval(alive));
  const peers = [];
  const launches = [];
  const lines = [];
  const starts = new EventEmitter();
  const ag = createAcpHandle({
    transport,
    mapper,
    dialect,
    runner: {
      root,
      find: () => ({ path: '/fake/bin/peerd', version: { major: 0, minor: 1, patch: 0, text: '0.1.0' } }),
      args: (channel) => [...channel.args, 'serve'],
      start: (launch) => {
        const peer = createPeer(peers.length + 1, plans[peers.length] || plans[plans.length - 1] || {});
        if (checkpoint) peer.child.checkpoint = checkpoint;
        peers.push(peer);
        launches.push(launch);
        setImmediate(() => starts.emit('start', peers.length));
        return { child: peer.child, stderrTail: () => '' };
      },
      idleStopMs: 0,
      restartFirstMs: 5,
      ...runner,
    },
    hooks: {
      channels: () => [{ name: 'Main', program: '', args: ['--quiet'], env: { PEER_TOKEN: 't' } }],
      baseEnv: () => ({ PATH: '/usr/bin' }),
      log: (l) => lines.push(l),
    },
  });
  t.after(() => ag.dispose());
  /* Resolves once `count` agents have been started. */
  const started = (count) => new Promise((resolve) => {
    if (peers.length >= count) { resolve(); return; }
    const on = (k) => { if (k >= count) { starts.off('start', on); resolve(); } };
    starts.on('start', on);
  });
  return { ag, peers, launches, lines, started };
}

function record(conv) {
  const events = [];
  conv.on((ev) => events.push(ev));
  return events;
}
function nextEvent(conv, pred) {
  return new Promise((resolve) => {
    const off = conv.on((ev) => { if (pred(ev)) { off(); resolve(ev); } });
  });
}
const shown = (events) => events.filter((e) => e.type !== 'pending' && e.type !== 'options');

test("a conversation is started with session/new in its folder, on the program the runner finds with the channel's arguments", async (t) => {
  const { ag, peers, launches } = setup(t);
  const conv = await ag.createSession(CWD, { folders: [CWD, '/work/other'] });
  assert.deepEqual([launches[0].command, launches[0].args], ['/fake/bin/peerd', ['--quiet', 'serve']]);
  assert.deepEqual([launches[0].env.PATH, launches[0].env.PEER_TOKEN], ['/usr/bin', 't']);
  assert.equal(peers[0].sent('initialize')[0].params.protocolVersion, 1);
  assert.deepEqual(peers[0].sent('session/new')[0].params, { cwd: CWD, mcpServers: [] }, 'no additionalDirectories where the agent takes none');
  assert.equal(conv.id, 'ses-1-1');
  assert.equal(conv.cwd, CWD);
  assert.equal(conv.status, 'idle');
  assert.deepEqual(conv.options(), [{ id: 'effort', name: 'Depth', value: 'shallow', values: [{ value: 'shallow', name: 'Shallow' }, { value: 'deep', name: 'Deep' }] }]);
  assert.equal(conv.getModel(), 'peer:small');
  await conv.setOption('effort', 'deep');
  await conv.setModel('peer:large');
  assert.deepEqual(peers[0].sent('session/set_config_option').map((m) => [m.params.configId, m.params.value]), [['depth', 'deep'], ['model', 'large']]);
  assert.equal(conv.getModel(), 'peer:large');
  assert.equal(await ag.owns(conv.id), true);
  assert.equal(await ag.owns('not-a-peer-id'), false);
});

test("a turn: the message is shown, taken once the agent begins on it, and the agent's reply ends with the prompt's answer", async (t) => {
  const { ag, peers } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const end = await conv.send('hello');
  assert.equal(end.reason, 'endTurn');
  assert.deepEqual(peers[0].sent('session/prompt')[0].params, { sessionId: conv.id, prompt: [{ type: 'text', text: 'hello' }] });
  const evs = shown(events);
  assert.deepEqual(evs.map((e) => e.type), ['turnStart', 'userMessage', 'userMessageTaken', 'text', 'turnEnd']);
  assert.equal(evs[1].ownId, true);
  assert.deepEqual(evs[2], { type: 'userMessageTaken', messageId: evs[1].messageId });
  assert.equal(evs[3].delta, 'you said hello');
  assert.equal(conv.status, 'idle');
  assert.ok(conv.lastReplyAt >= conv.lastUserAt && conv.lastUserAt > 0);
});

test('a permission request waits for the page and goes back as the option the decision picks', async (t) => {
  const { ag, peers } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const seen = [];
  conv.on((ev) => {
    if (ev.type !== 'permission') return;
    seen.push([conv.status, conv.waitingTool, conv.waitingKind]);
    const decision = seen.length === 1 ? 'allowOnce' : 'deny';
    setImmediate(() => assert.equal(conv.respondPermission(ev.requestId, decision), true));
  });
  assert.equal((await conv.send('ask once')).reason, 'endTurn');
  assert.equal((await conv.send('ask again')).reason, 'endTurn');
  assert.deepEqual(seen, [['waiting', 'shell', 'permission'], ['waiting', 'shell', 'permission']]);
  assert.deepEqual(peers[0].sent(undefined).map((m) => m.result.outcome), [{ outcome: 'selected', optionId: 'yes' }, { outcome: 'selected', optionId: 'no' }]);
  assert.deepEqual(events.filter((e) => e.type === 'permissionSettled').map((e) => e.decision), ['allowOnce', 'deny']);
  assert.deepEqual(events.filter((e) => e.type === 'text').map((e) => e.delta), ['allowed', 'denied']);
  assert.equal(conv.status, 'idle');
});

test('a message sent while a turn runs goes to the agent at once and joins that turn', async (t) => {
  const { ag, peers } = setup(t);
  const conv = await ag.createSession(CWD);
  const events = record(conv);
  const first = conv.send('wait for me');
  await nextEvent(conv, (e) => e.type === 'text' && e.delta === 'working.');
  const second = conv.send('and this');
  await peers[0].got('session/prompt', 2);
  assert.deepEqual(peers[0].sent('session/prompt')[1].params, { sessionId: conv.id, prompt: [{ type: 'text', text: 'and this' }] });
  const [a, b] = await Promise.all([first, second]);
  assert.equal(a.reason, 'endTurn');
  assert.equal(b, a, 'both end with the turn they are in');
  const types = shown(events).map((e) => e.type);
  assert.equal(types.filter((x) => x === 'turnStart').length, 1);
  assert.equal(types.filter((x) => x === 'turnEnd').length, 1);
  const joined = events.filter((e) => e.type === 'userMessage')[1];
  assert.equal(joined.text, 'and this');
  assert.ok(events.some((e) => e.type === 'userMessageTaken' && e.clientId === joined.clientId), 'the agent took it into the turn');
  assert.deepEqual(events.filter((e) => e.type === 'text').map((e) => e.delta), ['working.', 'noted: and this']);
});

test('stopping a turn sends session/cancel, and the turn ends stopped', async (t) => {
  const { ag, peers } = setup(t);
  const conv = await ag.createSession(CWD);
  const ending = conv.send('wait here');
  await nextEvent(conv, (e) => e.type === 'text' && e.delta === 'working.');
  assert.equal(conv.status, 'working');
  conv.abort();
  const end = await ending;
  assert.equal(end.reason, 'aborted');
  assert.deepEqual(peers[0].sent('session/cancel').map((m) => m.params), [{ sessionId: conv.id }]);
  assert.equal(conv.status, 'idle');
  assert.equal((await conv.send('hello')).reason, 'endTurn', 'the next message starts a turn of its own');
});

test('a process that exits while a conversation is open starts again, and takes the conversation up with session/resume', async (t) => {
  const { ag, peers, lines, started } = setup(t);
  const conv = await ag.createSession(CWD);
  peers[0].exit(143);
  await started(2);
  await peers[1].got('initialize');
  assert.ok(lines.includes('peerd is not running while conversations are open here: starting it again in 5 ms'), lines.join('\n'));
  const end = await conv.send('hello');
  assert.equal(end.reason, 'endTurn');
  assert.deepEqual(peers[1].methods(), ['initialize', 'session/resume', 'session/prompt']);
  assert.deepEqual(peers[1].sent('session/resume')[0].params, { sessionId: conv.id, cwd: CWD, mcpServers: [] });
  assert.equal(peers.length, 2);
});

test("the dialect's words: its sign-in error, its names in what the handle says, and its id in the checkpoint", async (t) => {
  const kept = [];
  const out = setup(t, { plans: [{ signedIn: false }, {}], checkpoint: (s) => kept.push(s) });
  await assert.rejects(out.ag.createSession(CWD), (e) => e instanceof EngineError && e.code === 'auth' && e.message === 'Log in to Peer first');
  assert.equal(out.ag.needsSignIn(), true);
  assert.ok(out.lines.includes('peerd asks for a sign-in'));
  await out.ag.restart();
  const conv = await out.ag.createSession(CWD);
  assert.equal(out.ag.needsSignIn(), false);
  assert.equal(kept[kept.length - 1].engine, 'peer');
  assert.deepEqual(Object.keys(kept[kept.length - 1].sessions), [conv.id]);
  const ending = conv.send('wait a while');
  await nextEvent(conv, (e) => e.type === 'text' && e.delta === 'working.');
  out.peers[1].exit(1);
  const end = await ending;
  assert.deepEqual([end.reason, end.error.message], ['error', 'Peer exited (code 1)']);
  await out.ag.dispose();
  await assert.rejects(out.ag.createSession(CWD), (e) => e instanceof EngineError && e.message === 'The Peer engine has been closed');
});

/*
 * The text of a JavaScript source's comments and of the rest, its code, apart. Strings, template literals and regular
 * expressions are code, so a comment marker inside one does not begin a comment, nor a quote inside a comment a string.
 */
function splitSource(src) {
  const comments = [];
  let code = '';
  let i = 0;
  let braces = 0;
  /* The brace depth at which each open template literal's ${ began. */
  const subs = [];
  /* The code just before, for telling a regular expression from a division. */
  let prev = '';
  const regexAfter = /^[(,=:[!&|?{};+\-*%<>~^]$|^(return|typeof|case|in|of|new|delete|void|throw|yield|await|else|do)$/;
  const template = (from) => {
    let j = from;
    while (j < src.length) {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '`') return { end: j + 1, open: false };
      if (src[j] === '$' && src[j + 1] === '{') return { end: j + 2, open: true };
      j++;
    }
    return { end: j, open: false };
  };
  while (i < src.length) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '/' && d === '/') {
      const e = src.indexOf('\n', i);
      const end = e < 0 ? src.length : e;
      comments.push(src.slice(i, end));
      i = end;
    } else if (c === '/' && d === '*') {
      const e = src.indexOf('*/', i + 2);
      const end = e < 0 ? src.length : e + 2;
      comments.push(src.slice(i, end));
      i = end;
    } else if (c === '\'' || c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      code += src.slice(i, j + 1);
      i = j + 1;
      prev = 'x';
    } else if (c === '`' || (c === '}' && subs.length && subs[subs.length - 1] === braces)) {
      if (c === '}') subs.pop();
      const r = template(i + 1);
      code += src.slice(i, r.end);
      i = r.end;
      if (r.open) subs.push(braces);
      prev = 'x';
    } else if (c === '/' && (prev === '' || regexAfter.test(prev))) {
      let j = i + 1;
      let inClass = false;
      while (j < src.length && src[j] !== '\n') {
        if (src[j] === '\\') { j += 2; continue; }
        if (inClass) { if (src[j] === ']') inClass = false; } else if (src[j] === '[') inClass = true; else if (src[j] === '/') break;
        j++;
      }
      j++;
      while (j < src.length && /[a-z]/i.test(src[j])) j++;
      code += src.slice(i, j);
      i = j;
      prev = 'x';
    } else if (/[A-Za-z0-9_$]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_$]/.test(src[j])) j++;
      prev = src.slice(i, j);
      code += prev;
      i = j;
    } else {
      if (c === '{') braces++;
      else if (c === '}') braces--;
      if (!/\s/.test(c)) prev = c;
      code += c;
      i++;
    }
  }
  return { comments, code };
}

/* How the paragraph of handle.js's header that names the hooks still to add begins; it ends at the header's next empty
   line or its end. It is the one place the names of the agents may appear. */
const MIGRATION_HEAD = 'When OpenCode moves onto this handle';
const SPECIFIC = /antigravity|agy|gemini|opencode/i;

test("handle.js names no agent: neither its code nor its comments, but for the header's paragraph of hooks still to add", () => {
  /* The split itself, on what would fool it: a comment marker in a string, a template or a regular expression. */
  const sample = [
    "const a = '// opencode in a string';",
    'const b = /\\/\\/ agy/g; // a comment: one',
    'const c = `/* gemini ${\'x\' + `${1}`} */`;',
    '/* a block: two */ const d = 1 / 2 / 3;',
  ].join('\n');
  const parts = splitSource(sample);
  assert.deepEqual(parts.comments, ['// a comment: one', '/* a block: two */']);
  for (const name of ['opencode in a string', '/\\/\\/ agy/g', 'gemini', '1 / 2 / 3']) assert.ok(parts.code.includes(name), name);

  const src = fs.readFileSync(HANDLE, 'utf8');
  const { comments, code } = splitSource(src);
  assert.equal(src.split(MIGRATION_HEAD).length, 2, 'the paragraph is there, once');
  const header = comments.find((c) => c.startsWith('/*')) || '';
  const lines = header.split('\n');
  const from = lines.findIndex((l) => l.includes(MIGRATION_HEAD));
  assert.ok(from > 0, 'the paragraph is in the header');
  let to = from + 1;
  while (to < lines.length && !/^\s*\*\s*$/.test(lines[to]) && !/\*\/\s*$/.test(lines[to])) to++;
  const paragraph = lines.slice(from + 1, to);
  assert.ok(paragraph.length >= 10, `the paragraph names the hooks, one a line: ${paragraph.length}`);
  const rest = [lines.slice(0, from).concat(lines.slice(to)).join('\n'), ...comments.filter((c) => c !== header)];
  const named = (text) => text.split('\n').filter((l) => SPECIFIC.test(l)).map((l) => l.trim());
  assert.deepEqual(named(code), [], 'the code');
  assert.deepEqual(rest.flatMap(named), [], 'the comments');
});
