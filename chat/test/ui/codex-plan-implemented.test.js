// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Yes, implement this plan on a Codex page closes the plan's tab that shows the plan the question asked about, as a
 * Claude Code page's tab closes once its plan is allowed (src/host/plan-preview.js implemented, ChatPanel
 * implementPlan, media/chat.js answerPlan). A tab with another plan, or a Yes the host refuses while a turn runs,
 * leaves it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const PLAN = '# Import refunds\n\n1. Read the export\n2. Write the rows';
const OTHER = '# Rename the columns\n\n1. Map the old names';
const MODE = { id: 'collaborationMode', name: 'Plan mode', value: 'plan', values: [{ value: 'plan', name: 'Plan' }, { value: 'default', name: 'Default' }] };

function setup() {
  const vscode = createFakeVscode();
  const tabs = [];
  vscode.ViewColumn = { Beside: -2 };
  vscode.window.createWebviewPanel = (viewType, title) => {
    const p = createFakePanel();
    Object.assign(p, { viewType, title, disposedNow: false });
    p.reveal = () => {};
    const fire = p.dispose;
    p.dispose = () => { p.disposedNow = true; fire(); };
    tabs.push(p);
    return p;
  };
  const listeners = new Set();
  const conversation = {
    id: 'thr-1', engine: 'codex', cwd: '/w/app', implemented: 0,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send() {}, abort() {}, dispose() {}, setModel: async () => {},
    options: () => [MODE],
    async implementPlan() { conversation.implemented += 1; },
  };
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  return { tabs, panel, chat, conversation };
}

test('Yes, implement this plan closes the plan tab that shows that plan', async () => {
  const { tabs, panel, chat, conversation } = setup();
  await settle();
  chat.planTab().view(PLAN, { focus: false, untitled: 'Codex’s Plan' });
  assert.equal(tabs.length, 1);
  panel.fromPage({ type: 'implementPlan', plan: PLAN });
  await settle();
  assert.equal(conversation.implemented, 1);
  assert.equal(tabs[0].disposedNow, true, 'the tab is closed');
  chat.dispose();
});

test('a tab with another plan stays, and so does one when Yes is refused while a turn runs', async () => {
  const { tabs, panel, chat, conversation } = setup();
  await settle();
  chat.planTab().view(OTHER, { focus: false, untitled: 'Codex’s Plan' });
  panel.fromPage({ type: 'implementPlan', plan: PLAN });
  await settle();
  assert.equal(conversation.implemented, 1);
  assert.equal(tabs[0].disposedNow, false, 'another plan stays open');

  chat.planTab().view(PLAN, { focus: false, untitled: 'Codex’s Plan' });
  conversation.fire({ type: 'turnStart', turnId: 'turn-2', at: 1 });
  await settle();
  panel.fromPage({ type: 'implementPlan', plan: PLAN });
  await settle();
  assert.equal(conversation.implemented, 1, 'refused while the turn runs');
  assert.equal(tabs[0].disposedNow, false, 'the tab stays while nothing is carried out');
  chat.dispose();
});

test('a plan request\'s tab is left to its answer, and a Yes without the plan closes nothing', async () => {
  const { tabs, panel, chat } = setup();
  await settle();
  chat.planTab().show('r1', PLAN, []);
  panel.fromPage({ type: 'implementPlan', plan: PLAN });
  await settle();
  assert.equal(tabs[0].disposedNow, false, 'a request tab closes on its own answer (settle)');
  chat.planTab().view(PLAN);
  panel.fromPage({ type: 'implementPlan' });
  await settle();
  assert.equal(tabs[0].disposedNow, false);
  chat.dispose();
});

test('the page sends the plan the question asked about with its Yes', () => {
  assert.match(PAGE, /const row = yes \? nodes\.get\(id\) : null;\n\s*if \(yes\) api\.postMessage\(\{ type: 'implementPlan', plan: \(row && row\.item && row\.item\.text\) \|\| '' \}\);/);
});
