// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * An Antigravity conversation's chat page, a page of its own (src/engines/registry.js page): its body names Antigravity
 * and the panel look, with the abilities of the page of a program that speaks ACP on (data-caps acpRequests and
 * acpCommands), which an OpenCode page has too and a Claude Code or Codex page has not; its header holds the
 * conversation's title as a heading, Antigravity having no rename; the page's notes name Antigravity; and its state
 * takes what a page of the panel look and of an ACP program takes: a call's figures over each row of words, an
 * Interrupted row in place of Stopped., a call denied on its card marked declined, a program that quit told as one, and
 * words of its own for a turn it starts by itself.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const head = require('../../src/ui/claude-page-head');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const FOUR = ['opencode', 'claude', 'codex', 'antigravity'];

function pageOf(engine, { inSidebar = false, opensOnMessages = false } = {}) {
  const panel = createFakePanel();
  if (inSidebar) panel.inSidebar = true;
  const conversation = createFakeConversation({ turns: [] });
  conversation.engine = engine;
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {}, opensOnMessages });
  const html = panel.webview.html;
  chat.dispose();
  return html;
}
const bodyOf = (html) => {
  const m = /<body data-agent="([^"]*)" data-look="([^"]*)" data-caps="([^"]*)"[^>]*data-opening="([^"]*)"/.exec(html);
  assert.ok(m, 'the body names the agent, the look, the abilities and what the page holds back');
  return { agent: m[1], look: m[2], caps: m[3].split(' ').filter(Boolean), opening: m[4].split(' ').filter(Boolean) };
};
const headOf = (html) => html.slice(html.indexOf('<header id="pageHead"'), html.indexOf('</header>') + '</header>'.length);

test('an Antigravity page names Antigravity and the panel look, with the abilities of an ACP program\'s page on, as an OpenCode page has them', () => {
  const got = Object.fromEntries(FOUR.map((e) => [e, bodyOf(pageOf(e))]));
  assert.deepEqual([got.antigravity.agent, got.antigravity.look], ['Antigravity', 'panel']);
  for (const e of FOUR) {
    const acp = e === 'opencode' || e === 'antigravity';
    assert.deepEqual(['acpRequests', 'acpCommands'].map((c) => got[e].caps.includes(c)), [acp, acp], e);
  }
  assert.deepEqual(FOUR.map((e) => got[e].agent), ['OpenCode', 'Claude Code', 'Codex', 'Antigravity']);
});

test('its header holds the conversation\'s title as a heading in a tab and in the sidebar, where Claude Code\'s and OpenCode\'s rename it', () => {
  assert.equal(headOf(pageOf('antigravity')), head.heading().trim(), 'a tab\'s: the title a heading, then Bookmarks');
  assert.equal(headOf(pageOf('antigravity', { inSidebar: true })), head.heading({ sideBar: true }).trim(), 'the sidebar\'s the same, marked as the sidebar\'s');
  assert.match(head.heading({ sideBar: true }), /^<header id="pageHead" class="cc-head" data-side-bar><h1 class="page-title"><\/h1><div class="page-acts">/);
  assert.equal(head.heading(), head.heading({ sideBar: false }), 'a tab\'s by default');
  for (const e of ['claude', 'opencode']) {
    assert.equal(headOf(pageOf(e)), head.html().trim(), `${e}: the title button that renames`);
    assert.equal(headOf(pageOf(e, { inSidebar: true })), head.html({ sideBar: true }).trim(), `${e} in the sidebar`);
  }
  assert.doesNotMatch(pageOf('codex', { inSidebar: true }), /id="pageHead"/, 'a Codex page in the sidebar draws Codex\'s own header');
});

test('in the sidebar an Antigravity page that opens on messages holds itself back until the title comes, as a Claude Code or OpenCode page does', () => {
  for (const e of ['antigravity', 'claude', 'opencode']) {
    assert.ok(bodyOf(pageOf(e, { inSidebar: true, opensOnMessages: true })).opening.includes('title'), e);
    assert.ok(!bodyOf(pageOf(e, { inSidebar: false, opensOnMessages: true })).opening.includes('title'), `${e} in a tab`);
  }
  assert.ok(!bodyOf(pageOf('codex', { inSidebar: true, opensOnMessages: true })).opening.includes('title'), 'a Codex page holds back its whole page instead');
});

test('the notes the page shows about the conversation\'s program name its agent', () => {
  const name = (engine) => ChatPanel.prototype.agentName.call({ conversation: { engine } });
  assert.deepEqual([...FOUR, 'nope'].map(name), ['OpenCode', 'Claude Code', 'Codex', 'Antigravity', 'OpenCode']);
});

test('a turn Antigravity starts by itself has words of its own, which say nothing of why', () => {
  const own = (engine) => {
    let s = vm.reduce(vm.initialState(), { type: 'ui.agent', engine });
    s = vm.reduce(s, { type: 'turnStart', turnId: 't1', at: 1, unsolicited: true });
    return s.items.filter((it) => it.kind === 'notice').map((it) => it.text);
  };
  assert.deepEqual(own('antigravity'), ['Antigravity started this turn on its own.']);
  assert.deepEqual(own('opencode'), ['OpenCode started this turn on its own, for a background subagent or command.']);
});

/* The rows of words of a turn on `engine`'s page that reads a file between two of them, with their figures. */
const wordRows = (engine) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
  { type: 'text', delta: 'Looking.', at: 2 }, { type: 'usage', inputTokens: 100, outputTokens: 10, contextUsed: 110, contextWindow: 1000, at: 3 },
  { type: 'toolCall', id: 'c1', name: 'read', input: {}, at: 4 }, { type: 'toolResult', id: 'c1', content: 'x', at: 5 },
  { type: 'text', delta: 'Done.', at: 6 }, { type: 'turnEnd', turnId: 't1', reason: 'endTurn', at: 7 }], vm.initialState(), 8)
  .items.filter((it) => it.kind === 'text').map((it) => ({ rowModel: it.rowModel, callFacts: it.callFacts }));

test('an Antigravity page writes a call\'s figures over each row of words, as a page of the panel look does', () => {
  assert.deepEqual(wordRows('antigravity'), wordRows('opencode'));
  assert.notDeepEqual(wordRows('antigravity'), wordRows('codex'));
});

test('a turn the user stopped ends in the page\'s Interrupted row with no Stopped. besides, as on the other pages of the panel look', () => {
  const stopped = (engine) => vm.reduceAll([{ type: 'ui.agent', engine }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'turnEnd', turnId: 't1', reason: 'aborted', at: 2 }], vm.initialState(), 3).items.filter((it) => it.kind === 'notice').map((it) => it.text);
  assert.deepEqual(['antigravity', 'opencode', 'claude', 'codex'].map(stopped), [[], [], [], ['Stopped.']]);
});

test('an Antigravity call the user denied on its card, which ends failed, is marked declined, whichever comes first', () => {
  const start = [{ type: 'ui.agent', engine: 'antigravity' }, { type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'go', at: 1 },
    { type: 'toolCall', id: 'c1', name: 'write_to_file', input: {}, at: 2 },
    { type: 'permission', requestId: 'r1', toolId: 'c1', request: { kind: 'write', tool: 'write_to_file', summary: 'Write a.txt', path: '/w/a.txt' }, at: 3 }];
  const deny = { type: 'permissionSettled', requestId: 'r1', decision: 'deny', at: 4 };
  const failed = { type: 'toolResult', id: 'c1', content: 'The user rejected the change.', isError: true, at: 5 };
  const outcome = (events) => vm.reduceAll([...start, ...events], vm.initialState(), 6).items.find((it) => it.kind === 'tool').outcome;
  assert.equal(outcome([deny, failed]), 'declined', 'the failure after the denial');
  assert.equal(outcome([{ ...failed, at: 4 }, { ...deny, at: 5 }]), 'declined', 'the denial settled after the failure');
  assert.equal(outcome([{ ...deny, decision: 'allowOnce' }, failed]), undefined, 'a call allowed that failed stays failed');
});

test('Antigravity\'s words for its program quitting while a turn runs are told as a program that quit', () => {
  assert.deepEqual(vm.exitOf({ message: 'Antigravity exited (SIGKILL)' }, 'antigravity'), { by: 'SIGKILL', details: 'Antigravity exited (SIGKILL)' });
  assert.deepEqual(vm.exitOf({ message: 'Antigravity exited (code 1)' }, 'antigravity'), { by: 'exit code 1', details: 'Antigravity exited (code 1)' });
  assert.equal(vm.exitOf({ message: 'Antigravity stopped' }, 'antigravity'), null, 'words its engine does not give');
  assert.equal(vm.exitOf({ message: 'OpenCode exited (SIGKILL)' }, 'antigravity'), null, 'nor OpenCode\'s');
  assert.deepEqual(vm.exitOf({ message: 'OpenCode stopped' }, 'opencode'), { by: '', details: 'OpenCode stopped' }, 'OpenCode keeps its own');
  assert.equal(vm.exitOf({ message: 'Antigravity exited (SIGKILL)' }, 'opencode'), null, 'and only its own');
});

test("an Antigravity page's command menu is laid out as the Claude Code panel's, its instructions named for its GEMINI.md and its export for Markdown", () => {
  const C = require('../../media/composer.js');
  const own = [{ name: 'instructions', description: "Open this folder's GEMINI.md, made empty if there is none", icon: 'book' },
    { name: 'export', description: 'Save this conversation as Markdown, to the file named after it or one you pick', icon: 'save', args: true, over: true }];
  const rows = C.slashItems([{ name: 'review', description: 'Review the changes' }], own, '', { agentName: 'Antigravity', look: 'panel' });
  const row = (name) => rows.find((r) => r.name === name);
  assert.deepEqual([row('instructions').section, row('instructions').label, row('instructions').note], ['Customize', 'Instructions', 'GEMINI.md files']);
  assert.deepEqual([row('export').section, row('export').label, row('export').note], ['Session', 'Export session', 'Save as Markdown']);
  assert.ok(C.slashItems([], own, 'gemini', { agentName: 'Antigravity', look: 'panel' }).some((r) => r.name === 'instructions'), 'found by the words of its own description');
  assert.equal(row('review').section, 'Slash Commands', "the agent's own commands under Slash Commands");
  assert.ok(C.slashItems([], own, '', { agentName: 'Antigravity' }).every((r) => !r.section), 'laid out so for a page of the panel look alone');
});

/* What chat.js still does on an OpenCode page alone, which an Antigravity page does not take, by a piece of each line
   that branches so: OpenCode's own part and its modules (its plan's question, Recent models), Review changes, its
   export, its rewind list and Esc twice for it, its models named by their ids with Choose a model and Reload the model
   list, its modes, the info box's Copy all, OpenCode Agent Plus's words for a copied reply, and its own words for what
   the engine stops. */
const OPENCODE_ALONE = ['const OCK = ', 'const OP = ', 'const RM = ', 'const OCC = ', 'window.SessionExport', 'const REW = ', "'Asks OpenCode to stop it.'", '? id : P.modelLabel(id)',
  'if (rows.length && ', "'Choose a model'", "'Reload the model list'", 'applyMode()', 'perm.shown && ', "e.key === 'Escape' && !composing", 'const listRewindsOnEsc = ',
  "act.title = 'Copied'", "sayToReader('Copied to clipboard')", '? 1500 : 2000'];

test('the branches on an OpenCode page left in chat.js are those an Antigravity page is not to take; it takes the others by its look and abilities', () => {
  const PAGE = require('./page-text').script();
  const left = PAGE.split('\n').filter((l) => /AGENT [!=]== 'OpenCode'/.test(l) && !/^\s*(\/\*|\*)/.test(l));
  assert.deepEqual(left.filter((l) => !OPENCODE_ALONE.some((s) => l.includes(s))), [], 'each line left is one of those');
  assert.deepEqual(OPENCODE_ALONE.filter((s) => !left.some((l) => l.includes(s))), [], 'and each of those is still there');
  assert.doesNotMatch(PAGE, /AGENT === 'Antigravity' && window\./, 'no module is made for an Antigravity page by its name');
});

test("while a turn runs an Antigravity page's box says a message joins it, as agy takes one then, until the page asks agy to stop the turn", () => {
  const P = require('../../media/chat.js');
  assert.equal(P.busyPlaceholder('Antigravity'), 'Add to the running turn…', 'agy takes a message sent while its turn runs into that turn');
  assert.equal(P.busyPlaceholder('Antigravity', true), 'Queue another message…', 'once the page asked to stop it, a message waits for the next turn');
  for (const agent of ['Claude Code', 'OpenCode', 'Codex']) assert.equal(P.busyPlaceholder(agent), 'Queue another message…', `${agent} holds it for the next turn, as the Claude Code panel's box says`);
  const PAGE = require('./page-text').script();
  assert.match(PAGE, /const busy = running\(\);\n\s*if \(!busy\) turnStopAsked = false;\n\s*input\.placeholder = busy \? P\.busyPlaceholder\(AGENT, turnStopAsked\)/,
    'the box reads it while a turn runs, and the page forgets the stop once no turn runs');
  assert.match(PAGE, /api\.postMessage\(\{ type: 'abort' \}\);\n\s*if \(running\(\)\) \{ turnStopAsked = true; placeholder\(\); \}/, 'the page\'s Stop, its button and Esc alike, marks the turn stopped');
});
