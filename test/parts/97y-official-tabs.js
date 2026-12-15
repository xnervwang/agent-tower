// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The first start beside Claude Code's panel and Codex's page (chat/src/host/official-tabs.js): the conversation tabs
 * those two have open are counted, with those running a turn, in a question asked once; on yes they are closed and the
 * same conversations open in Agent Tower's chat page in their groups, a Claude Code tab matched to its process by title
 * and then in order, a Codex tab by its resource; a tab no conversation is found for stays. On no nothing moves.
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
        { label: 'Codex thread', input: new TabInputCustom(uri('openai-codex://route/local/01a26920-b708-76d2-b2fc-e52b208aebdd'), 'chatgpt.conversationEditor') },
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

  eq(m.threadOf(uri('openai-codex://route/local/01a26920-b708-76d2-b2fc-e52b208aebdd')), '01a26920-b708-76d2-b2fc-e52b208aebdd', 'a Codex editor resource names its conversation');
  eq(m.threadOf(uri('file:///x/01a26920-b708-76d2')), '', 'a file resource names none');

  {
    const f = fake('Move to Agent Tower');
    const opened = [];
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: (id) => titles[id] || '',
      chatTabs: () => [], open: async (id, col) => { opened.push(`${id}@${col}`); }, wait: async () => {} });
    eq(f.asked[0].opts.detail.includes('2 tabs in Claude Code\'s panel and 1 tab in Codex\'s page'), true, 'the question counts the tabs of each it can move');
    eq(f.asked[0].opts.detail.includes('1 of them is running a turn'), true, 'and says how many run a turn');
    eq(opened.join(' '), 'S-BUILD@1 S-FIX@2 01a26920-b708-76d2-b2fc-e52b208aebdd@2', 'the title match first, the rest in order, each in its group');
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
};
