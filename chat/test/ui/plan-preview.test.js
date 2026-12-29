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
const chatText = require('./page-text');
/* Its checks wait for nothing but short timers, so a run of this file that does not end has its main thread stuck in a
   synchronous call: the process is then ended, saying what it is stuck in. */
require('../hang-guard').watch();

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
  assert.match(tab.webview.html, /<strong>Ready for review<\/strong> <div class="banner-hint">Select text to add comments on the plan<\/div>/);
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
  const CHAT = chatText.script();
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

test("the plan's call is one row on the chat page, the plan's title opening its tab, as the new look draws it", () => {
  const P = require('../../media/chat.js');
  const CHAT = chatText.script();
  const CSS = chatText.style();
  assert.deepEqual(P.planRowTitle('# Add CSV export\n\nSteps'), { title: 'Add CSV export', whole: 'Add CSV export' });
  assert.equal(P.planRowTitle('\n  # Plan: Add   CSV export #\n').title, 'Add CSV export', 'blank lines, "Plan:", runs of spaces and closing hashes go');
  assert.equal(P.planRowTitle('# Implementation plan - Faster sync').title, 'Faster sync');
  for (const plain of ['## A second level', 'Words first\n# Later', '# Plan', '# Context:', '# Overview', "# Claude's plan", '# ---', '']) {
    assert.equal(P.planRowTitle(plain).title, '', `no title for ${JSON.stringify(plain)}`);
  }
  const long = `# ${'word '.repeat(30).trim()}`;
  const { title, whole } = P.planRowTitle(long);
  assert.ok(title.endsWith('…') && [...title].length <= P.PLAN_ROW_MAX && whole === 'word '.repeat(30).trim(), 'cut at a word, the whole title kept for the tip');
  assert.match(CHAT, /if \(style === 'plan' && NEW_LOOK && AGENT === 'Claude Code'\) \{ entry\.planHidden = true; entry\.el = el\('div', 'plan-held'\); entry\.el\.hidden = true; return; \}/,
    'the plan the engine puts beside its call takes no room of its own, on a Claude Code page');
  assert.match(CHAT, /if \(NEW_LOOK\) \{ paintAskLine\(entry, req, decided\); return; \}/, 'nor does it show in its request');
  assert.match(CHAT, /if \(!plan\.trim\(\) && !file\) return \{ name: 'Plan mode', summary: '', planLink: null \};/, 'a call whose plan is not known is "Plan mode"');
  assert.match(CHAT, /if \(title\) return \{ name: 'Claude’s plan', summary: title, planLink: \{ to: 'tab', tip: title === whole \? '' : whole \} \};/);
  assert.match(CHAT, /return \{ name: 'Claude’s plan', summary: name, planLink: name \? \{ to: 'file', path: file, tip: file \} : null \};/, "without a title, the file's name, which opens the file");
  assert.match(CHAT, /const ask = \[\.\.\.nodes\.values\(\)\]\.find\(\(e\) => e\.item && e\.item\.kind === 'permission' && e\.item\.toolItem === item\.id && e\.item\.request\);/,
    "the plan from the call's request, which the engine gives it with");
  assert.match(CHAT, /if \(typeof req\.plan === 'string' && call && call\.item && call\.item\.kind === 'tool' && entry\.planRowFor !== req\.plan\) \{ entry\.planRowFor = req\.plan; fill\(call, call\.item\); \}/,
    'the row drawn again once its request brings the plan');
  assert.match(CHAT, /const shown = !decided && !rowed && !!plan\.trim\(\) && \(!!title \|\| !!file\);/, 'a request whose call has no row keeps the line itself');
  assert.match(CHAT, /const planLink = target\.closest\('\.plan-link'\);\n\s*if \(planLink && planLink\.dataset\.item\) \{\n\s*e\.preventDefault\(\);\n\s*api\.postMessage\(\{ type: 'showPlan', item: planLink\.dataset\.item \}\);/);
  assert.match(CSS, /\.md a\.file-link, \.tool-summary\.file-link, \.plan-link \{\n\s*color: var\(--vscode-textLink-foreground\);/, 'the title in the colour of a link');
});

/* A plan call and its request as Claude Code's engine gives them: the call with no input of its own, the request with
   the plan and the plan's file. */
function planCall(chat, toolId, requestId, plan = PLAN, file = '/home/u/.claude/plans/csv.md') {
  chat.dispatch({ type: 'toolCall', id: toolId, name: 'ExitPlanMode', input: {}, at: 1001 });
  chat.dispatch({ type: 'permission', requestId, toolId, request: { kind: 'other', tool: 'ExitPlanMode', summary: 'Accept this plan?', plan, path: file, choices: CHOICES } });
  return chat.state.items.find((x) => x.kind === 'tool' && x.toolId === toolId).id;
}

test("the plan's row opens its tab again with the focus, the open request's comments in it; an answered plan's words only", async () => {
  const { vscode, tabs, panel, chat } = setupPreview();
  await settle();
  chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  const row = planCall(chat, 'toolu_1', 'r1');
  await settle();
  assert.equal(tabs.length, 1, 'the request opens its tab');
  tabs[0].fromPage({ type: 'ready' });
  panel.fromPage({ type: 'planNote', requestId: 'r1', selectedText: 'Step one', comment: 'Do it last', start: 34, end: 42 });
  /* Closed, then the row pressed: a new tab, with the focus, the comment still on it. */
  tabs[0].dispose();
  panel.fromPage({ type: 'showPlan', item: row });
  assert.equal(tabs.length, 2);
  const again = tabs[1];
  assert.deepEqual([again.title, again.show], ['Add CSV export to the report…', { viewColumn: -2, preserveFocus: false }]);
  again.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(again.posted.pop(), { type: 'plan', text: PLAN, enabled: true, inPlace: false, notes: [{ id: 'n1', selectedText: 'Step one', comment: 'Do it last', start: 34, end: 42 }] });
  /* Open already: brought to the front, with the focus. */
  const revealed = again.revealed;
  panel.fromPage({ type: 'showPlan', item: row });
  assert.equal(tabs.length, 2, 'no other tab');
  assert.equal(again.revealed, revealed + 1);
  /* Answered No: the row shows the plan's words, with no banner and no comments. */
  chat.dispatch({ type: 'permissionSettled', requestId: 'r1', decision: 'deny' });
  panel.fromPage({ type: 'showPlan', item: row });
  assert.deepEqual(again.posted.pop(), { type: 'plan', text: PLAN, enabled: false, inPlace: false, notes: [] });
  /* A row naming another plan file while a plan request is open opens that file; one that names nothing does nothing. */
  const next = planCall(chat, 'toolu_2', 'r2', '# Second plan\n\nOne step.\n', '/home/u/.claude/plans/second.md');
  await settle();
  vscode.Range = class { constructor(...a) { this.at = a; } };
  chat.resolveFile = async (ref) => ref;
  panel.fromPage({ type: 'showPlan', item: row });
  await settle();
  assert.ok(vscode.rec.commands.some((c) => c[0] === 'vscode.open' && c[1].path === '/home/u/.claude/plans/csv.md'), "the older plan's file in the editor");
  panel.fromPage({ type: 'showPlan', item: next });
  assert.equal(again.posted.pop().text, '# Second plan\n\nOne step.\n', "the open request's own row shows its plan");
  const sent = again.posted.length;
  panel.fromPage({ type: 'showPlan', item: 'nothing' });
  assert.equal(again.posted.length, sent);
  chat.dispose();
});

/* A PlanPreview of its own over a stand-in VS Code whose panels say where they are as VS Code does
   (onDidChangeViewState): `say(tab, { active, visible })` puts the tab there and tells it; `clock.at` is the time the
   preview reads. */
function previewAlone() {
  const { PlanPreview } = require('../../src/host/plan-preview');
  const vscode = createFakeVscode();
  vscode.ViewColumn = { Beside: -2 };
  const tabs = [];
  vscode.window.createWebviewPanel = (viewType, title, show) => {
    const p = createFakePanel();
    Object.assign(p, { title, opened: show, active: true, viewColumn: -2, reveals: [] });
    p.reveal = (col, preserve) => { p.reveals.push([col, preserve]); };
    tabs.push(p);
    return p;
  };
  const clock = { at: 5000 };
  const preview = new PlanPreview({ vscode, extensionUri: Uri.file(ROOT), now: () => clock.at });
  const say = (tab, { active, visible = true }) => { tab.active = active; tab.viewColumn = 2; if (visible) tab.show(); else tab.hide(); };
  return { preview, tabs, clock, say };
}

test("the plan's tab brought to the front with the focus comes to the front again, once, when VS Code makes the conversation's group active again a moment later", () => {
  const { REFRONT_MS } = require('../../src/host/plan-preview');
  assert.equal(REFRONT_MS, 1000, "four of the 250 ms looks VS Code takes at a webview page's keyboard");
  /* Opened with the focus (the plan's row): VS Code says it is the active one, then that the conversation's group is
     the active one, the tab still in front of its own. */
  const a = previewAlone();
  a.preview.view(PLAN);
  const [tab] = a.tabs;
  assert.deepEqual(tab.opened, { viewColumn: -2, preserveFocus: false });
  a.say(tab, { active: true });
  assert.deepEqual(tab.reveals, [], 'nothing while it is the active one');
  a.clock.at += REFRONT_MS - 1;
  a.say(tab, { active: false });
  assert.deepEqual(tab.reveals, [[2, false]], 'brought to the front with the focus where it is');
  a.say(tab, { active: true });
  a.say(tab, { active: false });
  assert.deepEqual(tab.reveals, [[2, false]], 'only once');
  /* Brought to the front with the focus again while it is the active one, an open tab waits likewise. */
  a.say(tab, { active: true });
  a.preview.view(PLAN);
  assert.equal(tab.reveals.length, 2, 'the row brings it to the front');
  a.say(tab, { active: false });
  assert.equal(tab.reveals.length, 3, 'and once more as the conversation\'s group comes forward again');
  /* An open tab behind the conversation's group: brought to the front, it waits for VS Code to say it is the active one
     before it counts the group taking it back. */
  a.preview.view(PLAN);
  assert.equal(tab.reveals.length, 4);
  a.say(tab, { active: false, visible: true });
  assert.equal(tab.reveals.length, 4, 'not before VS Code said it is the active one');
  a.say(tab, { active: true });
  a.say(tab, { active: false });
  assert.equal(tab.reveals.length, 5);
});

test("the plan's tab is not brought to the front again when the group comes forward too late, after VS Code has not yet said it is the active one, without the focus, or once the user went to another tab of its group", () => {
  const { REFRONT_MS } = require('../../src/host/plan-preview');
  /* Too late: the user's own going back to the conversation. */
  const late = previewAlone();
  late.preview.view(PLAN);
  late.say(late.tabs[0], { active: true });
  late.clock.at += REFRONT_MS + 1;
  late.say(late.tabs[0], { active: false });
  assert.deepEqual(late.tabs[0].reveals, []);
  /* A new tab is taken for the active one before VS Code says so; a word that it is not, before any that it is, is the
     tab's opening, not the conversation's group coming forward. */
  const early = previewAlone();
  early.preview.view(PLAN);
  early.say(early.tabs[0], { active: false });
  assert.deepEqual(early.tabs[0].reveals, []);
  early.say(early.tabs[0], { active: true });
  early.say(early.tabs[0], { active: false });
  assert.deepEqual(early.tabs[0].reveals, [[2, false]], 'then once it was');
  /* A plan request opens its tab without the focus, the conversation keeping it. */
  const quiet = previewAlone();
  quiet.preview.show('r1', PLAN);
  assert.deepEqual(quiet.tabs[0].opened, { viewColumn: -2, preserveFocus: true });
  quiet.say(quiet.tabs[0], { active: true });
  quiet.say(quiet.tabs[0], { active: false });
  assert.deepEqual(quiet.tabs[0].reveals, []);
  /* Brought to the front with the focus, then shown without it: the wait ends. */
  const then = previewAlone();
  then.preview.view(PLAN);
  then.say(then.tabs[0], { active: true });
  then.preview.show('r2', PLAN);
  then.say(then.tabs[0], { active: false });
  assert.deepEqual(then.tabs[0].reveals, []);
  /* Another tab of its group taken: the tab is no longer in front, and stays behind. */
  const other = previewAlone();
  other.preview.view(PLAN);
  other.say(other.tabs[0], { active: true });
  other.say(other.tabs[0], { active: false, visible: false });
  other.say(other.tabs[0], { active: false, visible: true });
  assert.deepEqual(other.tabs[0].reveals, [], 'and the wait is over');
  /* Closed: nothing. */
  const gone = previewAlone();
  gone.preview.view(PLAN);
  gone.say(gone.tabs[0], { active: true });
  gone.preview.dispose();
  gone.say(gone.tabs[0], { active: false });
  assert.deepEqual(gone.tabs[0].reveals, []);
});

test("the comments the chat page kept go back to its panel when the window is loaded again and the request is still open", async () => {
  const CHAT = chatText.script();
  assert.match(CHAT, /keep\(\{ planNotes: Object\.fromEntries\(\[\.\.\.planNotes\]\.slice\(-PLAN_NOTES_KEPT\)\) \}\);/, "kept in the page's saved state as the host gives them");
  assert.match(CHAT, /if \(!planNotes\.has\(id\) && Array\.isArray\(back\) && back\.length\) api\.postMessage\(\{ type: 'planNotesKept', requestId: id, notes: back \}\);/);
  const V = require('../../media/view-state.js');
  const saved = V.put({}, 'c1', { planNotes: { r1: [{ id: 'n1', selectedText: 'a', comment: 'b', start: 0, end: 1 }] } }, 'Claude Code');
  assert.deepEqual(V.own(saved, 'c1', 'Claude Code').planNotes, { r1: [{ id: 'n1', selectedText: 'a', comment: 'b', start: 0, end: 1 }] }, "the page's saved state keeps them for its conversation");
  const { tabs, panel, chat } = setupPreview();
  await settle();
  chat.dispatch({ type: 'turnStart', turnId: 't1', at: 1000 });
  planCall(chat, 'toolu_1', 'r1');
  await settle();
  tabs[0].fromPage({ type: 'ready' });
  await settle();
  const kept = [{ id: 'n7', selectedText: 'Step one', comment: 'Do it last', start: 34, end: 42 }, { id: 'n8', selectedText: '', comment: 'no words', start: 0, end: 1 }];
  panel.posted.length = 0;
  panel.fromPage({ type: 'planNotesKept', requestId: 'r1', notes: kept });
  const back = [{ id: 'n1', selectedText: 'Step one', comment: 'Do it last', start: 34, end: 42 }];
  assert.deepEqual(panel.posted.filter((m) => m.type === 'planNotes').map(({ now, ...m }) => m), [{ type: 'planNotes', requestId: 'r1', notes: back }], 'taken as a new comment is, the one with no words left out');
  assert.deepEqual(tabs[0].posted.pop(), { type: 'notes', notes: back });
  /* Once the panel has comments of its own, or for a request no longer open, the page's are not taken. */
  panel.posted.length = 0;
  panel.fromPage({ type: 'planNotesKept', requestId: 'r1', notes: kept });
  chat.dispatch({ type: 'permissionSettled', requestId: 'r1', decision: 'deny' });
  panel.fromPage({ type: 'planNotesKept', requestId: 'r1', notes: kept });
  assert.deepEqual(panel.posted.filter((m) => m.type === 'planNotes').map((m) => m.notes.length), [0], 'only the answer clearing them');
  chat.dispose();
});

test("a plan kept with comments lists them on its call's row, as the new look reads them back", () => {
  const P = require('../../media/chat.js');
  const CHAT = chatText.script();
  const CSS = chatText.style();
  const notes = [{ selectedText: 'Step one', comment: 'Do it last' }, { selectedText: 'the cache', comment: 'Keep it\nshort' }];
  const two = [{ quote: 'Step one', comment: 'Do it last' }, { quote: 'the cache', comment: 'Keep it\nshort' }];
  assert.deepEqual(P.planFeedbackParts(P.planFeedback('Smaller steps', notes)), { said: 'Smaller steps', comments: two }, 'what keep planning sends, read back');
  assert.deepEqual(P.planFeedbackParts(P.planFeedback('', notes)), { said: '', comments: two }, 'comments only');
  assert.deepEqual(P.planFeedbackParts(`User chose to stay in plan mode and continue planning\n\n${P.planFeedback('', notes.slice(0, 1))}`),
    { said: 'User chose to stay in plan mode and continue planning', comments: two.slice(0, 1) }, "after the program's own sentence");
  assert.deepEqual(P.planFeedbackParts('Only words'), { said: 'Only words', comments: [] });
  assert.match(CHAT, /const fed = own && 'planLink' in own && declined && item\.outcome === 'kept' \? P\.planFeedbackParts\(declined\.reason \|\| item\.result \|\| ''\) : null;/);
  assert.match(CHAT, /const feedback = fed && fed\.comments\.length \? \{ said: declined\.reason \? fed\.said : '', comments: fed\.comments \} : null;/, "the program's own sentence is not shown");
  assert.match(CHAT, /else if \(feedback\) showPlanFeedback\(entry, feedback\);/);
  const shown = /function showPlanFeedback\(entry, parts\) \{([\s\S]*?)\n  \}/.exec(CHAT)[1];
  assert.match(shown, /entry\.outPre\.replaceChildren\(\.\.\.\(parts\.said \? \[el\('div', 'plan-reason', parts\.said\)\] : \[\]\), \.\.\.planFeedbackList\(entry, parts\.comments\)\);/,
    'listed as the new look reads them back (planFeedbackList), each quote cut to 80 characters with all of it on hover');
  assert.doesNotMatch(shown, /NEW_LOOK/, 'only the new look has a plan kept with comments');
  assert.match(CSS, /\.tool-out \.plan-reason, \.tool-out \.plan-feedback \{\n\s*font-family: var\(--at-page-font\);/);
});

test("a link in the plan's tab opens on a plain click and with Ctrl (Cmd on a Mac), and its words take no selection, as on the Claude Code panel's preview", () => {
  const P = require('../../media/chat.js');
  const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.js'), 'utf8');
  const CSS = fs.readFileSync(path.join(ROOT, 'media', 'plan-preview.css'), 'utf8');
  assert.equal(P.linkOpens({ detail: 1 }, false), true, 'a plain click opens it');
  assert.equal(P.linkOpens({ detail: 1, ctrlKey: true }, false), true, 'Ctrl+click too');
  assert.equal(P.linkOpens({ detail: 1, metaKey: true }, true), true, 'and Cmd+click on a Mac');
  assert.equal(P.linkOpens({ detail: 1, shiftKey: true }, false), false, 'a click with Shift does not');
  assert.equal(P.linkOpens({ detail: 1, altKey: true }, true), false, 'nor one with Alt');
  assert.match(PAGE, /const link = e\.target\.closest\('a\[data-href\]'\);\n\s*if \(!link \|\| !P\.linkOpens\(e, mac\)\) return;/);
  assert.match(CSS, /#content a\[data-href\] \{\n\s*color: var\(--vscode-textLink-foreground\);\n\s*cursor: pointer;\n\s*user-select: none;/, 'a drag over its words selects none');
  assert.match(PAGE, /a\.dataset\.href = a\.getAttribute\('href'\) \|\| '';\n\s*a\.removeAttribute\('href'\);\n\s*a\.setAttribute\('role', 'link'\);\n\s*\}/,
    'the address kept out of href, and the link taking no focus: Chromium starts no selection on the words of either');
  assert.doesNotMatch(PAGE, /a\.tabIndex =/);
  assert.match(CSS, /#content a\[data-href\] \{\n\s*color: var\(--vscode-textLink-foreground\);/, 'in the colour of a link');
  assert.doesNotMatch(PAGE, /link\.title =|setAttribute\('title'/, "no tip on the link: the Claude Code panel's preview has none");
});

const FB_PAGE = chatText.script();
const FB_CSS = chatText.style();
/* Runs media/chat.js's planFeedbackList() on its own, with a stand-in el(). */
function feedbackOf(comments) {
  const start = FB_PAGE.indexOf('  const FEEDBACK_SHOWN = ');
  const end = FB_PAGE.indexOf('  function showPlanFeedback(entry, parts) {');
  assert.ok(start > 0 && end > start, 'chat.js has planFeedbackList before showPlanFeedback');
  const node = (tag, cls, text) => {
    const n = { tag, className: cls || '', textContent: text == null ? '' : String(text), children: [], attrs: {}, dataset: {}, hidden: false, title: '', id: '',
      append: (...c) => { n.children.push(...c); }, setAttribute: (k, v) => { n.attrs[k] = String(v); },
      toggleAttribute: (k, on) => { if (on) n.attrs[k] = ''; else delete n.attrs[k]; }, addEventListener: (k, f) => { n.on = f; } };
    return n;
  };
  const make = new Function('el', `${FB_PAGE.slice(start, end)}; return planFeedbackList;`);
  return make((tag, cls, text) => node(tag, cls, text))({ item: { id: 'x' } }, comments);
}

test('comments sent with keep planning read back as in the Claude Code panel\'s new look: "Comments (N)", a numbered pill for each, Show more past four', () => {
  assert.match(FB_PAGE, /function showPlanFeedback\(entry, parts\) \{[^}]*\n\s*entry\.outPre\.replaceChildren\(\.\.\.\(parts\.said \? \[el\('div', 'plan-reason', parts\.said\)\] : \[\]\), \.\.\.planFeedbackList\(entry, parts\.comments\)\);/,
    'this list is drawn on a Claude Code or OpenCode page, the pages whose plan calls read their comments back (fill: own, fed)');
  const two = feedbackOf([{ quote: 'Step one', comment: 'Smaller' }, { quote: 'x'.repeat(90), comment: 'Why?' }]);
  assert.equal(two.length, 1, 'two short comments show in full, with no Show more');
  const [list] = two;
  assert.equal(list.children[0].textContent, 'Comments (2)');
  assert.equal(list.attrs.role, 'group');
  assert.equal(list.attrs['aria-labelledby'], list.children[0].id);
  assert.ok('data-numbered' in list.attrs);
  const [n1, q1, w1] = list.children[1].children[0].children;
  assert.deepEqual([n1.className, n1.textContent, q1.textContent, q1.title, w1.textContent], ['plan-note-n', '1', '\u201cStep one\u201d', '', 'Smaller'], 'a number, then the quote in curly quotes, then the comment');
  const q2 = list.children[2].children[0].children[1];
  assert.equal(q2.textContent, `\u201c${'x'.repeat(80)}\u2026\u201d`, 'a quote longer than 80 characters is cut at 80');
  assert.equal(q2.title, 'x'.repeat(90), 'and the tooltip holds the whole quote');
  const five = feedbackOf([1, 2, 3, 4, 5].map((i) => ({ quote: `q${i}`, comment: `c${i}` })));
  assert.equal(five.length, 2, 'five comments get Show more');
  assert.deepEqual(five[0].children.slice(1).map((r) => r.hidden), [false, false, false, true, true], 'the first three shown');
  assert.equal(five[1].textContent, 'Show more');
  five[1].on({ stopPropagation() {} });
  assert.deepEqual(five[0].children.slice(1).map((r) => r.hidden), [false, false, false, false, false], 'Show more shows them all');
  const long = feedbackOf([{ quote: 'a', comment: 'w'.repeat(300) }, { quote: 'b', comment: 'w'.repeat(200) }]);
  assert.deepEqual(long[0].children.slice(1).map((r) => r.hidden), [false, true], 'when two comments run past 400 characters together, only the first shows');
  const plain = feedbackOf([{ quote: '', comment: 'No quote' }])[0];
  assert.equal(plain.children[0].textContent, 'Comments', 'comments that do not each quote the plan are not counted');
  assert.equal(plain.children[1].children[0].children.length, 1, 'and they get no numbers');
  assert.match(FB_CSS, /body\[data-look="panel"\] \.tool-out \.plan-feedback\.numbered \.plan-note-n \{\n\s*background: var\(--at-fill-control\);\n\s*color: var\(--vscode-foreground\);/,
    'its pills use the controls\' fill, as the panel\'s do');
  assert.match(FB_CSS, /\.plan-feedback\.numbered > \.plan-note\[hidden\] \{\n\s*display: none;/);
});
