// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * The worktree a conversation's folder is in, for the In worktree bar at the top of its page (src/host/worktree-in.js):
 * on Windows the folder a Claude Code transcript names, as the program had it (a lower-case drive letter, from VS Code's
 * Uri.fsPath, and backslashes), is found in a worktree git and the file system spell with an upper-case drive letter
 * and either separator; elsewhere the names are compared as they are, case and all.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { worktreeIn, sameFolder } = require('../../src/host/worktree-in');

const WIN = { platform: 'win32' };
const LINUX = { platform: 'linux' };

test('on Windows, a transcript\'s folder in a worktree is found whatever the case of its drive letter and its separators', () => {
  const trees = [{ name: 'wt-a', dir: 'C:\\w\\repo\\.claude\\worktrees\\wt-a' }];
  const home = 'c:\\w\\repo';
  assert.deepEqual(worktreeIn(trees, 'c:\\w\\repo\\.claude\\worktrees\\wt-a', home, WIN), trees[0], 'the worktree\'s own folder');
  assert.deepEqual(worktreeIn(trees, 'c:\\w\\repo\\.claude\\worktrees\\wt-a\\src', home, WIN), trees[0], 'a folder below it');
  assert.deepEqual(worktreeIn([{ name: 'wt-a', dir: 'C:/w/repo/.claude/worktrees/wt-a' }], 'c:\\w\\repo\\.claude\\worktrees\\wt-a', home, WIN),
    { name: 'wt-a', dir: 'C:/w/repo/.claude/worktrees/wt-a' }, 'a worktree git names with forward slashes');
  assert.equal(worktreeIn(trees, 'c:\\w\\repo\\.claude\\worktrees\\wt-ab', home, WIN), null, 'not a folder beside it whose name begins the same');
  assert.equal(worktreeIn(trees, 'c:\\w\\repo\\src', home, WIN), null, 'not a folder of the window\'s own tree');
});

test('on Windows, the window\'s own folder in another spelling has no worktree, nor a worktree that holds it', () => {
  const trees = [{ name: 'w', dir: 'C:\\w' }, { name: 'wt-a', dir: 'C:\\w\\repo\\.claude\\worktrees\\wt-a' }];
  assert.equal(worktreeIn(trees, 'C:/W/Repo', 'c:\\w\\repo', WIN), null);
  assert.equal(worktreeIn(trees, 'c:\\w\\repo\\docs', 'c:\\w\\repo', WIN), null, 'C:\\w holds the window folder itself');
  assert.equal(sameFolder('C:/W/Repo/', 'c:\\w\\repo', 'win32'), true);
});

test('the innermost of the worktrees that hold the folder is the one', () => {
  const outer = { name: 'wt-a', dir: 'C:\\w\\repo\\.claude\\worktrees\\wt-a' };
  const inner = { name: 'wt-b', dir: 'C:\\w\\repo\\.claude\\worktrees\\wt-a\\.claude\\worktrees\\wt-b' };
  assert.deepEqual(worktreeIn([outer, inner], 'c:\\w\\repo\\.claude\\worktrees\\wt-a\\.claude\\worktrees\\wt-b', 'c:\\w\\repo', WIN), inner);
  assert.deepEqual(worktreeIn([inner, outer], 'c:\\w\\repo\\.claude\\worktrees\\wt-a\\.claude\\worktrees\\wt-b\\src', 'c:\\w\\repo', WIN), inner, 'in either order');
  assert.deepEqual(worktreeIn([inner, outer], 'c:\\w\\repo\\.claude\\worktrees\\wt-a\\src', 'c:\\w\\repo', WIN), outer, 'the outer one for a folder of its own');
});

test('on Linux, the names are compared as they are, case and all', () => {
  const trees = [{ name: 'wt-a', dir: '/w/repo/.claude/worktrees/wt-a' }];
  assert.deepEqual(worktreeIn(trees, '/w/repo/.claude/worktrees/wt-a', '/w/repo', LINUX), trees[0]);
  assert.equal(worktreeIn(trees, '/w/repo/.claude/worktrees/WT-A', '/w/repo', LINUX), null, 'another case is another folder');
  assert.equal(worktreeIn(trees, '/w/repo', '/w/repo', LINUX), null, 'the window\'s own folder');
  assert.equal(sameFolder('/w/Repo', '/w/repo', 'linux'), false);
});

test('the real paths are compared: a link to a worktree is in it', () => {
  const links = { '/l/tree': '/w/repo/.claude/worktrees/wt-a' };
  const real = (p) => links[p] || p;
  const trees = [{ name: 'wt-a', dir: '/w/repo/.claude/worktrees/wt-a' }];
  assert.deepEqual(worktreeIn(trees, '/l/tree', '/w/repo', { ...LINUX, real }), trees[0]);
  assert.equal(worktreeIn(trees, '', '/w/repo', LINUX), null, 'no folder');
  assert.equal(worktreeIn(trees, '/w/repo/.claude/worktrees/wt-a', '', LINUX), null, 'no window folder');
  assert.equal(worktreeIn(null, '/w/repo/.claude/worktrees/wt-a', '/w/repo', LINUX), null, 'no list of worktrees');
});
