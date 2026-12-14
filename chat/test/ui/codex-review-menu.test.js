// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for /review in a Codex conversation as Codex's own page offers it: its two ways, Review uncommitted changes and
 * Review against a base branch, whose list of branches the extension reads from git (the remote's default branch
 * first, then the local ones by their latest commit, without the one checked out); and the message Codex's page shows
 * when no folder is open, in place of a new conversation.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const T = require('../../media/codex-turn.js');
const { reviewBranches, branchesIn } = require('../../src/ui/chat-panel');

const ROOT = path.join(__dirname, '..', '..');
const PAGE = fs.readFileSync(path.join(ROOT, 'media', 'chat.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.js'), 'utf8');

test('the branches: the remote\'s default branch first, then the local ones newest first, each once, without the one checked out', () => {
  assert.deepEqual(reviewBranches({ remoteHead: 'origin/main', locals: ['feat', 'main', 'fix', 'feat', ''], current: 'fix' }), ['origin/main', 'feat', 'main']);
  assert.deepEqual(reviewBranches({ locals: ['dev', 'main'], current: 'dev' }), ['main'], 'main first without a remote');
  assert.deepEqual(reviewBranches({ locals: ['dev'], current: 'dev' }), []);
  assert.equal(reviewBranches({ locals: Array.from({ length: 150 }, (_, i) => `b${i}`) }).length, 101, 'at most a hundred besides the first');
});

test('the branches of a real repository, read with git', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tower-review-'));
  try {
    const run = (...a) => execFileSync('git', a, { cwd: dir, stdio: 'ignore', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.com', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.com' } });
    try { run('init', '-q', '-b', 'main'); } catch (_) { t.skip('git is not here'); return; }
    run('commit', '-q', '--allow-empty', '-m', 'one');
    run('checkout', '-q', '-b', 'feature');
    run('commit', '-q', '--allow-empty', '-m', 'two');
    assert.deepEqual(await branchesIn(dir), ['main']);
    assert.deepEqual(await branchesIn(path.join(dir, 'missing')), [], 'no repository, no branches');
    assert.deepEqual(await branchesIn(''), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the page opens /review\'s two ways and sends /review or /review <branch> at once', () => {
  assert.deepEqual(T.REVIEW_ROWS.map((r) => r.label), ['Review uncommitted changes', 'Review against a base branch']);
  assert.match(PAGE, /if \(menu\.kind === 'slash' && !it\.page && it\.name === 'review' && caps\.reviewBranches\) \{ openReviewMenu\(\); return; \}/);
  assert.match(PAGE, /if \(menu\.branches\) \{ sendReview\(`\/review \$\{it\.label\}`\); return; \}/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'reviewBranches', seq: \+\+branchSeq \}\);/);
  assert.match(PAGE, /'No branch to compare with'/);
});

test('without a folder, Codex\'s words in place of a new conversation', () => {
  assert.match(INDEX, /showErrorMessage\('Unable to send message', \{ modal: true, detail: 'Please open a folder or workspace to continue' \}, NO_FOLDER_OK\)/);
  assert.deepEqual(require('../../src/host/new-folder').NO_FOLDER_OK, { title: 'OK', isCloseAffordance: true }, 'its one button, OK, as Codex\'s own dialog has');
  assert.match(INDEX, /e\.noFolder === true \|\| \/Please open a folder or workspace to continue\//);
});

test('a request for a code review is marked Review mode', () => {
  const vm = require('../../src/ui/view-model.js');
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'Review the current code changes', review: true, at: 1 }]);
  assert.equal(s.items.find((i) => i.kind === 'user').review, true);
  assert.match(PAGE, /entry\.reviewMark = el\('span', 'wake-badge review-badge', 'Review mode'\);/);
  assert.match(PAGE, /paintWakeup\(entry, item\);\n\s*paintReview\(entry, item\);/);
});
