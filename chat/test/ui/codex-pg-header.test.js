// BSD 3-Clause License
// Copyright (c) 2026-2027, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * A Codex page's header, its Settings and Chat actions menus, a reply's … menu and the hidden heading before the
 * message box, as Codex's own page has them (media/codex-chrome.js and its host side, src/host/codex-chrome.js).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const CH = require('../../media/codex-chrome.js');
const host = require('../../src/host/codex-chrome');

const ROOT = path.join(__dirname, '..', '..');
const OWN = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'codex-chrome.css'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

const tick = () => new Promise((r) => setImmediate(r));

test("the header's buttons hover and read out as Codex's: no hover on Chat actions, Chat history for Recent chats, no hover on the title", () => {
  assert.deepEqual(CH.HEAD_WORDS.more, { tip: '', label: 'Chat actions' });
  assert.deepEqual(CH.HEAD_WORDS.recent, { tip: 'Chat history', label: 'Recent chats' });
  assert.equal(CH.recentLabel(0), 'Recent chats. 0 in progress');
  assert.equal(CH.recentLabel(2), 'Recent chats. 2 in progress');
  assert.deepEqual([0, 1, 3].map(CH.recentLive), ['No chats in progress', '1 chat in progress', '3 chats in progress']);
  assert.doesNotMatch(OWN, /tip\(titleBtn/, 'the title has no hover');
  assert.match(OWN, /const headBtn = \(name, words, act\) => \{[\s\S]*?b\.setAttribute\('aria-label', words\.label\);[\s\S]*?tip\(b, \(\) => \(b\.getAttribute\('aria-expanded'\) === 'true' \? \[\] : \[words\.tip\]\), \{ around: true \}\);/,
    'each button reads out its name and hovers its tip, and no tip while its menu is open');
  assert.equal(CH.titleWords(''), 'New chat', 'a conversation Codex has no title for is New chat');
  assert.equal(CH.titleWords('  '), 'New chat');
  assert.equal(CH.titleWords('Fix the test'), 'Fix the test');
  assert.match(OWN, /const fresh = !child && !String\(\(deps\.head\(\) && deps\.head\(\)\.title\) \|\| ''\)\.trim\(\) && !\(typeof deps\.items === 'function' \? deps\.items\(\) : \[\]\)\.some\(\(it\) => it && it\.kind === 'user'\);/,
    'a conversation with no message yet has no header, as Codex\'s page for a new chat');
  assert.match(CSS, /\.cx-head\[hidden\] \{\n\s*display: none;/);
});

test('Recent chats turns and counts the Codex conversations in progress, this page by its own state', () => {
  const list = { self: 'c1', rows: [{ id: 'c1', s: 'codex' }, { id: 'c2', s: 'codex', runs: true }, { id: 'c3', s: 'codex', needs: true },
    { id: 'x', s: 'claude-code', runs: true }, { id: 'c4', s: 'codex' }] };
  assert.equal(CH.runningCount(list, false), 2, 'one running and one waiting on its user, of Codex only');
  assert.equal(CH.runningCount(list, true), 3);
  const lag = { ...list, rows: list.rows.map((r) => (r.id === 'c1' ? { ...r, runs: true } : r)) };
  assert.equal(CH.runningCount(lag, false), 2, "this page's own row counts by the page's state, not the list's");
  assert.equal(CH.runningCount(null, true), 1);
  assert.equal(CH.runningCount(null, false), 0);
  assert.equal(CH.runningCount({ self: 'fresh', rows: [{ id: 'c2', s: 'codex', runs: true }, { id: 'o', s: 'opencode', runs: true }] }, false), 1,
    "a page its list does not hold yet counts Codex's rows");
  assert.match(INDEX, /history\.attach\(panel\.webview, \{[^}]*always: conv\.engine === 'codex'/, "a Codex page gets the list's rows while its list is closed too");
  assert.match(OWN, /m\.type === 'historyRows' && m\.list && typeof m\.list === 'object'/, 'the page counts from the rows the history list gets');
});

test("in a tab's header a button's own tooltip is off while its menu is open, so that it does not come up over the menu's first row, and back once it closes", () => {
  const button = (title) => {
    const attrs = new Map(title ? [['title', title]] : []);
    return { dataset: {}, getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null), setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k), has: (k) => attrs.has(k) };
  };
  const gear = button('Settings');
  CH.holdTitle(gear, true);
  assert.equal(gear.has('title'), false, 'no tooltip while the menu is open');
  CH.holdTitle(gear, true);
  CH.holdTitle(gear, false);
  assert.equal(gear.getAttribute('title'), 'Settings', 'the same words once the menu closes, opened twice or not');
  assert.equal('cxTitle' in gear.dataset, false);
  const none = button('');
  CH.holdTitle(none, true);
  CH.holdTitle(none, false);
  assert.equal(none.has('title'), false, 'a button with no tooltip gets none');
  CH.holdTitle(null, true);
  assert.match(OWN, /pop = \{ anchor, boxes: \[box\] \};[\s\S]{0,200}?holdTitle\(anchor, true\);/, 'opening a menu takes its button\'s tooltip off');
  assert.match(OWN, /function closePop\(refocus\) \{[\s\S]*?if \(was\.anchor\) \{ was\.anchor\.setAttribute\('aria-expanded', 'false'\); holdTitle\(was\.anchor, false\); \}/,
    'closing it puts the tooltip back');
});

test("Settings lists how Codex is signed in above its two rows, then Log out where Codex's menu has it, except for Amazon Bedrock", () => {
  const rows = (a) => CH.settingsRows(a).map((r) => (r.kind === 'sep' ? '-' : `${r.label}${r.disabled ? ' (off)' : ''}`));
  const two = ['Codex settings', 'Keyboard shortcuts'];
  assert.deepEqual(rows(null), two, 'before Codex has been read');
  assert.deepEqual(rows({ read: false, kind: 'apiKey', required: true }), two);
  assert.deepEqual(rows({ read: true, kind: '', required: false }), two, 'a provider that needs no OpenAI sign-in');
  assert.deepEqual(rows({ read: true, kind: 'gcp', required: false }), two, 'Vertex AI names no sign-in row');
  assert.deepEqual(rows({ read: true, kind: 'apiKey', required: true }), ['Logged in with API key (off)', '-', ...two, 'Log out']);
  assert.deepEqual(rows({ read: true, kind: 'amazonBedrock', required: false }), ['Logged in with Amazon Bedrock (off)', '-', ...two], 'no Log out: it takes the Bedrock provider out of config.toml');
  assert.deepEqual(rows({ read: true, kind: '', required: true }), ['Sign in with ChatGPT', '-', ...two, 'Log out'], 'signed out where Codex needs a sign-in');
  assert.deepEqual(rows({ read: true, kind: 'amazonBedrock', required: true, openAIAuth: false }), ['Logged in with Amazon Bedrock (off)', 'Sign in with ChatGPT', '-', ...two],
    'Amazon Bedrock where Codex needs an OpenAI sign-in it has not kept');
  assert.deepEqual(rows({ read: true, kind: 'amazonBedrock', required: true, openAIAuth: true }), ['Logged in with Amazon Bedrock (off)', '-', ...two]);
  assert.deepEqual(rows({ read: true, kind: 'personalAccessToken', required: true }), [...two, 'Log out'], 'a token names no row of its own');
  assert.deepEqual(rows({ read: true, kind: 'chatgpt', required: true, email: 'pat@example.com', userId: 'user-1', workspace: 'Ledger team' }),
    ['pat@example.com', 'Ledger team (off)', '-', ...two, 'Log out']);
  assert.deepEqual(rows({ read: true, kind: 'chatgpt', required: true, email: 'pat@example.com', userId: null }),
    ['pat@example.com (off)', 'Personal account (off)', '-', ...two, 'Log out'], 'the email copies the user ID, greyed without one');
  const mail = CH.settingsRows({ read: true, kind: 'chatgpt', required: true, email: 'pat@example.com', userId: 'user-1' })[0];
  assert.equal(mail.ariaLabel, 'Copy user ID for pat@example.com');
  assert.equal(mail.dim, true);
  assert.deepEqual(CH.settingsRows({ read: true, kind: 'apiKey', required: true }).map((r) => r.id), ['auth', 'sep', 'settings', 'shortcuts', 'logout']);
  assert.match(OWN, /m\.type === 'cxChromeAuth'/, 'the page draws them from what the host sends');
});

test('the host sends how Codex is signed in, and runs Log out and Sign in with ChatGPT', async () => {
  const posts = [], commands = [];
  let change = null;
  let state = { channel: '', authMethod: 'apikey', openAIAuth: 'apikey', requiresAuth: true, email: null, planType: null, planName: null, workspace: null, userId: null };
  const engine = { authState: async (o) => { assert.deepEqual(o, { sessionId: '019a-77ff' }); return state; }, onDidChangeAccountInfo: (fn) => { change = fn; return { dispose() { change = null; } }; } };
  const vscode = { env: { clipboard: { writeText: async () => {} } }, commands: { executeCommand: async (...a) => { commands.push(a); } }, window: {}, Uri: { file: (p) => ({ fsPath: p }) } };
  const c = host.createCodexChrome({ conversation: { id: '019a-77ff', cwd: '/w' }, engine: () => engine, post: (m) => posts.push(m), vscode });
  c.ready();
  await tick();
  assert.deepEqual(posts.filter((m) => m.type === 'cxChromeAuth'), [{ type: 'cxChromeAuth', read: true, kind: 'apiKey', openAIAuth: true, required: true, email: null, userId: null, plan: null, workspace: null }]);
  state = { ...state, authMethod: 'chatgpt', openAIAuth: 'chatgpt', email: 'pat@example.com', userId: 'user-1', planType: 'plus' };
  change();
  await tick();
  assert.equal(posts.filter((m) => m.type === 'cxChromeAuth').pop().kind, 'chatgpt', 'sent again when the account changes');
  const before = posts.filter((m) => m.type === 'cxChromeAuth').length;
  change();
  await tick();
  assert.equal(posts.filter((m) => m.type === 'cxChromeAuth').length, before, 'not again when nothing changed');
  c.onMessage({ type: 'cxChromeLogOut' });
  c.onMessage({ type: 'cxChromeSignIn' });
  await tick();
  assert.deepEqual(commands, [['agentTower.chat.logOutOfCodex'], ['agentTower.chat.sidebar.focus']]);
  c.dispose();
  assert.equal(change, null, 'it stops listening when the page goes');
});

test('Copy working directory is always listed, greyed without a folder, after Copy deeplink and Copy as Markdown', () => {
  const sub = (o) => CH.chatActions(o).find((r) => r.id === 'copy').sub.map((r) => [r.id, !!r.disabled]);
  assert.deepEqual(sub({}), [['deeplink', false], ['markdown', false], ['cwd', true]]);
  assert.deepEqual(sub({ cwd: true }), [['deeplink', false], ['markdown', false], ['cwd', false]]);
});

test('the copies say what Codex says once the host has written them, or that they failed', () => {
  assert.equal(CH.copiedNote('markdown', true), 'Copied conversation as Markdown');
  assert.equal(CH.copiedNote('markdown', false), 'Failed to copy conversation as Markdown');
  assert.equal(CH.copiedNote('cwd', true), 'Copied working directory');
  assert.equal(CH.copiedNote('cwd', false), 'Unable to copy working directory');
  assert.equal(CH.copiedNote('deeplink', true), 'Link copied!');
  assert.equal(CH.copiedNote('deeplink', false), '', "Codex's page says nothing of a link it could not copy");
  assert.equal(CH.copiedNote('userId', true), 'Copied user ID');
  assert.doesNotMatch(OWN, /showNote\('Copied'\)/, 'no copy says only "Copied"');
  assert.equal(CH.copiedNote('', true), '', 'nor a copy of the page\'s own without a tag of these');
  assert.match(OWN, /else if \(m\.type === 'copied'\) \{ const n = copiedNote\(typeof m\.tag === 'string' \? m\.tag : '', m\.ok === true\); if \(n\) deps\.showNote\(n\); \}/,
    'the page reads the host\'s answer to each copy, under its tag');
  assert.match(OWN, /handles: \(type\) => [^\n]*type === 'copied'/, 'which only this page takes');
  assert.match(OWN, /api\.postMessage\(\{ type: 'copyConversation', tag: 'markdown' \}\)/, 'Copy as Markdown is the host\'s copy of the whole conversation, tagged');
  assert.match(OWN, /api\.postMessage\(\{ type: 'copy', text: auth\.userId, tag: 'userId' \}\)/);
  assert.match(OWN, /else if \(r\.id === 'cwd'\) api\.postMessage\(\{ type: 'copyCwd' \}\);/, 'Copy working directory the page\'s copyCwd, answered under the tag cwd');
  assert.doesNotMatch(OWN, /cxChromeCopy'|cxChromeCopyCwd|cxChromeCopied/, 'no second way of copying beside the chat page\'s');
});

test('the Codex host writes Copy deeplink and answers it as the chat page\'s host answers the page\'s copies; the others are the chat page\'s', async () => {
  const posts = [];
  let fail = false;
  const copied = [];
  const vscode = { env: { clipboard: { writeText: async (t) => { if (fail) throw new Error('no clipboard'); copied.push(t); } } }, commands: { executeCommand: async () => {} }, window: {}, Uri: { file: (p) => ({ fsPath: p }) } };
  const c = host.createCodexChrome({ conversation: { id: '019a-77ff', cwd: '/w/repo' }, engine: () => null, post: (m) => posts.push(m), vscode });
  c.onMessage({ type: 'cxChromeCopyLink' });
  await tick();
  fail = true;
  c.onMessage({ type: 'cxChromeCopyLink' });
  await tick();
  assert.deepEqual(copied, ['codex://threads/019a-77ff']);
  assert.deepEqual(posts, [{ type: 'copied', tag: 'deeplink', ok: true }, { type: 'copied', tag: 'deeplink', ok: false, error: 'no clipboard' }]);
  fail = false;
  posts.length = 0;
  c.onMessage({ type: 'cxChromeCopy', what: 'markdown', text: '# Fix' });
  c.onMessage({ type: 'cxChromeCopyCwd' });
  await tick();
  assert.deepEqual([copied.length, posts], [1, []], 'Copy as Markdown and Copy working directory are not written here');
});

test('a hidden heading "Latest response" before the message box takes the focus to the latest reply', () => {
  assert.deepEqual(CH.LATEST_WORDS, { heading: 'Latest response', none: 'No response available' });
  assert.match(OWN, /const latest = el\('h4', 'cx-sr-only cx-latest', LATEST_WORDS\.heading\);\n\s*latest\.tabIndex = 0;/);
  assert.match(OWN, /bottom\.insertBefore\(latest, bottom\.firstChild\)/, 'first in the page\'s foot, before the banners and the message box');
  assert.match(OWN, /const heading = reply\.querySelector\('\[data-conversation-role="assistant"\]'\);\n\s*const to = heading \|\| reply;/, 'the reply\'s ChatGPT said: heading, as Codex\'s');
  assert.match(OWN, /to\.focus\(\{ preventScroll: true \}\)/);
  assert.match(OWN, /LATEST_WORDS\.none/);
  assert.match(CSS, /\.cx-sr-only \{[^}]*clip: rect\(0, 0, 0, 0\);/, 'seen by a screen reader only');
});

test("a sub-agent's back button hovers Back, as Codex's", () => {
  assert.equal(CH.childHead({ parent: { id: 'p1', title: 'Import bank statements', nickname: 'Mill' }, open: true }).tip, undefined);
  assert.match(OWN, /tip\(backBtn, \(\) => \['Back'\], \{ around: true \}\);/);
  assert.doesNotMatch(OWN, /Open the conversation that started this sub-agent/);
});

test("a reply's … menu has Codex's Auto-review stats and memory citations of its turn, and no Skills", () => {
  const page = [{ id: 'hooks', label: 'Hook stats' }, { id: 'reply-md' }];
  const memories = [{ path: '/m/one.md', lineStart: 1, lineEnd: 2, note: 'Prefers tabs' }];
  const rows = (o) => CH.replyMenuRows(page, { branch: true, branchable: true, ...o }).map((r) => r.label);
  assert.deepEqual(rows({ autoReview: { acceptedCount: 2, rejectedCount: 0, totalDurationMs: 10, commands: [] }, memories }),
    ['Branch in new chat', 'Auto-review stats', 'Hook stats', '1 memory citation']);
  assert.deepEqual(rows({ autoReview: { acceptedCount: 1, rejectedCount: 1, commands: [] } }), ['Branch in new chat', 'Hook stats'], 'only while it rejected none');
  assert.deepEqual(rows({ memories: [...memories, ...memories, ...memories] }), ['Branch in new chat', 'Hook stats', '3 memory citations']);
  assert.ok(!rows({ skills: [{ name: 'lint' }] }).includes('Skills'), "Codex's page draws no Skills row");
  assert.deepEqual(CH.replyMenuRows([{ id: 'reply-md' }], { branch: false }), [], 'none at all: the … is not drawn');
  assert.match(OWN, /if \(!keep\.length\) \{/, 'a menu with no rows closes and hides its …');
  assert.equal(CH.reviewWords(2), 'Auto-review stats (2 rejected)', 'a turn whose auto-review rejected some has a button of its own');
  assert.match(OWN, /acts\.insertBefore\(b, acts\.querySelector\('\.reply-more'\)\);/, 'before the reply\'s …');
  assert.match(CSS, /body\.cx-chrome \.cx-review-btn \.codicon \{\n\s*color: var\(--vscode-editorWarning-foreground\);/);
});

test('the host gives the page each turn\'s auto-review and memory citations, replayed or live', async () => {
  const review = { acceptedCount: 1, rejectedCount: 0, totalDurationMs: 40, commands: [{ command: 'npm test', decision: 'accepted', durationMs: 40, rationale: 'Safe' }] };
  const cites = [{ path: '/m/one.md', lineStart: 1, lineEnd: 2, note: 'Prefers tabs' }];
  assert.deepEqual(host.turnExtrasOf([{ type: 'turnEnd', turnId: 't1', autoReviewStats: review, skills: [{ name: 'lint', path: '/s/lint' }] }, { type: 'turnEnd', turnId: 't2' },
    { type: 'text', delta: 'x' }, { type: 'turnEnd', turnId: 't3', memoryCitations: cites }]), [{ turnId: 't1', autoReview: review }, { turnId: 't3', memoryCitations: cites }]);
  const posts = [];
  const listeners = new Set();
  const listen = (ev) => { for (const fn of listeners) fn(ev); };
  const conversation = { id: '019a-88ee', cwd: '/w', saved: { events: [{ type: 'turnEnd', turnId: 't1', autoReviewStats: review }] }, on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  const vscode = { env: { clipboard: { writeText: async () => {} } }, commands: { executeCommand: async () => {} }, window: {}, Uri: { file: (p) => ({ fsPath: p }) } };
  const c = host.createCodexChrome({ conversation, engine: () => null, post: (m) => posts.push(m), vscode });
  c.ready();
  await tick();
  listen({ type: 'turnEnd', turnId: 't3', memoryCitations: cites });
  listen({ type: 'turnEnd', turnId: 't4' });
  await tick();
  assert.deepEqual(posts.filter((m) => m.type === 'cxChromeTurnExtras'), [{ type: 'cxChromeTurnExtras', turns: [{ turnId: 't1', autoReview: review }] },
    { type: 'cxChromeTurnExtras', turns: [{ turnId: 't3', memoryCitations: cites }] }]);
  assert.match(OWN, /m\.type === 'cxChromeTurnExtras'/);
});

test("a Codex page shows a reply's Bookmark, as the Claude Code panel does", () => {
  assert.doesNotMatch(CSS, /\.reply-mark\s*\{[^}]*display: none;/);
});
