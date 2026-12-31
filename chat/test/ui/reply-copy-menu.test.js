// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the Copy menu under a Codex conversation's reply, as Codex's own page has Copy as Markdown and Copy
 * working directory: the reply as Markdown or as plain text, the whole conversation as Markdown (media/chat.js
 * conversationMarkdown), and the conversation's folder, which the extension copies (copyCwd). Every reply has Copy and
 * Bookmark, as the Claude Code panel's; the other pages' replies have nothing more.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const P = require('../../media/chat.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');
const chatText = require('./page-text');
const CXP = require('../../media/codex-chat.js');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = chatText.script();
const CSS = chatText.style();
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

test('the conversation as Markdown: your messages and the replies under who wrote them, without narration and calls', () => {
  const items = [
    { kind: 'user', text: 'Add a budget check.' },
    { kind: 'text', phase: 'commentary', text: 'Looking at report.py first.' },
    { kind: 'tool', name: 'shell', summary: 'cat report.py' },
    { kind: 'reasoning', text: 'thinking' },
    { kind: 'text', text: 'Added `budget.py`.' },
    { kind: 'text', text: 'It returns the categories over their limit.' },
    { kind: 'user', text: 'Thanks', sender: { title: 'other' } },
    { kind: 'user', text: '  ' },
    { kind: 'user', text: 'Run the tests.' },
    null,
  ];
  assert.equal(P.conversationMarkdown(items, 'Codex'),
    '## You\n\nAdd a budget check.\n\n## Codex\n\nAdded `budget.py`.\n\nIt returns the categories over their limit.\n\n## You\n\nRun the tests.');
  assert.equal(P.conversationMarkdown([], 'Codex'), '');
});

test('the menu offers the reply as Markdown or plain text, the conversation, and the folder only when there is one', () => {
  assert.deepEqual(P.copyMenuRows(true).map((r) => r.id), ['reply-md', 'reply-text', 'conv-md', 'cwd']);
  assert.deepEqual(P.copyMenuRows(false).map((r) => r.label), ['Copy as Markdown', 'Copy as plain text', 'Copy conversation as Markdown']);
  assert.match(PAGE, /function replyMore\(host\) \{\n\s*host\.moreBtn = actButton\('reply-more', 'ellipsis', 'More actions'\);[\s\S]{0,200}?host\.acts\.append\(host\.moreBtn\);\n\s*addBranchButton\(host\);\n\s*\}/);
  assert.match(PAGE, /const cxMore = hook\('replyMore'\);\n\s*if \(cxMore\) cxMore\(host\);\n\s*host\.el\.appendChild\(host\.acts\);/,
    'only a Codex conversation\'s reply has the … button');
  assert.match(PAGE, /if \(act\.classList\.contains\('reply-more'\)\) \{\n\s*if \(copyMenu && !copyMenu\.hidden && copyMenu\.btn === act\) closeCopyMenu\(\);\n\s*else openCopyMenu\(entry, act\);/);
  assert.match(PAGE, /copyMenu\.replaceChildren\(\.\.\.P\.copyMenuRows\(caps\.cwd === true, hooked\)/);
  assert.match(PAGE, /if \(what === 'cwd'\) \{ api\.postMessage\(\{ type: 'copyCwd' \}\); return; \}/);
  assert.match(PAGE, /what === 'reply-text' \? \(\(host\.body && host\.body\.innerText\) \|\| item\.text \|\| ''\)\.trim\(\)/);
  assert.match(PAGE, /if \(what === 'conv-md'\) \{ api\.postMessage\(\{ type: 'copyConversation' \}\); return; \}/, 'the conversation the host copies, from every turn');
  assert.match(fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8'),
    /const text = page === 'codex' \? require\('\.\.\/\.\.\/media\/codex-chat\.js'\)\.codexMarkdown\(items, this\.state\.title \|\| ''\)\n\s*: require\('\.\.\/\.\.\/media\/chat\.js'\)\.conversationMarkdown\(items, AGENT_NAMES\[page\]\);/,
    'in Codex\'s page\'s form on a Codex page');
  assert.match(PAGE, /if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); e\.stopImmediatePropagation\(\); closeCopyMenu\(\); return; \}/, 'its Esc does not stop the turn');
  assert.match(CSS, /\.copy-menu \{[^}]*position: fixed;[^}]*border-radius: 6px;/);
});

test("a Claude Code or OpenCode reply has Copy and Bookmark only; the conversation is copied with Export session", () => {
  const start = PAGE.indexOf('function replyActions(host, tail) {');
  const body = PAGE.slice(start, PAGE.indexOf('\n  }\n', start));
  assert.match(body, /host\.acts\.append\(host\.copyBtn\);/, 'Copy first on every page');
  assert.match(body, /host\.acts\.append\(host\.copyBtn\);[\s\S]*?\*\/\n\s*const markTip = hook\('markTip'\);\n\s*host\.markBtn = actButton\('reply-mark', 'bookmark', markTip \? markTip\(false\) : 'Bookmark the reply'\);\n\s*host\.acts\.append\(host\.markBtn\);\n\s*const cxMore = hook\('replyMore'\);\n\s*if \(cxMore\) cxMore\(host\);/,
    'then Bookmark on every page, and nothing more outside the Codex branch');
  assert.equal((body.match(/reply-more/g) || []).length, 0, 'the … button is made by the Codex page part alone (codex-chat.js replyMore)');
  const index = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
  assert.match(index, /\{ label: 'Copy to clipboard', id: 'copy' \}, \{ label: 'Save to file', id: 'file' \}/,
    "/export without a file copies the conversation or saves it, as Claude Code's Export session does");
});

test('the extension says whether it knows the folder, and copies it for Copy working directory', async () => {
  const vscode = createFakeVscode();
  const copied = [];
  vscode.env.clipboard = { writeText: async (t) => { copied.push(t); } };
  const panel = createFakePanel();
  const conversation = createFakeConversation({ turns: [] });
  conversation.cwd = '/w/app';
  const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond: () => {} });
  try {
    panel.fromPage({ type: 'ready' });
    await settle();
    assert.equal(panel.posted.filter((m) => m.type === 'caps').pop().cwd, true);
    panel.fromPage({ type: 'copyCwd' });
    await settle();
    assert.deepEqual(copied, ['/w/app']);
    const answers = () => panel.posted.filter((m) => m.type === 'copied').map(({ now, ...m }) => m);
    assert.deepEqual(answers().pop(), { type: 'copied', tag: 'cwd', ok: true }, 'the page is told it went');
    vscode.env.clipboard = { writeText: async () => { throw new Error('no clipboard'); } };
    panel.fromPage({ type: 'copyCwd' });
    await settle();
    assert.deepEqual(answers().pop(), { type: 'copied', tag: 'cwd', ok: false, error: 'no clipboard' }, 'and that it did not');
    panel.fromPage({ type: 'copy', text: '# T', tag: 'markdown' });
    await settle();
    assert.deepEqual(answers().pop(), { type: 'copied', tag: 'markdown', ok: false, error: 'no clipboard' }, 'a copy of the page\'s text is answered under its tag');
    conversation.cwd = '';
    panel.fromPage({ type: 'copyCwd' });
    await settle();
    assert.deepEqual(answers().pop(), { type: 'copied', tag: 'cwd', ok: false, error: 'the conversation has no folder' });
  } finally { chat.dispose(); }
});

test('a Codex conversation\'s Copy as Markdown is in the form Codex\'s page copies it: the title, each message quoted, its work folded and quoted, its answer', () => {
  const items = [
    { kind: 'user', text: 'Fix the tests' },
    { kind: 'text', phase: 'commentary', text: 'Looking at them.' },
    { kind: 'tool', name: 'bash', input: JSON.stringify({ command: 'npm test' }), result: 'ok', state: 'completed' },
    { kind: 'reasoning', text: 'hidden' },
    { kind: 'text', text: 'They pass now.' },
    { kind: 'user', text: 'Thanks' },
    { kind: 'text', text: 'Glad to help.' },
  ];
  assert.equal(CXP.codexMarkdown(items, 'Tests'), `${[
    '# Tests', '> Fix the tests',
    '<details><summary>2 previous messages</summary>\n\n> Looking at them.\n>\n> <details><summary>Ran a command</summary>\n>\n> - Ran `npm test`\n>\n> </details>\n</details>',
    'They pass now.', '> Thanks', 'Glad to help.',
  ].join('\n\n')}\n`);
  assert.ok(!CXP.codexMarkdown(items, 'Tests').includes('## You'), 'no headings for who wrote what');
  assert.equal(CXP.codexMarkdown([], ''), '# Conversation\n', 'a conversation without a title');
  const one = CXP.codexMarkdown([{ kind: 'user', text: 'Go' }, { kind: 'text', phase: 'commentary', text: 'On it.' }, { kind: 'text', text: 'Done.' }], 'T');
  assert.match(one, /<summary>1 previous message<\/summary>/);
});
