// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/* A plan request's plan in a tab of its own, as the Claude Code panel's new look opens it ("Ready for review"): its
   title, where it opens, the comments it shares with the chat page's plan card, and what an answer does to it
   (src/host/plan-preview.js, ChatPanel previewPlan, media/plan-preview.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { titleOf, cut, VIEW_TYPE } = require('../../src/host/plan-preview');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const settle = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const PLAN = '# Add CSV export to the report page\n\nStep one: read the exporter.\nStep two: write the rows.\n';
const CHOICES = [{ id: 'acceptEdits', label: 'Yes, and auto-accept edits' }, { id: 'acceptManual', label: 'Yes, and manually approve edits' }, { id: 'deny', label: 'No, keep planning' }];
const asked = (requestId, plan = PLAN) => ({ type: 'permission', requestId, request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan, choices: CHOICES } });

test("the tab's title is the plan's first heading of one #, or Claude's Plan, cut to 30 characters at a word", () => {
  assert.equal(titleOf('# Short plan\n\nwords'), 'Short plan');
  assert.equal(titleOf('\n\n# Short plan #\n'), 'Short plan', 'blank lines first, closing hashes off');
  assert.equal(titleOf('## A second level\n'), 'Claude’s Plan');
  assert.equal(titleOf('Some words first\n# Later'), 'Claude’s Plan', 'only the first line that has words');
  assert.equal(titleOf(''), 'Claude’s Plan');
  assert.equal(cut('Add CSV export to the report page'), 'Add CSV export to the report…');
  assert.equal(cut('Short'), 'Short');
  assert.equal(cut('a'.repeat(40)), `${'a'.repeat(29)}…`, 'no word to cut at');
});

function setupPreview(engine = 'claude') {
  const vscode = createFakeVscode();
  const tabs = [];
  vscode.ViewColumn = { Beside: -2 };
  vscode.window.createWebviewPanel = (viewType, title, show, options) => {
    const p = createFakePanel();
    Object.assign(p, { viewType, title, show, options, revealed: 0, disposedNow: false });
    p.reveal = () => { p.revealed++; };
    const fire = p.dispose;
    p.dispose = () => { p.disposedNow = true; fire(); };
    tabs.push(p);
    return p;
  };
  const panel = createFakePanel();
  const conversation = { engine, on() { return () => {}; }, send() {}, abort() {}, dispose() {}, respond: async () => {} };
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation });
  panel.fromPage({ type: 'ready' });
  return { vscode, tabs, panel, chat };
}

test('a plan request opens its plan beside the conversation without the focus, and the comments are the ones the card shows', async () => {
  const { tabs, panel, chat } = setupPreview();
  await settle();
  chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  chat.dispatch(asked('r1'));
  await settle();
  assert.equal(tabs.length, 1, 'one tab');
  const tab = tabs[0];
  assert.deepEqual([tab.viewType, tab.title, tab.show], [VIEW_TYPE, 'Add CSV export to the report…', { viewColumn: -2, preserveFocus: true }]);
  assert.equal(tab.options.retainContextWhenHidden, true);
  assert.match(tab.webview.html, /<strong>Ready for review<\/strong><div class="banner-hint">Select text to add comments on the plan<\/div>/);
  assert.match(tab.webview.html, /chat\.js[\s\S]*plan-notes\.js[\s\S]*plan-preview\.js/, "the plan drawn with the chat page's code, its comments with the card's");
  tab.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(tab.posted.pop(), { type: 'plan', text: PLAN, enabled: true, inPlace: false, notes: [] });

  /* A comment added in the tab reaches the card, and one the card adds reaches the tab. */
  const toCard = () => panel.posted.filter((m) => m.type === 'planNotes').map(({ now, ...m }) => m);
  panel.posted.length = 0;
  tab.fromPage({ type: 'planNote', selectedText: 'Step one', comment: 'Do it last', start: 34, end: 42 });
  const one = [{ id: 'n1', selectedText: 'Step one', comment: 'Do it last', start: 34, end: 42 }];
  assert.deepEqual(toCard(), [{ type: 'planNotes', requestId: 'r1', notes: one }]);
  assert.deepEqual(tab.posted.pop(), { type: 'notes', notes: one });
  panel.fromPage({ type: 'planNote', requestId: 'r1', selectedText: 'the rows', comment: 'Sorted', start: 70, end: 78 });
  assert.equal(tab.posted.pop().notes.length, 2);
  panel.fromPage({ type: 'planNoteRemove', requestId: 'r1', id: 'n1' });
  assert.deepEqual(tab.posted.pop().notes.map((n) => n.id), ['n2'], 'removed on the card, gone from the tab');
  /* What no open plan request takes, or that says nothing, is not kept. */
  const before = tab.posted.length;
  panel.fromPage({ type: 'planNote', requestId: 'r9', selectedText: 'x', comment: 'y', start: 0, end: 1 });
  panel.fromPage({ type: 'planNote', requestId: 'r1', selectedText: 'x', comment: 'y', start: 4, end: 4 });
  panel.fromPage({ type: 'planNote', requestId: 'r1', selectedText: 'x', comment: '  ', start: 0, end: 1 });
  assert.equal(tab.posted.length, before);

  /* No, keep planning: the tab stays, its comments off in place and their marks kept; the card's comments go. */
  panel.posted.length = 0;
  chat.dispatch({ type: 'permissionSettled', requestId: 'r1', decision: 'deny' });
  assert.deepEqual(tab.posted.pop(), { type: 'plan', text: PLAN, enabled: false, inPlace: true, notes: [{ id: 'n2', selectedText: 'the rows', comment: 'Sorted', start: 70, end: 78 }] });
  assert.equal(tab.disposedNow, false);
  assert.deepEqual(toCard(), [{ type: 'planNotes', requestId: 'r1', notes: [] }]);

  /* The next plan takes the tab over, comments on again. */
  const next = '# Second plan\n\nOne step.\n';
  chat.dispatch(asked('r2', next));
  await settle();
  assert.equal(tabs.length, 1, 'the same tab');
  assert.equal(tab.title, 'Second plan');
  assert.deepEqual(tab.posted.pop(), { type: 'plan', text: next, enabled: true, inPlace: false, notes: [] });

  /* Accepted: the tab closes. */
  chat.dispatch({ type: 'permissionSettled', requestId: 'r2', decision: 'allowOnce' });
  assert.equal(tab.disposedNow, true);
  chat.dispose();
});

test('a request answered at once opens no tab, nor does a Codex page, which draws its own plan', async () => {
  const quick = setupPreview();
  await settle();
  quick.chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  quick.chat.dispatch(asked('r1'));
  quick.chat.dispatch({ type: 'permissionSettled', requestId: 'r1', decision: 'allowOnce' });
  await settle();
  assert.equal(quick.tabs.length, 0);
  quick.chat.dispose();
  const codex = setupPreview('codex');
  await settle();
  codex.chat.dispatch({ type: 'ui.agent', engine: 'codex' });
  codex.chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  codex.chat.dispatch(asked('r1'));
  await settle();
  assert.equal(codex.tabs.length, 0);
  codex.chat.dispose();
});

test("the plan's tab draws the plan with the chat page's markdown and takes comments with the card's module", () => {
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.js'), 'utf8');
  const CHAT = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
  assert.match(CHAT, /if \(typeof document === 'object' && document && !document\.getElementById\('log'\)\) return;/, 'chat.js gives the tab ChatPage alone');
  assert.match(PAGE, /content\.innerHTML = P\.markdownHtml\(md, C\.driveSlashes\(plan\), false\);/);
  assert.match(PAGE, /const box = PN\.attach\(content, holder, \{[\s\S]*?button: 'Add Comment',\n\s*placeholder: 'Add your feedback\.',\n\s*add: 'Add Comment',\n\s*multiline: true,/);
  assert.match(PAGE, /banner\.classList\.toggle\('kept', !enabled && m\.inPlace === true\);/, 'comments off in place: the banner keeps its room');
  assert.match(PAGE, /PN\.lightAll\(window, PN\.paintMarks\(\[content\], notes\)\);/);
});
