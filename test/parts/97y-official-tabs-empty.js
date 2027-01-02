// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Moving an official tab whose conversation has no record (chat/src/host/official-tabs.js), as a Claude Code panel tab
 * no message was sent in: its process has a session id and no transcript, so opening that id in Agent Tower's chat page
 * would give a page that says only that there is no such conversation. A new conversation of its agent opens in the tab's
 * group instead, for every kind of move: at the start, by the move command, of one tab, or finishing one that a reload cut
 * short. The question the move asks says so, and the record is read once the tab's process has ended. A tab with a record
 * moves as other tabs do (97y-official-tabs.js). A Codex tab of a new chat names no conversation and stays where it is.
 */
const path = require('path');

module.exports = async ({ eq, root }) => {
  const m = require(path.join(root, 'chat', 'src', 'host', 'official-tabs.js'));

  class TabInputWebview { constructor(viewType) { this.viewType = viewType; } }
  class TabInputCustom { constructor(uri, viewType) { this.uri = uri; this.viewType = viewType; } }
  const uri = (s) => { const u = new URL(s); return { scheme: u.protocol.slice(0, -1), authority: u.host, path: u.pathname }; };
  const CX = '01a2fa4e-0000-7000-8000-000000000001';
  const claudeTab = (label) => ({ label, input: new TabInputWebview('mainThreadWebview-claudeVSCodePanel') });
  const fake = (answer, groups) => {
    const closed = [];
    const asked = [];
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
  /* The deps of a move that records what it opens: `opened` by id and group, `made` the new ones by agent and group. */
  const kit = (records) => {
    const opened = [], made = [];
    return { opened, made, hasRecord: (engine, id) => records.has(id),
      open: async (id, col) => { opened.push(`${id}@${col}`); }, openNew: async (engine, col) => { made.push(`${engine}@${col}`); return true; } };
  };
  const modal = (f) => f.asked.filter((a) => a.opts && a.opts.modal).map((a) => a.opts.detail);
  /* The question's title, which counts the tabs as its detail does and names the move as its button does. */
  const titles = (f) => f.asked.filter((a) => a.opts && a.opts.modal).map((a) => a.msg);

  /* One Claude Code tab with no message sent: a new conversation opens in its group instead of a page for its session
     id. */
  {
    const f = fake('Move to Agent Tower', [{ viewColumn: 1, tabs: [{ label: 'notes.md', input: { uri: uri('file:///w/notes.md') } }] },
      { viewColumn: 2, tabs: [claudeTab('Claude Code')] }]);
    const k = kit(new Set());
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [{ sessionId: 'S-EMPTY', pid: 21, busy: false }], alive: () => false, titleOf: () => '',
      chatTabs: () => [], open: k.open, hasRecord: k.hasRecord, openNew: k.openNew, wait: async () => {} });
    eq([k.opened, k.made, f.closed, r.moved, r.missed, m.pendingOf(f.state)], [[], ['claude@2'], ['Claude Code'], 1, [], []],
      'a Claude Code tab whose conversation has no record closes and a new Claude Code conversation opens in its group, without opening the session id or leaving a move written down');
    eq(modal(f), ['1 tab in Claude Code\'s panel holds a conversation that Agent Tower cannot continue while it is open there. It has no message yet. Close it there and open a new conversation in Agent Tower\'s chat page?'],
      'the question says it has no message yet and that a new conversation opens');
    eq(titles(f), ['Move this tab to Agent Tower?'], 'its title asks about the one tab, as its button names the move, whether or not the tab has a message');
  }

  /* Beside tabs with a record, which move as usual, each in its group. */
  {
    const f = fake('Move to Agent Tower', [{ viewColumn: 1, tabs: [claudeTab('Build the page')] },
      { viewColumn: 2, tabs: [claudeTab('Claude Code'), { label: 'Codex thread', input: new TabInputCustom(uri(`openai-codex://route/local/${CX}`), 'chatgpt.conversationEditor') }] }]);
    const k = kit(new Set(['S-BUILD', CX]));
    const procs = [{ sessionId: 'S-BUILD', pid: 31, busy: false }, { sessionId: 'S-EMPTY', pid: 32, busy: false }];
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => procs, alive: () => false, titleOf: (id) => (id === 'S-BUILD' ? 'Build the page' : ''),
      chatTabs: () => [], open: k.open, hasRecord: (engine, id) => (engine === 'codex' ? true : k.hasRecord(engine, id)), openNew: k.openNew, wait: async () => {} });
    eq([k.opened, k.made, r.moved, r.missed], [['S-BUILD@1', `${CX}@2`], ['claude@2'], 3, []], 'the tabs with a record open their conversations; the one with none gets a new one in its group');
    eq(modal(f).map((d) => [d.includes('1 of them has no message yet, so a new conversation opens in place of it.'), d.endsWith('Close them there and open the same conversations in Agent Tower\'s chat page?')]), [[true, true]],
      'the question says which of them has no message yet');
    eq(titles(f), ['Move these tabs to Agent Tower?'], 'with several tabs its title asks about them all');
  }

  /* The record is read once the tab's process has ended, which writes whatever it had to. */
  {
    const f = fake('Move to Agent Tower', [{ viewColumn: 3, tabs: [claudeTab('Claude Code')] }]);
    const records = new Set();
    const k = kit(records);
    let running = true;
    await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [{ sessionId: 'S-LATE', pid: 41, busy: false }], alive: () => running, titleOf: () => '',
      chatTabs: () => [], open: k.open, hasRecord: k.hasRecord, openNew: k.openNew, wait: async () => { running = false; records.add('S-LATE'); } });
    eq([k.opened, k.made], [['S-LATE@3'], []], 'a transcript there once the process has ended is the conversation\'s, opened as one with a record');
  }

  /* A new conversation that could not be started: the tab is reported as not moved. */
  {
    const f = fake('Move to Agent Tower', [{ viewColumn: 1, tabs: [claudeTab('Claude Code')] }]);
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [{ sessionId: 'S-EMPTY', pid: 51, busy: false }], alive: () => false, titleOf: () => '',
      chatTabs: () => [], open: async () => { throw new Error('opened'); }, hasRecord: () => false, openNew: async () => false, wait: async () => {} });
    eq([r.moved, r.missed, m.pendingOf(f.state)], [0, ['Claude Code'], []], 'it counts as not moved, named in the notice, and is not left written down');
    eq(f.asked.some((a) => !(a.opts && a.opts.modal) && a.msg.endsWith(m.missedText(['Claude Code']))), true, 'the notice names it');
  }

  /* A move cut short by a reload, for a conversation with no record. */
  {
    const f = fake(undefined, [{ viewColumn: 1, tabs: [{ label: 'notes.md', input: { uri: uri('file:///w/notes.md') } }] }]);
    await f.state.update(m.PENDING, [{ session: 'S-EMPTY', viewColumn: 2, engine: 'claude', label: 'Claude Code' }]);
    const k = kit(new Set());
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [],
      open: k.open, hasRecord: k.hasRecord, openNew: k.openNew, wait: async () => {}, foundWaitMs: 0 });
    eq([r.resumed, k.opened, k.made, m.pendingOf(f.state), f.asked.length], [1, [], ['claude@2'], [], 0], 'the next start opens a new conversation in its group without asking, and leaves no move written down');
  }

  /* One tab, as the session list reaches it. */
  {
    const f = fake(undefined, [{ viewColumn: 2, tabs: [claudeTab('Claude Code')] }]);
    const k = kit(new Set());
    const deps = { vscode: f.vscode, panelProcesses: () => [{ sessionId: 'S-EMPTY', pid: 61, busy: false }], titleOf: () => '', alive: () => false,
      chatTabs: () => [], open: k.open, hasRecord: k.hasRecord, openNew: k.openNew, wait: async () => {} };
    eq([await m.moveOne('S-EMPTY', deps), f.closed, k.opened, k.made], [true, ['Claude Code'], [], ['claude@2']], 'moving that one tab does the same');
  }

  /* A Codex tab of a new chat names no conversation, and Codex keeps its resource when a message starts one in it. */
  {
    const f = fake('Move to Agent Tower', [{ viewColumn: 1, tabs: [{ label: 'Codex', input: new TabInputCustom(uri('openai-codex://route/extension/panel/new'), 'chatgpt.conversationEditor') }] }]);
    const k = kit(new Set());
    const r = await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [], alive: () => false, titleOf: () => '', chatTabs: () => [],
      open: k.open, hasRecord: k.hasRecord, openNew: k.openNew, wait: async () => {}, force: true });
    eq([r.missed, f.closed, k.opened, k.made, modal(f).length], [['Codex'], [], [], [], 0], 'it stays where it is, and no conversation is opened or started for it');
  }

  /* With no openNew given, the session id itself opens. */
  {
    const f = fake('Move to Agent Tower', [{ viewColumn: 1, tabs: [claudeTab('Claude Code')] }]);
    const k = kit(new Set());
    await m.offer({ vscode: f.vscode, state: f.state, panelProcesses: () => [{ sessionId: 'S-EMPTY', pid: 71, busy: false }], alive: () => false, titleOf: () => '',
      chatTabs: () => [], open: k.open, hasRecord: k.hasRecord, wait: async () => {} });
    eq([k.opened, modal(f).map((d) => d.endsWith('open the same conversation in Agent Tower\'s chat page?'))], [['S-EMPTY@1'], [true]], 'a caller that gives no openNew opens the session id, and the question offers the same conversation');
  }
};
