// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The controls a Codex conversation has beside its message box (media/codex-turn.js and the page and panel around
 * it): the Plan toggle and its placeholder, Implement this plan?, PLAN.md, the IDE context toggle with the context each
 * message then carries, and Branch in new chat under a reply.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const T = require('../../media/codex-turn');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const chatText = require('./page-text');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const PLAN = (value = 'default') => ({ id: 'collaborationMode', name: 'Plan mode', value, values: [{ value: 'plan', name: 'Plan', description: 'Plan first' }, { value: 'default', name: 'Default' }] });

test('the Plan toggle follows the collaborationMode option, and a click flips it', () => {
  assert.deepEqual(T.planToggle([]), { shown: false, on: false, title: T.planToggle([]).title, label: 'Plan' });
  assert.equal(T.planToggle([{ id: 'collaborationMode', value: 'default', values: [{ value: 'default' }] }]).shown, false, 'an option without plan is no toggle');
  const off = T.planToggle([PLAN('default')]);
  const on = T.planToggle([PLAN('plan')]);
  assert.deepEqual([off.shown, off.on, on.shown, on.on], [true, false, true, true]);
  assert.equal(off.title, 'Turn plan mode on');
  assert.equal(on.title, 'Turn plan mode off', 'Codex\'s hover on the switch, which shows while plan mode is on');
  assert.deepEqual([T.planToggleValue([PLAN('default')]), T.planToggleValue([PLAN('plan')]), T.planToggleValue([])], ['plan', 'default', '']);
  assert.equal(T.PLAN_PLACEHOLDER, 'Describe your task to generate a plan...');
});

test('Implement this plan? asks about a finished plan after your last message, idle and in plan mode, once', () => {
  const rows = [{ id: 'u1', kind: 'user' }, { id: 't1', kind: 'text' }, { id: 'p1', kind: 'other', otherKind: 'plan', state: 'done' }, { id: 'f1', kind: 'figures' }];
  assert.equal(T.implementTarget(rows, { idle: true, plan: true }), 'p1');
  assert.equal(T.implementTarget(rows, { idle: false, plan: true }), '', 'not while a turn runs');
  assert.equal(T.implementTarget(rows, { idle: true, plan: false }), '', 'not once plan mode is off');
  assert.equal(T.implementTarget(rows, { idle: true, plan: true, answered: new Set(['p1']) }), '', 'not again once answered');
  assert.equal(T.implementTarget([...rows.slice(0, 2), { ...rows[2], state: 'running' }], { idle: true, plan: true }), '', 'not for a plan still written');
  assert.equal(T.implementTarget([...rows, { id: 'u2', kind: 'user' }], { idle: true, plan: true }), '', 'not for a plan before your last message');
  assert.equal(T.implementTarget([{ id: 'u1', kind: 'user' }, { id: 't1', kind: 'text' }], { idle: true, plan: true }), '', 'not without a plan');
});

test('Branch in new chat goes through the reply\'s turn, only while idle and for a turn that ended as it should', () => {
  const rows = [{ id: 'r1', reply: true, turn: 'turn-1' }, { id: 'x', reply: false, turn: 'turn-1' }, { id: 'r2', reply: true, turn: 'turn-2' }];
  assert.deepEqual([...T.branchTurns(rows, { idle: true, ended: new Set(['turn-1', 'turn-2']) })], [['r1', { turn: 'turn-1' }], ['r2', { turn: 'turn-2' }]]);
  assert.deepEqual([...T.branchTurns(rows, { idle: true, ended: new Set(['turn-1']) })], [['r1', { turn: 'turn-1' }]], 'a stopped turn\'s reply has none');
  assert.equal(T.branchTurns(rows, { idle: false, ended: new Set(['turn-1']) }).size, 0);
  assert.equal(T.BRANCH_TITLE.split(':')[0], 'Branch in new chat');
});

test('the IDE context toggle is on unless turned off, and shown only where the host says', () => {
  assert.deepEqual([T.ideToggle(null).shown, T.ideToggle({ shown: true }).on, T.ideToggle({ shown: true, on: false }).on, T.ideToggle({ shown: false, on: true }).on],
    [false, true, false, false]);
  assert.equal(T.IDE_LABEL, 'IDE context');
});

test('the page draws the toggles, the question and the plan\'s download, and loads codex-turn.js before chat.js', () => {
  const conv = { id: 'thr-1', engine: 'codex', on() { return () => {}; }, send() {}, abort() {}, setModel: async () => {} };
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel: createFakePanel(), extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {} });
  const html = chat.panel.webview.html;
  chat.dispose();
  assert.match(html, /media\/agent-own\.js"><\/script>\n<script src="[^"]*media\/codex-turn\.js"><\/script>\n<script src="[^"]*media\/codex-chat\.js"><\/script>\n<script src="[^"]*media\/asks\.js"><\/script>/);
  assert.match(html, /<button id="planToggle" class="pill turn-toggle" type="button" aria-pressed="false" hidden><i class="codicon codicon-checklist" aria-hidden="true"><\/i><span>Plan<\/span><\/button>/);
  assert.match(html, /<button id="ideCtx" class="pill turn-toggle" type="button" aria-pressed="true" hidden><i class="codicon codicon-code" aria-hidden="true"><\/i><span>IDE context<\/span><\/button>/);
  assert.match(html, /<div id="implementAsk" role="group" aria-label="Implement this plan\?" hidden><span class="implement-q">Implement this plan\?<\/span><button class="implement-yes primary" type="button">Yes<\/button><button class="implement-no secondary" type="button">No<\/button><\/div>/);
  assert.match(PAGE, /if \(!busy && T\.planOn\(lastOptions\)\) input\.placeholder = T\.PLAN_PLACEHOLDER;/);
  assert.match(PAGE, /if \(value\) api\.postMessage\(\{ type: 'setOption', id: T\.PLAN_OPTION, value \}\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'setIdeContext', on: ideState\.on \}\);/);
  assert.match(PAGE, /if \(yes\) api\.postMessage\(\{ type: 'implementPlan', plan: \(row && row\.item && row\.item\.text\) \|\| '' \}\);/);
  assert.match(PAGE, /button\('plan', [^\n]+, 'checklist', planBtn\);/, '/plan clicks the toggle');
  assert.match(PAGE, /button\('ide', [^\n]+\n[^\n]+, 'code', ideBtn\);/, '/ide clicks the toggle');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'savePlan', text: \(entry\.item && entry\.item\.text\) \|\| '' \}\);/);
  assert.match(PAGE, /entry\.saveBtn\.hidden = !caps\.savePlan/);
  assert.match(PAGE, /if \(to && to\.turn\) api\.postMessage\(\{ type: 'branch', itemId: entry\.item\.id \}\);/);
  assert.match(PAGE, /const to = caps\.branch \? T\.branchTurns\(rows, \{ idle, ended \}\) : X\.replyForks/);
  assert.match(CSS, /#tools \.turn-toggle\.on \{\n {2}background: var\(--vscode-inputOption-activeBackground, var\(--pill-hover\)\);/);
  assert.match(CSS, /#implementAsk \{[^}]*border-radius: 8px;[^}]*\}/);
});

function codexConversation({ ideContext = true, extra = {} } = {}) {
  const listeners = new Set();
  const c = {
    id: 'thr-1', engine: 'codex', cwd: '/w/app',
    sent: [], implemented: 0,
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(text, more) { c.sent.push([text, more]); },
    abort() {}, setModel: async () => {},
    attachments: () => ({ images: true, files: true, selection: true, ...(ideContext ? { ideContext: true } : {}) }),
    options: () => [PLAN('plan')],
    async implementPlan() { c.implemented += 1; },
    ...extra,
  };
  return c;
}
const lastIde = (panel) => { const m = panel.posted.filter((x) => x.type === 'ideContext').pop(); return m && { type: m.type, shown: m.shown, on: m.on }; };
function panelOf(conv, opts = {}) {
  const vscode = createFakeVscode();
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, ...opts });
  panel.fromPage({ type: 'ready' });
  return { vscode, panel, chat };
}

test('while the IDE context toggle is on, each message carries the editor\'s state; off, or for an agent without it, none', async () => {
  let on = true;
  const fns = new Set();
  const ide = { on: () => on, set(v) { on = v; for (const fn of fns) fn(v); }, onDidChange: (fn) => { fns.add(fn); return { dispose: () => fns.delete(fn) }; },
    text: (cwd) => `# Context from my IDE setup:\n\n## Active file: src/a.js\n\n(${cwd})` };
  const conv = codexConversation();
  const { panel, chat } = panelOf(conv, { ideContext: ide });
  await settle();
  assert.deepEqual(lastIde(panel), { type: 'ideContext', shown: true, on: true });
  panel.fromPage({ type: 'send', text: 'hi' });
  await settle();
  assert.deepEqual(conv.sent.pop(), ['hi', { ideContext: '# Context from my IDE setup:\n\n## Active file: src/a.js\n\n(/w/app)' }]);
  panel.fromPage({ type: 'setIdeContext', on: false });
  await settle();
  assert.deepEqual(lastIde(panel), { type: 'ideContext', shown: true, on: false }, 'every page hears the change');
  panel.fromPage({ type: 'send', text: 'again' });
  await settle();
  assert.deepEqual(conv.sent.pop(), ['again', undefined]);
  chat.dispose();

  const plain = codexConversation({ ideContext: false });
  const other = panelOf(plain, { ideContext: { ...ide, on: () => true } });
  await settle();
  assert.deepEqual(lastIde(other.panel), { type: 'ideContext', shown: false, on: false });
  other.panel.fromPage({ type: 'send', text: 'hi' });
  await settle();
  assert.deepEqual(plain.sent.pop(), ['hi', undefined]);
  other.chat.dispose();
});

test('Implement this plan?, PLAN.md and Branch in new chat reach the conversation and the host', async () => {
  const conv = codexConversation();
  const branched = [];
  const { vscode, panel, chat } = panelOf(conv, { branch: async (turnId) => { branched.push(turnId); } });
  await settle();
  const caps = panel.posted.filter((m) => m.type === 'caps').pop();
  assert.deepEqual([caps.implementPlan, caps.savePlan, caps.branch], [true, true, true]);

  panel.fromPage({ type: 'implementPlan' });
  await settle();
  assert.equal(conv.implemented, 1);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plan-md-'));
  const target = path.join(dir, 'PLAN.md');
  const asked = [];
  vscode.window.showSaveDialog = async (o) => { asked.push(o); return Uri.file(target); };
  panel.fromPage({ type: 'savePlan', text: '# Plan\n\n1. Do it' });
  await settle(60);
  assert.equal(fs.readFileSync(target, 'utf8'), '# Plan\n\n1. Do it');
  assert.deepEqual([asked[0].defaultUri.fsPath, asked[0].filters], [path.join('/w/app', 'PLAN.md'), { Markdown: ['md'] }]);
  fs.rmSync(dir, { recursive: true, force: true });

  conv.fire({ type: 'turnStart', turnId: 'turn-7', at: 1 });
  conv.fire({ type: 'text', delta: 'Done.', at: 2 });
  conv.fire({ type: 'turnEnd', turnId: 'turn-7', reason: 'endTurn', at: 3 });
  const reply = chat.state.items.find((it) => it.kind === 'text');
  panel.fromPage({ type: 'branch', itemId: reply.id });
  await settle();
  assert.deepEqual(branched, ['turn-7'], 'the reply\'s turn goes to the host');
  chat.dispose();

  const bare = panelOf(codexConversation({ extra: { implementPlan: undefined } }));
  await settle();
  const bareCaps = bare.panel.posted.filter((m) => m.type === 'caps').pop();
  assert.deepEqual([bareCaps.implementPlan, bareCaps.branch], [false, false]);
  bare.chat.dispose();
});

test('a page with the IDE context switch never offers the pill for the editor\'s file or selection, the switch on or off', () => {
  assert.match(PAGE, /function ctxNow\(\) \{\n\s+if \(!caps\.selection && !caps\.files\) return null;\n(\s*\/\*[\s\S]*?\*\/\n)?\s+if \(ideState\.shown\) return null;/);
  assert.match(PAGE, /m\.type === 'ideContext'\) \{\n\s+ideState = \{ shown: m\.shown === true, on: m\.on !== false \};\n\s+paintTurnControls\(\);\n\s+renderCtx\(\);/,
    'the pill is drawn again when the toggle changes');
});
