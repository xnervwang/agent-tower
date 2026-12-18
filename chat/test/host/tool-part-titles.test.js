// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The tab a call's input or output opens in, on every page, as the Claude Code panel names it (Claude Code
 * 2.1.352; src/host/open-content.js partTitle, `named`; src/ui/chat-panel.js openToolPart, openFetched): titled
 * "<tool> input", "<tool> output" or "<tool> prompt", the tool by the name the panel gives it on a Claude Code page and
 * by its own name on a Codex or OpenCode page; labelled with the title alone, and " (2)" after it while a tab of that
 * label stays open; a folded command's labelled Command.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { partTitle, claudeToolName, SCHEME } = require('../../src/host/open-content');
const vm = require('../../src/ui/view-model');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('../ui/fake-vscode');
const { createFakeConversation } = require('../ui/fake-conversation');

const ROOT = path.join(__dirname, '..', '..');

test('a Claude Code page uses the panel\'s name for the tool; a Codex or OpenCode page uses the tool\'s own name', () => {
  /* What the panel's own title function gives for these tools (its webview's oGe), run on Claude Code 2.1.352. */
  const panel = {
    Bash: 'Bash', Read: 'Read', Grep: 'Grep', Glob: 'Glob', Monitor: 'Monitor', Agent: 'Agent', Task: 'Task', TaskOutput: 'Task',
    WebFetch: 'Web fetch', WebSearch: 'Web search', NotebookEdit: 'Notebook edit', TodoWrite: 'Update todos', ExitPlanMode: 'Plan',
    EnterPlanMode: 'Plan mode', AskUserQuestion: 'Question', PowerShell: 'PowerShell', ScheduleWakeup: 'Schedule wakeup', CronCreate: 'Schedule',
    ToolSearch: 'Search tools', LSP: 'LSP', ReportFindings: 'Report findings', SubagentHandback: 'Send report', propose_skills: 'Propose skills',
    MultiEdit: 'Multi edit', KillShell: 'Kill shell', BashOutput: 'Bash output', 'mcp__slack__post_message': 'post_message (Slack)',
    'mcp__claude-in-chrome__navigate': 'navigate (Claude in Chrome)', 'mcp__github__get_pr': 'get_pr (GitHub)', 'mcp__srv': 'mcp__srv',
    bash: '[bash]', read: '[read]', task: 'task', exec_command: 'exec_command', 'a/b': 'a/b',
  };
  for (const [tool, name] of Object.entries(panel)) assert.equal(claudeToolName(tool), name, tool);
  assert.deepEqual([partTitle('WebFetch', 'output', 'claude'), partTitle('Bash', 'input', 'claude'), partTitle('Agent', 'prompt', 'claude')],
    ['Web fetch output', 'Bash input', 'Agent prompt']);
  assert.equal(partTitle('a/b', 'output', 'claude'), 'a_b output', 'a slash in the name becomes an underscore');
  assert.deepEqual([partTitle('bash', 'output', 'opencode'), partTitle('exec_command', 'input', 'codex'), partTitle('WebFetch', 'output', 'codex')],
    ['bash output', 'exec_command input', 'WebFetch output'], 'a Codex or OpenCode page keeps the name the call carries');
  assert.equal(partTitle('', 'output', 'claude'), 'Tool output', 'a call without a name');
});

/* A conversation's chat page on `engine` showing `events`, on `vscode`; `opened` gets each document's label (the last
   part of its path) and its text as it shows. */
function pageOf(vscode, engine, events) {
  const panel = createFakePanel();
  const conversation = Object.assign(createFakeConversation({ turns: [] }), { engine });
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {} });
  panel.fromPage({ type: 'ready' });
  const T = 1700000000000;
  chat.state = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: T }, ...events.map((e, i) => ({ ...e, at: T + 1 + i }))],
    vm.reduce(vm.initialState(), { type: 'ui.agent', engine }), T + 1 + events.length);
  const idOf = (name) => chat.state.items.find((i) => i.kind === 'tool' && i.name === name).id;
  return { chat, panel, idOf };
}

test('every page opens a call\'s part in a tab labelled with its title alone, with a number added while a tab with the same label is still open', async () => {
  const vscode = createFakeVscode();
  const opened = [];
  vscode.workspace.openTextDocument = async (uri) => ({ uri, languageId: 'plaintext' });
  vscode.languages = { setTextDocumentLanguage: async (doc, id) => ({ ...doc, languageId: id }) };
  vscode.window.showTextDocument = async (doc) => {
    const p = vscode.rec.providers.get(SCHEME);
    opened.push([doc.uri.path.split('/').pop(), p ? p.provideTextDocumentContent(doc.uri) : null]);
  };
  /* The tabs open in the window: a new tab whose label matches one still open (not a preview) gets the next number. */
  const tabs = [];
  vscode.window.tabGroups = { get all() { return [{ isActive: true, tabs }]; }, get activeTabGroup() { return { isActive: true, tabs, activeTab: tabs[0] || null }; } };
  const next = async (n) => { for (const end = Date.now() + 10000; opened.length < n && Date.now() < end;) await new Promise((r) => setTimeout(r, 10)); return opened[n - 1]; };
  const long = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join('\n');
  const pages = [];
  try {
    const claude = pageOf(vscode, 'claude', [
      { type: 'toolCall', id: 'b1', name: 'Bash', input: { command: 'ls -la', description: 'List the files' } },
      { type: 'toolResult', id: 'b1', content: long },
      { type: 'toolCall', id: 'n1', name: 'NotebookEdit', input: { notebook_path: '/w/nb.ipynb', new_source: 'x = 1' } },
      { type: 'toolResult', id: 'n1', content: 'Updated cell 1' },
      { type: 'toolCall', id: 'a1', name: 'Agent', input: { description: 'Look around', prompt: 'Read every note and say what they share.', subagent_type: 'general-purpose' } },
      { type: 'toolResult', id: 'a1', content: 'They share a date.' },
      { type: 'toolCall', id: 'w1', name: 'WebFetch', input: { url: 'https://example.com/a', prompt: 'Summarize it' } },
      { type: 'toolResult', id: 'w1', content: 'An example page.', fetched: true },
    ]);
    pages.push(claude.chat);
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Bash'), part: 'output' });
    assert.deepEqual(await next(1), ['Bash output ', long], 'the title alone, a space after it');
    tabs.push({ label: 'Bash output ', isPreview: false, input: {} });
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Bash'), part: 'output' });
    assert.equal((await next(2))[0], 'Bash output (2) ', 'the next tab with the same label gets a number while the first stays open');
    tabs.push({ label: 'Bash output (2) ', isPreview: false, input: {} });
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Bash'), part: 'output' });
    assert.equal((await next(3))[0], 'Bash output (3) ');
    tabs.length = 0;
    tabs.push({ label: 'Bash output ', isPreview: true, input: {} });
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Bash'), part: 'output' });
    assert.equal((await next(4))[0], 'Bash output ', 'a preview tab in the front group does not count, since the document replaces it');
    tabs.length = 0;
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Bash'), part: 'input' });
    assert.equal((await next(5))[0], 'Bash input ');
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Bash'), part: 'command' });
    assert.deepEqual(await next(6), ['Command ', 'ls -la'], 'a folded command: its command alone, labelled Command');
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('NotebookEdit'), part: 'output' });
    assert.equal((await next(7))[0], 'Notebook edit output ', 'the tool as the panel names it');
    claude.panel.fromPage({ type: 'openToolPart', itemId: claude.idOf('Agent'), part: 'input' });
    assert.deepEqual(await next(8), ['Agent prompt ', 'Read every note and say what they share.'], "an Agent box opens only its prompt");
    claude.panel.fromPage({ type: 'openFetched', itemId: claude.idOf('WebFetch') });
    assert.deepEqual(await next(9), ['Web fetch output ', 'https://example.com/a\n\nAn example page.']);

    const codex = pageOf(vscode, 'codex', [
      { type: 'toolCall', id: 'c1', name: 'exec_command', input: { cmd: 'ls' } },
      { type: 'toolResult', id: 'c1', content: long },
    ]);
    pages.push(codex.chat);
    codex.panel.fromPage({ type: 'openToolPart', itemId: codex.idOf('exec_command'), part: 'output' });
    assert.equal((await next(10))[0], 'exec_command output ', 'a Codex page uses the call\'s own name, and the label is the title alone');
    tabs.push({ label: 'exec_command output ', isPreview: false, input: {} });
    codex.panel.fromPage({ type: 'openToolPart', itemId: codex.idOf('exec_command'), part: 'output' });
    assert.equal((await next(11))[0], 'exec_command output (2) ');
    tabs.length = 0;

    const opencode = pageOf(vscode, 'opencode', [
      { type: 'toolCall', id: 'o1', name: 'bash', input: { command: 'ls', description: 'List' } },
      { type: 'toolResult', id: 'o1', content: long },
      { type: 'toolCall', id: 'o2', name: 'task', input: { description: 'Look around', prompt: 'Read every note.' } },
      { type: 'toolResult', id: 'o2', content: 'Done.' },
    ]);
    pages.push(opencode.chat);
    opencode.panel.fromPage({ type: 'openToolPart', itemId: opencode.idOf('bash'), part: 'output' });
    assert.equal((await next(12))[0], 'bash output ', 'an OpenCode page: its own name, not the panel\'s [bash]');
    opencode.panel.fromPage({ type: 'openToolPart', itemId: opencode.idOf('bash'), part: 'command' });
    assert.deepEqual(await next(13), ['Command ', 'ls']);
    opencode.panel.fromPage({ type: 'openToolPart', itemId: opencode.idOf('task'), part: 'input' });
    assert.deepEqual(await next(14), ['task prompt ', 'Read every note.'], "a subagent's box opens only its prompt");
  } finally {
    for (const c of pages) c.dispose();
  }
});
