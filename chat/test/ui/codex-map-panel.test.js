// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The panel's side of a Codex conversation's agent map (src/ui/chat-panel.js with the mapExtras option): the goal and
 * the wake-ups go into the map, the page's buttons on their cards reach the engine, and the work Codex stops itself is
 * stopped through the conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { TEXT, COLOUR } = require('../../src/shared/envelope');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const THREAD = '01a27100-0000-7000-8000-00000000beef';
const T0 = 1795590000000;

function conversation(more = {}) {
  const listeners = new Set();
  const c = {
    id: THREAD, engine: 'codex', sent: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(...a) { c.sent.push(a); }, abort() {}, setModel: async () => {}, options: () => [],
    attachments: () => ({ images: true, files: false, selection: false }),
    dispose() {},
    ...more,
  };
  return c;
}
function extras(more = {}) {
  const fns = new Set();
  const x = {
    engine: true, goalNow: null, wakeupsNow: [], acted: [], fail: null,
    goal: () => x.goalNow,
    wakeups: () => x.wakeupsNow,
    act: async (entry, action) => { x.acted.push([entry.key, action]); if (x.fail) throw x.fail; return true; },
    onDidChange(fn) { fns.add(fn); return { dispose: () => fns.delete(fn) }; },
    change(what) { for (const fn of [...fns]) fn(what); },
    listeners: fns,
    ...more,
  };
  return x;
}
function panelFor(conv, extra = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, ...extra });
  return { vscode, panel, chat };
}
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
const snap = (extra = {}) => ({ sessionId: THREAD, title: 'Parser fix', activity: 'stopped', background: [], ...extra });
const goal = (extra = {}) => ({ status: 'active', objective: 'Make the parser pass', tokensUsed: 100, tokenBudget: null, actions: ['pause', 'clear'], ...extra });
const wakeup = { sessionId: THREAD, prompt: 'Check the build', everyMinutes: 5, setAt: T0, expiresAt: T0 + 7 * 86400e3, firedAt: 0, nextAt: T0 + 300e3, paused: false, open: true };

test('the goal and the wake-ups go into the map, which is sent again each time either changes', async () => {
  const x = extras();
  const { panel, chat } = panelFor(conversation(), { snapshot: () => snap(), mapExtras: x });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(panel, 'agentMap').pop().shown, false, 'nothing yet');
  x.goalNow = goal();
  x.change();
  let m = posted(panel, 'agentMap').pop();
  assert.equal(m.shown, true);
  assert.deepEqual([m.goal.status, m.goal.actions, m.goal.tokenBudget], ['active', ['pause', 'clear'], 0]);
  x.wakeupsNow = [wakeup];
  x.change();
  m = posted(panel, 'agentMap').pop();
  assert.deepEqual(m.wakeups.map((w) => [w.key, w.everyMinutes]), [[`wakeup:${THREAD}`, 5]]);
  const sent = posted(panel, 'agentMap').length;
  x.change();
  assert.equal(posted(panel, 'agentMap').length, sent, 'unchanged, it is not sent again');
  x.goalNow = goal({ tokensUsed: 250 });
  x.change();
  assert.equal(posted(panel, 'agentMap').pop().goal.tokensUsed, 250, 'the tokens a turn used');
  x.goalNow = null;
  x.wakeupsNow = [];
  x.change();
  assert.equal(posted(panel, 'agentMap').pop().shown, false);
  chat.dispose();
  assert.equal(x.listeners.size, 0, 'the panel stops listening when it closes');
});

test('a sub-agent with a reply nobody has read is marked unseen in the map, whose envelope the page draws itself', async () => {
  const x = extras({ subagents: () => x.subsNow, subsNow: [{ id: 'thr_a', title: 'Newton', dot: 'working', createdMs: T0, unseen: true }] });
  const { vscode, panel, chat } = panelFor(conversation(), { snapshot: () => snap(), mapExtras: x });
  vscode.window.activeColorTheme = { kind: 1 };
  panel.fromPage({ type: 'ready' });
  await settle();
  let m = posted(panel, 'agentMap').pop();
  /* The page draws an SVG envelope (chat.js mapEnvelope), so no emoji or text form of one is sent for a theme. */
  assert.deepEqual([m.subagents[0].unseen, 'envelope' in m, JSON.stringify(m).includes(TEXT) || JSON.stringify(m).includes(COLOUR)], [true, false, false],
    'unseen, with no envelope character in the map');
  x.subsNow = [{ ...x.subsNow[0], unseen: false }];
  x.change();
  m = posted(panel, 'agentMap').pop();
  assert.equal(m.subagents[0].unseen, false, 'once read, no longer unseen');
  chat.dispose();
});

test('a goal or wake-up that cannot be read leaves the rest of the map as it is', async () => {
  const x = extras({ goal: () => { throw new Error('gone'); }, wakeups: () => { throw new Error('gone'); } });
  const { panel, chat } = panelFor(conversation(), { snapshot: () => snap({ background: [{ kind: 'subagent', id: 'thr_x', title: 'Look', since: T0 }] }), mapExtras: x });
  panel.fromPage({ type: 'ready' });
  await settle();
  const m = posted(panel, 'agentMap').pop();
  assert.deepEqual([m.shown, m.subagents.length, 'goal' in m, 'wakeups' in m], [true, 1, false, false]);
  chat.dispose();
});

test('the buttons of the goal and the wake-up reach the engine for the actions their cards offer', async () => {
  const x = extras();
  x.goalNow = goal();
  x.wakeupsNow = [wakeup];
  const { vscode, panel, chat } = panelFor(conversation(), { snapshot: () => snap(), mapExtras: x });
  panel.fromPage({ type: 'ready' });
  await settle();
  panel.fromPage({ type: 'mapAction', key: 'goal', action: 'pause' });
  panel.fromPage({ type: 'mapAction', key: `wakeup:${THREAD}`, action: 'remove' });
  await settle();
  assert.deepEqual(x.acted, [['goal', 'pause'], [`wakeup:${THREAD}`, 'remove']]);
  assert.deepEqual(posted(panel, 'mapAction').map(({ now, ...r }) => r), [
    { type: 'mapAction', key: 'goal', action: 'pause', ok: true }, { type: 'mapAction', key: `wakeup:${THREAD}`, action: 'remove', ok: true }]);
  panel.fromPage({ type: 'mapAction', key: 'goal', action: 'resume' });
  panel.fromPage({ type: 'mapAction', key: 'goal', action: 'remove' });
  panel.fromPage({ type: 'mapAction', key: `wakeup:${THREAD}`, action: 'clear' });
  panel.fromPage({ type: 'mapAction', key: 'wakeup:other', action: 'remove' });
  panel.fromPage({ type: 'mapAction' });
  await settle();
  assert.equal(x.acted.length, 2, 'an active goal is not resumed, and nothing is done that a card does not offer');
  assert.deepEqual(posted(panel, 'mapAction').slice(-5).map((r) => r.ok), [false, false, false, false, false]);
  x.fail = Object.assign(new Error('Not paused: it is open in another window. Change its goal there.'), { code: 'elsewhere' });
  panel.fromPage({ type: 'mapAction', key: 'goal', action: 'clear' });
  await settle();
  assert.equal(posted(panel, 'mapAction').pop().ok, false);
  assert.ok(vscode.rec.errors.some((e) => /open in another window/.test(e)), "the engine's words reach the user");
  chat.dispose();
});

test('without mapExtras the buttons do nothing and the map has no goal or wake-ups', async () => {
  const { panel, chat } = panelFor(conversation(), { snapshot: () => snap({ background: [{ kind: 'subagent', id: 'thr_x', title: 'Look', since: T0 }] }) });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(Object.keys(posted(panel, 'agentMap').pop()), ['type', 'shown', 'me', 'background', 'detached', 'runs', 'subagents', 'now']);
  panel.fromPage({ type: 'mapAction', key: 'goal', action: 'pause' });
  await settle();
  assert.equal(posted(panel, 'mapAction').pop().ok, false);
  chat.dispose();
});

test('the work Codex stops itself: a command it still runs, a detached command and a codex exec reach stop()', async () => {
  const x = extras();
  const stopped = [];
  let checks = 0;
  const counts = [];
  const conv = conversation({ checkBackground() { checks++; } });
  const { panel, chat } = panelFor(conv, {
    snapshot: () => snap({ activity: 'background', background: [{ kind: 'command', id: 'item_7', title: 'sleep 20; echo finished', pid: 0, since: T0 }] }),
    detached: () => ({ detached: [{ pid: 777, command: 'setsid sleep 30', startedAt: T0 + 1 }], runs: [], codexExec: [{ pid: 920, command: 'codex exec run the tests', startedAt: T0 + 2 }, { pid: 0 }] }),
    onDetached: (n) => counts.push(n),
    recheck: false,
    stop: async (e) => { stopped.push([e.kind, e.id, e.pid, e.startMs]); return { ok: true }; },
    mapExtras: x,
  });
  panel.fromPage({ type: 'ready' });
  await settle(40);
  const m = posted(panel, 'agentMap').pop();
  assert.deepEqual([...m.background, ...m.detached, ...m.codexExec].map((e) => [e.key, e.stop]),
    [['command:0:item_7', 'engine'], ['detached:777:', 'engine'], ['codexExec:920:', 'engine']]);
  assert.deepEqual(counts, [2], 'a codex exec counts with the detached commands');
  for (const key of ['command:0:item_7', 'detached:777:', 'codexExec:920:']) panel.fromPage({ type: 'stopWork', key });
  await settle(40);
  assert.deepEqual(stopped, [['command', 'item_7', 0, T0], ['detached', '', 777, T0 + 1], ['codexExec', '', 920, T0 + 2]]);
  assert.deepEqual(posted(panel, 'stopWork').map((r) => r.ok), [true, true, true]);
  assert.ok(checks >= 1, 'and Codex is asked again which commands still run');
  chat.dispose();
});

test('a Claude Code conversation with stopBackground: its background command and subagent reach stop() as the engine\'s, and signals stay off where the window says so', async () => {
  const stopped = [];
  const conv = conversation({ engine: 'claude', stopBackground: async () => ({ ok: true, said: '' }) });
  const { panel, chat } = panelFor(conv, {
    snapshot: () => snap({ activity: 'background', background: [{ kind: 'command', id: 'bash_3', title: 'npm run watch', pid: 0, since: T0 },
      { kind: 'subagent', id: 'agent_9', title: 'Look for the tests', since: T0 }] }),
    detached: () => ({ detached: [{ pid: 777, command: 'setsid sleep 30', startedAt: T0 + 1 }], runs: [], codexExec: [] }),
    recheck: false,
    signals: false,
    stop: async (e) => { stopped.push([e.kind, e.id, e.stop]); return { ok: true }; },
  });
  panel.fromPage({ type: 'ready' });
  await settle(40);
  const m = posted(panel, 'agentMap').pop();
  assert.deepEqual([...m.background, ...m.detached, ...m.subagents].map((e) => [e.key, e.stop]),
    [['command:0:bash_3', 'engine'], ['detached:777:', ''], ['subagent:0:agent_9', 'engine']]);
  for (const key of ['command:0:bash_3', 'subagent:0:agent_9', 'detached:777:']) panel.fromPage({ type: 'stopWork', key });
  await settle(40);
  assert.deepEqual(stopped, [['command', 'bash_3', 'engine'], ['subagent', 'agent_9', 'engine']]);
  assert.deepEqual(Object.fromEntries(posted(panel, 'stopWork').map((r) => [r.key, r.ok])),
    { 'command:0:bash_3': true, 'subagent:0:agent_9': true, 'detached:777:': false }, 'the detached command is not stopped without signals');
  chat.dispose();
});

test("the engine's word that the work left running changed makes the panel look for it again", async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const flush = () => new Promise((r) => setImmediate(r));
  const x = extras();
  let asked = 0;
  const { panel, chat } = panelFor(conversation(), { snapshot: () => snap(), recheck: false, detached: () => { asked++; return { detached: [], runs: [], codexExec: [] }; }, mapExtras: x });
  panel.fromPage({ type: 'ready' });
  t.mock.timers.tick(0);
  await flush();
  assert.equal(asked, 1);
  x.change('work');
  t.mock.timers.tick(0);
  await flush();
  assert.equal(asked, 2);
  x.change();
  t.mock.timers.tick(0);
  await flush();
  assert.equal(asked, 2, 'a change of the goal or a wake-up redraws without looking');
  chat.dispose();
});

test('an engine in the conversation host answers the goal and the wake-ups later: the map shows them once it has', async () => {
  let asked = 0;
  const x = extras({ goal: () => { asked++; return Promise.resolve(goal()); }, wakeups: () => Promise.resolve([wakeup]) });
  const { panel, chat } = panelFor(conversation(), { snapshot: () => snap(), mapExtras: x });
  panel.fromPage({ type: 'ready' });
  await settle();
  const m = posted(panel, 'agentMap').pop();
  assert.equal(m.shown, true, 'with only a goal and a wake-up');
  assert.equal(m.goal.objective, 'Make the parser pass');
  assert.deepEqual(m.wakeups.map((w) => w.key), [`wakeup:${THREAD}`]);
  const before = asked;
  for (let i = 0; i < 5; i++) chat.postMap();
  await settle();
  assert.equal(asked, before, 'not asked again on every redraw');
  x.goal = () => { asked++; return Promise.resolve(null); };
  x.change();
  await settle();
  assert.equal(posted(panel, 'agentMap').pop().goal, undefined, 'asked again when the extras say it changed');
  chat.dispose();
});
