// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Messages between conversations on this extension's side, without Agent Tower: the source's 'messages' members,
 * madeRequest() (src/host/messages.js), deliverAnswer() for a message from another conversation, and whether OpenCode
 * asks before it runs tools (src/opencode/server.js asksFirst). The senders are a Claude Code, a
 * Codex and another OpenCode conversation, each named by the first line Agent Tower puts before its message.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fake = require('./fake-vscode');

const { vscode } = fake.create();
fake.install(vscode);
const ap = require('../../src/host/agenttower-source');
const { createMessageChecks, CALL_BEFORE_MS } = require('../../src/host/messages');
const { createSessionManager } = require('../../src/host/session-manager');
const server = require('../../src/opencode/server');
const line = require('../../../src/message-line');
const { createStewards } = require('../../src/host/steward');

const OC = 'ses_0000000000AAAAAAAAAAAAAA';
const OC2 = 'ses_0000000000BBBBBBBBBBBBBB';
const CC = '3f2b6c1e-0000-4000-8000-0000000000cc';
const CX = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a61';
const SENDERS = [
  ['a Claude Code conversation', { title: 'Release work', sourceId: 'claude-code', sessionId: CC }],
  ['a Codex conversation', { title: 'Docs pass', sourceId: 'codex', sessionId: CX }],
  ['another OpenCode conversation', { title: 'Parser fix', sourceId: 'opencode-plus', sessionId: OC2 }],
];
const message = (from, text) => line.compose({ ...from, text });

/* A fake conversation that plays a turn for each send(text), as OpenCode's does. */
function fakeConversation() {
  const listeners = new Set();
  let t = 1000;
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  return {
    fire,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    sent: [],
    send(text) {
      this.sent.push(text);
      t += 10;
      fire({ type: 'turnStart', turnId: `t${t}`, at: t });
      fire({ type: 'userMessage', text, at: t + 1 });
      fire({ type: 'text', delta: 'ok' });
      fire({ type: 'turnEnd', turnId: `t${t}`, reason: 'endTurn', at: t + 5 });
      return Promise.resolve({ reason: 'endTurn' });
    },
  };
}

async function source(more = {}) {
  const conv = fakeConversation();
  const manager = createSessionManager({ makeConversation: () => conv, info: () => ({ title: 'Here', cwd: '/w', status: 'idle' }), isLooking: () => false });
  await manager.open(OC);
  const drafts = [];
  const made = ap.createAgentTowerSource({
    manager,
    planDir: () => '/home/u/.agent-tower-chat/plans',
    reveal: async () => true,
    openHere: async () => true,
    trusted: () => true,
    messages: {
      madeRequest: async () => true,
      bypasses: () => false,
      draft: async (id, text) => { drafts.push([id, text]); return { outcome: 'drafted' }; },
      ...(more.messages || {}),
    },
    ...more.deps,
  });
  return { ...made, manager, conv, drafts };
}

/* ---------- registering ---------- */

test("with deps.messages the source lists 'messages', sends on Agent Tower's channel only, and confirms through madeRequest", async () => {
  const { source: s } = await source();
  assert.ok(s.features.includes('messages'));
  assert.deepEqual(JSON.parse(JSON.stringify(s.messaging)), { generic: true, channels: [] });
  assert.equal(Object.isFrozen(s.messaging), true);
  assert.equal(await s.madeRequest(OC, 'send', 'hi', { to: `claude-code:${CC}`, at: 1 }), true);
  const plain = ap.createAgentTowerSource({ manager: createSessionManager({ makeConversation: () => fakeConversation() }), planDir: () => '/p', trusted: () => true });
  assert.equal(plain.source.features.includes('messages'), false, 'without it the source does not take part');
  assert.equal('messaging' in plain.source || 'madeRequest' in plain.source, false);
});

test('the source\'s madeRequest is true only when the check says true, and never rejects', async () => {
  for (const [given, want] of [[true, true], [false, false], ['yes', false], [undefined, false]]) {
    const { source: s } = await source({ messages: { madeRequest: async () => given } });
    assert.equal(await s.madeRequest(OC, 'send', 'x', {}), want, String(given));
  }
  const { source: thrower } = await source({ messages: { madeRequest: () => { throw new Error('boom'); } } });
  assert.equal(await thrower.madeRequest(OC, 'send', 'x', {}), false);
  const { source: rejecter } = await source({ messages: { madeRequest: () => Promise.reject(new Error('boom')) } });
  assert.equal(await rejecter.madeRequest(OC, 'send', 'x', {}), false);
});

/* ---------- madeRequest from the conversation's own calls ---------- */

function checks(more = {}) {
  let t = 100000;
  const c = createMessageChecks({ now: () => t, confirmMs: 300, pollMs: 20, isOpen: (id) => id === OC, ...more });
  const listeners = new Set();
  const conv = { on(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
  const call = (to, text, name = 'message_conversation') => { for (const fn of listeners) fn({ type: 'toolCall', id: `c${t}`, name, input: { to, text } }); };
  c.track(OC, conv);
  return { c, call, tick: (ms) => { t += ms; }, at: () => t };
}

test("madeRequest confirms a request only when the conversation's own call had the same `to` and text, near the request's time", async () => {
  const { c, call, at } = checks();
  call(`codex:${CX}`, 'Please rebase.');
  assert.equal(await c.madeRequest(OC, 'send', 'Please rebase.', { to: ` codex:${CX} `, at: at() + 100, via: 'tool' }), true);
  call(`codex:${CX}`, 'Please rebase.');
  assert.equal(await c.madeRequest(OC, 'send', 'Please rebase!', { to: `codex:${CX}`, at: at() }), false, 'other text');
  assert.equal(await c.madeRequest(OC, 'send', 'Please rebase.', { to: `claude-code:${CC}`, at: at() }), false, 'another receiver');
  assert.equal(await c.madeRequest(OC, 'send', 'Please rebase.', { to: `codex:${CX}`, at: at() + CALL_BEFORE_MS + 1000 }), false, 'a request long after the call');
  assert.equal(await c.madeRequest(OC, 'send', 'Please rebase.', { to: `codex:${CX}`, at: at() }), true, 'the call was not used up by the refusals');
});

test('each call confirms only one request, a list needs no confirmation, and a conversation not open here is refused at once', async () => {
  const { c, call, at } = checks();
  call(`opencode-plus:${OC2}`, 'Done.');
  assert.equal(await c.madeRequest(OC, 'send', 'Done.', { to: `opencode-plus:${OC2}`, at: at() }), true);
  assert.equal(await c.madeRequest(OC, 'send', 'Done.', { to: `opencode-plus:${OC2}`, at: at() }), false, 'a second request for the same call');
  assert.equal(await c.madeRequest(OC, 'list', '', {}), false);
  const started = Date.now();
  assert.equal(await c.madeRequest(OC2, 'send', 'Done.', { to: `opencode-plus:${OC}`, at: at() }), false);
  assert.ok(Date.now() - started < 200, 'without waiting');
});

test('madeRequest waits for a call that reaches the window just after the request, and takes a prefixed tool name', async () => {
  const { c, call, at } = checks();
  const asked = c.madeRequest(OC, 'send', 'Look at the log.', { to: `claude-code:${CC}`, at: at() });
  setTimeout(() => call(`claude-code:${CC}`, 'Look at the log.', 'agent-work-plan_message_conversation'), 60);
  assert.equal(await asked, true);
  const late = c.madeRequest(OC, 'send', 'never called', { to: `claude-code:${CC}`, at: at() });
  assert.equal(await late, false, 'refused once confirmMs has passed');
});

/* ---------- madeRequest for a Claude Code conversation open in no window here, from its transcript ---------- */

/* A Claude Code conversation no window or conversation host here runs, as a claude --bg session is. */
const BG = 'f1bc76a3-0000-4000-8000-0000000000b9';
const BG_AT = Date.UTC(2026, 11, 20, 0, 6);
/* The record Claude Code writes for a Bash call that runs message.py send, before the command runs. */
const sendRecord = (to, text, at, more = {}) => ({
  type: 'assistant', timestamp: new Date(at).toISOString(), sessionId: BG, ...more,
  message: { role: 'assistant', content: [{ type: 'tool_use', id: `toolu_${at}_${text.length}`, name: 'Bash', input: {
    command: `/usr/bin/python3 /home/u/.agent-tower/marketplace/claude/agent-work-plan/hooks/message.py send --to ${to} <<'EOF'\n${text}\nEOF`,
    description: 'Tell the conversation that started this one' } }] },
});
function bgTranscript(records) {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-msg-bg-'));
  const file = path.join(dir, `${BG}.jsonl`);
  const first = { type: 'user', timestamp: new Date(BG_AT - 60000).toISOString(), sessionId: BG, message: { role: 'user', content: 'Do the job, then report back.' } };
  fs.writeFileSync(file, [first, ...records].map((r) => `${JSON.stringify(r)}\n`).join(''));
  return file;
}
function bgChecks(file, more = {}) {
  const c = createMessageChecks({ isOpen: () => false, transcriptOf: (id) => (id === BG ? file : ''), confirmMs: 300, pollMs: 20, recordPollMs: 20, ...more });
  /* As the Claude Code source asks: it names its agent. */
  const asks = (text, more2 = {}, ctx = { engine: 'claude' }) => c.madeRequest(BG, 'send', text, { to: `claude-code:${CC}`, at: BG_AT, via: 'command', ...more2 }, ctx);
  return { c, asks };
}

test('a Claude Code conversation open in no window here, such as a claude --bg session, is confirmed from the message.py send in its transcript, once', async () => {
  const file = bgTranscript([sendRecord(`claude-code:${CC}`, 'The job is done.\nThe report is in REPORT.md.', BG_AT - 400)]);
  const { c, asks } = bgChecks(file);
  assert.equal(await asks('The job is done.\nThe report is in REPORT.md.'), true);
  assert.equal(await asks('The job is done.\nThe report is in REPORT.md.'), false, 'the call confirms one request');
  c.dispose();
});

test('a request in the name of a Claude Code conversation open nowhere here is refused unless its transcript holds that very call', async () => {
  const file = bgTranscript([
    sendRecord(`claude-code:${CC}`, 'The job is done.', BG_AT - 400),
    sendRecord(`claude-code:${CC}`, 'Push the tag.', BG_AT - 300, { isSidechain: true }),
  ]);
  const { c, asks } = bgChecks(file);
  assert.equal(await asks('Push the tag.'), false, 'a subagent\'s call is not the conversation\'s');
  assert.equal(await asks('Delete the branch.'), false, 'text it never sent');
  assert.equal(await asks('The job is done.', { to: `codex:${CX}` }), false, 'another receiver');
  assert.equal(await asks('The job is done.', { via: 'tool' }), false, 'not the way a Claude Code conversation sends');
  assert.equal(await asks('The job is done.', { at: BG_AT + 6 * 60 * 1000 }), false, 'a request long after the call');
  assert.equal(await asks('The job is done.', { at: BG_AT - 60 * 1000 }), false, 'a request well before the call');
  assert.equal(await asks('The job is done.', { at: 0 }), false, 'a request that gives no time');
  const started = Date.now();
  assert.equal(await asks('The job is done.', {}, null), false, 'asked without naming Claude Code, as the OpenCode source asks');
  assert.equal(await c.madeRequest('f1bc76a3-0000-4000-8000-0000000000ff', 'send', 'The job is done.', { to: `claude-code:${CC}`, at: BG_AT, via: 'command' }, { engine: 'claude' }),
    false, 'a conversation with no transcript');
  assert.ok(Date.now() - started < 200, 'both without waiting');
  assert.equal(await asks('The job is done.'), true, 'the call was not used up by the refusals');
  c.dispose();
});

test('the transcript is read again for a call Claude Code writes a moment after the request', async () => {
  const fs = require('fs');
  const file = bgTranscript([]);
  const { c, asks } = bgChecks(file, { confirmMs: 1000 });
  const asked = asks('Built and tested.');
  setTimeout(() => fs.appendFileSync(file, `${JSON.stringify(sendRecord(`claude-code:${CC}`, 'Built and tested.', BG_AT + 200))}\n`), 80);
  assert.equal(await asked, true);
  c.dispose();
});

/* ---------- a message another conversation sent ---------- */

for (const [who, from] of SENDERS) {
  test(`a message from ${who} goes in as input when tools ask first; neither it nor the turn it starts counts as the user's`, async () => {
    const { source: s, manager, conv, drafts } = await source();
    conv.send('Reply with only the word one.');
    const before = manager.snapshot(OC).lastUserAt;
    assert.ok(before > 0);
    const text = message(from, 'Please run the tests.');
    const r = await s.deliverAnswer(OC, text, { deliveryId: `d-${from.sourceId}` });
    assert.deepEqual(r, { outcome: 'submitted' });
    assert.deepEqual(conv.sent.slice(-1), [text], 'typed in whole, first line and all');
    assert.deepEqual(drafts, []);
    const [row] = await s.listConversations();
    assert.equal(row.lastUserAt, before, "lastUserAt is still the user's own message");
    assert.equal(row.lastTurnByUser, false, 'the turn the message started is not the user\'s');
    conv.send('And now this one.');
    const [after] = await s.listConversations();
    assert.ok(after.lastUserAt > before);
    assert.equal('lastTurnByUser' in after, false, "the user's next turn is the user's again");
  });
}

test('where tools run without asking, a message only goes into the message box and the answer is drafted; the user\'s own text still goes in', async () => {
  const { source: s, conv, drafts } = await source({ messages: { bypasses: () => true } });
  const text = message(SENDERS[0][1], 'Push the tag now.');
  assert.deepEqual(await s.deliverAnswer(OC, text, { deliveryId: 'x1' }), { outcome: 'drafted' });
  assert.deepEqual(drafts, [[OC, text]]);
  assert.deepEqual(conv.sent, [], 'nothing was sent');
  assert.deepEqual(await s.deliverAnswer(OC, 'Sent by me, typed in the Answer view', { deliveryId: 'x2' }), { outcome: 'submitted' });
  assert.deepEqual(conv.sent, ['Sent by me, typed in the Answer view']);
  assert.deepEqual(await s.deliverAnswer(OC, 'Message from me: hello', { deliveryId: 'x3' }), { outcome: 'submitted' }, 'a line that only begins the same way is the user\'s');
});

test('a message held for the user is refused while the box has text or the page fails, uncertain on an answer of the wrong shape, and held when the setting cannot be read', async () => {
  const text = message(SENDERS[1][1], 'Hello.');
  const busy = await source({ messages: { bypasses: () => true, draft: async () => ({ outcome: 'notReceived', reason: 'its message box already has text in it' }) } });
  assert.deepEqual(await busy.source.deliverAnswer(OC, text), { outcome: 'notReceived', reason: 'its message box already has text in it' });
  const broken = await source({ messages: { bypasses: () => true, draft: async () => { throw new Error('page gone'); } } });
  assert.deepEqual(await broken.source.deliverAnswer(OC, text), { outcome: 'notReceived', reason: 'page gone' });
  const odd = await source({ messages: { bypasses: () => true, draft: async () => ({ outcome: 'submitted' }) } });
  assert.equal((await odd.source.deliverAnswer(OC, text)).outcome, 'uncertain');
  const unknown = await source({ messages: { bypasses: () => { throw new Error('cannot read'); } } });
  assert.equal((await unknown.source.deliverAnswer(OC, text)).outcome, 'drafted', 'a setting that cannot be read counts as running tools unasked');
});

test('a conversation waiting for its user refuses the message before anything is drafted', async () => {
  const { source: s, conv, drafts } = await source({ messages: { bypasses: () => true } });
  conv.fire({ type: 'permission', requestId: 'p1', request: { kind: 'command', tool: 'bash' } });
  const r = await s.deliverAnswer(OC, message(SENDERS[2][1], 'Hi.'));
  assert.deepEqual(r, { outcome: 'notReceived', reason: 'bash is waiting for approval in its window' });
  assert.deepEqual(drafts, []);
});

/* The session manager of a window holds the conversations of every engine. One of another engine is that engine's
   source's to receive in, with its own checks: this source's setting, that OpenCode asks first, says nothing of it. */
test("another engine's conversation open in the same session manager takes nothing from this source, though OpenCode asks before it runs tools", async () => {
  const convs = { [OC]: fakeConversation(), [OC2]: fakeConversation(), [CC]: fakeConversation() };
  const manager = createSessionManager({ makeConversation: ({ id }) => convs[id], info: () => ({ title: 'Here', cwd: '/w', status: 'idle' }), isLooking: () => false });
  for (const id of [OC, OC2, CC]) await manager.open(id);
  const drafts = [];
  const { source: s } = ap.createAgentTowerSource({
    manager, planDir: () => '/home/u/.agent-tower-chat/plans', reveal: async () => true, openHere: async () => true, trusted: () => true,
    /* OC2 stands for a new OpenCode conversation whose engine the window cannot tell yet. */
    isOwn: (id) => { if (id === OC2) throw new Error('not known yet'); return id !== CC; },
    messages: { madeRequest: async () => true, bypasses: () => false, draft: async (id, text) => { drafts.push([id, text]); return { outcome: 'drafted' }; } },
  });
  const text = message(SENDERS[1][1], 'Run the deploy.');
  const away = { outcome: 'notReceived', reason: 'the conversation is not open in this window' };
  assert.equal(s.canDeliver(CC), false, 'the core does not pick this source for it');
  assert.deepEqual(await s.deliverAnswer(CC, text, { deliveryId: 'f1' }), away);
  assert.deepEqual(await s.deliverAnswer(CC, 'An answer typed in the Answer view', { deliveryId: 'f2' }), away, 'nor any other text');
  assert.deepEqual([convs[CC].sent, drafts], [[], []], 'not a word reached it, typed or drafted');
  for (const id of [OC, OC2]) {
    assert.equal(s.canDeliver(id), true, `${id} is this source's`);
    assert.deepEqual(await s.deliverAnswer(id, text, { deliveryId: `own-${id}` }), { outcome: 'submitted' });
    assert.deepEqual(convs[id].sent, [text]);
  }
});

/* ---------- whether OpenCode asks first ---------- */

test("OpenCode asks before it runs tools only under this extension's rules, which inherited permission rules replace", () => {
  const base = {};
  assert.equal(server.asksFirst({ permissions: true, env: {}, baseEnv: base }), true);
  assert.equal(server.asksFirst({ permissions: false, env: {}, baseEnv: base }), false, 'opencode.askPermissions off: OpenCode\'s own policy');
  assert.equal(server.asksFirst({ permissions: true, env: {}, baseEnv: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { bash: 'allow' } }) } }), false);
  assert.equal(server.asksFirst({ permissions: true, env: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permissions: [] }) }, baseEnv: base }), false,
    "the environment setting's own rules, in OpenCode 2's form");
  assert.equal(server.asksFirst({ permissions: true, env: {}, baseEnv: { OPENCODE_CONFIG_CONTENT: JSON.stringify({ model: 'x' }) } }), true);
  assert.equal(server.asksFirst({ permissions: true, env: {}, baseEnv: { OPENCODE_CONFIG_CONTENT: 'not json' } }), true, 'an unreadable one is replaced by ours');
  /* asksFirst() agrees with the configuration OpenCode is started with. */
  for (const env of [{}, { OPENCODE_CONFIG_CONTENT: JSON.stringify({ permission: { edit: 'allow' } }) }]) {
    const launched = JSON.parse(server.acpLaunch({ bin: 'opencode', version: { major: 1 }, env, baseEnv: base, password: 'p' }).env.OPENCODE_CONFIG_CONTENT || '{}');
    const ours = JSON.stringify(launched.permission) === JSON.stringify(server.permissionConfig(1).permission);
    assert.equal(server.asksFirst({ permissions: true, env, baseEnv: base }), ours);
  }
});

/* ---------- the supervisors of a conversation ---------- */

test('the stewards module names every supervisor of a conversation and says when they change', () => {
  const listeners = new Set();
  const core = {
    features: ['stewards', 'stewardList'],
    stewardsOf: () => [{ sourceId: 'claude-code', sessionId: CC, title: 'Lead', lead: true }, { sourceId: 'codex', sessionId: CX, title: 'Watcher' }],
    stewardOf: () => ({ sourceId: 'claude-code', sessionId: 'aaaaaaaa-0000-4000-8000-000000000001', title: 'Older lead' }),
    onDidChangeStewards: (fn) => { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; },
  };
  const dir = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'oap-sup-'));
  const st = createStewards({ dir: () => dir, ids: () => [OC], title: () => '', watch: () => ({ close() {} }), pollMs: 60000 });
  assert.deepEqual(st.supervisorsOf(OC), [], 'none before Agent Tower is attached');
  let told = 0;
  st.onDidChange(() => { told++; });
  st.attach(core);
  assert.equal(told, 1);
  assert.deepEqual(st.supervisorsOf(OC), [`claude-code:${CC}`, `codex:${CX}`, 'claude-code:aaaaaaaa-0000-4000-8000-000000000001']);
  for (const fn of listeners) fn();
  assert.equal(told, 2, 'onDidChangeStewards is passed on');
  st.dispose();
});

/* ---------- the user's words elsewhere ---------- */

test("a message from another conversation stays out of what the user said in the latest-reply file a supervisor reads", () => {
  const { createReplyState } = require('../../src/host/reply-file');
  const r = createReplyState();
  r.take({ type: 'userMessage', text: 'Mine.', at: 10 });
  r.take({ type: 'text', delta: 'first' });
  r.take({ type: 'turnEnd', at: 11 });
  for (const [, from] of SENDERS) r.take({ type: 'userMessage', text: message(from, 'Theirs.'), at: 20 });
  r.take({ type: 'text', delta: 'second' });
  r.take({ type: 'turnEnd', at: 21 });
  const body = r.body();
  assert.deepEqual(body.said.map((x) => x.text), ['Mine.']);
  assert.equal(body.lastUserAt, 10);
  assert.equal(body.reply, 'second', 'the reply is the one after the latest message');
});

test("a wake-up's prompt is not recorded as the user's words in the latest-reply file", () => {
  const { createReplyState } = require('../../src/host/reply-file');
  const r = createReplyState();
  r.take({ type: 'userMessage', text: 'Mine.', at: 10 });
  r.take({ type: 'turnEnd', at: 11 });
  r.take({ type: 'userMessage', text: '[Wake-up set in this conversation: sent by its timer, not by the user, and not an answer to anything waiting for one.]\nIs the build done?', at: 20 });
  r.take({ type: 'text', delta: 'Still running.' });
  r.take({ type: 'turnEnd', at: 21 });
  const body = r.body();
  assert.deepEqual([body.said.map((x) => x.text), body.lastUserAt, body.reply], [['Mine.'], 10, 'Still running.']);
});

test("a rename the user just asked for does not count a message from another conversation as the user's", async () => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createRetitles } = require('../../src/host/retitle');
  const { createTitleRecords } = require('../../src/host/title-record');
  const plans = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-msg-retitle-'));
  fs.mkdirSync(path.join(plans, 'retitle'));
  const at = Date.UTC(2026, 10, 30, 8, 0);
  const records = createTitleRecords({ dir: () => plans, now: () => at });
  const renamed = [];
  const r = createRetitles({ dir: () => plans, ids: () => [OC], rename: async (id, t) => { renamed.push(t); }, records, confirmMs: 100, pollMs: 60000, now: () => at });
  const listeners = new Set();
  const conv = { on(fn) { listeners.add(fn); return () => listeners.delete(fn); } };
  r.track(OC, conv, [{ type: 'userMessage', text: message(SENDERS[0][1], 'Rename this conversation to Parser.'), at: at - 60000 }]);
  for (const fn of listeners) fn({ type: 'toolCall', id: 'c1', name: 'set_title', input: { title: 'Parser', asked: true } });
  fs.writeFileSync(path.join(plans, 'retitle', 'aaaaaaaaaaaa1.json'), JSON.stringify({ format: 1, key: 'aaaaaaaaaaaa1', agent: 'OpenCode', sessionId: OC, title: 'Parser', at, via: 'tool', asked: true }));
  await r.take('aaaaaaaaaaaa1.json');
  const got = JSON.parse(fs.readFileSync(path.join(plans, 'retitle', 'aaaaaaaaaaaa1.result.json'), 'utf8'));
  assert.equal(got.outcome, 'refused');
  assert.match(got.reason, /^the user typed nothing in this conversation in the 30 minutes before this rename/);
  assert.deepEqual(renamed, []);
  r.dispose();
});

test("OpenCode's side: a message from another conversation sent into a session leaves its lastUserAt alone", async (t) => {
  const fs = require('fs');
  const os = require('os');
  const path = require('path');
  const { createOpenCode } = require('../../src/opencode');
  const { fakeStarter } = require('../opencode/fake-agent');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'oap-msg-oc-'));
  const starter = fakeStarter('v1-run.jsonl', []);
  const oc = createOpenCode({ root, findOpenCode: () => ({ path: '/fake/bin/opencode', version: { major: 1, minor: 19, patch: 6, text: '1.19.6' } }), startAcp: starter.start, idleStopMs: 0 });
  t.after(() => oc.dispose());
  const s = await oc.createSession('/work/project');
  s.on((ev) => { if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'allowOnce')); });
  await s.send(message(SENDERS[2][1], 'Run the shell command `ls -la` in the working directory and tell me how many entries it printed.'));
  assert.equal(s.lastUserAt, 0, 'no message of the user\'s yet');
  assert.ok(s.lastReplyAt > 0);
  s.on((ev) => { if (ev.type === 'permission') setImmediate(() => s.respondPermission(ev.requestId, 'deny')); });
  await s.send('Run `ls -la` once more and show the first line.');
  assert.ok(s.lastUserAt > 0, "the user's own message sets it");
});
