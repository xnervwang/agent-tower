// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for the buttons and commands the chat page has as the Codex page does (media/page-extras.js and how
 * media/chat.js and the panel use it): a code block's Wrap button, Fork from here under a reply, page commands that
 * take words, as /goal <objective>, and the approval policy and sandbox in the mode's tooltip; and a code block's head
 * on the other pages, as the Claude Code panel's new look draws it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const X = require('../../media/page-extras.js');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
const posted = (panel, type) => panel.posted.filter((m) => m.type === type);
function conversation(more = {}) {
  const listeners = new Set();
  const c = {
    id: 'ses_pageextras', sent: [], options: () => c.opts, opts: [], set: [],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    fire(ev) { for (const fn of [...listeners]) fn(ev); },
    send(...a) { c.sent.push(a); }, abort() {}, setModel: async () => {},
    setOption: async (id, v) => { c.set.push([id, v]); },
    attachments: () => ({ images: true, files: true, selection: true }),
    dispose() {},
    ...more,
  };
  return c;
}
function panelFor(conv, extra = {}) {
  const panel = createFakePanel();
  const chat = new ChatPanel({ vscode: createFakeVscode(), panel, extensionUri: Uri.file(ROOT), conversation: conv, listModels: async () => [], respond() {}, ...extra });
  return { panel, chat };
}

/* The body of the CSS rule whose selector list is exactly `selector`. */
const rule = (selector) => {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `chat.css has a rule for ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
};
/* The source of the page function `name`, up to the next function at the same depth. */
const fn = (name) => {
  const at = PAGE.indexOf(`\n  function ${name}(`);
  assert.ok(at >= 0, `chat.js has ${name}()`);
  const end = PAGE.indexOf('\n  }\n', at);
  return PAGE.slice(at, end + 4);
};

test('the page loads page-extras.js before its own script, and takes it as window.ChatExtras', () => {
  const extras = PANEL.indexOf("<script src=\"${media('page-extras.js')}\"></script>");
  assert.ok(extras > 0, 'the panel loads the file');
  assert.ok(extras < PANEL.indexOf("<script src=\"${media('chat.js')}\"></script>"), 'before chat.js');
  assert.match(PAGE, /\n {2}const X = window\.ChatExtras;\n/);
});

/* ---------- a code block's Wrap button ---------- */

test("a code block's Wrap button says what a click does, pressed or not", () => {
  assert.match(X.codeWrapTitle(false), /^Wrap long lines/);
  assert.match(X.codeWrapTitle(true), /^Stop wrapping/);
  assert.notEqual(X.codeWrapTitle(false), X.codeWrapTitle(true));
});

test("each of a Codex page's code blocks gets a Wrap button left of its copy button, and keeps it pressed when the reply is drawn again", () => {
  const draw = fn('renderMarkdown');
  assert.match(draw, /if \(AGENT === 'Codex'\) addWrapButton\(wrap, wrappedBlocks\.has\(block\+\+\)\);/, 'the other pages have the copy button alone');
  assert.ok(draw.indexOf('wrappedCodeBlocks(target)') < draw.indexOf('target.innerHTML ='), 'the pressed blocks are read before the reply is drawn again');
  assert.ok(draw.indexOf('addWrapButton(wrap, wrappedBlocks.has(block++))') < draw.indexOf("el('button', 'copy')"), 'ahead of the copy button, so the focus reaches it first');
  const add = fn('addWrapButton');
  assert.match(add, /el\('button', 'wrap-code'\)/);
  assert.match(add, /icon\('word-wrap'\)/, "the codicon VS Code's own Word Wrap uses");
  const set = fn('setCodeWrap');
  assert.match(set, /wrap\.classList\.toggle\('wrapped', on\)/);
  assert.match(set, /aria-pressed/);
  assert.match(set, /X\.codeWrapTitle\(on, AGENT === 'Codex'\)/);
  assert.match(PAGE, /const wrapCode = target\.closest\('button\.wrap-code'\);\n {4}if \(wrapCode\) \{\n {6}setCodeWrap\(wrapCode\.parentElement, wrapCode, !wrapCode\.parentElement\.classList\.contains\('wrapped'\)\);\n {6}return;/,
    'a click flips the block it is on');
  assert.ok(PAGE.indexOf("target.closest('button.wrap-code')") < PAGE.indexOf("target.closest('button.copy')"), 'a click on it is not taken for Copy');
});

test('a wrapped block breaks its lines at the edge, and the button is drawn as the copy button is, in theme colours', () => {
  const wrapped = rule('.code.wrapped pre');
  assert.match(wrapped, /white-space: pre-wrap;/);
  assert.match(wrapped, /overflow-wrap: anywhere;/);
  const btn = rule('.code .wrap-code');
  assert.match(btn, /top: 4px;/);
  assert.match(btn, /right: 32px;/, 'one button and a 4px gap left of the copy button');
  assert.match(btn, /width: 24px;/);
  assert.match(btn, /border-radius: 6px;/);
  assert.match(rule('.code:has(> .wrap-code) > .code-lang'), /right: 62px;/, 'the language name moves left of both buttons');
  const pressed = rule('.code .wrap-code[aria-pressed="true"]');
  for (const body of [btn, pressed]) assert.doesNotMatch(body, /#[0-9a-fA-F]{3,8}\b|rgb\(/, 'theme colours only');
  assert.match(pressed, /--vscode-inputOption-activeBackground/, "pressed, it looks as VS Code's own toggle buttons do");
});

/* ---------- Fork from here under a reply ---------- */

const ROWS = [
  { id: 'i0', kind: 'user', reply: false },
  { id: 'i1', kind: 'tool', reply: false },
  { id: 'i2', kind: 'text', reply: true },
  { id: 'i3', kind: 'figures', reply: false },
  { id: 'i4', kind: 'user', reply: false },
  { id: 'i5', kind: 'text', reply: false },
  { id: 'i6', kind: 'text', reply: true },
  { id: 'i7', kind: 'other', reply: false },
];

test("the latest reply forks the whole conversation, an earlier one before the next message of yours", () => {
  const to = X.replyForks(ROWS, { idle: true, before: true, whole: true });
  assert.deepEqual([...to], [['i6', { whole: true }], ['i2', { before: 'i4' }]], "a row of the agent's own after the reply leaves it the latest");
});

test('a reply gets no Fork from here while a turn runs, or where its agent cannot make that copy', () => {
  assert.equal(X.replyForks(ROWS, { idle: false, before: true, whole: true }).size, 0);
  assert.deepEqual([...X.replyForks(ROWS, { idle: true, before: false, whole: true })], [['i6', { whole: true }]], 'Codex copies only the whole conversation');
  assert.deepEqual([...X.replyForks(ROWS, { idle: true, before: true, whole: false })], [['i2', { before: 'i4' }]]);
  assert.equal(X.replyForks([], { idle: true, before: true, whole: true }).size, 0);
  assert.equal(X.replyForks(null, { idle: true, before: true, whole: true }).size, 0);
});

test("a Codex reply's button sits after Copy and …, and a click forks the whole conversation or before the next message", () => {
  const acts = fn('replyActions');
  assert.match(acts, /host\.acts\.append\(host\.moreBtn\);\n {8}addBranchButton\(host\);\n {6}\} else \{/, 'on a Codex page only');
  assert.equal((acts.match(/addBranchButton\(host\)/g) || []).length, 1, "a Claude Code or OpenCode reply has no fork button: those pages fork from your messages, as the Claude Code panel does");
  const add = fn('addBranchButton');
  assert.match(add, /actButton\('reply-branch', 'repo-forked', X\.BRANCH_TITLE\)/, 'the icon of Fork from here on your messages');
  assert.match(add, /hidden = true/);
  const show = fn('showReplyForks');
  assert.match(show, /const whole = hostCommands\.some\(\(c\) => c\.name === 'fork'\);/, 'the whole copy is the host\'s /fork');
  assert.match(show, /X\.replyForks\(rows, \{ idle, before: caps\.forkFrom, whole \}\)/, 'a copy before a message is what Fork from here on a message makes');
  assert.match(show, /e\.branchBtn\.hidden = !e\.branchTo;/);
  assert.ok(PAGE.indexOf("target.closest('button.reply-branch')") < PAGE.indexOf("target.closest('button.reply-act')"), 'a click on it is not taken for Bookmark');
  assert.match(PAGE, /if \(to && to\.whole\) api\.postMessage\(\{ type: 'pageCommand', name: 'fork' \}\);\n {6}else if \(to && to\.before\) api\.postMessage\(\{ type: 'forkFrom', itemId: to\.before, branch: true \}\);/);
  assert.equal((PAGE.match(/\n {4,6}showReplyForks\(\);/g) || []).length, 4, 'set again with the head, the caps, the host\'s commands and each new button');
  assert.match(X.BRANCH_TITLE, /^Fork from here: a new conversation with everything up to this reply/);
});

test("a reply's fork reaches the host as a fork before the next message with branch set, and leaves the new box empty", async () => {
  const conv = conversation();
  const forks = [];
  const { panel, chat } = panelFor(conv, { forkFrom: (t) => { forks.push(t); } });
  conv.fire({ type: 'turnStart', turnId: 't1' });
  conv.fire({ type: 'userMessage', text: 'first' });
  conv.fire({ type: 'turnEnd', turnId: 't1', reason: 'endTurn' });
  conv.fire({ type: 'turnStart', turnId: 't2' });
  conv.fire({ type: 'userMessage', text: 'second' });
  conv.fire({ type: 'turnEnd', turnId: 't2', reason: 'endTurn' });
  panel.fromPage({ type: 'ready' });
  await settle();
  const second = chat.state.items.filter((i) => i.kind === 'user')[1];
  panel.fromPage({ type: 'forkFrom', itemId: second.id, branch: true });
  await settle();
  assert.deepEqual(forks, [{ itemId: second.id, messageId: '', text: 'second', ordinal: 1, branch: true }]);
  chat.dispose();
  assert.match(INDEX, /if \(target\.text && target\.branch !== true\) drafts\.set\(f\.id, target\.text\);/, "the extension puts the message in the new box only for a message's own Fork from here");
});

/* ---------- /goal <objective>: page commands that take words ---------- */

const HOST = [{ name: 'new' }, { name: 'goal', args: true }, { name: 'archive' }];

test('a page command typed with its words goes to the host as one, the words trimmed', () => {
  assert.equal(X.takesWords('goal', HOST), true);
  assert.equal(X.takesWords('archive', HOST), false);
  assert.equal(X.takesWords('goal', null), false);
  assert.deepEqual(X.typedPageCommand('/goal Make every test pass', HOST, []), { name: 'goal', text: 'Make every test pass' });
  assert.deepEqual(X.typedPageCommand('  /goal  Two lines\nof goal  ', HOST, []), { name: 'goal', text: 'Two lines\nof goal' });
  assert.deepEqual(X.typedPageCommand('/goal', HOST, []), { name: 'goal', text: '' }, 'with no words the host asks for them');
});

test('anything else stays a message to the agent', () => {
  for (const text of ['/archive now', '/goals x', 'set /goal x', '/ goal x', '', '/goal-x y']) assert.equal(X.typedPageCommand(text, HOST, []), null, text);
  assert.equal(X.typedPageCommand('/goal x', HOST, [{ name: 'Goal', description: '' }]), null, "the agent's own /goal comes first, as in the slash menu");
});

test('the page sends /goal <objective> to the host, and picking /goal from the list leaves it in the box for its words', () => {
  const submit = fn('submit');
  const at = submit.indexOf('X.typedPageCommand(text, hostCommands, commands)');
  assert.ok(at > 0 && at < submit.indexOf("type: 'send'"), 'before the message is made');
  assert.match(submit, /api\.postMessage\(\{ type: 'pageCommand', name: typedCommand\.name, text: typedCommand\.text \}\);\n {6}input\.value = '';/);
  assert.match(fn('accept'), /if \(menu\.kind === 'slash' && it\.page && !X\.takesWords\(it\.name, hostCommands\)\) \{/);
});

test('the panel lists which of its commands take words and gives the host the words typed', async () => {
  const runs = [];
  const conv = conversation();
  const { panel, chat } = panelFor(conv, {
    pageCommands: () => [{ name: 'goal', description: 'Set a goal', icon: 'target', args: true }, { name: 'archive', description: 'Archive', icon: 'archive', args: 'yes' }],
    runPageCommand: (...a) => { runs.push(a); },
  });
  panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(posted(panel, 'commands').pop().page, [{ name: 'goal', description: 'Set a goal', icon: 'target', args: true }, { name: 'archive', description: 'Archive', icon: 'archive' }]);
  panel.fromPage({ type: 'pageCommand', name: 'goal', text: 'Make every test pass' });
  panel.fromPage({ type: 'pageCommand', name: 'archive' });
  panel.fromPage({ type: 'pageCommand', name: 'goal', text: 'x'.repeat(30000) });
  await settle();
  assert.deepEqual(runs.slice(0, 2), [['goal', 'Make every test pass'], ['archive']]);
  assert.equal(runs[2][1].length, 20000, 'the words are cut');
  chat.dispose();
});

/* ---------- the approval policy and sandbox in the mode's tooltip ---------- */

test("the mode's tooltip says the approval policy and sandbox the next turn runs with", () => {
  assert.equal(X.modeTitle('Mode: Codex settings', { approval: 'on-request', sandbox: 'workspace write, network off' }),
    'Mode: Codex settings. The next turn runs with approval on-request, sandbox workspace write, network off');
  assert.equal(X.modeTitle('Mode: Full access', { approval: 'never', sandbox: '' }), 'Mode: Full access. The next turn runs with approval never');
  assert.equal(X.modeTitle('Mode: Codex settings', null), 'Mode: Codex settings', 'while Codex has reported none');
  assert.equal(X.modeTitle('Mode: Codex settings', { approval: '' }), 'Mode: Codex settings');
  assert.match(PAGE, /\} else if \(m\.type === 'options'\) \{\n {6}modePolicy = m\.policy && typeof m\.policy === 'object' \? m\.policy : null;\n {6}applyOptions\(CX \? CX\.namedOptions\(m\.options\) : m\.options\);/);
  assert.match(fn('applyOptions'), /if \(id === 'mode' && modePolicy\) sel\.title = X\.modeTitle\(sel\.title, modePolicy\);/);
});

test("the panel sends the policy with the options of a conversation whose engine says it, and nothing for another", async () => {
  const policy = { approvalPolicy: 'on-request', sandbox: { type: 'workspaceWrite', networkAccess: false } };
  const codex = panelFor(conversation({ policy: () => policy }));
  codex.panel.fromPage({ type: 'ready' });
  await settle();
  assert.deepEqual(posted(codex.panel, 'options').pop().policy, { approval: 'on-request', hint: 'the model asks when it needs to', sandbox: 'workspace write, network off' });
  codex.chat.dispatch({ type: 'options', options: [] });
  await settle();
  assert.ok('policy' in posted(codex.panel, 'options').pop(), 'again with each change of the options');
  codex.chat.dispose();
  const none = panelFor(conversation({ policy: () => null }));
  none.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal(posted(none.panel, 'options').pop().policy, null, 'null while Codex has reported none');
  none.chat.dispose();
  const other = panelFor(conversation());
  other.panel.fromPage({ type: 'ready' });
  await settle();
  assert.equal('policy' in posted(other.panel, 'options').pop(), false);
  other.chat.dispose();
});

test('on Codex\'s page a code block keeps its Wrap button, Codex\'s own, which says Enable word wrap and Disable word wrap; its head is named as on the other pages', () => {
  assert.equal(X.codeWrapTitle(false, true), 'Enable word wrap');
  assert.equal(X.codeWrapTitle(true, true), 'Disable word wrap');
  assert.deepEqual(['bash', 'sh', 'JSON', 'ts', 'yml', 'html', 'text', '', 'tsv'].map((l) => X.codeLangName(l, true)),
    ['Bash', 'Bash', 'JSON', 'TypeScript', 'YAML', 'XML', 'Plain text', 'Plain text', 'tsv'], 'a language it has no name for keeps its id');
  assert.equal(X.codeLangName('tsv', true, 'one line'), 'tsv', 'a block of one line is headed there too');
  const PAGE = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.js'), 'utf8');
  assert.match(PAGE, /if \(AGENT === 'Codex'\) addWrapButton\(wrap, wrappedBlocks\.has\(block\+\+\)\);/, 'the Wrap button on a Codex page only');
  assert.match(PAGE, /const langName = X\.codeLangName\(lang \? lang\[1\] : '', false, code \? code\.textContent : ''\);\n\s+if \(langName\) wrap\.appendChild\(el\('span', 'code-lang', langName\)\);/,
    'the head named as the Claude Code panel\'s new look names it, a Codex page\'s too');
});

test("on every agent's page a code block's head names its language as the Claude Code panel's new look does, at the top left", () => {
  const two = 'def f():\n    return 1\n';
  assert.deepEqual(['python', 'py', 'PY', 'js', 'ts', 'sh', 'zsh', 'bash', 'yml', 'c++', 'json', 'html', 'golang', 'objc'].map((l) => X.codeLangName(l, false, two)),
    ['Python', 'Python', 'Python', 'JavaScript', 'TypeScript', 'Shell', 'Shell', 'Bash', 'YAML', 'C++', 'JSON', 'HTML', 'Go', 'Objective-C'], 'capitalised as that panel writes them');
  assert.equal(X.codeLangName('tsv', false, two), 'Code', 'a language it has no name for is Code');
  assert.equal(X.codeLangName('', false, 'sum = add(2, 3) and then more\nprint(sum)\n'), 'Text', 'a block without a language is Text');
  assert.equal(X.codeLangName('txt', false, 'a first line of more than fourteen\nsecond\n'), 'Text');
  assert.equal(X.codeLangName('python', false, 'x = 1\n'), '', 'a block of one line has no head');
  assert.equal(X.codeLangName('python', false, ''), '');
  assert.equal(X.codeLangName('', false, 'Output:\nsum(2, 3) = 5\n'), '', 'nor a Text block whose first line has 14 plain characters or fewer');
  assert.equal(X.codeLangName('python', false, 'Output:\nsum(2, 3) = 5\n'), 'Python', 'that is for Text only');
  const head = CSS.slice(CSS.indexOf('\n.code > .code-lang {'));
  assert.match(head, /^\n\.code > \.code-lang \{\n  top: 6px;\n  left: 10px;\n  right: auto;\n  font-family: var\(--vscode-font-family\);\n  font-weight: 500;/);
  assert.match(head, /\n\.code:has\(> \.code-lang\) > pre \{\n  padding-top: calc\(11px \+ var\(--small\) \* 1\.4\);/, 'the code starts under it');
  assert.match(head, /\ndetails \.code > \.code-lang \{\n  display: none;/, 'a thinking row draws none');
  assert.ok(!CSS.includes('body:not([data-agent="Codex"]) .code > .code-lang'), 'a Codex page too');
});
