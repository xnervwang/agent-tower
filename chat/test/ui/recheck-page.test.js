// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Small things of the Claude Code page: the editor whose
 * file and selection go with a message, a folded message from another conversation, and a supervisor's own words
 * in a high contrast theme.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const { createSelectionTracker } = require('../../src/host/selection');
const C = require('../../media/composer');
const { mapOf } = require('../../src/host/agent-map');
const { createSessionManager } = require('../../src/host/session-manager');

/* The declarations of the first rule whose selector list is `selector`, as one string. */
function rule(selector) {
  const at = CSS.indexOf(`${selector} {`);
  return at < 0 ? '' : CSS.slice(at + selector.length + 2, CSS.indexOf('}', at));
}

test("what goes with a message by itself is the file and selection of the editor active last, as the Claude Code panel takes them; one opened beside without the focus is not it", () => {
  const listeners = { sel: new Set(), vis: new Set(), act: new Set() };
  const ev = (set) => (fn) => { set.add(fn); return { dispose: () => set.delete(fn) }; };
  const fire = (set, arg) => { for (const fn of [...set]) fn(arg); };
  const editor = (p, sel) => ({ document: { uri: { scheme: 'file', fsPath: p }, getText: () => 'text' }, selection: sel });
  const empty = { isEmpty: true, start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
  const lines = (a, b) => ({ isEmpty: false, start: { line: a, character: 0 }, end: { line: b, character: 3 } });
  const a = editor('/ws/a.js', empty), b = editor('/ws/b.js', empty), c = editor('/ws/c.js', empty);
  const window = { activeTextEditor: undefined, visibleTextEditors: [a], onDidChangeTextEditorSelection: ev(listeners.sel),
    onDidChangeVisibleTextEditors: ev(listeners.vis), onDidChangeActiveTextEditor: ev(listeners.act) };
  const tracker = createSelectionTracker({ vscode: { window }, settleMs: 1 });
  /* Before any chat tab listens, the user goes into b.js and back out of it. */
  window.visibleTextEditors = [a, b];
  window.activeTextEditor = b;
  fire(listeners.act, b);
  window.activeTextEditor = undefined;
  fire(listeners.act, undefined);
  const off = tracker.onDidChange(() => {});
  const file = (x) => (x ? x.file && x.file.path : null);
  assert.equal(file(tracker.context()), '/ws/b.js', 'the editor active before the first chat tab opened counts');
  /* c.js opens beside the chat tab without taking the focus, and lines are selected in it. */
  window.visibleTextEditors = [a, b, c];
  fire(listeners.vis);
  c.selection = lines(1, 2);
  fire(listeners.sel, { textEditor: c });
  assert.deepEqual([file(tracker.context()), tracker.context().selection, tracker.describe(), tracker.current()], ['/ws/b.js', null, null, null],
    'an editor that only appeared beside the chat tab, never active, gives neither its file nor its selection');
  window.activeTextEditor = c;
  fire(listeners.act, c);
  assert.deepEqual([file(tracker.context()), tracker.context().selection && tracker.context().selection.label, tracker.describe()],
    ['/ws/c.js', 'c.js:2-3', { label: 'c.js:2-3' }], 'once the user is in it, it is the one');
  window.activeTextEditor = undefined;
  fire(listeners.act, undefined);
  assert.equal(file(tracker.context()), '/ws/c.js', 'and it stays the one while the user is in the chat tab');
  window.visibleTextEditors = [a, b];
  fire(listeners.vis);
  assert.deepEqual(tracker.context(), { selection: null, file: null }, 'once it is hidden nothing goes, rather than another visible editor');
  assert.equal(tracker.lastEditor(), a, 'the file editor the user was in before the chat tab, for Codex and the way back, falls back as before');
  off.dispose();
  tracker.dispose();
  assert.equal(listeners.act.size, 0, 'nothing listens once the tracker is disposed');
});

test("another conversation's message is not cut to its first line: its lines show as they came", () => {
  assert.doesNotMatch(PAGE, /'peer-rest'|'peer-first'/);
  assert.doesNotMatch(CSS, /\.peer-rest|\.peer-first/);
});

test("the background and text colour of a supervisor's own words in a dark and a light theme", () => {
  /* Its highlight over its message's purple fill over the page: one fill of the page with this much of the purple. */
  const over = (row, highlight) => Math.round((1 - (1 - row) * (1 - highlight)) * 1000) / 10;
  const dark = rule('.msg.user.supervisor, .chip.chip-sup, #pinned.supervisor');
  assert.match(dark, new RegExp(`--sup-own-bg: color-mix\\(in srgb, #c084fc ${over(0.10, 0.24)}%, var\\(--page-bg\\)\\);`));
  assert.match(dark, /--sup-own-fg: #e9d5ff;/);
  const light = rule('body.vscode-light .msg.user.supervisor, body.vscode-light .chip.chip-sup, body.vscode-light #pinned.supervisor');
  assert.match(light, new RegExp(`--sup-own-bg: color-mix\\(in srgb, #7c3aed ${over(0.06, 0.13)}%, var\\(--page-bg\\)\\);`));
  assert.match(light, /--sup-own-fg: #4c1d95;/);
});

test("in a high contrast theme a supervisor's own words have a purple fill, and no dashed line", () => {
  const SUP = (theme) => `body.${theme} .msg.user.supervisor, body.${theme} .chip.chip-sup, body.${theme} #pinned.supervisor`;
  const dark = rule(SUP('vscode-high-contrast'));
  assert.match(dark, /--sup-own-bg: rgba\(192, 132, 252, \.24\);/, 'the fill they have in a dark theme');
  assert.match(dark, /--sup-own-fg: #e9d5ff;/);
  const light = rule(SUP('vscode-high-contrast-light'));
  assert.match(light, /--sup-own-bg: rgba\(124, 58, 237, \.13\);/, 'and in a light one');
  assert.match(light, /--sup-own-fg: #4c1d95;/);
  assert.doesNotMatch(CSS, /\.sup-own \{[^}]*text-decoration: underline dashed/, 'no dashed line under them');
  assert.doesNotMatch(CSS, /body\.vscode-high-contrast \.msg\.user\.supervisor \.sup-own \{/, 'their padding is the one the other themes give them');
});

test("a Claude Code conversation's map pill says, as the Claude Code panel does, that agents work, one waits for a permission, or only tasks run", () => {
  const map = (o) => ({ shown: true, me: { title: 'T', dot: 'background' }, background: [], detached: [], runs: [], subagents: [], ...o });
  const sub = (o = {}) => ({ kind: 'subagent', title: 'helper', startMs: 1, ...o });
  const task = (o = {}) => ({ kind: 'command', title: 'sleep 45', startMs: 1, ...o });
  assert.equal(C.claudePillTip(map({ subagents: [sub()], background: [task()] })), 'Agents are working · Click to open the agent map');
  assert.equal(C.claudePillTip(map({ me: { dot: 'waiting' }, subagents: [sub()] })), 'An agent is waiting for your permission · Click to open the agent map');
  assert.equal(C.claudePillTip(map({ background: [task()] })), 'A background task is running · Click to open the agent map');
  assert.equal(C.claudePillTip(map({ background: [task(), task()], subagents: [sub({ ended: true, status: 'done', summary: 'R' })] })),
    'Background tasks are running · Click to open the agent map', 'a subagent that ended is not working');
  assert.equal(C.claudePillTip(map({ detached: [task({ kind: 'detached' })] })), '', "detached work alone gives no hover of its own");
  assert.match(PAGE, /const said = AGENT === 'Claude Code' \? C\.claudePillTip\(m, failures\) \|\| \(MS && dot === 'idle' \? MS\.idleTip\(m\) : PILL_TITLE\[dot\]\) : PILL_TITLE\[dot\];\n[\s\S]{0,400}?\n\s*const tip = MS \? MS\.failedEarlier\(m, said, failures\) : said;\n\s*bgSum\.title = `\$\{bgSum\.textContent\}\\n\$\{tip\}`;/);
});

test("a running subagent's card says its step, how long it has run and its tokens, an ended one Finished, and a background command its kind, as the Claude Code panel's", () => {
  assert.deepEqual(C.runningSubagentMeta({ startMs: 1000, tokens: 10700 }, 'Bash · Sleep for 12 seconds', 6000), ['Bash · Sleep for 12 seconds', '5s', '10.7k tokens']);
  assert.deepEqual(C.runningSubagentMeta({ startMs: 1000 }, '', 3500), ['Working', '2s'], 'with no step yet it says Working, and no tokens before the engine counts them');
  assert.deepEqual(C.endedSubagentMeta({ status: 'done', startMs: 1000, endMs: 14000, tokens: 11900 }), ['Finished', '13s', '11.9k tokens']);
  assert.deepEqual([C.endedSubagentMeta({ status: 'failed' })[0], C.endedSubagentMeta({ status: 'stopped' })[0]], ['Failed', 'Stopped']);
  assert.match(PAGE, /const meta = e\.ended \? tickedMeta\(\(\) => C\.endedSubagentMeta\(e\)\) : tickedMeta\(\(\) => \{\n\s*const parts = C\.runningSubagentMeta\(e, subStep\(e\), hostNow\(\), subWaiting\(e\)\);/);
  assert.match(PAGE, /function subStep\(e\) \{\n\s*if \(SPROG\) \{ const s = listedStep\(e\); return s \? s\.text : ''; \}\n\s*const \{ child \} = subRow\(e\);/,
    "on a Claude Code page the step comes from the program's progress; on other pages it is the last of the subagent's own steps in the log");
  assert.match(PAGE, /const TASK_WORDS = \{ shell: 'shell', monitor: 'shell', monitor_mcp: 'monitor', monitor_ws: 'monitor', workflow: 'workflow', agent: 'subagent', mcp_task: 'MCP task' \};/,
    "the kinds of Claude Code's background tasks as its panel words them");
  assert.match(PAGE, /function kindOf\(e\) \{\n\s*return AGENT === 'Claude Code' && e\.kind === 'command' \? TASK_WORDS\[e\.taskKind\] \|\| String\(e\.taskKind \|\| 'shell'\)\.replace\(\/_\/g, ' '\) : MAP_WORDS\[e\.kind\] \|\| e\.kind;/);
});

test("a subagent's details are laid out as the Claude Code panel's: its tokens with its time, its report before its prompt, and Open transcript where the engine names the file", () => {
  const DETAIL = PAGE.slice(PAGE.indexOf('  function subDetail(e) {'), PAGE.indexOf('  function subFold('));
  assert.match(DETAIL, /e\.startMs > 0 \? seconds\(\(e\.ended && e\.endMs > e\.startMs \? e\.endMs : hostNow\(\)\) - e\.startMs\) : '', C\.tokenText\(e\)\]\.filter\(Boolean\);/, 'how long and its tokens');
  assert.ok(DETAIL.indexOf("if (e.ended && e.summary) out.push(el('pre', 'map-full', String(e.summary)));") < DETAIL.indexOf("out.push(subFold(`${e.key}:prompt`"), 'the report comes before the prompt');
  assert.match(DETAIL, /if \(e\.transcript\) \{\n\s*const open = el\('button', 'map-act map-transcript', 'Open transcript'\);\n\s*open\.type = 'button';\n\s*open\.dataset\.path = e\.transcript;/);
  assert.match(PAGE, /const transcript = e\.target\.closest\('\.map-transcript'\);\n\s*if \(transcript\) \{ api\.postMessage\(\{ type: 'openFile', path: transcript\.dataset\.path \|\| '', line: 0, col: 0, transcript: true \}\); return; \}/);
  assert.deepEqual([C.tokenText({ tokens: 11900 }), C.tokenText({ tokens: 950 }), C.tokenText({})], ['11.9k tokens', '950 tokens', '']);
});

test("a reply's figures name the model that produced the reply, not the alias the user picked", () => {
  const vm = require('../../src/ui/view-model');
  const run = (usage) => {
    const s = vm.reduceAll([{ type: 'ui.agent', engine: 'claude' }, { type: 'turnStart', turnId: 't1', at: 1000, modelId: 'claude/sonnet', effort: 'medium' },
      { type: 'text', delta: 'hi', at: 1000 }, { type: 'usage', input: 10, output: 5, contextUsed: 15, contextWindow: 1000, costUsd: 0.1, ...usage },
      { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 2000 }], vm.initialState(), 2000);
    const f = s.items.find((it) => it.kind === 'figures');
    return [f.text, f.modelId];
  };
  assert.deepEqual(run({ model: 'claude-sonnet-5-5' }), ['1s · ctx 2% · cost $0.100 · sonnet-5-5 medium', 'claude-sonnet-5-5'], 'the reply names its own model');
  assert.deepEqual(run({}), ['1s · ctx 2% · cost $0.100 · sonnet medium', 'claude/sonnet'], 'without it, the model the turn started with, as before');
});

test("the agent map carries a subagent's transcript, running and ended, from the engine's events", async () => {
  const listeners = new Set();
  const conv = { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, send: () => Promise.resolve(), abort() {}, dispose() {} };
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const manager = createSessionManager({ makeConversation: async () => conv, info: async (id) => ({ id, cwd: '/w', status: 'idle' }), isLooking: () => false, now: () => 5000 });
  await manager.open('s2');
  const file = '/home/u/.claude/projects/-w/s2/subagents/agent-a1.jsonl';
  fire({ type: 'subagent', childId: 'toolu_1', title: 'bg counter', status: 'running', toolId: 'toolu_1', transcript: file, at: 110 });
  let m = mapOf(manager.snapshot('s2'), [], { signals: false, engine: false });
  assert.deepEqual(m.subagents.map((s) => s.transcript), [file]);
  fire({ type: 'subagent', childId: 'toolu_1', title: 'bg counter', status: 'done', toolId: 'toolu_1', summary: 'BGDONE', at: 130 });
  m = mapOf(manager.snapshot('s2'), [], { signals: false, engine: false });
  assert.deepEqual(m.subagents.map((s) => [s.ended, s.transcript]), [[true, file]], 'kept once it ended');
});

test("the agent map carries a running subagent's tokens and a background task's kind from the engine's events", async () => {
  const listeners = new Set();
  const conv = { on(fn) { listeners.add(fn); return { dispose: () => listeners.delete(fn) }; }, send: () => Promise.resolve(), abort() {}, dispose() {} };
  const fire = (ev) => { for (const fn of [...listeners]) fn(ev); };
  const manager = createSessionManager({ makeConversation: async () => conv, info: async (id) => ({ id, cwd: '/w', status: 'idle' }), isLooking: () => false, now: () => 5000 });
  await manager.open('s1');
  fire({ type: 'turnStart', turnId: 't1', at: 100 });
  fire({ type: 'subagent', childId: 'toolu_1', title: 'bg counter', status: 'running', toolId: 'toolu_1', at: 110 });
  fire({ type: 'subagent', childId: 'toolu_1', title: 'bg counter', status: 'running', toolId: 'toolu_1', tokens: 10700, at: 115 });
  fire({ type: 'background', id: 'call_1', kind: 'monitor', title: 'watch the log', status: 'running', at: 112 });
  fire({ type: 'background', id: 'call_2', kind: 'shell', title: 'sleep 45', status: 'running', at: 113 });
  let m = mapOf(manager.snapshot('s1'), [], { signals: false, engine: false });
  assert.deepEqual([m.subagents.map((s) => [s.title, s.tokens]), m.background.map((b) => [b.command, b.taskKind || ''])],
    [[['bg counter', 10700]], [['watch the log', 'monitor'], ['sleep 45', '']]], "the subagent's tokens so far, and a task's kind other than a shell");
  fire({ type: 'subagent', childId: 'toolu_1', title: 'bg counter', status: 'done', toolId: 'toolu_1', summary: 'BGDONE', at: 130 });
  m = mapOf(manager.snapshot('s1'), [], { signals: false, engine: false });
  assert.deepEqual(m.subagents.map((s) => [s.ended, s.tokens]), [[true, 10700]], 'ended without a count of its own, it keeps the last one');
  manager.dispose && manager.dispose();
});
