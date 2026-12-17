// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Three things of the Claude Code panel's page: a recent conversation that waits for you says Needs input; a
 * conversation in another working tree of the window folder's repository has In worktree at the top, with Open; a wide
 * table in a reply scrolls by itself.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { ChatPanel } = require('../../src/ui/chat-panel');
const { createFakeVscode, createFakePanel, Uri } = require('./fake-vscode');
const { createFakeConversation } = require('./fake-conversation');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'media', 'chat.css'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');
const until = async (done) => { for (let i = 0; i < 100 && !done(); i++) await new Promise((r) => setTimeout(r, 30)); };

test('a recent conversation waiting for you says Needs input', () => {
  assert.match(PAGE, /if \(it\.waiting === true\) meta\.append\(el\('b', 'recent-needs', 'Needs input'\)\);/);
  assert.match(PAGE, /const meta = el\('span', 'recent-meta', it\.waiting === true \? '' : when\);/, 'in place of how long ago');
  assert.match(INDEX, /return \(s \? asking\(s\) : r\.waiting\) \? \{ \.\.\.r, waiting: true \} : \{ \.\.\.r, waiting: undefined \};/, 'this window\'s own first');
  assert.match(INDEX, /\.\.\.\(r\.status === 'waiting' \? \{ waiting: true \} : \{\}\) \}\)\);/, 'else the engine\'s list');
});

test('a conversation in another working tree has the bar, and Open opens that folder in a new window', async () => {
  const run = async (tree) => {
    const vscode = createFakeVscode();
    const panel = createFakePanel();
    const conversation = Object.assign(createFakeConversation({ turns: [] }), { cwd: '/w/repo-feature' });
    const asked = [];
    const chat = new ChatPanel({ vscode, panel, extensionUri: Uri.file(ROOT), conversation, listModels: async () => [], respond() {},
      worktreeOf: async (cwd) => { asked.push(cwd); return tree; } });
    try {
      panel.fromPage({ type: 'ready' });
      await until(() => panel.posted.some((m) => m.type === 'worktree'));
      panel.fromPage({ type: 'openWorktree' });
      await until(() => vscode.rec.commands.some((c) => c[0] === 'vscode.openFolder'));
      return { asked, posted: panel.posted.filter((m) => m.type === 'worktree').map(({ now, ...m }) => m), opened: vscode.rec.commands.filter((c) => c[0] === 'vscode.openFolder') };
    } finally { chat.dispose(); }
  };
  const inTree = await run({ name: 'repo-feature', dir: '/w/repo-feature' });
  assert.deepEqual(inTree.asked, ['/w/repo-feature']);
  assert.deepEqual(inTree.posted, [{ type: 'worktree', name: 'repo-feature' }]);
  assert.equal(inTree.opened.length, 1);
  assert.equal(inTree.opened[0][1].fsPath, '/w/repo-feature');
  assert.deepEqual(inTree.opened[0][2], { forceNewWindow: true });
  const own = await run(null);
  assert.deepEqual([own.posted, own.opened.length], [[{ type: 'worktree' }], 0], 'none for the window\'s own tree');
  assert.match(PAGE, /bar\.append\(icon\('repo-forked'\), el\('span', 'worktree-words', 'In worktree'\), el\('span', 'worktree-name', m\.name\), open\);/);
  /* The innermost linked worktree that holds the folder and not the window's own folder, a worktree made inside the
     folder (Claude Code's .claude/worktrees/<name>) included; the list read again once on a miss. */
  assert.match(INDEX, /const pick = \(trees\) => trees\.filter\(\(t\) => holds\(real\(t\.dir\), at\) && !holds\(real\(t\.dir\), own\)\)\n\s*\.sort\(\(a, b\) => real\(b\.dir\)\.length - real\(a\.dir\)\.length\)\[0\] \|\| null;/);
  assert.match(INDEX, /if \(hit\) return hit;\n\s*worktreeGit\.forget\(\);\n\s*return pick\(await worktreeGit\.worktreesOf\(home\)\);/);
  assert.doesNotMatch(INDEX, /if \(at === own \|\| at\.startsWith\(own \+ path\.sep\)\) return null;/, 'a folder inside the window folder may be a worktree');
});

test('a wide table scrolls by itself', () => {
  assert.match(CSS, /\.md table \{\n\s*display: block;\n\s*width: max-content;\n\s*max-width: 100%;\n\s*overflow-x: auto;/);
});
