// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The window's side of the scheduled tasks on a chat page (src/host/scheduled-page.js, src/host/agent-map.js,
 * src/ui/chat-panel.js with the `schedules` option, index.js): the tasks that send their prompt to the page's
 * conversation go into its agent map under their own key, which the page's buttons on their cards reach; whether the
 * section shows and the tasks that wait for approval go to the page as 'scheduling', when it loads and each time they
 * change; the page's entry opens the form for its conversation, and Approve or Reject answers a card it was shown, with
 * the revision the card showed. Every chat page has it, whatever its agent.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const agentMap = require('../../src/host/agent-map');
const SP = require('../../src/host/scheduled-page');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const KEY = 'claude:conv-here';
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const row = (id, extra = {}) => ({ id, name: `Task ${id.slice(0, 2)}`, revision: 2, dot: 'timer', status: { text: '', tone: 'ok' },
  next: { text: 'Mon, Dec 21, 09:03 EST', zone: 'America/New_York', local: 'Mon, Dec 21, 06:03 PST', localZone: 'America/Los_Angeles' },
  last: { text: 'Done', tone: 'ok', why: '', ago: '2h ago' }, actions: ['run', 'pause', 'edit', 'remove'], off: {}, readOnly: '', ...extra });
const ask = (id, extra = {}) => ({ id, revision: 1, name: 'From the model', prompt: 'Read the log', made: 'made', by: { title: 'Budget desk', self: true },
  schedule: 'Weekdays at 09:03', zone: 'America/New_York', next: ['a', 'b', 'c'], local: [], localZone: '', target: 'Budget desk', catchUp: true, whenClosed: true,
  expires: '', permission: '', ...extra });

/* The core's scheduledTasks as src/host.js hands it, for the conversations of `pages` ({ key: { on, tasks, asks } }). */
function core(pages = {}) {
  const fns = new Set();
  const c = { pages, acted: [], scheduled: [], result: true };
  c.api = {
    of: (key) => c.pages[key] || { on: false, tasks: [], asks: [] },
    act: async (id, action, revision) => { c.acted.push([id, action, revision]); return c.result; },
    schedule: (key) => { c.scheduled.push(key); },
    onDidChange: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; },
  };
  c.change = () => { for (const fn of [...fns]) fn(); };
  c.listeners = fns;
  return c;
}

test('a conversation\'s key is its engine and its session id, an OpenCode one\'s with OpenCode\'s engine', () => {
  assert.deepEqual([SP.keyOf('claude', 'conv-here'), SP.keyOf('codex', 'thr'), SP.keyOf(undefined, 'ses_1'), SP.keyOf('opencode', 'ses_1'), SP.keyOf('claude', '')],
    ['claude:conv-here', 'codex:thr', 'opencode:ses_1', 'opencode:ses_1', '']);
});

test('the agent map takes the tasks it is given, under their own key, and only what a card needs', () => {
  const snap = { title: 'T', activity: 'stopped', background: [] };
  assert.equal(agentMap.mapOf(snap, [], { schedules: [] }).shown, false, 'no task and nothing running: no map');
  const m = agentMap.mapOf(snap, [], { schedules: [row('a1a1a1a1a1a1', { actions: ['run', 'explode', 'resume'], extra: 'x' }), null, { name: 'no id' }, row('bad id')] });
  assert.equal(m.shown, true, 'a task alone makes the map, as a scheduled prompt does');
  assert.deepEqual(m.schedules.map((e) => [e.key, e.kind, e.id, e.actions, 'extra' in e]), [['schedule:a1a1a1a1a1a1', 'schedule', 'a1a1a1a1a1a1', ['run', 'resume'], false]],
    'an entry without a task id is left out, and the buttons are those a task has');
  const e = m.schedules[0];
  assert.deepEqual([e.name, e.revision, e.dot, e.status, e.next, e.last, e.off, e.readOnly], ['Task a1', 2, 'timer', { text: '', tone: 'ok' },
    { text: 'Mon, Dec 21, 09:03 EST', zone: 'America/New_York', local: 'Mon, Dec 21, 06:03 PST', localZone: 'America/Los_Angeles' },
    { text: 'Done', tone: 'ok', why: '', ago: '2h ago' }, {}, '']);
  assert.equal(agentMap.find(m, 'schedule:a1a1a1a1a1a1'), e, 'its key finds it');
  assert.equal(agentMap.mapOf(snap, [], {}).shown, false, 'a map without the option is as it was');
  assert.equal('schedules' in agentMap.mapOf({ ...snap, background: [{ kind: 'command', id: 'b1', pid: 7, title: 'npm test', since: 1 }] }, [], {}), false,
    'nor does a map with no task have the list');
});

test('the map part reads the core for its conversation and does a card\'s buttons with the task\'s revision', async () => {
  assert.equal(SP.mapPart(null, KEY), undefined, 'without the core\'s scheduledTasks there is none');
  const c = core({ [KEY]: { on: true, tasks: [row('a1a1a1a1a1a1')], asks: [] } });
  assert.equal(SP.mapPart(c.api, ''), undefined, 'nor for a conversation without a key');
  const part = SP.mapPart(c.api, KEY);
  assert.deepEqual(part.schedules().map((t) => t.id), ['a1a1a1a1a1a1']);
  assert.equal(await part.act({ kind: 'schedule', id: 'a1a1a1a1a1a1', revision: 2 }, 'pause'), true);
  assert.deepEqual(c.acted, [['a1a1a1a1a1a1', 'pause', 2]]);
  c.pages[KEY] = { on: false, tasks: [], asks: [] };
  assert.deepEqual(part.schedules(), [], 'turned off, none');
  let told = 0;
  const d = part.onDidChange(() => { told++; });
  c.change();
  d.dispose();
  c.change();
  assert.equal(told, 1, 'it hears the core until disposed');
});

function conversation() {
  const listeners = new Set();
  return { id: 'conv-here', engine: 'claude', on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, send() {}, abort() {}, setModel: async () => {},
    options: () => [], attachments: () => ({ images: false, files: false, selection: false }), dispose() {} };
}
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);

test('the chat panel puts the tasks in its agent map, sends it again when they change, and passes a card\'s button on', async () => {
  const c = core({ [KEY]: { on: true, tasks: [row('a1a1a1a1a1a1')], asks: [] } });
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conversation(), listModels: async () => [], respond() {},
    snapshot: () => ({ title: 'Budget desk', activity: 'stopped', background: [] }), schedules: SP.mapPart(c.api, KEY) });
  panel.fromPage({ type: 'ready' });
  await settle();
  let m = posted(panel, 'agentMap').pop();
  assert.deepEqual([m.shown, m.schedules.map((e) => e.key)], [true, ['schedule:a1a1a1a1a1a1']], 'the map has the task');
  c.pages[KEY] = { on: true, tasks: [row('a1a1a1a1a1a1', { name: 'Renamed' })], asks: [] };
  c.change();
  m = posted(panel, 'agentMap').pop();
  assert.equal(m.schedules[0].name, 'Renamed', 'the map is sent again when the tasks change');
  panel.fromPage({ type: 'mapAction', key: 'schedule:a1a1a1a1a1a1', action: 'pause' });
  await settle();
  assert.deepEqual([c.acted, posted(panel, 'mapAction').pop()], [[['a1a1a1a1a1a1', 'pause', 2]], { type: 'mapAction', key: 'schedule:a1a1a1a1a1a1', action: 'pause', ok: true, now: posted(panel, 'mapAction').pop().now }],
    'a card\'s Pause reaches the core with the task\'s revision, and the page is answered');
  panel.fromPage({ type: 'mapAction', key: 'schedule:a1a1a1a1a1a1', action: 'resume' });
  panel.fromPage({ type: 'mapAction', key: 'schedule:a1a1a1a1a1a1', action: 'approve' });
  panel.fromPage({ type: 'mapAction', key: 'schedule:ffffffffffff', action: 'run' });
  await settle();
  assert.deepEqual([c.acted.length, posted(panel, 'mapAction').slice(-3).map((x) => x.ok)], [1, [false, false, false]], 'a button the card does not have does nothing');
  c.pages[KEY] = { on: true, tasks: [], asks: [] };
  c.change();
  assert.equal(posted(panel, 'agentMap').pop().shown, false, 'with the task gone, so is the map');
  chat.dispose();
  assert.equal(c.listeners.size, 0, 'the panel stops listening when it closes');
});

test('the page part tells the page whether to show the section and which tasks wait for approval, and passes its entry and its answers on', async () => {
  const c = core({ [KEY]: { on: true, tasks: [], asks: [ask('a7a7a7a7a7a7')] } });
  const panel = createFakePanel();
  const stop = SP.page(c.api, { key: KEY, post: (m) => panel.posted.push(m), webview: panel.webview });
  const said = () => posted(panel, 'scheduling');
  assert.deepEqual(said().map((x) => [x.on, x.asks.map((a) => a.id)]), [[true, ['a7a7a7a7a7a7']]], 'told at once when there is something to show');
  panel.fromPage({ type: 'ready' });
  assert.equal(said().length, 2, 'and again once the page has loaded');
  c.change();
  assert.equal(said().length, 2, 'not again while nothing changed');
  c.pages[KEY] = { on: true, tasks: [], asks: [ask('a7a7a7a7a7a7', { revision: 2 })] };
  c.change();
  assert.deepEqual(said().pop().asks.map((a) => [a.id, a.revision]), [['a7a7a7a7a7a7', 2]], 'a card for a new revision');
  panel.fromPage({ type: 'scheduleTask' });
  assert.deepEqual(c.scheduled, [KEY], 'the entry opens the form for this conversation');
  panel.fromPage({ type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: 2, answer: 'approve' });
  await settle();
  assert.deepEqual([c.acted, posted(panel, 'taskAnswered').pop()], [[['a7a7a7a7a7a7', 'approve', 2]], { type: 'taskAnswered', id: 'a7a7a7a7a7a7', ok: true }],
    'Approve answers with the revision the card showed, and the page is told how it went');
  c.result = false;
  panel.fromPage({ type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: 2, answer: 'reject' });
  await settle();
  assert.deepEqual(posted(panel, 'taskAnswered').pop(), { type: 'taskAnswered', id: 'a7a7a7a7a7a7', ok: false }, 'and when it was not done');
  const n = c.acted.length;
  panel.fromPage({ type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: 2, answer: 'run' });
  panel.fromPage({ type: 'taskAnswer', id: 'a7a7a7a7a7a7', revision: '2', answer: 'approve' });
  panel.fromPage({ type: 'taskAnswer', id: 'b1b1b1b1b1b1', revision: 1, answer: 'approve' });
  panel.fromPage({ type: 'taskAnswer', answer: 'approve' });
  await settle();
  assert.equal(c.acted.length, n, 'an answer that is not Approve or Reject, has no revision, or is for a card this page was not shown, does nothing');
  c.pages[KEY] = { on: false, tasks: [], asks: [] };
  c.change();
  assert.deepEqual(said().pop(), { type: 'scheduling', on: false, asks: [] }, 'turned off, the page is told');
  stop();
  assert.equal(c.listeners.size, 0, 'and once stopped it listens no more');
  const none = [];
  SP.page(null, { key: KEY, post: (m) => none.push(m), webview: createFakePanel().webview })();
  assert.deepEqual(none, [], 'without the core\'s scheduledTasks nothing is posted');
});

test('every chat page has it, whatever its agent', () => {
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /const scheduledPage = require\('\.\/src\/host\/scheduled-page'\);/);
  assert.match(index, /const taskKey = scheduledPage\.keyOf\(conv\.engine, entry\.id\);/, 'the conversation\'s key, as the host keys it');
  assert.match(index, /\n {6}schedules: scheduledPage\.mapPart\(core && core\.scheduledTasks, taskKey\),\n/, 'its agent map has the tasks');
  const wired = index.indexOf('panel.onDidDispose(scheduledPage.page(core && core.scheduledTasks, { key: taskKey, post: (m) => chat.post(m), webview: panel.webview }));');
  const codexOnly = index.indexOf('    if (cxComposer) {\n      panel.onDidDispose(codexTrustWait.page(');
  const codexEnd = index.indexOf('\n    }\n', codexOnly);
  assert.ok(wired > 0 && codexOnly > 0 && wired > codexEnd, 'the page part is attached to every chat page, not to Codex\'s alone');
  const panelSrc = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(panelSrc, /\* {3}schedules {2}\{ schedules\(\), act\(entry, action\), onDidChange\(fn\) \}/, 'the panel says what the option is');
});

test("the agent map keeps a task's number, a positive whole number only", () => {
  const snap = { title: 'T', activity: 'stopped', background: [] };
  const m = agentMap.mapOf(snap, [], { schedules: [row('a1a1a1a1a1a1', { number: 3 }), row('a2a2a2a2a2a2', { number: 0 }), row('a3a3a3a3a3a3', { number: '4' }), row('a4a4a4a4a4a4')] });
  assert.deepEqual(m.schedules.map((e) => [e.id, 'number' in e ? e.number : null]), [['a1a1a1a1a1a1', 3], ['a2a2a2a2a2a2', null], ['a3a3a3a3a3a3', null], ['a4a4a4a4a4a4', null]]);
});

test("the agent map keeps what a card shows of a task that runs a command and wakes the conversation: its command and when, and its results that wait", () => {
  const snap = { title: 'T', activity: 'stopped', background: [] };
  const command = { line: './check.sh --since 1d', title: './check.sh --since 1d\nin /w/proj', when: 'when it fails', extra: 'x' };
  const m = agentMap.mapOf(snap, [], { schedules: [row('a1a1a1a1a1a1', { command, wake: { text: 'Result not delivered yet: the conversation was in a turn', tone: 'warn' } }),
    row('a2a2a2a2a2a2', { command: { line: '' }, wake: { text: 42 } }), row('a3a3a3a3a3a3')] });
  assert.deepEqual(m.schedules.map((e) => [e.id, e.command || null, e.wake || null]), [
    ['a1a1a1a1a1a1', { line: './check.sh --since 1d', title: './check.sh --since 1d\nin /w/proj', when: 'when it fails' }, { text: 'Result not delivered yet: the conversation was in a turn', tone: 'warn' }],
    ['a2a2a2a2a2a2', null, null], ['a3a3a3a3a3a3', null, null]], 'kept with only their own fields; an empty command or words that are not a string are left out');
});
