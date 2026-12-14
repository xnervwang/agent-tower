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
  assert.match(PAGE, /const box = PN\.attach\(content, holder, \{[\s\S]*?button: 'Add comment',\n\s*placeholder: 'Add your feedback\.',\n\s*add: 'Add comment',\n\s*multiline: true,/, "the new look's words");
  assert.match(PAGE, /banner\.classList\.toggle\('kept', !enabled && m\.inPlace === true\);/, 'comments off in place: the banner keeps its room');
  assert.match(PAGE, /PN\.lightAll\(window, PN\.paintMarks\(\[content\], notes\)\);/);
  assert.match(PAGE, /md\.linkify\.set\(\{ fuzzyLink: false \}\);/, "a file's name is not taken for a web address");
});

test('Find in plan: the box over the plan, its keys, its count, and the matches lit, the current one most', () => {
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.js'), 'utf8');
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.css'), 'utf8');
  const { PlanPreview } = require('../../src/host/plan-preview');
  const html = PlanPreview.prototype.html.call({ vscode: { Uri: { joinPath: (...a) => ({ path: a.map((x) => x.path || x).join('/') }) } }, extensionUri: { path: '/x' }, dirs: {} },
    { cspSource: 'https://w', asWebviewUri: (u) => u.path });
  assert.match(html, /<div id="find" role="search" hidden>\n<i class="codicon codicon-search" aria-hidden="true"><\/i>\n<input type="text" placeholder="Find in plan" aria-label="Find in plan" spellcheck="false">\n<span class="find-count" role="status"><\/span>/);
  assert.match(html, /title="Previous match"[\s\S]*title="Next match"[\s\S]*title="Close"/, 'then the arrows and Close');
  assert.match(PAGE, /const main = \(mac \? e\.metaKey && !e\.ctrlKey : e\.ctrlKey && !e\.metaKey\) && !e\.shiftKey && !e\.altKey;/, 'Ctrl+F, or Cmd+F on a Mac');
  assert.match(PAGE, /if \(main && letter === 'f'\) openFind\(\);/);
  assert.match(PAGE, /else if \(bare && \(e\.key === 'Enter' \|\| e\.key === 'F3'\) && e\.target === field\) go\(at \+ \(e\.shiftKey \? -1 : 1\)\);/, 'Enter or F3, Shift for the one before');
  assert.match(PAGE, /e\.key === 'Escape' && !bar\.hidden && !e\.target\.closest\('\.plan-note-form'\)/, "Esc closes it, but not from a comment's box");
  assert.match(PAGE, /kAt = main && letter === 'k' && !chord \? e\.timeStamp : -Infinity;\n\s*if \(chord\) return;/, "the key after Ctrl+K is VS Code's");
  assert.match(PAGE, /count\.textContent = !field\.value\.trim\(\) \? '' : found\.length \? `\$\{at \+ 1\} of \$\{found\.length\}\$\{found\.length === FIND_MOST \? '\+' : ''\}` : 'No results';/);
  assert.match(PAGE, /acceptNode: \(n\) => \(n\.parentElement && n\.parentElement\.closest\(PN\.ADDED\) \? NodeFilter\.FILTER_REJECT/, "the comments' numbers are not searched");
  assert.match(PAGE, /lights\.set\('plan-found-now', now\);/);
  assert.match(CSS, /::highlight\(plan-found\) \{\n\s*background-color: var\(--vscode-editor-findMatchHighlightBackground\);/);
  assert.match(CSS, /::highlight\(plan-found-now\) \{\n\s*background-color: var\(--vscode-button-background\);\n\s*color: var\(--vscode-button-foreground\);/);
  assert.match(CSS, /#find:has\(> input:focus\) \{\n\s*border-color: var\(--vscode-focusBorder\);/);
});

test("a link to a file in the plan's tab opens the file at its line, through the chat page's own way of opening one", async () => {
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.js'), 'utf8');
  assert.match(PAGE, /const file = P\.linkFile\(href\);\n\s*if \(file\) api\.postMessage\(\{ type: 'openFile', path: file\.path, line: file\.line, col: file\.col \}\);/);
  const { vscode, tabs, chat } = setupPreview();
  await settle();
  vscode.Range = class { constructor(...a) { this.at = a; } };
  let resolved = null;
  chat.resolveFile = async (ref) => { resolved = ref; return `/work/${ref}`; };
  chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  chat.dispatch(asked('r1'));
  await settle();
  tabs[0].fromPage({ type: 'openFile', path: 'src/report.js', line: 12, col: 0 });
  await settle();
  assert.equal(resolved, 'src/report.js', 'the path as the chat page finds a file');
  const opened = vscode.rec.commands.find((c) => c[0] === 'vscode.open');
  assert.ok(opened, 'opened in the editor');
  assert.deepEqual([opened[1].path, opened[2].selection.at], ['/work/src/report.js', [11, 0, 11, 0]], 'at its line');
  /* What else the tab might send is not the conversation page's to answer. */
  const before = vscode.rec.commands.length;
  tabs[0].fromPage({ type: 'send', text: 'from the tab' });
  tabs[0].fromPage({ type: 'abort' });
  await settle();
  assert.equal(vscode.rec.commands.length, before);
  chat.dispose();
});
