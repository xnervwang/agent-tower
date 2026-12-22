// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * What the user is told when a request of this window found no background process (the conversation host) to take
 * it: none runs, the user stopped it, its entry refused the connection, it did not answer, the connection was lost, or
 * it is stopping. Each is said in the words of the background process's own notices (src/host/background.js), "The
 * background process could not be reached: ...", with the reason in plain words and no path of this machine, where the
 * connection's own error names the entry it tried. Said so by Restart Background Process, Stop Background
 * Conversations, a page's error notices (src/ui/chat-panel.js showError) and the tab of a conversation that could not be
 * opened (src/host/session-manager.js open). An error the host answered with, such as an engine's program that could
 * not be started (spawn ... ENOENT), is said as before, whatever its code. The errors are the window's real connection
 * (src/agent-host/client.js) to entries the test makes: none, a listener that was killed, one that says nothing, one
 * that hangs up, and a stand-in host that goes through the handshake and then answers each request as the test says.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const childProcess = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { createClient, handshake } = require('../../../src/agent-host/client');
const { dirs, instanceDirs } = require('../../../src/agent-host/dirs');
const { proof } = require('../../../src/agent-host/files');
const background = require('../../src/host/background');
const { createSessionManager } = require('../../src/host/session-manager');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const SAID = (why) => `The background process could not be reached: ${why}.`;
const bases = [];
const baseDir = () => { const b = fs.mkdtempSync(path.join(os.tmpdir(), 'at-unreached-')); bases.push(b); return b; };
test.after(() => { for (const b of bases) fs.rmSync(b, { recursive: true, force: true }); });

/* The rejection of `method` on a connection of the window's own to `d`, which starts no host. */
async function failure(d, { method = 'conversations', ...deps } = {}) {
  const c = createClient({ d, version: 't', connectMs: 1, ...deps });
  try { await c.request(method); } catch (e) { return e; } finally { c.close(); }
  throw new Error(`${method} was answered`);
}
const listen = (server, where) => new Promise((resolve, reject) => { server.once('error', reject); server.listen(where, resolve); });
const entryOf = (base) => { const d = dirs(base); if (process.platform !== 'win32') fs.mkdirSync(path.dirname(d.socket), { recursive: true }); return d; };

/* A host that goes through the handshake (wire.js, client.js) and hands each request after it to `onRequest(m, sock)`. */
async function standIn(onRequest) {
  const d = entryOf(baseDir());
  const id = crypto.randomBytes(8).toString('hex');
  const secret = crypto.randomBytes(32).toString('hex');
  const file = instanceDirs(d, id).secret;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${secret}\n`, { mode: 0o600 });
  const server = net.createServer((s) => {
    s.setEncoding('utf8');
    s.on('error', () => {});
    s.write(`${JSON.stringify({ method: 'challenge', params: { instanceId: id, nonce: crypto.randomBytes(8).toString('hex') } })}\n`);
    let buf = '';
    s.on('data', (x) => {
      buf += x;
      for (let i = buf.indexOf('\n'); i >= 0; i = buf.indexOf('\n')) {
        const m = JSON.parse(buf.slice(0, i));
        buf = buf.slice(i + 1);
        if (m.method === 'hello') s.write(`${JSON.stringify({ id: 0, result: { proof: proof(secret, m.params.nonce), protocol: 1 } })}\n`);
        else onRequest(m, s);
      }
    });
  });
  await listen(server, d.socket);
  return { d, close: () => new Promise((r) => server.close(() => r())) };
}
const answerWith = (error) => (m, s) => s.write(`${JSON.stringify({ id: m.id, error })}\n`);

/* The window's real failures, by what it found, each with the words the user is to read. */
async function failures() {
  const out = [];
  {
    const d = entryOf(baseDir());
    out.push({ what: 'no host runs', e: await failure(d), said: SAID('it is not running'), entry: d.socket });
    out.push({ what: 'the user stopped the host', e: await failure(d, { mayStart: () => false, start: () => {} }), said: SAID('it has been stopped'), entry: d.socket });
  }
  if (process.platform !== 'win32') {
    /* A host that was killed leaves its entry behind, which then refuses connections. */
    const d = entryOf(baseDir());
    const child = childProcess.spawn(process.execPath, ['-e', 'require("net").createServer().listen(process.argv[1], () => process.stdout.write("up"))', d.socket], { stdio: ['ignore', 'pipe', 'ignore'] });
    await new Promise((r) => child.stdout.once('data', r));
    const exited = new Promise((r) => child.once('exit', r));
    child.kill('SIGKILL');
    await exited;
    out.push({ what: 'the host was killed', e: await failure(d), said: SAID('it refused the connection'), entry: d.socket });
  }
  {
    const d = entryOf(baseDir());
    const quiet = net.createServer((s) => { s.on('error', () => {}); });
    await listen(quiet, d.socket);
    let e = null;
    try { await handshake(d, { timeoutMs: 30 }); } catch (err) { e = err; }
    await new Promise((r) => quiet.close(() => r()));
    out.push({ what: 'the host did not answer', e, said: SAID('it did not answer'), entry: d.socket });
  }
  {
    const d = entryOf(baseDir());
    const rude = net.createServer((s) => { s.on('error', () => {}); s.end(); });
    await listen(rude, d.socket);
    out.push({ what: 'the host hung up', e: await failure(d), said: SAID('the connection to it was lost'), entry: d.socket });
    await new Promise((r) => rude.close(() => r()));
  }
  {
    const h = await standIn((m, s) => s.destroy());
    out.push({ what: 'the connection dropped while the request waited', e: await failure(h.d), said: SAID('the connection to it was lost'), entry: h.d.socket });
    await h.close();
  }
  {
    const h = await standIn(answerWith({ message: 'the conversation host is stopping', code: 'stopping' }));
    out.push({ what: 'the host is stopping', e: await failure(h.d), said: SAID('it is stopping'), entry: h.d.socket });
    await h.close();
  }
  return out;
}

/* The host's answers that are errors of its engines, whose codes are those of a connection's errors. */
async function answers() {
  const out = [];
  for (const error of [{ message: 'spawn /opt/agent/bin/claude ENOENT', code: 'ENOENT' }, { message: 'the conversation was closed', code: 'closed' },
    { message: 'connect ECONNREFUSED 127.0.0.1:4096', code: 'ECONNREFUSED' }]) {
    const h = await standIn(answerWith(error));
    out.push({ e: await failure(h.d, { method: 'createSession' }), said: error.message });
    await h.close();
  }
  return out;
}

let found = null;
const real = async () => { if (!found) found = await failures(); return found; };

test('Restart Background Process says why it found no background process in plain words, naming no path of this machine', async () => {
  for (const { what, e, said, entry } of await real()) {
    const told = [];
    assert.equal(await background.restartBackground({ confirm: async () => true, tell: (t) => told.push(t), askHost: () => Promise.reject(e) }), false, what);
    assert.deepEqual(told, [said], what);
    assert.ok(!told[0].includes(entry) && !told[0].includes(os.tmpdir()), `${what}: the notice names no path`);
  }
});

test('Stop Background Conversations says it in the same words when the host could not be reached to list or stop its conversations', async () => {
  for (const { what, e, said } of await real()) {
    const listing = [];
    await background.stopBackground({ confirm: async () => true, tell: (t) => listing.push(t), askHost: () => Promise.reject(e) });
    assert.deepEqual(listing, [said], `${what}, listing`);
    const stopping = [];
    await background.stopBackground({ confirm: async () => true, tell: (t) => stopping.push(t), askHost: (m) => (m === 'conversations' ? Promise.resolve([]) : Promise.reject(e)) });
    assert.deepEqual(stopping, [said], `${what}, stopping`);
  }
});

test('a page\'s error notice says it in the same words; an error the host answered with is said as it is', async () => {
  const vscode = createFakeVscode();
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = 'claude';
  const chat = new ChatPanel({ vscode, panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    for (const { what, e, said } of await real()) {
      chat.showError(e);
      await new Promise((r) => setImmediate(r));
      assert.equal(vscode.rec.errors[vscode.rec.errors.length - 1], said, what);
    }
    for (const { e, said } of await answers()) {
      chat.showError(e);
      await new Promise((r) => setImmediate(r));
      assert.equal(vscode.rec.errors[vscode.rec.errors.length - 1], said, `the host's answer "${said}" is not taken for a host that could not be reached`);
    }
  } finally { chat.dispose(); }
});

test('the tab of a conversation that could not be opened says it in the same words; an engine\'s error is said as it is', async () => {
  const A = '3f2b6c1e-0000-4000-8000-00000000000a';
  const opened = async (err) => {
    const manager = createSessionManager({ info: async (id) => ({ id, cwd: '/work/folder', status: 'idle' }), makeConversation: async () => { throw err; }, now: () => 5000 });
    return manager.open(A);
  };
  for (const { what, e, said } of await real()) {
    const r = await opened(e);
    assert.deepEqual([r.ok, r.error], [false, said], what);
  }
  for (const { e, said } of await answers()) {
    const r = await opened(e);
    assert.deepEqual([r.ok, r.error, r.code], [false, said, e.code], 'the engine\'s error and code, as before');
  }
});

test('the other notices of a request that found no background process say it in the same words; one the host answered stays as it was', async () => {
  const [{ e, said }] = await real();
  const [engineError] = await answers();
  const last = (list) => { const x = list[list.length - 1]; return Array.isArray(x) ? x[0] : x; };
  /* A message whose model is to be picked first, when listing the models found no host (src/host/model-choice.js). */
  {
    const { withModelChoice } = require('../../src/host/model-choice');
    const told = [];
    const f = withModelChoice(createFakeConversation({ turns: [] }), { needsChoice: true, choose: () => Promise.reject(e), tell: (t) => told.push(t) });
    assert.deepEqual([await f.send('hello'), told], [null, [said]], 'a message whose models could not be listed');
  }
  /* Review Changes of an OpenCode conversation (src/host/opencode-changes.js). */
  {
    const O = require('../../src/host/opencode-changes');
    const vscode = createFakeVscode();
    const c = O.createOpenCodeChanges({ vscode, id: 'ses_test0001', post: () => {}, conversation: { on: () => () => {}, sessionChanges: () => Promise.reject(e) } });
    try { assert.deepEqual([await c.review(), last(vscode.rec.warnings)], ['failed', said], 'the changes of an OpenCode conversation'); } finally { c.dispose(); O.resetForTests(); }
  }
  /* Codex's speed, through the host's Codex engine (src/host/codex-commands.js). */
  {
    const { createCodexCommands, COMMANDS } = require('../../src/host/codex-commands');
    for (const [err, words] of [[e, said], [engineError.e, `Codex could not list its speeds: ${engineError.said}`]]) {
      const vscode = createFakeVscode();
      const backend = { engines: () => [], engine: () => ({ serviceTiers: () => Promise.reject(err), setServiceTier: async () => {} }), engineOf: () => '',
        onDidChangeSessions: () => ({ dispose() {} }) };
      const cmds = createCodexCommands({ vscode, backend, folder: () => '', front: () => '', conversation: () => null, extensionUri: Uri.file(ROOT) });
      const subs = cmds.register();
      try {
        assert.equal(await vscode.rec.registered.get(COMMANDS.cycleSpeed)(), false);
        assert.equal(last(vscode.rec.errors), words, err === e ? 'Codex\'s speeds, which the host could not be reached for' : 'an error of Codex the host answered with stays as it was');
      } finally { for (const s of subs) { try { s.dispose(); } catch (_) { /* gone */ } } }
    }
  }
  /* Ending an earlier background process that holds a conversation (src/host/held-host.js). */
  {
    const held = require('../../src/host/held-host');
    const vscode = createFakeVscode({ warning: held.END });
    const action = held.actionFor({ vscode, endHeld: () => Promise.reject(e) }, 'ses_test0002', { code: 'leaseHeld', held: { pid: 4242, instanceId: 'abcdef0123456789', conversations: [] } });
    await action.run();
    assert.equal(last(vscode.rec.warnings), said, 'ending the earlier background process');
  }
});

test('a background process the user stopped is said to be stopped however long the first try to reach it took', async () => {
  const d = entryOf(baseDir());
  const now = Date.now;
  let reads = 0;
  /* Every reading of the clock after the first, which sets the time to connect, is an hour later: the first try took
     longer than that time, as on a busy machine. */
  Date.now = () => now() + (reads++ ? 3600000 : 0);
  let e = null;
  try { e = await failure(d, { mayStart: () => false, start: () => {}, connectMs: 1000 }); } finally { Date.now = now; }
  assert.ok(reads > 0, 'the time to connect was set by the clock');
  assert.equal(e && e.code, 'notRunning');
  assert.equal(background.unreachedNotice(e), SAID('it has been stopped'));
});
