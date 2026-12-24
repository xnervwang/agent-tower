// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fake = require('./fake-vscode');

const { vscode, control } = fake.create();
fake.install(vscode);
const ap = require('../../src/host/agenttower-source');

const A = '3f2b6c1e-0000-4000-8000-00000000000a';
const B = '3f2b6c1e-0000-4000-8000-00000000000b';

function fakeManager(rows = {}) {
  const sent = [];
  const panels = new Map();
  return {
    sent, panels,
    has: (id) => id in rows,
    list: () => Object.values(rows),
    panelOf: (id) => panels.get(id) || null,
    send(id, text) { if (!(id in rows)) throw new Error('not open'); if (rows[id].fail) throw new Error('the conversation is closing'); sent.push([id, text]); },
  };
}

function make(manager, more = {}) {
  const calls = { reveal: [], openHere: [] };
  const made = ap.createAgentTowerSource({
    manager,
    planDir: () => '/home/u/.agent-tower-chat/plans',
    logo: () => ({ light: vscode.Uri.file('/ext/l.svg'), dark: vscode.Uri.file('/ext/d.svg') }),
    reveal: async (id) => { calls.reveal.push(id); return true; },
    openHere: async (id) => { calls.openHere.push(id); return true; },
    trusted: () => true,
    ...more,
  });
  return { ...made, calls };
}

test('identity members', () => {
  const { source } = make(fakeManager());
  assert.strictEqual(source.protocol, 1);
  assert.strictEqual(source.id, 'opencode');
  assert.strictEqual(source.label, 'OpenCode');
  assert.strictEqual(source.extensionId, 'xnervwang.agent-tower');
  assert.deepStrictEqual(source.features, ['shows', 'shownIn', 'openHere']);
  assert.strictEqual(source.logo.light.fsPath, '/ext/l.svg');
  assert.strictEqual(source.planDir(), '/home/u/.agent-tower-chat/plans');
  assert.strictEqual(source.planPath(A), path.join('/home/u/.agent-tower-chat/plans', `${A}.json`));
  assert.strictEqual(source.planPath('../x'), null);
  assert.strictEqual(source.planPath(undefined), null);
  const broken = make(fakeManager(), { logo: () => { throw new Error('no file'); } }).source;
  assert.strictEqual(broken.logo, null);
});

test('setModel: listed with its feature, passed on, and always answered with every field, also when it throws or the workspace is not trusted', async () => {
  const asked = [];
  let answer = async () => ({ outcome: 'set', reason: '', model: 'p/b', effort: 'high', label: 'B', from: { model: 'p/a', effort: 'low' } });
  let trusted = true;
  const { source } = make(fakeManager(), { trusted: () => trusted, setModel: (id, args) => { asked.push([id, args]); return answer(); } });
  assert.deepStrictEqual(source.features, ['shows', 'shownIn', 'openHere', 'setModel']);
  const args = { model: 'p/b', effort: 'high', by: { key: 'codex:s1', title: 'Lead' }, shown: true };
  assert.deepStrictEqual(await source.setModel(A, args), { outcome: 'set', reason: '', model: 'p/b', effort: 'high', label: 'B', from: { model: 'p/a', effort: 'low' } });
  assert.deepStrictEqual(asked, [[A, args]]);
  answer = async () => { throw new Error('gone'); };
  assert.deepStrictEqual(await source.setModel(A, args), { outcome: 'failed', reason: 'gone', model: '', effort: '', label: '', from: { model: '', effort: '' } });
  answer = async () => ({ outcome: 'moved' });
  assert.strictEqual((await source.setModel(A, args)).outcome, 'failed');
  trusted = false;
  assert.deepStrictEqual((await source.setModel(A, args)).reason, 'the workspace is not trusted');
  assert.strictEqual(asked.length, 3);
  assert.deepStrictEqual(make(fakeManager()).source.setModel, undefined, 'without the dependency there is no member');
});

test('sessionForTab: ours by viewType and scheme, null for any other tab', () => {
  const { source } = make(fakeManager());
  assert.strictEqual(source.sessionForTab(control.chatTab(A)), A);
  assert.strictEqual(source.sessionForTab({ input: new vscode.TabInputCustom(vscode.Uri.from({ scheme: 'agenttowerchat-session', path: '/' }), 'agentTower.chat.chat') }), '');
  assert.strictEqual(source.sessionForTab({ input: new vscode.TabInputCustom(vscode.Uri.from({ scheme: 'openai-codex', path: `/${A}` }), 'chatgpt.conversationEditor') }), null);
  assert.strictEqual(source.sessionForTab(control.fileTab('/w/a.txt')), null);
  assert.strictEqual(source.sessionForTab({ input: new vscode.TabInputWebview('mainThreadWebview-agentTower.chat.chat') }), null);
  assert.strictEqual(source.sessionForTab(undefined), null);
  assert.strictEqual(ap.sessionOfUri(ap.uriOf(A)), A);
});

test('isFocused follows the active tab, and the last focus report while no tab is active', () => {
  const made = make(fakeManager());
  const { source } = made;
  control.setTabs([control.chatTab(A), control.chatTab(B)], 0);
  assert.strictEqual(source.isFocused(A), true);
  assert.strictEqual(source.isFocused(B), false);
  control.setTabs([control.fileTab('/w/a.txt'), control.chatTab(A)], 0);
  made.focus(A);
  assert.strictEqual(source.isFocused(A), false, 'a tab not ours in front means false');
  control.setTabs([], -1);
  made.focus(B);
  assert.strictEqual(source.isFocused(B), true);
  made.tabsChanged(control.fileTab('/w/b.txt'));
  assert.strictEqual(source.isFocused(B), false);
  assert.strictEqual(source.isFocused(''), false);
});

test('with sidebarFront, the one in front while no tab is active is the sidebar\'s while it is on the screen, not the latest report', () => {
  let side = '';
  const made = make(fakeManager(), { sidebarFront: () => side });
  const { source } = made;
  const got = [];
  source.onDidFocus((e) => got.push(e.sessionId));
  control.setTabs([control.chatTab(A)], 0);
  made.focus(A);
  control.setTabs([], -1);
  assert.strictEqual(source.isFocused(A), false, 'its tab closed: it is not in front, though it was reported last');
  side = B;
  assert.strictEqual(source.isFocused(B), true, 'the sidebar shows B');
  made.refocus();
  assert.deepStrictEqual(got.slice(-1), [B], 'and a refocus reports it');
  side = '';
  assert.strictEqual(source.isFocused(B), false, 'a hidden sidebar shows none');
  control.setTabs([control.fileTab('/w/a.txt')], 0);
  side = B;
  assert.strictEqual(source.isFocused(B), false, 'a tab not ours in front puts the sidebar behind');
  const before = got.length;
  made.refocus();
  assert.strictEqual(got.length, before, 'and a refocus then reports nothing');
});

test('with sidebarFront, the sidebar\'s conversation is on the screen while the sidebar is, a tab in front or not, and the source says when that changes', () => {
  let side = '';
  const fns = new Set();
  const made = make(fakeManager(), { sidebarFront: () => side, isOwn: (id) => id !== B,
    onDidChangeSidebar: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; } });
  const { source } = made;
  assert.deepStrictEqual(source.features.slice(0, 4), ['shows', 'shownIn', 'openHere', 'onScreen']);
  assert.strictEqual(make(fakeManager()).source.features.includes('onScreen'), false, 'without sidebarFront it lists no onScreen');
  let heard = 0;
  source.onDidChangeScreen(() => { heard += 1; });
  control.setTabs([control.chatTab(A)], 0);
  side = A;
  for (const fn of fns) fn();
  assert.deepStrictEqual([source.isFocused(A), source.onScreen(A), heard], [true, true, 1], 'with its own tab in front');
  control.setTabs([control.chatTab(B), control.fileTab('/w/a.txt')], 1);
  assert.deepStrictEqual([source.isFocused(A), source.onScreen(A), source.onScreen('')], [false, true, false], 'beside a tab not its own the sidebar\'s is on the screen, not in front');
  side = B;
  assert.strictEqual(source.onScreen(B), false, 'another source\'s conversation in the sidebar is that source\'s to tell');
  side = '';
  for (const fn of fns) fn();
  assert.deepStrictEqual([source.onScreen(A), heard], [false, 2], 'a hidden sidebar has none on the screen');
  made.dispose();
  assert.strictEqual(fns.size, 0, 'disposing lets go of the sidebar');
  control.setTabs([], -1);
});

test('with sidebarAhead, the sidebar brought forward after the chat tab is in front, as the Claude Code panel steps from the chat page focused last', () => {
  let ahead = null;
  let changed = null;
  const made = make(fakeManager(), { sidebarFront: () => B, sidebarAhead: () => ahead, onDidChangeSidebar: (fn) => { changed = fn; return { dispose() { changed = null; } }; } });
  const { source } = made;
  const got = [];
  source.onDidFocus((e) => got.push(e.sessionId));
  control.setTabs([control.chatTab(A)], 0);
  assert.deepStrictEqual([source.isFocused(A), source.isFocused(B)], [true, false], 'the chat tab in front while the sidebar is behind');
  ahead = B;
  changed();
  assert.deepStrictEqual([source.isFocused(A), source.isFocused(B)], [false, true], 'the sidebar came forward: its conversation is in front, though the tab is still the active one');
  assert.deepStrictEqual(got, [B], 'and is reported');
  changed();
  assert.deepStrictEqual(got, [B], 'once');
  made.refocus();
  assert.deepStrictEqual(got.slice(-1), [B], 'a refocus reports it too');
  ahead = '';
  assert.deepStrictEqual([source.isFocused(A), source.isFocused(B)], [false, false], 'the sidebar in front with no conversation: none of them');
  ahead = null;
  changed();
  assert.deepStrictEqual([source.isFocused(A), got.slice(-1)], [true, [A]], 'the tab came forward again, which is reported');
  ahead = B;
  control.setTabs([control.fileTab('/w/a.txt'), control.chatTab(A)], 0);
  assert.strictEqual(source.isFocused(B), false, 'a tab not ours in front puts the sidebar behind whatever it was');
});

test('focus reports and refocus fire onDidFocus', () => {
  const made = make(fakeManager());
  const got = [];
  made.source.onDidFocus((e) => got.push(e.sessionId));
  made.focus(A);
  made.focus('');
  control.setTabs([control.chatTab(B)], 0);
  made.refocus();
  assert.deepStrictEqual(got, [A, B]);
});

test('a page of another engine\'s conversation in front is not reported, nor focused, as this source\'s', () => {
  const made = make(fakeManager(), { isOwn: (id) => id !== B });
  const got = [];
  made.source.onDidFocus((e) => got.push(e.sessionId));
  made.focus(B);
  control.setTabs([control.chatTab(B)], 0);
  made.refocus();
  assert.deepStrictEqual(got, [], 'its page coming forward and a refocus report nothing');
  assert.strictEqual(made.source.isFocused(B), false);
  control.setTabs([], -1);
  assert.strictEqual(made.source.isFocused(B), false, 'nor is it the conversation in front once no tab is');
  made.focus(A);
  assert.deepStrictEqual(got, [A], 'its own conversation is still reported');
});

test('listConversations gives the protocol fields', async () => {
  const rows = {
    [A]: { sessionId: A, title: 'Fix the build', cwd: '/w', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'bash' }, unseen: true,
      lastActiveAt: 30, running: true, lastUserAt: 10, lastReplyAt: 20 },
    [B]: { sessionId: B, title: '', cwd: '/w', activity: 'stopped', unseen: false, lastActiveAt: 5, running: true, lastUserAt: 0, lastReplyAt: 0 },
  };
  const { source } = make(fakeManager(rows));
  const list = await source.listConversations();
  assert.deepStrictEqual(list[0], { sessionId: A, title: 'Fix the build', cwd: '/w', state: 'prompt', activity: 'waiting', unseen: true, running: true,
    lastActiveAt: 30, hasPlan: false, lastUserAt: 10, lastReplyAt: 20, waitingFor: { kind: 'permission', tool: 'bash' } });
  assert.deepStrictEqual(list[1], { sessionId: B, title: 'New conversation', cwd: '/w', state: 'idle', activity: 'stopped', unseen: false, running: true,
    lastActiveAt: 5, hasPlan: false });
  assert.strictEqual(ap.stateOf({ activity: 'working' }), 'working');
  assert.strictEqual(ap.stateOf({ activity: 'stopped', unseen: true }), 'unread');
  assert.deepStrictEqual(ap.toConversation({ sessionId: A, activity: 'waiting' }).waitingFor, { kind: 'permission' });
});

test("a waiting conversation's reason keeps what its call is about, for the core's notices, in both sources", () => {
  const es = require('../../src/host/engine-source');
  const s = { sessionId: A, title: 'T', cwd: '/w', activity: 'waiting', waitingFor: { kind: 'permission', tool: 'Bash', input: 'npm test' } };
  assert.deepStrictEqual(ap.toConversation(s).waitingFor, { kind: 'permission', tool: 'Bash', input: 'npm test' });
  assert.deepStrictEqual(es.toConversation(s).waitingFor, { kind: 'permission', tool: 'Bash', input: 'npm test' });
});

test('a conversation whose latest turn answered with quiet replies only says when that turn ended, in both sources, for its supervisor', () => {
  const es = require('../../src/host/engine-source');
  const quiet = { sessionId: A, title: 'T', cwd: '/w', activity: 'stopped', unseen: false, lastReplyAt: 20, quietAt: 40 };
  const said = { sessionId: A, title: 'T', cwd: '/w', activity: 'stopped', unseen: true, lastReplyAt: 20 };
  for (const convOf of [ap.toConversation, es.toConversation]) {
    const c = convOf(quiet);
    assert.deepStrictEqual([c.lastReplyAt, c.quietAt, c.unseen, c.state], [20, 40, false, 'idle']);
    assert.strictEqual('quietAt' in convOf(said), false);
  }
});

test('with goesOn, each conversation says it outlives its page; without, none does', async () => {
  const rows = { [A]: { sessionId: A, title: 'Fix the build', cwd: '/w', activity: 'working', unseen: false, lastActiveAt: 30, running: true } };
  const asked = [];
  const kept = make(fakeManager(rows), { goesOn: (id) => { asked.push(id); return true; } });
  assert.strictEqual((await kept.source.listConversations())[0].outlivesPage, true);
  assert.deepStrictEqual(asked, [A]);
  const plain = make(fakeManager(rows));
  assert.strictEqual('outlivesPage' in (await plain.source.listConversations())[0], false);
  const broken = make(fakeManager(rows), { goesOn: () => { throw new Error('gone'); } });
  assert.strictEqual('outlivesPage' in (await broken.source.listConversations())[0], false, 'a goesOn that throws says nothing');
});

test('listConversations and listAllConversations give a supervisor steward true by this window\'s reading of the table', async () => {
  const rows = {
    [A]: { sessionId: A, title: 'Lead', cwd: '/w', activity: 'stopped', unseen: false, lastActiveAt: 3, running: true },
    [B]: { sessionId: B, title: 'Docs', cwd: '/w', activity: 'stopped', unseen: false, lastActiveAt: 2, running: true },
  };
  const C = '3f2b6c1e-0000-4000-8000-00000000000c';
  const supervisors = new Set([A]);
  const far = [{ sessionId: A, title: 'Lead', cwd: '/w', state: 'idle' }, { sessionId: B, title: 'Docs', cwd: '/w', state: 'idle', steward: true },
    { sessionId: C, title: 'Elsewhere', cwd: '/w', state: 'idle' }];
  const { source } = make(fakeManager(rows), { steward: (id) => supervisors.has(id), allConversations: async () => far });
  const list = await source.listConversations();
  assert.strictEqual(list.find((c) => c.sessionId === A).steward, true);
  assert.strictEqual(list.find((c) => c.sessionId === A).title, 'Lead', 'the title goes without any mark: Agent Tower draws the supervisor\'s icon');
  assert.ok(!('steward' in list.find((c) => c.sessionId === B)), 'a conversation that is not a supervisor has no steward field');
  supervisors.add(C);
  const all = await source.listAllConversations();
  assert.deepStrictEqual(all.map((c) => [c.sessionId, c.steward === true]), [[A, true], [B, false], [C, true]],
    'steward in another window\'s report follows this window\'s reading of the table');
  assert.ok(!('steward' in all[1]));
  assert.strictEqual(far[1].steward, true, 'the other window\'s report is left as it was');
  const thrown = make(fakeManager(rows), { steward: () => { throw new Error('unreadable'); } }).source;
  assert.ok((await thrown.listConversations()).every((c) => !('steward' in c)), 'a failing check lists no supervisor');
  assert.deepStrictEqual(ap.toConversation({ sessionId: A, title: 'x' }, true).steward, true);
});

test('this source neither lists a Claude Code or Codex conversation open here nor claims its tab', async () => {
  const CX = '01900000-0000-7000-8000-000000000001';
  const rows = {
    [A]: { sessionId: A, title: 'OpenCode one', cwd: '/w', activity: 'stopped', unseen: false, lastActiveAt: 3, running: true },
    [CX]: { sessionId: CX, title: 'Codex one', cwd: '/w', activity: 'stopped', unseen: false, lastActiveAt: 2, running: true },
  };
  const far = [{ sessionId: B, title: 'Elsewhere', cwd: '/w', state: 'idle' }, { sessionId: CX, title: 'Codex one', cwd: '/w', state: 'idle' }];
  const { source } = make(fakeManager(rows), { isOwn: (id) => id !== CX, allConversations: async () => far });
  assert.deepStrictEqual((await source.listConversations()).map((c) => c.sessionId), [A]);
  assert.deepStrictEqual((await source.listAllConversations()).map((c) => c.sessionId), [B], 'nor from the other windows');
  assert.strictEqual(source.sessionForTab(control.chatTab(CX)), null);
  assert.strictEqual(source.sessionForTab(control.chatTab(A)), A);
  const failing = make(fakeManager(rows), { isOwn: () => { throw new Error('no backend yet'); } }).source;
  assert.strictEqual((await failing.listConversations()).length, 2, 'a check that fails keeps the conversation in this source\'s list');
});

test('onDidChangeConversations fires on changed()', () => {
  const made = make(fakeManager());
  let n = 0;
  made.source.onDidChangeConversations(() => n++);
  made.changed();
  assert.strictEqual(n, 1);
});

test('reveal, shows and openHere', async () => {
  const manager = fakeManager({ [A]: { sessionId: A } });
  const made = make(manager);
  assert.strictEqual(await made.source.reveal(B), false, 'not open here: the core asks the other windows');
  assert.strictEqual(await made.source.reveal(A), true);
  assert.deepStrictEqual(made.calls.reveal, [A]);
  assert.strictEqual(made.source.shows(A), false);
  manager.panels.set(A, {});
  assert.strictEqual(made.source.shows(A), true);
  assert.strictEqual(await made.source.openHere(B), true);
  assert.strictEqual(await made.source.openHere('../x'), false);
  const failing = make(manager, { reveal: async () => { throw new Error('gone'); } });
  assert.strictEqual(await failing.source.reveal(A), false);
});

test('reveal brings forward a chat tab VS Code restored and has not shown since, which holds no open conversation', async () => {
  const CX = '01a20000-0000-7000-8000-00000000c0d1';
  const tabbed = new Set([B, CX]);
  const made = make(fakeManager(), { restored: (id) => tabbed.has(id), isOwn: (id) => id !== CX });
  assert.strictEqual(await made.source.reveal(B), true, 'its tab comes to the front through deps.reveal');
  assert.strictEqual(await made.source.reveal(CX), false, "another agent's conversation is that agent's source's to bring forward");
  assert.strictEqual(await made.source.reveal(A), false, 'one with no tab here is not open here');
  assert.deepStrictEqual(made.calls.reveal, [B]);
  const broken = make(fakeManager(), { restored: () => { throw new Error('no tabs yet'); } });
  assert.strictEqual(await broken.source.reveal(B), false, 'a check that fails reveals nothing');
});

/* The window's session manager has every engine's conversations, with their pages: one of another engine (B here) is
   that engine's source's to show, bring forward, open, fill in, change and act on, as a key naming this source with its
   session id would ask of this one. */
test("another engine's conversation open in the same session manager is not shown, brought forward, opened, filled in, given a model, acted on or answered by this source", async () => {
  const manager = fakeManager({ [A]: { sessionId: A }, [B]: { sessionId: B } });
  manager.panels.set(A, {});
  manager.panels.set(B, {});
  const prefilled = [], models = [], acted = [];
  const sessions = {
    features: [],
    listSessions: async () => ({ sessions: [], cursor: null }),
    runSessionAction: async (action, ids, args) => { acted.push([action, ids]); return { results: action === 'create' ? [{ sessionId: 'ses_new', outcome: 'done' }] : ids.map((id) => ({ sessionId: id, outcome: 'done' })) }; },
  };
  const made = make(manager, {
    isOwn: (id) => id !== B,
    prefill: async (id, text) => { prefilled.push([id, text]); return { outcome: 'drafted' }; },
    setModel: async (id, args) => { models.push([id, args]); return { outcome: 'set', reason: '', model: 'p/b', effort: '', label: 'B', from: { model: '', effort: '' } }; },
    sessions,
  });
  const { source } = made;
  assert.deepStrictEqual([source.shows(B), source.shownIn(B), source.shows(A), source.shownIn(A)], [false, '', true, 'tab']);
  assert.deepStrictEqual([await source.reveal(B), await source.reveal(A)], [false, true]);
  assert.deepStrictEqual([await source.openHere(B), await source.openHere(A)], [false, true]);
  assert.deepStrictEqual([made.calls.reveal, made.calls.openHere], [[A], [A]], 'only its own conversation was brought forward or opened');
  assert.deepStrictEqual(await source.prefill(B, 'Run it.'), { outcome: 'notReceived', reason: 'no such conversation' });
  assert.deepStrictEqual(await source.prefill(A, 'Run it.'), { outcome: 'drafted' });
  assert.deepStrictEqual(prefilled, [[A, 'Run it.']]);
  const args = { model: 'p/b', effort: '', by: { key: 'codex:s1', title: 'Lead' }, shown: true };
  assert.deepStrictEqual(await source.setModel(B, args), { outcome: 'refused', reason: 'this is not an OpenCode conversation', model: '', effort: '', label: '', from: { model: '', effort: '' } });
  assert.strictEqual((await source.setModel(A, args)).outcome, 'set');
  assert.deepStrictEqual(models, [[A, args]]);
  for (const action of ['open', 'rename', 'delete', 'close', 'fork']) {
    acted.length = 0;
    const r = await source.runSessionAction(action, [B, A], { title: 'New name' });
    assert.deepStrictEqual(r.results, [{ sessionId: B, outcome: 'refused', reason: 'this is not an OpenCode conversation' }, { sessionId: A, outcome: 'done' }], action);
    assert.deepStrictEqual(acted, [[action, [A]]], `${action}: the session source was asked for its own conversation only`);
  }
  acted.length = 0;
  assert.deepStrictEqual((await source.runSessionAction('close', [B], {})).results, [{ sessionId: B, outcome: 'refused', reason: 'this is not an OpenCode conversation' }]);
  assert.deepStrictEqual(acted, [], 'with none of its own, the session source is not asked');
  assert.deepStrictEqual((await source.runSessionAction('create', [], { where: 'tab' })).results, [{ sessionId: 'ses_new', outcome: 'done' }], 'a create names no conversation');
  assert.deepStrictEqual([source.canDeliver(B), await source.deliverAnswer(B, 'yes', { deliveryId: 'b1' }), manager.sent],
    [false, { outcome: 'notReceived', reason: 'the conversation is not open in this window' }, []], 'nor is an answer typed into it');
});

/* A request made by another engine's conversation is that engine's source's to confirm (engine-source.js checks mine()):
   confirmed here, a key naming this source with that conversation's session id would stand in for it as a sender, with
   a count of messages of its own (src/messages.js). */
test("a request made by another engine's conversation is not confirmed by this source, neither a message nor a supervisor's request", async () => {
  const asked = [];
  const yes = { madeRequest: async (id, kind) => { asked.push([id, kind]); return true; } };
  const { source } = make(fakeManager({ [A]: { sessionId: A }, [B]: { sessionId: B } }), {
    isOwn: (id) => id !== B,
    messages: { ...yes, bypasses: () => false, draft: async () => ({ outcome: 'drafted' }) },
    supervise: yes,
  });
  assert.deepStrictEqual([await source.madeRequest(B, 'send', 'Hello', {}), await source.madeRequest(B, 'close', '', {})], [false, false]);
  assert.deepStrictEqual(asked, [], 'neither check is asked about it');
  assert.deepStrictEqual([await source.madeRequest(A, 'send', 'Hello', {}), await source.madeRequest(A, 'close', '', {})], [true, true]);
  assert.deepStrictEqual(asked, [[A, 'send'], [A, 'close']], 'its own conversation is still confirmed');
});

test('deliverAnswer sends each delivery id once, and a delivery that was not received can be sent again', async () => {
  const rows = { [A]: { sessionId: A } };
  const manager = fakeManager(rows);
  const { source } = make(manager);
  assert.strictEqual(source.canDeliver(A), true);
  assert.strictEqual(source.canDeliver(B), false);
  const [r1, r2] = await Promise.all([source.deliverAnswer(A, 'yes', { deliveryId: 'd1' }), source.deliverAnswer(A, 'yes', { deliveryId: 'd1' })]);
  assert.deepStrictEqual(r1, { outcome: 'submitted' });
  assert.strictEqual(r1, r2);
  assert.deepStrictEqual(manager.sent, [[A, 'yes']]);

  const miss = await source.deliverAnswer(B, 'no', { deliveryId: 'd2' });
  assert.strictEqual(miss.outcome, 'notReceived');
  rows[B] = { sessionId: B };
  assert.deepStrictEqual(await source.deliverAnswer(B, 'no', { deliveryId: 'd2' }), { outcome: 'submitted' });

  rows[A].fail = true;
  const failed = await source.deliverAnswer(A, 'x', {});
  assert.strictEqual(failed.outcome, 'notReceived');
  assert.match(failed.reason, /closing/);
});

test('a conversation in a restored tab that has not been shown takes a message once its tab is brought forward', async () => {
  const rows = {};
  const manager = fakeManager(rows);
  const loads = [];
  const { source } = make(manager, { restored: (id) => id === B && !rows[B], load: async (id) => { loads.push(id); rows[id] = { sessionId: id }; return true; } });
  assert.deepStrictEqual([source.canDeliver(B), source.canDeliver(A)], [true, false]);
  assert.deepStrictEqual(await source.deliverAnswer(B, 'from the lead', {}), { outcome: 'submitted' });
  assert.deepStrictEqual([loads, manager.sent], [[B], [[B, 'from the lead']]], 'loaded first, then sent');
});

test('nothing is typed into a conversation of an untrusted workspace', async () => {
  const manager = fakeManager({ [A]: { sessionId: A } });
  const { source } = make(manager, { trusted: () => false });
  assert.strictEqual(source.canDeliver(A), false);
  assert.strictEqual((await source.deliverAnswer(A, 'x', { deliveryId: 'z' })).outcome, 'notReceived');
  assert.strictEqual(await source.openHere(A), false);
  assert.deepStrictEqual(manager.sent, []);
});

test('register: no Agent Tower, accepted, refused, throwing', async () => {
  const lines = [];
  const log = (l) => lines.push(l);
  const src = make(fakeManager()).source;
  control.state.extensions.delete(ap.CORE_ID);
  assert.strictEqual((await ap.register(src, { log })).code, 'no-core');

  const disposed = [];
  const core = { version: '1.3.0', registerSource: (s) => (s === src ? { accepted: true, code: '', reason: '', registration: { dispose: () => disposed.push(1) } } : null) };
  control.state.extensions.set(ap.CORE_ID, { isActive: true, exports: { agentTower: core } });
  const ok = await ap.register(src, { log });
  assert.strictEqual(ok.accepted, true);
  ok.registration.dispose();
  assert.deepStrictEqual(disposed, [1]);

  core.registerSource = () => ({ accepted: false, code: 'core-too-old', reason: 'protocol 1 is newer', registration: null });
  assert.deepStrictEqual(await ap.register(src, { log }), { accepted: false, code: 'core-too-old', reason: 'protocol 1 is newer', registration: null });

  core.registerSource = () => { throw new Error('boom'); };
  assert.strictEqual((await ap.register(src, { log })).code, 'failed');

  control.state.extensions.set(ap.CORE_ID, { isActive: false, activate: async () => { throw new Error('bad'); } });
  assert.strictEqual((await ap.register(src, { log })).code, 'no-core');
  control.state.extensions.set(ap.CORE_ID, { isActive: true, exports: {} });
  assert.strictEqual((await ap.register(src, { log })).code, 'no-core');
  assert.ok(lines.some((l) => /core-too-old/.test(l)));
});

test('plan members: planPath and planNotice from deps, and brief listed only while it is kept', () => {
  let brief = false;
  let notice = null;
  const made = make(fakeManager(), {
    planPath: (id) => (/^ses_/.test(id) ? `/p/${id}.json` : null),
    brief: () => brief,
    planNotice: () => notice,
  });
  const { source } = made;
  assert.strictEqual(source.planPath('ses_abcdefgh12'), '/p/ses_abcdefgh12.json');
  assert.strictEqual(source.planPath(A), null);
  assert.deepStrictEqual(source.features, ['shows', 'shownIn', 'openHere']);
  brief = true;
  assert.deepStrictEqual(source.features, ['shows', 'shownIn', 'openHere', 'brief']);
  assert.strictEqual(source.planNotice(), null);
  let fired = 0;
  source.onDidChangePlanNotice(() => { fired++; });
  notice = { title: 'The work plan plugin is not in place', description: 'reload the window to try again', detail: 'd', command: 'workbench.action.reloadWindow', arguments: [] };
  made.noticeChanged();
  assert.strictEqual(fired, 1);
  assert.strictEqual(source.planNotice().title, 'The work plan plugin is not in place');
  const broken = make(fakeManager(), { brief: () => { throw new Error('x'); }, planNotice: () => { throw new Error('y'); } }).source;
  assert.deepStrictEqual(broken.features, ['shows', 'shownIn', 'openHere']);
  assert.strictEqual(broken.planNotice(), null);
});

test("the list's read and unread marks of this source's conversations reach the window's tabs (seenInList), then the session source", async () => {
  const told = [], noted = [];
  const sessions = { noteSeen: async (ids, seen) => { noted.push([ids, seen]); }, listSessions: async () => [], sessionActions: [] };
  const { source } = make(fakeManager(), { sessions, seenInList: (ids, seen) => told.push([ids, seen]), isOwn: (id) => id !== 'other_1' });
  await source.noteSeen(['ses_a', 'other_1'], true);
  await source.noteSeen(['ses_b'], false);
  assert.deepStrictEqual(told, [[['ses_a'], true], [['ses_b'], false]]);
  assert.deepStrictEqual(noted, [[['ses_a', 'other_1'], true], [['ses_b'], false]], 'the session source still gets them as before');
});

test('listConversations lists the conversation of a chat tab VS Code restored and has not shown since, stopped, as the window\'s entry counts it shown', async () => {
  const rows = { [A]: { sessionId: A, title: 'Lead', cwd: '/w', activity: 'stopped', unseen: false, lastActiveAt: 3, running: true } };
  const C = '3f2b6c1e-0000-4000-8000-00000000000c';
  const tabs = new Set([B, C]);
  const { source } = make(fakeManager(rows), {
    restoredConversations: async () => [{ sessionId: B, title: 'Docs', cwd: '/w/docs', lastActiveAt: 7 }, { sessionId: A, title: 'Lead again', cwd: '/w' }]
      .filter((c) => tabs.has(c.sessionId) || c.sessionId === A),
    stoppedWithPlans: async () => [{ sessionId: C, title: 'Planned', cwd: '/w', lastActiveAt: 1 }],
    hidden: (id) => id === 'never',
  });
  const list = await source.listConversations();
  assert.deepStrictEqual(list.map((c) => [c.sessionId, c.title, c.cwd, c.state, c.activity, c.running]),
    [[A, 'Lead', '/w', 'idle', 'stopped', true], [C, 'Planned', '/w', 'idle', 'stopped', false], [B, 'Docs', '/w/docs', 'idle', 'stopped', false]],
    'the one open here as it is, then the stopped ones, the restored tab\'s among them once');
  tabs.clear();
  const failing = make(fakeManager(rows), { restoredConversations: async () => { throw new Error('unreadable'); } }).source;
  assert.deepStrictEqual((await failing.listConversations()).map((c) => c.sessionId), [A], 'a failing reading lists none of them');
});
