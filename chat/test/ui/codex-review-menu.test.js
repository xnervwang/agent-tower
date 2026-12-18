// BSD 3-Clause License
// Copyright (c) 2026, Xnerv Wang
// All rights reserved.

'use strict';
/*
 * Tests for /review in a Codex conversation as Codex's own page offers it: its two ways, Review uncommitted changes and
 * Review against a base branch, whose list of branches the extension reads from git (the remote's default branch
 * first, then the local ones by their latest commit, without the one checked out).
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

test('the branches: the remote\'s default branch first, then the local ones newest first, each once, without the one checked out', () => {
  assert.deepEqual(reviewBranches({ remoteHead: 'origin/main', locals: ['feat', 'main', 'fix', 'feat', ''], current: 'fix' }), ['origin/main', 'feat', 'main']);
  assert.deepEqual(reviewBranches({ locals: ['dev', 'main'], current: 'dev' }), ['main'], 'main first without a remote');
  assert.deepEqual(reviewBranches({ locals: ['dev'], current: 'dev' }), ['main'], 'main even where there is no main, as Codex\'s own writes it');
  assert.deepEqual(reviewBranches({ locals: ['main'], current: 'main' }), []);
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
    await assert.rejects(branchesIn(path.join(dir, 'missing')), /Unable to load branches/, 'git could not list them');
    assert.deepEqual(await branchesIn(''), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('the page opens /review as one menu: uncommitted changes, then the branches under their heading, filtered by the words after it', () => {
  assert.deepEqual(T.REVIEW_ROWS.map((r) => r.label), ['Review uncommitted changes', 'Review against a base branch']);
  assert.match(PAGE, /if \(menu\.kind === 'slash' && !it\.page && it\.name === 'review' && caps\.reviewBranches\) \{ openReviewMenu\(\); return; \}/);
  assert.match(PAGE, /input\.value = '\/review ';[\s\S]{0,120}askBranches\(\);\n\s*menu = \{ kind: 'review', items: reviewItems\(''\), index: 0, query: '' \};/, 'the branches are asked for at once');
  assert.match(PAGE, /sendReview\(it\.kind === 'branch' \? `\/review \$\{it\.label\}` : it\.text\);/);
  assert.match(PAGE, /api\.postMessage\(\{ type: 'reviewBranches', seq: \+\+branchSeq \}\);/);
  assert.match(PAGE, /const typed = \/\^\\\/review\(\?:\\s\+\(\[\\s\\S\]\*\)\)\?\$\/\.exec\(text\);/, 'the words typed keep the menu open and filter it');
  assert.match(PAGE, /if \(reviewState\.loading\) rows\.push\(el\('div', 'menu-empty', 'Loading branches…'\)\);/);
  assert.match(PAGE, /rows\.splice\(retry, 0, el\('div', 'menu-empty', 'Unable to load branches'\)\);/);
  assert.match(PAGE, /if \(reviewState\.error\) items\.push\(\{ kind: 'retry', label: 'Retry' \}\);/);
  assert.doesNotMatch(PAGE, /'No branch to compare with'|'Looking for branches…'/);
});

test('the panel says when git could not list the branches', async () => {
  const PANEL = fs.readFileSync(path.join(ROOT, 'src', 'ui', 'chat-panel.js'), 'utf8');
  assert.match(PANEL, /\(\) => this\.post\(\{ type: 'reviewBranches', seq, branches: \[\], error: true \}\)/);
});

test('a request for a code review is marked Review mode', () => {
  const vm = require('../../src/ui/view-model.js');
  const s = vm.reduceAll([{ type: 'turnStart', turnId: 't1', at: 1 }, { type: 'userMessage', text: 'Review the current code changes', review: true, at: 1 }]);
  assert.equal(s.items.find((i) => i.kind === 'user').review, true);
  assert.match(PAGE, /entry\.reviewMark = el\('div', 'review-mark', 'Review mode'\); entry\.box\.after\(entry\.reviewMark\);/);
  assert.match(PAGE, /paintWakeup\(entry, item\);\n\s*paintLineMsg\(entry, item\);\n\s*paintReview\(entry, item\);/);
});

test('Review mode is small words in the description colour, with no box and no hover, as Codex\'s page writes it', () => {
  const CSS = fs.readFileSync(path.join(__dirname, '..', '..', 'media', 'chat.css'), 'utf8');
  const rule = CSS.slice(CSS.indexOf('.review-mark {'), CSS.indexOf('}', CSS.indexOf('.review-mark {')));
  assert.match(rule, /font-size: var\(--small\);\n\s+color: var\(--vscode-descriptionForeground, var\(--muted\)\);/);
  assert.doesNotMatch(rule, /border|padding/);
  const paint = PAGE.slice(PAGE.indexOf('  function paintReview(entry, item) {'), PAGE.indexOf('  function paintWakeup(entry, item) {'));
  assert.ok(paint.length > 0 && !/\.title = /.test(paint), 'no title');
});
