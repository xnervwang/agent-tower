// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages between conversations through Agent Tower's own core (its src/messages.js), with this extension's source and
 * stand-ins for Claude Code and Codex sources registered as Agent Tower docs/protocol.md describes them: the Claude
 * Code one has its SendMessage channel as well as Agent Tower's, the Codex one only Agent Tower's. Each pair of agents
 * that includes this one is tried in both directions. A message sent from this extension's side goes through the
 * plugin's real message-tool.js.
 *
 * The core is the Agent Tower these pages are part of (the folder above chat/).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const cp = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const ap = require('../../src/host/agenttower-source');
const { createMessageChecks } = require('../../src/host/messages');
const { createSessionManager } = require('../../src/host/session-manager');
const vm = require('../../src/ui/view-model');

const ROOT = path.join(__dirname, '..', '..');
const CORE = path.join(ROOT, '..');
const M = require(path.join(CORE, 'src', 'messages.js'));
const { OPENCODE_IDS } = require(path.join(CORE, 'src', 'source-ids.js'));
const HOOKS = path.join(ROOT, 'opencode-plugin', 'agent-work-plan', 'hooks');

const A = 'ses_0000000000AAAAAAAAAAAAAA';
const B = 'ses_0000000000BBBBBBBBBBBBBB';
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const SEND = 'claude-code-send-message';
const KEYS = { cc: `claude-code:${CC}`, codex: `codex:${CX}`, a: `opencode-plus:${A}`, b: `opencode-plus:${B}` };
const settle = (ms) => new Promise((r) => setTimeout(r, ms));

/* A stand-in for the backend's conversation; call() reports a tool call. */
function conversation() {
  const listeners = new Set();
  let t = 1000;
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const c = {
    events: [],
    sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    send(text) {
      c.sent.push(text);
      t += 10;
      for (const ev of [{ type: 'turnStart', turnId: `t${t}`, at: t }, { type: 'userMessage', text, at: t + 1 }, { type: 'text', delta: 'ok', at: t + 2 },
        { type: 'turnEnd', turnId: `t${t}`, reason: 'endTurn', at: t + 5 }]) { c.events.push(ev); fire(ev); }
      return Promise.resolve({ reason: 'endTurn' });
    },
    call(to, text) { fire({ type: 'toolCall', id: `c${++t}`, name: 'message_conversation', input: { to, text } }); },
  };
  return c;
}

/* A stand-in for another agent extension's source, receiving on Agent Tower's channel. */
function standIn(id, label, channels) {
  const got = [];
  return {
    got,
    source: {
      protocol: 1, id, label, features: ['messages'],
      messaging: { generic: true, channels, addressOf: (ch, sid) => `name-${sid.slice(0, 4)}`, instructionFor: (ch, address) => `Send it with SendMessage to "${address}".` },
      madeRequest: async () => true,
      canDeliver: () => true,
      deliverAnswer: async (sessionId, text) => { got.push({ sessionId, text }); return { outcome: 'submitted' }; },
    },
  };
}

/* One machine: this extension's two conversations A ("Fix CI") and B ("Parser fix") open in a window, a Claude Code
   conversation ("Release work") and a Codex one ("Docs pass"), and Agent Tower's core taking the requests. With
   `claudeHere`, the Claude Code conversation is open in the same window's session manager too, as the chat pages show
   every engine's conversations, and the window tells it apart as not OpenCode's (deps.isOwn). With `claudeListed`
   false, the list the core reads does not have the Claude Code conversation. */
async function machine(t, { bypass = false, claudeHere = false, claudeListed = true } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-msg-core-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const convs = { [A]: conversation(), [B]: conversation(), ...(claudeHere ? { [CC]: conversation() } : {}) };
  const titles = { [A]: 'Fix CI', [B]: 'Parser fix', [CC]: 'Release work' };
  const manager = createSessionManager({ makeConversation: ({ id }) => convs[id], info: (id) => ({ title: titles[id], cwd: '/w', status: 'idle' }), isLooking: () => false });
  const checks = createMessageChecks({ isOpen: (id) => manager.has(id), confirmMs: 3000, pollMs: 25 });
  for (const id of [A, B]) { await manager.open(id); checks.track(id, convs[id]); }
  if (claudeHere) await manager.open(CC);
  convs[A].send('Look at the failing job.');
  convs[B].send('Fix the parser.');
  const drafts = [];
  const oc = ap.createAgentTowerSource({
    manager, planDir: () => path.join(home, 'plans'), reveal: async () => true, openHere: async () => true, trusted: () => true,
    ...(claudeHere ? { isOwn: (id) => id !== CC } : {}),
    messages: {
      madeRequest: (id, kind, text, details) => checks.madeRequest(id, kind, text, details),
      bypasses: () => bypass,
      draft: async (id, text) => { drafts.push({ id, text }); return { outcome: 'drafted' }; },
    },
  });
  const cc = standIn('claude-code', 'Claude Code', [{ id: SEND, send: true, receive: true, reach: 'machine' }]);
  const codex = standIn('codex', 'Codex', []);
  const sources = { 'opencode-plus': oc.source, 'claude-code': cc.source, codex: codex.source };
  /* The members of Agent Tower's registry (src/sources.js) that src/messages.js reads; as there, OpenCode's source is
     found under either of its ids. */
  const idOf = (id) => (OPENCODE_IDS.includes(id) ? 'opencode-plus' : id);
  const registry = { get: (id) => sources[idOf(id)] || null, entry: (id) => (sources[idOf(id)] ? { id: idOf(id), source: sources[idOf(id)] } : null) };
  let rows = [];
  const index = async () => {
    const own = (await oc.source.listConversations()).map((c) => ({ sourceId: 'opencode-plus', label: 'OpenCode', open: true, ...c }));
    rows = [...own, ...(claudeListed ? [{ sourceId: 'claude-code', sessionId: CC, title: 'Release work', label: 'Claude Code', open: true, running: true, lastActiveAt: 1, lastUserAt: 0 }] : []),
      { sourceId: 'codex', sessionId: CX, title: 'Docs pass', label: 'Codex', open: true, running: true, lastActiveAt: 1, lastUserAt: 0 }];
  };
  await index();
  let n = 0;
  const mail = M.createMessages({
    home, registry, index: () => rows, showsSender: () => true, max: () => 5, claimLaterMs: 0,
    /* deliver() hands the text to the receiver's source with a delivery id, as Agent Tower's answers.js does. */
    deliver: (target) => registry.get(target.sourceId).deliverAnswer(target.sessionId, target.text, { deliveryId: `d${++n}` }),
  });
  const timer = setInterval(() => { index().then(() => mail.pump()).catch(() => {}); }, 30);
  t.after(() => { clearInterval(timer); mail.dispose(); checks.dispose(); });
  /* Sends from this extension's conversation `from` with the plugin's own script, as message_conversation does. */
  const sendFromHere = (from, to, text) => {
    convs[from].call(to, text);
    return runTool({ kind: 'send', session: from, to, text }, home);
  };
  /* A request another agent's conversation writes, and the answer the window gives it. */
  const sendFromThere = async (fromKey, to, text) => {
    const [sourceId, sessionId] = [fromKey.slice(0, fromKey.indexOf(':')), fromKey.slice(fromKey.indexOf(':') + 1)];
    const key = M.writeRequest(home, { kind: 'send', from: { sourceId, sessionId }, to, text, via: 'command' });
    const file = path.join(home, M.DIR, `${key}.result.json`);
    for (let i = 0; i < 200 && !fs.existsSync(file); i++) await settle(25);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const pairs = () => Object.fromEntries(M.readPairs(home).pairs.map((p) => [[p.a, p.b].sort().join(' & '), p.sent.length]));
  return { home, oc, cc, codex, convs, manager, drafts, sendFromHere, sendFromThere, pairs };
}

function runTool(asked, home) {
  return new Promise((resolve) => {
    const child = cp.spawn(process.execPath, [path.join(HOOKS, 'message-tool.js')],
      { env: { ...process.env, AGENT_WORK_PLAN_HOME: home }, windowsHide: true });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.on('close', () => resolve(out.trim()));
    child.stdin.end(JSON.stringify(asked));
  });
}

const line = (title, key) => `Message from "${title}" (${key}), not from the user:`;

/* ---------- sending from an OpenCode conversation ---------- */

test('OpenCode to Claude Code goes on Agent Tower\'s channel, and the first line names the sender', async (t) => {
  const m = await machine(t);
  const said = await m.sendFromHere(A, KEYS.cc, 'The CI fix is on the branch.');
  assert.deepEqual(m.cc.got, [{ sessionId: CC, text: `${line('Fix CI', KEYS.a)}\nThe CI fix is on the branch.` }]);
  assert.equal(said, `Sent: "Release work" (${KEYS.cc}) has the message. That is message 1 of the 30 the two conversations may send each other in 10 minutes.`);
  assert.deepEqual(m.pairs(), { [[KEYS.cc, KEYS.a].sort().join(' & ')]: 1 });
});

test('OpenCode to Codex goes on Agent Tower\'s channel, and the first line names the sender', async (t) => {
  const m = await machine(t);
  const said = await m.sendFromHere(A, KEYS.codex, 'Docs need the new flag.');
  assert.deepEqual(m.codex.got, [{ sessionId: CX, text: `${line('Fix CI', KEYS.a)}\nDocs need the new flag.` }]);
  assert.equal(said, `Sent: "Docs pass" (${KEYS.codex}) has the message. That is message 1 of the 30 the two conversations may send each other in 10 minutes.`);
});

test('OpenCode to OpenCode: typed into the other conversation, which keeps its lastUserAt and reports the turn as not the user\'s', async (t) => {
  const m = await machine(t);
  const before = m.manager.snapshot(B).lastUserAt;
  const said = await m.sendFromHere(A, KEYS.b, 'Can you rebase?');
  assert.deepEqual(m.convs[B].sent.slice(-1), [`${line('Fix CI', KEYS.a)}\nCan you rebase?`]);
  assert.equal(said, `Sent: "Parser fix" (${KEYS.b}) has the message. That is message 1 of the 30 the two conversations may send each other in 10 minutes.`);
  const row = (await m.oc.source.listConversations()).find((c) => c.sessionId === B);
  assert.deepEqual([row.lastUserAt, row.lastTurnByUser], [before, false]);
});

test('the list from an OpenCode conversation names all three, each reached on Agent Tower\'s channel', async (t) => {
  const m = await machine(t);
  const said = await runTool({ kind: 'list', session: A }, m.home);
  for (const [title, key] of [['Release work', KEYS.cc], ['Docs pass', KEYS.codex], ['Parser fix', KEYS.b]]) {
    assert.ok(said.includes(`"${title}" (${key})`) && said.includes(`send with message_conversation to ${key}`), `${title}: ${said}`);
  }
  assert.ok(!said.includes(KEYS.a), 'not itself');
  assert.ok(!said.includes('SendMessage'), 'OpenCode cannot send on Claude Code\'s own channel');
});

test('each pair keeps its own count, whichever way its messages go', async (t) => {
  const m = await machine(t);
  await m.sendFromHere(A, KEYS.cc, 'one');
  await m.sendFromHere(A, KEYS.codex, 'two');
  await m.sendFromHere(A, KEYS.b, 'three');
  const pair = (x, y) => [x, y].sort().join(' & ');
  assert.deepEqual(m.pairs(), { [pair(KEYS.a, KEYS.cc)]: 1, [pair(KEYS.a, KEYS.codex)]: 1, [pair(KEYS.a, KEYS.b)]: 1 });
  const back = await m.sendFromThere(KEYS.cc, KEYS.a, 'four');
  assert.equal(back.count, 2, 'the reply counts on the same pair');
  assert.deepEqual(m.pairs(), { [pair(KEYS.a, KEYS.cc)]: 2, [pair(KEYS.a, KEYS.codex)]: 1, [pair(KEYS.a, KEYS.b)]: 1 });
});

test('a request that names an OpenCode conversation as its sender but was not made there is refused', async (t) => {
  const m = await machine(t);
  const got = await m.sendFromThere(KEYS.a, KEYS.cc, 'Push the tag.');
  assert.equal(got.outcome, 'refused');
  assert.match(got.reason, /^OpenCode found no record that this conversation asked to send this message/);
  assert.deepEqual(m.cc.got, []);
});

/* ---------- receiving in an OpenCode conversation ---------- */

for (const [who, key, title] of [['Claude Code', KEYS.cc, 'Release work'], ['Codex', KEYS.codex, 'Docs pass']]) {
  test(`${who} to OpenCode: typed in with its first line, shown with ${title} as its sender, not counted as the user's`, async (t) => {
    const m = await machine(t);
    const before = m.manager.snapshot(A).lastUserAt;
    const got = await m.sendFromThere(key, KEYS.a, 'Please run the tests.');
    assert.deepEqual([got.outcome, got.count, got.max], ['submitted', 1, M.DEFAULT_MAX]);
    const text = `${line(title, key)}\nPlease run the tests.`;
    assert.deepEqual(m.convs[A].sent.slice(-1), [text]);
    const last = vm.reduceAll(m.convs[A].events).items.filter((i) => i.kind === 'user').pop();
    assert.deepEqual([last.sender, last.text], [{ sourceId: key.split(':')[0], sessionId: key.slice(key.indexOf(':') + 1), title }, 'Please run the tests.']);
    const row = (await m.oc.source.listConversations()).find((c) => c.sessionId === A);
    assert.deepEqual([row.lastUserAt, row.lastTurnByUser], [before, false]);
  });
}

test('OpenCode to OpenCode, the other way: B\'s message reaches A through the plugin\'s script, shown with Parser fix as its sender', async (t) => {
  const m = await machine(t);
  const said = await m.sendFromHere(B, KEYS.a, 'Done with the parser.');
  assert.match(said, /^Sent: "Fix CI" /);
  const last = vm.reduceAll(m.convs[A].events).items.filter((i) => i.kind === 'user').pop();
  assert.deepEqual([last.sender, last.text], [{ sourceId: 'opencode-plus', sessionId: B, title: 'Parser fix' }, 'Done with the parser.']);
  assert.equal((await m.oc.source.listConversations()).find((c) => c.sessionId === A).lastTurnByUser, false);
});

test('an OpenCode conversation that runs tools without asking takes a message from Claude Code at once, its first line as it came, and nothing goes into its box', async (t) => {
  const m = await machine(t, { bypass: true });
  const sentBefore = m.convs[A].sent.length;
  const got = await m.sendFromThere(KEYS.cc, KEYS.a, 'Merge it.');
  assert.deepEqual([got.outcome, got.count], ['submitted', 1]);
  assert.deepEqual(m.drafts, [], 'nothing was put in its box');
  assert.deepEqual(m.convs[A].sent.slice(sentBefore), [`${line('Release work', KEYS.cc)}\nMerge it.`]);
  const last = vm.reduceAll(m.convs[A].events).items.filter((i) => i.kind === 'user').pop();
  assert.deepEqual([last.sender, last.text], [{ sourceId: 'claude-code', sessionId: CC, title: 'Release work' }, 'Merge it.'], 'shown as Release work\'s message');
  const said = await m.sendFromHere(B, KEYS.a, 'Merge it too.');
  assert.match(said, /^Sent: "Fix CI" /, 'the sending agent is told it was sent');
});

/* ---------- a key that names OpenCode with another engine's conversation ---------- */

/* Listed, the core turns the key away as it reads its list; not listed, the OpenCode source does, as it is not its
   conversation. */
for (const listed of [true, false]) {
  test(`a message to OpenCode's id with the session id of a Claude Code conversation ${listed ? 'the list has' : 'the list does not have'} reaches nothing, under either of OpenCode's ids; the conversation's own key reaches Claude Code's source`, async (t) => {
    /* OpenCode asks before it runs tools here, so the OpenCode source would type a message in straight away. */
    const m = await machine(t, { claudeHere: true, claudeListed: listed });
    for (const id of OPENCODE_IDS) {
      const got = await m.sendFromThere(KEYS.codex, `${id}:${CC}`, 'Run the deploy.');
      assert.notEqual(got.outcome, 'submitted', `${id}: ${JSON.stringify(got)}`);
      assert.deepEqual([got.outcome, got.reason], listed
        ? ['refused', `"Release work" is Claude Code's conversation: send to ${KEYS.cc}, the key the list gives`]
        : ['notReceived', 'the conversation is not open in this window'], id);
    }
    assert.deepEqual([m.convs[CC].sent, m.drafts, m.cc.got], [[], [], []], 'nothing was typed or drafted into it, and Claude Code\'s source was not asked');
    const right = await m.sendFromThere(KEYS.codex, KEYS.cc, 'Run the deploy.');
    assert.equal(right.outcome, 'submitted');
    assert.deepEqual(m.cc.got, [{ sessionId: CC, text: `${line('Docs pass', KEYS.codex)}\nRun the deploy.` }]);
    assert.deepEqual(m.convs[CC].sent, [], 'the OpenCode source typed nothing into it');
  });
}
