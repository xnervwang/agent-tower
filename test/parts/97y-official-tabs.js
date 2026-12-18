// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first start beside Claude Code's panel and Codex's page (chat/src/host/official-tabs.js): the conversation tabs
 * those two have open are counted, with those running a turn, in a question asked once; on yes they are closed and the
 * same conversations open in Agent Tower's chat page in their groups, a Claude Code tab matched to its process by title
 * and then in order, a Codex tab by its resource; a tab no conversation is found for stays. On no nothing moves.
 * Asked while the extensions Agent Tower replaces were installed, or with no tab to ask about then, it asks once more at
 * the first start after they have gone, and not after that. The command asks whether asked before or not, and says so
 * when the window has no tab to move, or none whose conversation it can tell, with an OK button so that VS Code shows
 * the notice whole. A move is written down before the tabs close; one a reload cuts short while it waits for Claude
 * Code's processes is finished at the next start, in the groups the tabs were in, and nothing is left written down.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const m = require(path.join(root, 'chat', 'src', 'host', 'official-tabs.js'));

  class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
  class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
  const uri = (s) => { const u = new URL(s); return { scheme: u.protocol.slice(0, -1), authority: u.host, path: u.pathname }; };
  const fake = (answer) => {
    const closed = [];
    const asked = [];
    const groups = [
      { viewColumn: 1, tabs: [{ label: 'Build the page', input: new TabInputWebview('mainThreadWebview-claudeVSCodePanel') },
        { label: 'notes.md', input: { uri: uri('file:///w/notes.md') } }] },
      { viewColumn: 2, tabs: [{ label: 'Fix the tests', input: new TabInputWebview('mainThreadWebview-claudeVSCodePanel') },
        { label: 'Codex thread', input: new TabInputCustom(uri('openai-codex://route/local/01a2fa4e-0000-7000-8000-000000000001'), 'chatgpt.conversationEditor') },
        { label: 'New Codex panel', input: new TabInputWebview('mainThreadWebview-chatgpt.panelView') }] },
    ];
    const vscode = {
      TabInputWebview, TabInputCustom,
      window: {
        tabGroups: { all: groups, close: async (tabs) => { closed.push(...tabs.map((t) => t.label)); } },
        showInformationMessage: async (msg, opts, ...items) => { asked.push({ msg, opts, items }); return opts && opts.modal ? answer : undefined; },
      },
    };
    const store = new Map();
    const state = { get: (k) => store.get(k), update: async (k, v) => { store.set(k, v); } };
    return { vscode, state, closed, asked, store };
  };
  const procs = [{ sessionId: 'S-FIX', pid: 11, busy: true }, { sessionId: 'S-BUILD', pid: 12, busy: false }];
  const titles = { 'S-FIX': 'Fix the tests', 'S-BUILD': 'Something else' };

  eq(m.threadOf(uri('openai-codex://route/local/01a2fa4e-0000-7000-8000-000000000001')), '01a2fa4e-0000-7000-8000-000000000001', 'a Codex editor resource names its conversation');
  eq(m.threadOf(uri('file:///x/01a2fa4e-0000-7000')), '', 'a file resource names none');

  {
    const f = fake('Move to Agent Tower');
    const opened = [];
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: (id) => titles[id] || '',
      chatTabs: () => [], open: async (id, col) => { opened.push(`${id}@${col}`); }, wait: async () => {} });
    eq(f.asked[0].opts.detail.includes('2 tabs in Claude Code\'s panel and 1 tab in Codex\'s page'), true, 'the question counts the tabs of each it can move');
    eq(f.asked[0].opts.detail.includes('1 of them is running a turn'), true, 'and says how many run a turn');
    eq(opened.join(' '), 'S-BUILD@1 S-FIX@2 01a2fa4e-0000-7000-8000-000000000001@2', 'the title match first, the rest in order, each in its group');
    eq(f.closed.join(', '), 'Build the page, Fix the tests, Codex thread', 'the matched tabs are closed; a file and an unmatched panel are not');
    eq(r.missed.join(', '), 'New Codex panel', 'the Codex panel without a conversation is reported as left');
    eq(f.store.get(m.ASKED), true, 'asked once');
    const again = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {} });
    eq(again.asked, false, 'not asked a second time');
  }
  {
    const f = fake('Move to Agent Tower');
    let waits = 0;
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {},
      wait: async () => { waits++; }, foundWaitMs: 5000 });
    eq(waits, 5, 'with no process yet it waits for the panel to start them');
    eq(f.asked.filter((a) => a.opts && a.opts.modal).map((a) => a.opts.detail.startsWith('1 tab in Codex\'s page')).join(), 'true', 'then asks only about the Codex tab it can move');
    eq(r.missed.join(', '), 'Build the page, Fix the tests, New Codex panel', 'and leaves the rest');
  }
  {
    const f = fake('Move to Agent Tower');
    const ended = [];
    let alive = true;
    await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => alive, end: (pid) => { ended.push(pid); alive = false; },
      titleOf: (id) => titles[id] || '', chatTabs: () => [], open: async () => {}, wait: async () => {} });
    eq(ended.join(','), '11,12', 'a process a closed tab left running is ended');
  }
  {
    const f = fake(undefined);
    const opened = [];
    await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: () => '', chatTabs: () => [], open: async (id) => { opened.push(id); } });
    eq(opened.length + f.closed.length, 0, 'answered no, nothing is closed or opened');
    eq(f.store.get(m.ASKED), true, 'and it is not asked again');
  }

  /* A move a reload cuts short. */
  {
    const f = fake('Move to Agent Tower');
    const opened = [];
    let waited = 0;
    const gone = new Error('the extension host went away');
    const cut = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => true, titleOf: (id) => titles[id] || '',
      chatTabs: () => [], open: async (id, col) => { opened.push(`${id}@${col}`); }, wait: async () => { if (++waited > 2) throw gone; } }).catch((e) => e);
    eq([cut === gone, f.closed.join(', '), opened.length], [true, 'Build the page, Fix the tests, Codex thread', 0],
      'the window reloading while the move waits for Claude Code\'s processes leaves the tabs closed and nothing open here');
    eq(m.pendingOf(f.state).map((p) => `${p.session}@${p.viewColumn}`), ['S-BUILD@1', 'S-FIX@2', '01a2fa4e-0000-7000-8000-000000000001@2'],
      'the move was written down before the tabs closed, each conversation with its group');
    /* The next start: the tabs are gone, as VS Code does not restore a closed one. */
    f.vscode.window.tabGroups.all = [{ viewColumn: 1, tabs: [{ label: 'notes.md', input: { uri: uri('file:///w/notes.md') } }] }];
    const askedBefore = f.asked.length;
    const next = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [],
      open: async (id, col) => { opened.push(`${id}@${col}`); }, wait: async () => {} });
    eq([opened, m.pendingOf(f.state), f.store.get(m.PENDING), next.resumed, f.asked.length - askedBefore],
      [['S-BUILD@1', 'S-FIX@2', '01a2fa4e-0000-7000-8000-000000000001@2'], [], undefined, 3, 0],
      'the next start opens each of them here in its group, says nothing, and leaves nothing written down');
    const after = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [],
      open: async (id) => { opened.push(id); }, wait: async () => {}, force: true });
    eq([opened.length, after.resumed, f.asked.slice(askedBefore).map((a) => a.msg.endsWith(m.NONE))], [3, 0, [true]], 'and the start after that opens nothing again');
  }
  {
    /* Cut short before the tabs closed: VS Code restored the Claude Code tab, which is closed first. */
    const f = fake(undefined);
    await f.state.update(m.PENDING, [{ session: 'S-FIX', viewColumn: 2, engine: 'claude', label: 'Fix the tests' }]);
    const order = [];
    f.vscode.window.tabGroups.close = async (tabs) => { order.push(...tabs.map((t) => `close ${t.label}`)); };
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: (id) => titles[id] || '', chatTabs: () => [],
      open: async (id, col) => { order.push(`open ${id}@${col}`); }, wait: async () => {}, foundWaitMs: 0 });
    eq([order.slice(0, 2), r.resumed, m.pendingOf(f.state)], [['close Fix the tests', 'open S-FIX@2'], 1, []],
      'when the official tab of a written-down move is back, that tab is closed first and the conversation then opens in its group');
  }

  /* One conversation an official tab of this window holds, as the session list reaches it. */
  {
    const f = fake(undefined);
    const CX = '01a2fa4e-0000-7000-8000-000000000001';
    const deps = { panelProcesses: () => procs, titleOf: (id) => titles[id] || '' };
    const of = (id) => { const t = m.tabOf(f.vscode, id, deps); return t ? [t.engine, t.label, t.viewColumn, t.busy] : null; };
    eq([of(CX), of('S-FIX'), of('S-BUILD'), of('S-NONE'), of('')], [['codex', 'Codex thread', 2, false], ['claude', 'Fix the tests', 2, true], ['claude', 'Build the page', 1, false], null, null],
      "a Codex tab is found by the conversation its resource names, a Claude Code tab by its panel's process; one no tab holds has none");
    const ran = [];
    f.vscode.commands = { executeCommand: async (...a) => { ran.push(a); } };
    const t = m.tabOf(f.vscode, CX, deps);
    await m.bringForward(f.vscode, t);
    eq(ran, [['workbench.action.focusSecondEditorGroup'], ['workbench.action.openEditorAtIndex', 1]], 'its group is focused by its place and the tab opened by its index there');
    eq([m.moveText(m.tabOf(f.vscode, 'S-FIX', deps), 'Fix the tests'), m.moveText(t, '')],
      ['"Fix the tests" is open in Claude Code\'s panel, where Agent Tower cannot continue it. Move it to Agent Tower\'s chat page? Moving it stops the turn it is running.',
        'This conversation is open in Codex\'s page, where Agent Tower cannot continue it. Move it to Agent Tower\'s chat page? Codex lets go of it about a minute after its tab closes; Agent Tower\'s page opens it then.'],
      'the offer names where it is open, a turn the move stops, and how long Codex holds it after its tab closes');
    const opened = [], ended = [];
    let running = new Set([11]);
    const moveDeps = { vscode: f.vscode, ...deps, alive: (pid) => running.has(pid), end: (pid) => { ended.push(pid); running.delete(pid); },
      chatTabs: () => [], open: async (id, col) => { opened.push(`${id}@${col}`); }, wait: async () => {} };
    eq([await m.moveOne('S-FIX', moveDeps), f.closed, ended, opened], [true, ['Fix the tests'], [11], ['S-FIX@2']],
      'moving one closes its tab, ends the panel process it left running, and opens the conversation in that group');
    running = new Set();
    eq([await m.moveOne(CX, moveDeps), f.closed.slice(-1), opened.slice(-1)], [true, ['Codex thread'], [`${CX}@2`]], 'a Codex tab the same, with no process to wait for');
    f.vscode.window.tabGroups.all = [];
    eq([await m.moveOne('S-BUILD', moveDeps), opened.slice(-1)], [true, ['S-BUILD@0']], 'with its tab gone by then, the conversation opens all the same');
  }

  /* Beside the extensions Agent Tower replaces, then after they have gone. */
  {
    const f = fake(undefined);
    let old = true;
    const start = () => m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {},
      oldInstalled: () => old, wait: async () => {} });
    const modals = () => f.asked.filter((a) => a.opts && a.opts.modal).length;
    const first = await start();
    eq([first.asked, modals(), f.store.get(m.ASKED), f.store.get(m.OLD_SEEN)], [true, 1, true, true], 'the first start beside them asks, and records that they were there');
    const beside = await start();
    eq([beside.asked, modals()], [false, 1], 'a later start with them still installed does not ask again');
    old = false;
    const after = await start();
    eq([after.asked, modals(), f.store.get(m.ASKED), f.store.get(m.OLD_SEEN)], [true, 2, true, false], 'the first start after they have gone asks once more');
    const later = await start();
    eq([later.asked, modals()], [false, 2], 'and the start after that does not');
  }

  /* A workspace an earlier release (1.1.0) asked in, which kept only ASKED. */
  {
    const run = async (f, { before = true, old = false } = {}) => m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: () => '',
      chatTabs: () => [], open: async () => {}, oldInstalled: () => old, oldBefore: () => before, wait: async () => {} });
    const modals = (f) => f.asked.filter((a) => a.opts && a.opts.modal).length;
    const f = fake(undefined);
    await f.state.update(m.ASKED, true);
    const first = await run(f);
    eq([first.asked, modals(f), f.store.get(m.OLD_SEEN), f.store.get(m.MARK)], [true, 1, false, m.BUILD_MARK],
      'on a machine the old extensions were on when Agent Tower came, a workspace an earlier release asked in is asked once more after they have gone');
    eq([(await run(f)).asked, modals(f)], [false, 1], 'and not again');
    const fresh = fake(undefined);
    await fresh.state.update(m.ASKED, true);
    eq([(await run(fresh, { before: false })).asked, modals(fresh), fresh.store.get(m.MARK)], [false, 0, m.BUILD_MARK],
      'on a machine they were not on when Agent Tower came, it is not');
    const marked = fake(undefined);
    await marked.state.update(m.ASKED, true);
    await marked.state.update(m.MARK, m.BUILD_MARK);
    eq([(await run(marked)).asked, modals(marked)], [false, 0], 'nor in a workspace this build has already started in, whose ASKED it set');
    const beside = fake(undefined);
    await beside.state.update(m.ASKED, true);
    eq([(await run(beside, { old: true })).asked, beside.store.get(m.OLD_SEEN)], [false, true], 'with them installed still, it waits for them to go, as for a question this build asked');
    eq([(await run(beside, { old: false })).asked, modals(beside)], [true, 1], 'and asks once they have');
  }
  {
    const f = fake(undefined);
    const groups = f.vscode.window.tabGroups.all;
    f.vscode.window.tabGroups.all = [];
    let old = true;
    const start = () => m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {},
      oldInstalled: () => old, wait: async () => {} });
    const none = await start();
    eq([none.asked, none.none, f.asked.length, f.store.get(m.ASKED), f.store.get(m.OLD_SEEN)], [false, true, 0, true, true],
      'beside them with no tab yet, nothing is said and the question counts as asked');
    old = false;
    f.vscode.window.tabGroups.all = groups;
    const after = await start();
    eq([after.asked, f.asked.filter((a) => a.opts && a.opts.modal).length], [true, 1], 'the tabs the window reopens once they have gone are asked about');
  }
  {
    const f = fake(undefined);
    let old = true;
    let found = [];
    const start = () => m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => found, alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {},
      oldInstalled: () => old, wait: async () => {}, foundWaitMs: 0 });
    f.vscode.window.tabGroups.all = f.vscode.window.tabGroups.all.map((g) => ({ ...g, tabs: g.tabs.filter((t) => t.input instanceof TabInputWebview && /claudeVSCodePanel$/.test(t.input.viewType)) }));
    await start();
    old = false;
    const unmatched = await start();
    eq([unmatched.asked, f.asked.length, f.store.get(m.OLD_SEEN)], [false, 0, true], 'after they have gone, with no tab matched yet, nothing is asked and the next start is still to ask');
    found = procs;
    const next = await start();
    eq([next.asked, f.store.get(m.OLD_SEEN)], [true, false], 'which it does once a tab can be matched');
  }

  /* The command. */
  {
    const f = fake(undefined);
    const run = () => m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {},
      force: true, wait: async () => {} });
    const modals = () => f.asked.filter((a) => a.opts && a.opts.modal).length;
    eq([(await run()).asked, modals(), f.store.get(m.ASKED)], [true, 1, true], 'the command asks before the start has');
    eq([(await run()).asked, modals()], [true, 2], 'and again after it has');
  }
  {
    const f = fake(undefined);
    f.vscode.window.tabGroups.all = [{ viewColumn: 1, tabs: [{ label: 'notes.md', input: { uri: uri('file:///w/notes.md') } }] }];
    const auto = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {} });
    eq([auto.none, f.asked.length], [true, 0], 'with no Claude Code or Codex tab the start says nothing');
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {}, force: true });
    eq([r.asked, r.none, f.asked.length, !!(f.asked[0] && f.asked[0].opts && f.asked[0].opts.modal)], [false, true, 1, false], 'the command says so in a notification');
    eq(f.asked[0].msg.endsWith(m.NONE), true, 'that there is nothing to move');
    eq([f.asked[0].opts, ...f.asked[0].items].filter((x) => typeof x === 'string'), [m.OK], 'with an OK button, so that VS Code shows the whole sentence rather than one line cut short');
  }
  {
    const f = fake(undefined);
    f.vscode.window.tabGroups.all = [{ viewColumn: 1, tabs: [{ label: 'Build the page', input: new TabInputWebview('mainThreadWebview-claudeVSCodePanel') }] }];
    let waits = 0;
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [], open: async () => {},
      force: true, wait: async () => { waits++; } });
    eq([r.asked, r.missed, waits], [false, ['Build the page'], 5], 'the command waits a few seconds for a Claude Code tab\'s process, not the start\'s 45');
    eq(f.asked.length === 1 && f.asked[0].msg.endsWith(m.missedText(['Build the page'])), true, 'and says which tab it could not tell the conversation of');
    eq([f.asked[0].opts, ...f.asked[0].items].filter((x) => typeof x === 'string'), [m.OK], 'with an OK button, so that VS Code shows the whole notice');
  }
};
